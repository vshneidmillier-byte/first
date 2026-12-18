import { randomInt, randomUUID } from "node:crypto"
import { Hono } from "hono"

import type { SessionResponse, SpinResponse } from "@/lib/contracts/provider"
import type { ExchangeResponse, WalletResponse } from "@/lib/contracts/wallet"
import { isOk, reply } from "../internal"
import { registerCheats, takeCheat } from "./cheats"
import { registerCrash } from "./crash"
import { registerDogs } from "./dogs"
import { registerMirrors } from "./mirrors"
import { registerRain } from "./rain"
import { registerMines } from "./mines"
import { getGame, listGames } from "./games"
import { BETS, spin, spinUntil, type Rng } from "./math"
import { providerStore, type Session } from "./store"
import { core, fail, payWin, takeBet } from "./wallet"

const cryptoRng: Rng = (max) => randomInt(max)

export type ProviderOptions = { rng?: Rng; now?: () => number }

export function createProvider(options: ProviderOptions = {}) {
  const rng = options.rng ?? cryptoRng
  const now = options.now ?? Date.now
  const app = new Hono()
  const { sessions } = providerStore

  // The provider's catalogue: the core reads this list.
  app.get("/games", () => reply(200, listGames()))

  app.get("/games/:id", (c) => {
    const game = getGame(c.req.param("id"))
    return game
      ? reply(200, game)
      : fail(404, "GAME_NOT_FOUND", "This provider has no such game")
  })

  // The game hands over the one-time launch token; the core turns it into a session.
  app.post("/session", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { token?: unknown } | null
    if (!body || typeof body.token !== "string")
      return fail(400, "INVALID_REQUEST", "token is required")

    const res = await core<ExchangeResponse>("/session/exchange", { token: body.token })
    if (!isOk(res)) {
      return res.status === 401
        ? fail(401, "INVALID_TOKEN", "Launch token is unknown or already used")
        : fail(502, "WALLET_UNAVAILABLE", "Could not open a session")
    }
    if (!getGame(res.body.gameId))
      return fail(404, "GAME_NOT_FOUND", "This provider has no such game")
    const session: Session = {
      id: randomUUID(),
      coreSessionId: res.body.sessionId,
      gameId: res.body.gameId,
      currency: res.body.currency,
      rounds: 0,
      demo: res.body.demo,
    }
    sessions.set(session.id, session)
    const response: SessionResponse = {
      sessionId: session.id,
      gameId: session.gameId,
      balance: res.body.balance,
      currency: session.currency,
      demo: Boolean(session.demo),
    }
    return reply(201, response)
  })

  app.get("/session/:id", async (c) => {
    const session = sessions.get(c.req.param("id"))
    if (!session) return fail(404, "SESSION_NOT_FOUND", "Unknown session")
    const res = await core<WalletResponse>("/wallet/balance", {
      sessionId: session.coreSessionId,
    })
    if (!isOk(res)) return fail(502, "WALLET_UNAVAILABLE", "Could not read the balance")
    const response: SessionResponse = {
      sessionId: session.id,
      gameId: session.gameId,
      balance: res.body.balance,
      currency: session.currency,
      demo: Boolean(session.demo),
    }
    return reply(200, response)
  })

  // ---- Fruit Slot -------------------------------------------------------

  app.post("/spin", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      sessionId?: unknown
      bet?: unknown
    } | null
    if (!body || typeof body.sessionId !== "string")
      return fail(400, "INVALID_REQUEST", "sessionId is required")
    const bet = body.bet
    if (typeof bet !== "number" || !BETS.includes(bet))
      return fail(400, "INVALID_BET", `bet must be one of ${BETS}`)
    const session = sessions.get(body.sessionId)
    if (!session) return fail(404, "SESSION_NOT_FOUND", "Unknown session")
    if (session.gameId !== "fruit-slot")
      return fail(400, "INVALID_REQUEST", "This session is for another game")

    // 1. Take the bet. Nothing is drawn before the money is taken.
    const roundId = randomUUID()
    const taken = await takeBet(session, roundId, bet)
    if (!taken.ok) return taken.response

    // 2. Draw the result.
    const wish = takeCheat(session.id)?.slot
    const result = wish ? spinUntil(bet, wish) : spin(bet, rng)

    // 3. Pay the win (also 0) and close the round.
    const paid = await payWin(session, roundId, result.totalWin)
    if (!paid.ok) return paid.response

    const round: SpinResponse = {
      roundId,
      bet,
      grid: result.grid,
      wins: result.wins,
      totalWin: result.totalWin,
      balance: paid.balance,
    }
    session.rounds += 1
    sessions.set(session.id, session)
    return reply(200, round)
  })

  // ---- Crash ------------------------------------------------------------

  registerCrash(app, rng, now)

  // ---- Gem Mines --------------------------------------------------------

  registerMines(app, rng)

  // ---- Dog Houses -------------------------------------------------------

  registerDogs(app, rng)
  registerMirrors(app, rng)
  registerRain(app, rng)

  // ---- debug cheats (off in production) ----------------------------------

  registerCheats(app)

  return app
}
