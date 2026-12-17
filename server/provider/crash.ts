import { randomUUID } from "node:crypto"
import type { Hono } from "hono"

import type { CrashRoundResponse } from "@/lib/contracts/provider"
import { reply } from "../internal"
import { takeCheat } from "./cheats"
import {
  CRASH_BETS,
  GROWTH_PER_SECOND,
  crashPointFor,
  multiplierAt,
} from "./crash-math"
import type { Rng } from "./math"
import { providerStore, type CrashRound, type Session } from "./store"
import { fail, payWin, takeBet } from "./wallet"

const { sessions, crashRounds } = providerStore

/** Games that play by the crash rules: same maths, different pictures. */
export const CRASH_GAMES = ["crash", "duck"]

function view(round: CrashRound, now: number): CrashRoundResponse {
  const running = round.status === "running"
  const elapsedMs = now - round.startedAt
  return {
    roundId: round.id,
    status: round.status,
    bet: round.bet,
    elapsedMs,
    multiplier: running ? multiplierAt(elapsedMs) : (round.multiplier ?? 1),
    crashPoint: running ? null : round.crashPoint,
    totalWin: round.totalWin,
    balance: round.balance,
  }
}

/** End the round if it has crashed, or if the player cashes out in time. */
async function settle(
  roundId: string,
  session: Session,
  now: number,
  cashout: boolean
): Promise<CrashRound | Response> {
  const round = crashRounds.get(roundId)!
  if (round.status !== "running") return round

  const multiplier = multiplierAt(now - round.startedAt)
  const crashed = multiplier >= round.crashPoint
  if (!crashed && !cashout) return round

  // Decided and saved before the wallet is called, so a second request
  // arriving meanwhile sees a finished round.
  round.status = crashed ? "crashed" : "cashed_out"
  round.multiplier = crashed ? round.crashPoint : multiplier
  round.totalWin = crashed ? 0 : Math.floor(round.bet * multiplier)
  crashRounds.set(round.id, round)

  const paid = await payWin(session, round.id, round.totalWin, round.winTransactionId)
  if (!paid.ok) return paid.response
  round.balance = paid.balance
  crashRounds.set(round.id, round)
  return round
}

export function registerCrash(app: Hono, rng: Rng, now: () => number) {
  function find(sessionId: unknown, roundId?: unknown) {
    const session = typeof sessionId === "string" ? sessions.get(sessionId) : undefined
    if (!session) return fail(404, "SESSION_NOT_FOUND", "Unknown session")
    if (!CRASH_GAMES.includes(session.gameId))
      return fail(400, "INVALID_REQUEST", "This session is for another game")
    if (roundId === undefined) return { session }
    const round = typeof roundId === "string" ? crashRounds.get(roundId) : undefined
    if (!round || round.sessionId !== session.id)
      return fail(404, "INVALID_REQUEST", "Unknown round")
    return { session, round }
  }

  app.post("/crash/start", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { sessionId?: unknown; bet?: unknown }
    const found = find(body.sessionId)
    if (found instanceof Response) return found
    const bet = body.bet
    if (typeof bet !== "number" || !CRASH_BETS.includes(bet))
      return fail(400, "INVALID_BET", `bet must be one of ${CRASH_BETS}`)

    const roundId = randomUUID()
    const taken = await takeBet(found.session, roundId, bet)
    if (!taken.ok) return taken.response

    // A debug cheat may fix where this round crashes, and let it begin
    // part of the way up so a high crash does not take a minute to reach.
    const cheat = takeCheat(found.session.id)
    const headStart = cheat?.startAt
      ? (Math.log(cheat.startAt) / GROWTH_PER_SECOND) * 1000
      : 0
    const round: CrashRound = {
      id: roundId,
      sessionId: found.session.id,
      bet,
      crashPoint: cheat?.crashAt ?? crashPointFor(rng(1_000_000) / 1_000_000),
      startedAt: now() - headStart,
      status: "running",
      multiplier: null,
      totalWin: 0,
      winTransactionId: randomUUID(),
      balance: taken.balance,
    }
    crashRounds.set(round.id, round)
    return reply(200, view(round, now()))
  })

  app.post("/crash/cashout", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { sessionId?: unknown; roundId?: unknown }
    const found = find(body.sessionId, body.roundId ?? "")
    if (found instanceof Response) return found
    const result = await settle(found.round!.id, found.session, now(), true)
    return result instanceof Response ? result : reply(200, view(result, now()))
  })

  // The game polls this; it is also what notices a crash and closes the round.
  app.get("/crash/round/:sessionId/:roundId", async (c) => {
    const found = find(c.req.param("sessionId"), c.req.param("roundId"))
    if (found instanceof Response) return found
    const result = await settle(found.round!.id, found.session, now(), false)
    return result instanceof Response ? result : reply(200, view(result, now()))
  })
}
