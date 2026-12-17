import { randomUUID } from "node:crypto"
import { Hono } from "hono"

import type { GameSummary } from "@/lib/contracts/provider"
import {
  DEMO_BALANCE,
  DEMO_CURRENCY,
  type CatalogueGame,
  type CoreRound,
  type ExchangeRequest,
  type ExchangeResponse,
  type LaunchRequest,
  type LaunchResponse,
  type WalletResponse,
} from "@/lib/contracts/wallet"
import {
  SECRETS,
  badSignature,
  call,
  getJson,
  isOk,
  operatorSecret,
  readSigned,
  reply,
  walletError,
} from "../internal"
import { coreStore as store, type CoreSession } from "./store"

type WalletBody = {
  sessionId?: string
  roundId?: string
  amount?: number
  roundFinished?: boolean
  transactionId?: string
  originalTransactionId?: string
}

/** The wallet of a demo session: the same protocol, answered by the core
 *  itself from play money. No casino is called and no round is recorded. */
function demoWallet(op: string, session: CoreSession, body: WalletBody) {
  let balance = session.demoBalance ?? 0
  const seen = session.demoSeen ?? {}
  const answer = (duplicate: boolean) =>
    reply(200, {
      transactionId: body.transactionId,
      balance,
      currency: DEMO_CURRENCY,
      duplicate,
    } satisfies WalletResponse)

  if (op === "balance") return answer(false)
  if (!body.transactionId)
    return reply(400, walletError("INVALID_REQUEST", "transactionId is required"))
  if (seen[body.transactionId]) return answer(true)

  const amount = body.amount ?? 0
  if (op === "bet") {
    if (amount > balance)
      return reply(402, walletError("INSUFFICIENT_FUNDS", "Not enough play money"))
    balance -= amount
  } else if (op === "win") {
    balance += amount
  } else if (op === "rollback") {
    const original = seen[body.originalTransactionId ?? ""]
    if (original?.op === "bet") balance += original.amount
  } else {
    return reply(404, walletError("INVALID_REQUEST", "Unknown wallet call"))
  }
  seen[body.transactionId] = { amount, op }
  store.sessions.set(session.id, { ...session, demoBalance: balance, demoSeen: seen })
  return answer(false)
}

// The providers this core is connected to.
const PROVIDERS = [
  { id: "demo-studio", name: "Demo Studio", party: "provider" as const },
]

// The casinos this core serves. A launch from anyone else is refused.
const OPERATORS = ["test-casino", "brass-cog"]

/** Ask every provider for its games and keep the answer; an unreachable
 *  provider keeps the games it published last time. */
async function syncCatalogue(): Promise<CatalogueGame[]> {
  for (const provider of PROVIDERS) {
    const games = await getJson<GameSummary[]>(provider.party, "/games")
    for (const game of games ?? [])
      store.games.set(game.id, {
        ...game,
        providerId: provider.id,
        providerName: provider.name,
      })
  }
  return store.games.values()
}

function trackRound(
  op: string,
  session: CoreSession,
  body: WalletBody,
  duplicate: boolean
) {
  if (!body.roundId || duplicate) return
  const now = new Date().toISOString()
  const round: CoreRound = store.rounds.get(body.roundId) ?? {
    id: body.roundId,
    sessionId: session.id,
    operatorId: session.operatorId,
    playerId: session.playerId,
    gameId: session.gameId,
    currency: session.currency,
    bet: 0,
    win: 0,
    status: "open",
    startedAt: now,
    finishedAt: null,
  }
  if (op === "bet") round.bet += body.amount ?? 0
  if (op === "win") {
    round.win += body.amount ?? 0
    if (body.roundFinished) round.status = "finished"
  }
  if (op === "rollback") round.status = "rolled_back"
  if (round.status !== "open") round.finishedAt = now
  store.rounds.set(round.id, round)
}

export function createCore() {
  const app = new Hono()

  // ---- launch: operator -> core, then provider -> core ----------------

  app.post("/launch", async (c) => {
    // The body says which casino is asking; its own secret must have signed it.
    const body = await readSigned<LaunchRequest>(c.req.raw, (request) =>
      OPERATORS.includes(request.operatorId)
        ? operatorSecret(request.operatorId)
        : null
    )
    if (!body) return badSignature()
    if (!body.operatorId || !body.playerId || !body.gameId || !body.currency)
      return reply(400, walletError("INVALID_REQUEST", "operatorId, playerId, gameId and currency are required"))
    const game =
      store.games.get(body.gameId) ??
      (await syncCatalogue()).find((entry) => entry.id === body.gameId)
    if (!game)
      return reply(404, walletError("GAME_NOT_FOUND", "No provider offers this game"))
    const token = randomUUID()
    const demo = body.mode === "demo"
    store.tokens.set(token, {
      ...body,
      mode: demo ? "demo" : "real",
      currency: demo ? DEMO_CURRENCY : body.currency,
      used: false,
    })
    const response: LaunchResponse = {
      token,
      launchUrl: `${game.launchUrl}?token=${token}`,
    }
    return reply(200, response)
  })

  app.post("/session/exchange", async (c) => {
    const body = await readSigned<ExchangeRequest>(c.req.raw, SECRETS.providerCore)
    if (!body) return badSignature()
    const launch = store.tokens.get(body.token)
    if (!launch || launch.used)
      return reply(401, walletError("INVALID_TOKEN", "Token is unknown or already used"))

    // Real money: the casino says what the player has. Demo: the core hands
    // out play money and the casino is not asked.
    const demo = launch.mode === "demo"
    let opening = DEMO_BALANCE
    if (!demo) {
      const balance = await call<WalletResponse>(
        "core",
        "operator",
        `/${launch.operatorId}/wallet/balance`,
        { playerId: launch.playerId },
        operatorSecret(launch.operatorId)
      )
      if (!isOk(balance)) return reply(balance.status || 502, balance.body)
      opening = balance.body.balance
    }

    launch.used = true
    store.tokens.set(body.token, launch)
    const { used: _used, ...details } = launch
    const session: CoreSession = {
      ...details,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      ...(demo ? { demoBalance: DEMO_BALANCE, demoSeen: {} } : {}),
    }
    store.sessions.set(session.id, session)
    const response: ExchangeResponse = {
      sessionId: session.id,
      playerId: session.playerId,
      gameId: session.gameId,
      currency: session.currency,
      balance: opening,
      demo,
    }
    return reply(200, response)
  })

  // ---- wallet protocol v1: provider -> core -> operator ---------------

  app.post("/wallet/:op", async (c) => {
    const op = c.req.param("op")
    const body = await readSigned<WalletBody>(c.req.raw, SECRETS.providerCore)
    if (!body) return badSignature()
    const session = store.sessions.get(body.sessionId ?? "")
    if (!session)
      return reply(404, walletError("SESSION_NOT_FOUND", "Unknown session"))

    if (session.mode === "demo") return demoWallet(op, session, body)

    const { sessionId: _sessionId, ...rest } = body
    const res = await call<WalletResponse>(
      "core",
      "operator",
      `/${session.operatorId}/wallet/${op}`,
      { ...rest, playerId: session.playerId },
      operatorSecret(session.operatorId)
    )
    if (isOk(res)) trackRound(op, session, body, res.body.duplicate)
    return reply(res.status === 0 ? 502 : res.status, res.body)
  })

  // ---- catalogue: what operators can offer ------------------------------

  app.get("/games", async () => reply(200, await syncCatalogue()))

  // ---- admin panel ------------------------------------------------------

  app.get("/rounds", () =>
    reply(200, store.rounds.values().reverse().slice(0, 200))
  )

  app.get("/operators", () => reply(200, OPERATORS))

  app.get("/sessions", () =>
    reply(200, store.sessions.values().reverse().slice(0, 200))
  )

  return app
}
