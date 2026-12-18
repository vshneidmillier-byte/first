import { randomUUID } from "node:crypto"
import type { Hono } from "hono"

import type { RainRoundResponse } from "@/lib/contracts/provider"
import { reply } from "../internal"
import { takeCheat } from "./cheats"
import { RAIN_BETS, rain, rainUntil, type Rng } from "./rain-math"
import { providerStore } from "./store"
import { fail, payWin, takeBet } from "./wallet"

// Rain Ridge: one request is one round, like the fruit slot.
// POST /rain/spin {sessionId, bet} → the relief, the water, the drops and the balance.

export function registerRain(app: Hono, rng: Rng) {
  const { sessions } = providerStore

  app.post("/rain/spin", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      sessionId?: unknown
      bet?: unknown
    } | null
    if (!body || typeof body.sessionId !== "string")
      return fail(400, "INVALID_REQUEST", "sessionId is required")
    const bet = body.bet
    if (typeof bet !== "number" || !RAIN_BETS.includes(bet))
      return fail(400, "INVALID_BET", `bet must be one of ${RAIN_BETS}`)
    const session = sessions.get(body.sessionId)
    if (!session) return fail(404, "SESSION_NOT_FOUND", "Unknown session")
    if (session.gameId !== "rain")
      return fail(400, "INVALID_REQUEST", "This session is for another game")

    const roundId = randomUUID()
    const taken = await takeBet(session, roundId, bet)
    if (!taken.ok) return taken.response

    const wish = takeCheat(session.id)?.slot
    const result = wish ? rainUntil(bet, wish) : rain(bet, rng)

    const paid = await payWin(session, roundId, result.totalWin)
    if (!paid.ok) return paid.response

    const round: RainRoundResponse = { roundId, bet, ...result, balance: paid.balance }
    session.rounds += 1
    sessions.set(session.id, session)
    return reply(200, round)
  })
}
