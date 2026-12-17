import { randomUUID } from "node:crypto"
import { Hono } from "hono"

import type { Context } from "hono"

import type {
  CatalogueGame,
  LaunchResponse,
  OperatorFault,
  OperatorTransaction,
  WalletResponse,
} from "@/lib/contracts/wallet"
import {
  badSignature,
  call,
  getJson,
  operatorSecret,
  readSigned,
  reply,
  walletError,
} from "../internal"
import { atomic } from "../db"
import { CASINOS, findCasino, publicCasino } from "./casinos"
import { getFault, key, operatorStore as store } from "./store"

type WalletBody = {
  playerId?: string
  transactionId?: string
  originalTransactionId?: string
  roundId?: string
  amount?: number
}

/** One casino: mounted at /:operatorId, so every path names the casino. */
function createCasino() {
  const app = new Hono()
  const casinoId = (c: Context) => c.req.param("operatorId")!

  app.use("*", async (c, next) => {
    if (!findCasino(casinoId(c)))
      return reply(404, walletError("OPERATOR_NOT_FOUND", "Unknown casino"))
    return next()
  })

  // ---- the casino's own frontend -------------------------------------

  app.get("/", (c) => reply(200, publicCasino(findCasino(casinoId(c))!)))

  app.get("/players/:id", (c) => {
    const player = store.players.get(key(casinoId(c), c.req.param("id")))
    return player
      ? reply(200, player)
      : reply(404, walletError("PLAYER_NOT_FOUND", "Unknown player"))
  })

  app.get("/players/:id/transactions", (c) => {
    const operatorId = casinoId(c)
    const playerId = c.req.param("id")
    const list: OperatorTransaction[] = []
    for (const tx of store.transactions.values()) {
      if (tx.type === "tombstone" || tx.operatorId !== operatorId) continue
      if (tx.playerId !== playerId) continue
      const { response: _response, operatorId: _operatorId, ...rest } = tx
      list.push(rest)
    }
    return reply(200, list.reverse())
  })

  app.post("/players/:id/deposit", async (c) => {
    const operatorId = casinoId(c)
    const player = store.players.get(key(operatorId, c.req.param("id")))
    if (!player)
      return reply(404, walletError("PLAYER_NOT_FOUND", "Unknown player"))
    const body = (await c.req.json().catch(() => ({}))) as { amount?: number }
    const amount = body.amount
    if (!Number.isInteger(amount) || amount! <= 0)
      return reply(
        400,
        walletError("INVALID_REQUEST", "amount must be a positive integer")
      )
    player.balance += amount!
    store.players.set(key(operatorId, player.id), player)
    const id = randomUUID()
    store.transactions.set(key(operatorId, id), {
      id,
      operatorId,
      type: "deposit",
      roundId: null,
      playerId: player.id,
      amount: amount!,
      balanceAfter: player.balance,
      at: new Date().toISOString(),
      rolledBack: false,
      response: {
        transactionId: id,
        balance: player.balance,
        currency: player.currency,
        duplicate: false,
      },
    })
    return reply(200, player)
  })

  // The lobby: every game the core offers this casino.
  app.get("/games", async () =>
    reply(200, (await getJson<CatalogueGame[]>("core", "/games")) ?? [])
  )

  app.post("/launch", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      playerId?: string
      gameId?: string
      mode?: string
    }
    const operatorId = casinoId(c)
    const player = store.players.get(key(operatorId, body.playerId ?? ""))
    if (!player || !body.gameId)
      return reply(
        400,
        walletError("INVALID_REQUEST", "playerId and gameId are required")
      )
    const res = await call<LaunchResponse>(
      "operator",
      "core",
      "/launch",
      {
        operatorId,
        playerId: player.id,
        gameId: body.gameId,
        currency: player.currency,
        mode: body.mode === "demo" ? "demo" : "real",
      },
      operatorSecret(operatorId)
    )
    return reply(res.status === 0 ? 502 : res.status, res.body)
  })

  // ---- fault switch (demo) --------------------------------------------

  app.get("/fault", (c) => reply(200, { fault: getFault(casinoId(c)) }))

  app.post("/fault", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      fault?: OperatorFault
    }
    if (body.fault !== "none" && body.fault !== "down")
      return reply(
        400,
        walletError("INVALID_REQUEST", "fault must be none or down")
      )
    store.settings.set(key(casinoId(c), "fault"), { fault: body.fault })
    return reply(200, { fault: body.fault })
  })

  // ---- wallet protocol v1, called by the core -------------------------

  app.post("/wallet/:op", async (c) => {
    const op = c.req.param("op")
    const operatorId = casinoId(c)
    const body = await readSigned<WalletBody>(
      c.req.raw,
      operatorSecret(operatorId)
    )
    if (!body) return badSignature()
    if (getFault(operatorId) === "down")
      return reply(
        503,
        walletError("UPSTREAM_UNAVAILABLE", "Casino is down", true)
      )

    // The balance change and the transaction record are saved together.
    return atomic(() => {
      const player = store.players.get(key(operatorId, body.playerId ?? ""))
      if (!player)
        return reply(404, walletError("PLAYER_NOT_FOUND", "Unknown player"))

      const answer = (transactionId?: string): WalletResponse => ({
        transactionId,
        balance: player.balance,
        currency: player.currency,
        duplicate: false,
      })

      if (op === "balance") return reply(200, answer())
      if (op !== "bet" && op !== "win" && op !== "rollback")
        return reply(404, walletError("INVALID_REQUEST", `Unknown call ${op}`))

      const { transactionId, roundId } = body
      if (typeof transactionId !== "string" || typeof roundId !== "string")
        return reply(
          400,
          walletError(
            "INVALID_REQUEST",
            "transactionId and roundId are required"
          )
        )

      const existing = store.transactions.get(key(operatorId, transactionId))
      if (existing) {
        if (existing.type === "tombstone")
          return reply(
            409,
            walletError(
              "TRANSACTION_ROLLED_BACK",
              "This bet was rolled back before it arrived"
            )
          )
        if (existing.type !== op)
          return reply(
            409,
            walletError(
              "TRANSACTION_CONFLICT",
              "transactionId was used by another call"
            )
          )
        return reply(200, { ...existing.response, duplicate: true })
      }

      let amount = body.amount ?? 0

      if (op === "bet") {
        if (!Number.isInteger(amount) || amount <= 0)
          return reply(
            400,
            walletError("INVALID_REQUEST", "amount must be a positive integer")
          )
        if (player.balance < amount)
          return reply(
            402,
            walletError("INSUFFICIENT_FUNDS", "Balance is too low")
          )
        player.balance -= amount
      } else if (op === "win") {
        if (!Number.isInteger(amount) || amount < 0)
          return reply(
            400,
            walletError(
              "INVALID_REQUEST",
              "amount must be zero or a positive integer"
            )
          )
        player.balance += amount
      } else {
        const originalId = body.originalTransactionId
        if (typeof originalId !== "string")
          return reply(
            400,
            walletError("INVALID_REQUEST", "originalTransactionId is required")
          )
        const original = store.transactions.get(key(operatorId, originalId))
        amount = 0
        if (!original) {
          store.transactions.set(key(operatorId, originalId), {
            id: originalId,
            operatorId,
            type: "tombstone",
          })
        } else if (original.type === "bet") {
          if (!original.rolledBack) {
            original.rolledBack = true
            store.transactions.set(key(operatorId, original.id), original)
            player.balance += original.amount
            amount = original.amount
          }
        } else if (original.type !== "tombstone") {
          return reply(
            409,
            walletError("TRANSACTION_CONFLICT", "Only a bet can be rolled back")
          )
        }
      }

      store.players.set(key(operatorId, player.id), player)
      const response = answer(transactionId)
      store.transactions.set(key(operatorId, transactionId), {
        id: transactionId,
        operatorId,
        type: op,
        roundId,
        playerId: player.id,
        amount,
        balanceAfter: player.balance,
        at: new Date().toISOString(),
        rolledBack: false,
        response,
      })
      return reply(200, response)
    })
  })

  return app
}

/** The operator module: a list of casinos, and each casino under its id. */
export function createOperator() {
  const app = new Hono()
  app.get("/", () => reply(200, CASINOS.map(publicCasino)))
  app.route("/:operatorId", createCasino())
  return app
}
