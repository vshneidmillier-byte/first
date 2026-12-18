import { randomUUID } from "node:crypto"
import type { Hono } from "hono"

import type { MirrorsRoundResponse } from "@/lib/contracts/provider"
import { reply } from "../internal"
import { takeCheat } from "./cheats"
import { MIRROR_BETS, shine, shineUntil, type Rng } from "./mirrors-math"
import { providerStore } from "./store"
import { fail, payWin, takeBet } from "./wallet"

// Mirror Lights: one request is one round, like the fruit slot.
// POST /mirrors/spin {sessionId, bet} → the light's path, the lit crystals, the balance.

export function registerMirrors(app: Hono, rng: Rng) {
  const { sessions } = providerStore

  app.post("/mirrors/spin", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      sessionId?: unknown
      bet?: unknown
    } | null
    if (!body || typeof body.sessionId !== "string")
      return fail(400, "INVALID_REQUEST", "sessionId is required")
    const bet = body.bet
    if (typeof bet !== "number" || !MIRROR_BETS.includes(bet))
      return fail(400, "INVALID_BET", `bet must be one of ${MIRROR_BETS}`)
    const session = sessions.get(body.sessionId)
    if (!session) return fail(404, "SESSION_NOT_FOUND", "Unknown session")
    if (session.gameId !== "mirrors")
      return fail(400, "INVALID_REQUEST", "This session is for another game")

    const roundId = randomUUID()
    const taken = await takeBet(session, roundId, bet)
    if (!taken.ok) return taken.response

    const wish = takeCheat(session.id)?.slot
    const result = wish ? shineUntil(bet, wish) : shine(bet, rng)

    const paid = await payWin(session, roundId, result.totalWin)
    if (!paid.ok) return paid.response

    const round: MirrorsRoundResponse = {
      roundId,
      bet,
      path: result.path,
      lit: result.lit,
      totalWin: result.totalWin,
      balance: paid.balance,
    }
    session.rounds += 1
    sessions.set(session.id, session)
    return reply(200, round)
  })
}
