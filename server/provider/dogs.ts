import { randomUUID } from "node:crypto"
import type { Hono } from "hono"

import type { DogsRoundResponse } from "@/lib/contracts/provider"
import { reply } from "../internal"
import { takeCheat } from "./cheats"
import { DOG_BETS, ringBell, ringUntil, type Rng } from "./dogs-math"
import { providerStore } from "./store"
import { fail, payWin, takeBet } from "./wallet"

// Dog Houses: one request is one round, like the fruit slot.
// POST /dogs/ring {sessionId, bet} → the yard, the wins and the balance.

export function registerDogs(app: Hono, rng: Rng) {
  const { sessions } = providerStore

  app.post("/dogs/ring", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      sessionId?: unknown
      bet?: unknown
    } | null
    if (!body || typeof body.sessionId !== "string")
      return fail(400, "INVALID_REQUEST", "sessionId is required")
    const bet = body.bet
    if (typeof bet !== "number" || !DOG_BETS.includes(bet))
      return fail(400, "INVALID_BET", `bet must be one of ${DOG_BETS}`)
    const session = sessions.get(body.sessionId)
    if (!session) return fail(404, "SESSION_NOT_FOUND", "Unknown session")
    if (session.gameId !== "dogs")
      return fail(400, "INVALID_REQUEST", "This session is for another game")

    const roundId = randomUUID()
    const taken = await takeBet(session, roundId, bet)
    if (!taken.ok) return taken.response

    const wish = takeCheat(session.id)?.slot
    const result = wish ? ringUntil(bet, wish) : ringBell(bet, rng)

    const paid = await payWin(session, roundId, result.totalWin)
    if (!paid.ok) return paid.response

    const round: DogsRoundResponse = {
      roundId,
      bet,
      yard: result.yard,
      wins: result.wins,
      totalWin: result.totalWin,
      balance: paid.balance,
    }
    session.rounds += 1
    sessions.set(session.id, session)
    return reply(200, round)
  })
}
