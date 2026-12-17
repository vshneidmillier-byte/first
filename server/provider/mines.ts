import { randomUUID } from "node:crypto"
import type { Hono } from "hono"

import type { MinesRoundResponse } from "@/lib/contracts/provider"
import { reply } from "../internal"
import type { Rng } from "./math"
import {
  MINES_BETS,
  MINES_CELLS,
  MINES_OPTIONS,
  minesMultiplier,
  placeMines,
} from "./mines-math"
import { providerStore, type MinesRound, type Session } from "./store"
import { fail, payWin, takeBet } from "./wallet"

const { sessions, minesRounds } = providerStore

function view(round: MinesRound): MinesRoundResponse {
  const running = round.status === "running"
  const safeLeft = MINES_CELLS - round.mines - round.revealed.length
  return {
    roundId: round.id,
    status: round.status,
    bet: round.bet,
    mines: round.mines,
    revealed: round.revealed,
    multiplier: minesMultiplier(round.mines, round.revealed.length),
    nextMultiplier:
      running && safeLeft > 0
        ? minesMultiplier(round.mines, round.revealed.length + 1)
        : null,
    mineCells: running ? null : round.mineCells,
    hit: round.hit,
    totalWin: round.totalWin,
    balance: round.balance,
  }
}

/** Close the round and pay (also 0). Saved before the wallet is called, so
 *  a second request arriving meanwhile sees a finished round. */
async function finish(round: MinesRound, session: Session, busted: boolean) {
  round.status = busted ? "busted" : "cashed_out"
  round.totalWin = busted
    ? 0
    : Math.floor(round.bet * minesMultiplier(round.mines, round.revealed.length))
  minesRounds.set(round.id, round)
  const paid = await payWin(session, round.id, round.totalWin, round.winTransactionId)
  if (!paid.ok) return paid.response
  round.balance = paid.balance
  minesRounds.set(round.id, round)
  return reply(200, view(round))
}

export function registerMines(app: Hono, rng: Rng) {
  function find(sessionId: unknown, roundId?: unknown) {
    const session = typeof sessionId === "string" ? sessions.get(sessionId) : undefined
    if (!session) return fail(404, "SESSION_NOT_FOUND", "Unknown session")
    if (session.gameId !== "mines")
      return fail(400, "INVALID_REQUEST", "This session is for another game")
    if (roundId === undefined) return { session }
    const round = typeof roundId === "string" ? minesRounds.get(roundId) : undefined
    if (!round || round.sessionId !== session.id)
      return fail(404, "INVALID_REQUEST", "Unknown round")
    return { session, round }
  }

  app.post("/mines/start", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      sessionId?: unknown
      bet?: unknown
      mines?: unknown
    }
    const found = find(body.sessionId)
    if (found instanceof Response) return found
    const { bet, mines } = body
    if (typeof bet !== "number" || !MINES_BETS.includes(bet))
      return fail(400, "INVALID_BET", `bet must be one of ${MINES_BETS}`)
    if (typeof mines !== "number" || !MINES_OPTIONS.includes(mines))
      return fail(400, "INVALID_REQUEST", `mines must be one of ${MINES_OPTIONS}`)

    const roundId = randomUUID()
    const taken = await takeBet(found.session, roundId, bet)
    if (!taken.ok) return taken.response

    const round: MinesRound = {
      id: roundId,
      sessionId: found.session.id,
      bet,
      mines,
      mineCells: placeMines(mines, rng),
      revealed: [],
      hit: null,
      status: "running",
      totalWin: 0,
      winTransactionId: randomUUID(),
      balance: taken.balance,
    }
    minesRounds.set(round.id, round)
    return reply(200, view(round))
  })

  app.post("/mines/reveal", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      sessionId?: unknown
      roundId?: unknown
      cell?: unknown
    }
    const found = find(body.sessionId, body.roundId ?? "")
    if (found instanceof Response) return found
    const round = found.round!
    const cell = body.cell
    if (typeof cell !== "number" || !Number.isInteger(cell) || cell < 0 || cell >= MINES_CELLS)
      return fail(400, "INVALID_REQUEST", `cell must be 0 to ${MINES_CELLS - 1}`)
    // A finished round, or a cell opened twice, just gets the current state.
    if (round.status !== "running" || round.revealed.includes(cell))
      return reply(200, view(round))

    if (round.mineCells.includes(cell)) {
      round.hit = cell
      return finish(round, found.session, true)
    }
    round.revealed.push(cell)
    // Every safe cell is open: nothing left to risk, so it pays out.
    if (round.revealed.length === MINES_CELLS - round.mines)
      return finish(round, found.session, false)
    minesRounds.set(round.id, round)
    return reply(200, view(round))
  })

  app.post("/mines/cashout", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      sessionId?: unknown
      roundId?: unknown
    }
    const found = find(body.sessionId, body.roundId ?? "")
    if (found instanceof Response) return found
    const round = found.round!
    if (round.status !== "running") return reply(200, view(round))
    if (round.revealed.length === 0)
      return fail(400, "INVALID_REQUEST", "Open at least one cell before cashing out")
    return finish(round, found.session, false)
  })

  app.get("/mines/round/:sessionId/:roundId", (c) => {
    const found = find(c.req.param("sessionId"), c.req.param("roundId"))
    if (found instanceof Response) return found
    return reply(200, view(found.round!))
  })
}
