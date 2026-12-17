import type { Hono } from "hono"

import { reply } from "../internal"
import { MAX_MULTIPLIER } from "./crash-math"
import { providerStore, type Cheat } from "./store"
import { fail } from "./wallet"

// Debug cheats: a game client may ask for the outcome of its next round, so
// that every animation and every ending can be seen without waiting for
// luck. They change what the player is paid, so they exist only where it is
// safe: on by default in development and tests, off in production. The
// variable PORTAL_CHEATS=on / off overrides that.

export function cheatsEnabled() {
  const flag = process.env.PORTAL_CHEATS
  if (flag) return flag === "on"
  return process.env.NODE_ENV !== "production"
}

const { sessions, cheats, minesRounds } = providerStore

/** The wish waiting for this session, removed as it is read. */
export function takeCheat(sessionId: string): Cheat | undefined {
  if (!cheatsEnabled()) return undefined
  const cheat = cheats.get(sessionId)
  if (cheat) cheats.delete(sessionId)
  return cheat
}

const off = () => fail(404, "CHEATS_OFF", "Debug cheats are switched off on this server")

export function registerCheats(app: Hono) {
  app.get("/cheat", () => reply(200, { enabled: cheatsEnabled() }))

  // Wish for the next round of this session.
  app.post("/cheat", async (c) => {
    if (!cheatsEnabled()) return off()
    const body = (await c.req.json().catch(() => ({}))) as { sessionId?: unknown } & Cheat
    if (typeof body.sessionId !== "string" || !sessions.get(body.sessionId))
      return fail(404, "SESSION_NOT_FOUND", "Unknown session")
    const cheat: Cheat = {}
    if (body.slot === "win" || body.slot === "big" || body.slot === "lose")
      cheat.slot = body.slot
    if (typeof body.crashAt === "number")
      cheat.crashAt = Math.min(MAX_MULTIPLIER, Math.max(1, Math.floor(body.crashAt * 100) / 100))
    if (typeof body.startAt === "number" && body.startAt > 1)
      cheat.startAt = Math.min(body.startAt, (cheat.crashAt ?? MAX_MULTIPLIER) * 0.98)
    if (!Object.keys(cheat).length)
      return fail(400, "INVALID_REQUEST", "Give slot (win, big, lose), crashAt or startAt")
    cheats.set(body.sessionId, cheat)
    return reply(200, { cheat })
  })

  // Mines: where the mines of a running round are.
  app.get("/cheat/mines/:sessionId/:roundId", (c) => {
    if (!cheatsEnabled()) return off()
    const round = minesRounds.get(c.req.param("roundId"))
    if (!round || round.sessionId !== c.req.param("sessionId"))
      return fail(404, "INVALID_REQUEST", "Unknown round")
    return reply(200, { mineCells: round.mineCells })
  })
}
