import { afterEach, beforeEach, describe, expect, it } from "vitest"

import type {
  CatalogueGame,
  CoreRound,
  FlowEvent,
  OperatorTransaction,
} from "@/lib/contracts/wallet"
import { createApp } from "./app"
import { coreStore, resetCore } from "./core/store"
import { clearEvents, eventsAfter, operatorSecret, setTransport, sign } from "./internal"
import { key, operatorStore, resetOperator } from "./operator/store"
import { crashPointFor, multiplierAt } from "./provider/crash-math"
import { dogsRtp, evaluateYard } from "./provider/dogs-math"
import { minesMultiplier, placeMines } from "./provider/mines-math"
import { MAX_HITS, PAYS as MIRROR_PAYS, litBy, mirrorsRtp, shine } from "./provider/mirrors-math"
import { STRIP } from "./provider/math"
import { PAYS as RAIN_PAYS, dropOdds, evaluateRain, rainRtp, waterOn } from "./provider/rain-math"
import { resetProvider } from "./provider/store"

const START = 100_000
const CASINO = "test-casino"
const OTHER = "brass-cog"
const OTHER_START = 250_000
const LOSING = [0, 0, 1]
const SEVENS = Array(3).fill(STRIP.indexOf("seven"))

type App = ReturnType<typeof createApp>

/** A clock the test moves by hand. */
const clock = { ms: 1_000_000 }

function start(stops?: number[]) {
  let i = 0
  const app = createApp({
    rng: stops ? () => stops[i++ % stops.length] : undefined,
    now: () => clock.ms,
  })
  // The modules call each other in-process instead of over the network.
  setTransport((url, init) => Promise.resolve(app.request(url, init)))
  return app
}

const post = (app: App, path: string, body?: unknown, headers = {}) =>
  app.request(`/api${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body ?? {}),
  })

const get = async <T>(app: App, path: string) =>
  (await (await app.request(`/api${path}`)).json()) as T

/** A signed wallet call straight to a casino, as the core would send it. */
const operatorWallet = (
  app: App,
  op: string,
  body: unknown,
  secret = operatorSecret(CASINO),
  casino = CASINO
) =>
  post(app, `/operator/${casino}/wallet/${op}`, body, {
    "x-signature": sign(secret, JSON.stringify(body)),
  })

async function launch(app: App, gameId = "fruit-slot", casino = CASINO) {
  const res = await post(app, `/operator/${casino}/launch`, { playerId: "player-1", gameId })
  expect(res.status).toBe(200)
  const { token, launchUrl } = await res.json()
  expect(launchUrl).toMatch(new RegExp(`^/play(/crash|/duck|/mines|/dogs|/mirrors|/rain)?\\?token=${token}$`))
  return token as string
}

async function openSession(app: App, gameId = "fruit-slot", casino = CASINO) {
  const res = await post(app, "/provider/session", { token: await launch(app, gameId, casino) })
  expect(res.status).toBe(201)
  return (await res.json()) as { sessionId: string; balance: number }
}

const balance = (casino = CASINO) =>
  operatorStore.players.get(key(casino, "player-1"))!.balance

beforeEach(() => {
  resetOperator()
  resetCore()
  resetProvider()
  clearEvents()
})

describe("a round through provider, core and operator", () => {
  it("opens a session with the operator's balance", async () => {
    const session = await openSession(start())
    expect(session.balance).toBe(START)
  })

  it("debits a losing spin at the operator", async () => {
    const app = start(LOSING)
    const { sessionId } = await openSession(app)
    const res = await post(app, "/provider/spin", { sessionId, bet: 100 })
    expect(res.status).toBe(200)
    const round = await res.json()
    expect(round.totalWin).toBe(0)
    expect(round.balance).toBe(START - 100)
    expect(balance()).toBe(START - 100)

    const txs = await get<OperatorTransaction[]>(app, `/operator/${CASINO}/players/player-1/transactions`)
    expect(txs.map((t) => t.type).sort()).toEqual(["bet", "win"])

    const [coreRound] = await get<CoreRound[]>(app, "/core/rounds")
    expect(coreRound).toMatchObject({ id: round.roundId, bet: 100, win: 0, status: "finished" })
  })

  it("credits a winning spin at the operator", async () => {
    const app = start(SEVENS)
    const { sessionId } = await openSession(app)
    const round = await (await post(app, "/provider/spin", { sessionId, bet: 50 })).json()
    expect(round.totalWin).toBeGreaterThanOrEqual(2650)
    expect(balance()).toBe(START - 50 + round.totalWin)
    expect(round.balance).toBe(balance())
  })

  it("logs every hop of the round", async () => {
    const app = start(LOSING)
    const { sessionId } = await openSession(app)
    await post(app, "/provider/spin", { sessionId, bet: 100 })
    const hops = (await get<FlowEvent[]>(app, "/flow/events")).map(
      (e) => `${e.from}>${e.to}${e.path}`
    )
    for (const hop of [
      "browser>operator/test-casino/launch",
      "operator>core/launch",
      "provider>core/session/exchange",
      "browser>provider/spin",
      "provider>core/wallet/bet",
      "core>operator/test-casino/wallet/bet",
      "core>operator/test-casino/wallet/win",
    ])
      expect(hops).toContain(hop)
  })

  it("offers the provider's games in the operator lobby, through the core", async () => {
    const app = start()
    const lobby = await get<CatalogueGame[]>(app, `/operator/${CASINO}/games`)
    expect(lobby.map((game) => game.id)).toEqual(["fruit-slot", "dogs", "mirrors", "rain", "crash", "duck", "mines"])
    expect(lobby[0]).toMatchObject({ providerId: "demo-studio", launchUrl: "/play", thumbnailUrl: "/thumbnails/fruit-slot.svg" })
    expect(lobby[1]).toMatchObject({ type: "slot", launchUrl: "/play/dogs" })
    expect(lobby[2]).toMatchObject({ type: "slot", launchUrl: "/play/mirrors" })
    expect(lobby[3]).toMatchObject({ type: "slot", launchUrl: "/play/rain" })
    expect(lobby[4]).toMatchObject({ type: "crash", launchUrl: "/play/crash" })
    expect(await get(app, "/core/games")).toEqual(lobby)
  })

  it("does not launch a game no provider offers", async () => {
    const res = await post(start(), `/operator/${CASINO}/launch`, { playerId: "player-1", gameId: "nope" })
    expect(res.status).toBe(404)
    expect((await res.json()).error.code).toBe("GAME_NOT_FOUND")
  })

  it("tells the game which game its session is for", async () => {
    const app = start()
    const res = await post(app, "/provider/session", { token: await launch(app) })
    const session = await res.json()
    expect(session.gameId).toBe("fruit-slot")
    const config = await get<{ id: string; pays: object }>(app, `/provider/games/${session.gameId}`)
    expect(config.id).toBe("fruit-slot")
    expect(config.pays).toHaveProperty("seven")
  })

  it("accepts a launch token only once", async () => {
    const app = start()
    const token = await launch(app)
    expect((await post(app, "/provider/session", { token })).status).toBe(201)
    const again = await post(app, "/provider/session", { token })
    expect(again.status).toBe(401)
    expect((await again.json()).error.code).toBe("INVALID_TOKEN")
  })

  it("refuses a spin the player cannot pay", async () => {
    const app = start()
    const { sessionId } = await openSession(app)
    operatorStore.players.set(key(CASINO, "player-1"), {
      ...operatorStore.players.get(key(CASINO, "player-1"))!,
      balance: 40,
    })
    const res = await post(app, "/provider/spin", { sessionId, bet: 50 })
    expect(res.status).toBe(402)
    expect((await res.json()).error.code).toBe("INSUFFICIENT_FUNDS")
    expect(balance()).toBe(40)
    expect(await get(app, "/core/rounds")).toEqual([])
  })

  it("rolls the bet back when the operator is down", async () => {
    const app = start()
    const { sessionId } = await openSession(app)
    await post(app, `/operator/${CASINO}/fault`, { fault: "down" })
    const res = await post(app, "/provider/spin", { sessionId, bet: 100 })
    expect(res.status).toBe(502)
    expect((await res.json()).error.code).toBe("WALLET_UNAVAILABLE")
    const hops = (await get<FlowEvent[]>(app, "/flow/events")).map((e) => `${e.to}${e.path}:${e.status}`)
    expect(hops).toContain("operator/test-casino/wallet/bet:503")
    expect(hops).toContain("core/wallet/rollback:503")

    await post(app, `/operator/${CASINO}/fault`, { fault: "none" })
    expect(balance()).toBe(START)
    expect((await post(app, "/provider/spin", { sessionId, bet: 100 })).status).toBe(200)
  })
})

describe("crash game", () => {
  // rng 500000 -> u = 0.5 -> crash point 0.96 / 0.5 = 1.92
  const CRASH_AT_192 = [500_000]

  async function startRound(app: App, bet = 100) {
    const { sessionId } = await openSession(app, "crash")
    const res = await post(app, "/provider/crash/start", { sessionId, bet })
    expect(res.status).toBe(200)
    const round = await res.json()
    return { sessionId, roundId: round.roundId as string, round }
  }

  it("draws crash points with a 96% return", () => {
    expect(crashPointFor(0)).toBe(1) // 0.96 -> crashes at once
    expect(crashPointFor(0.5)).toBe(1.92)
    expect(crashPointFor(0.999999)).toBe(1000) // capped
    // P(crash point >= x) = 0.96 / x
    const n = 200_000
    let reached2 = 0
    for (let i = 0; i < n; i++) if (crashPointFor(i / n) >= 2) reached2++
    expect(reached2 / n).toBeCloseTo(0.48, 3)
  })

  it("runs the duck game on the same rules", async () => {
    const app = start(CRASH_AT_192)
    const { sessionId } = await openSession(app, "duck")
    const started = await (await post(app, "/provider/crash/start", { sessionId, bet: 100 })).json()
    clock.ms += 3000
    const paid = await (
      await post(app, "/provider/crash/cashout", { sessionId, roundId: started.roundId })
    ).json()
    expect(paid).toMatchObject({ status: "cashed_out", multiplier: 1.56, totalWin: 156 })
    const [coreRound] = await get<CoreRound[]>(app, "/core/rounds")
    expect(coreRound).toMatchObject({ gameId: "duck", bet: 100, win: 156 })
  })

  it("grows the multiplier with time", () => {
    expect(multiplierAt(0)).toBe(1)
    expect(multiplierAt(3000)).toBe(1.56)
    expect(multiplierAt(5000)).toBe(2.11)
  })

  it("takes the bet at start and hides the crash point", async () => {
    const app = start(CRASH_AT_192)
    const { round } = await startRound(app)
    expect(round).toMatchObject({ status: "running", multiplier: 1, crashPoint: null })
    expect(balance()).toBe(START - 100)
    const [coreRound] = await get<CoreRound[]>(app, "/core/rounds")
    expect(coreRound).toMatchObject({ gameId: "crash", bet: 100, status: "open" })
  })

  it("pays bet x multiplier on a cash-out before the crash", async () => {
    const app = start(CRASH_AT_192)
    const { sessionId, roundId } = await startRound(app)
    clock.ms += 3000
    const res = await post(app, "/provider/crash/cashout", { sessionId, roundId })
    expect(await res.json()).toMatchObject({
      status: "cashed_out",
      multiplier: 1.56,
      crashPoint: 1.92,
      totalWin: 156,
      balance: START - 100 + 156,
    })
    expect(balance()).toBe(START + 56)
    const [coreRound] = await get<CoreRound[]>(app, "/core/rounds")
    expect(coreRound).toMatchObject({ bet: 100, win: 156, status: "finished" })
  })

  it("pays once when the cash-out is repeated", async () => {
    const app = start(CRASH_AT_192)
    const { sessionId, roundId } = await startRound(app)
    clock.ms += 3000
    await post(app, "/provider/crash/cashout", { sessionId, roundId })
    clock.ms += 500
    const again = await (await post(app, "/provider/crash/cashout", { sessionId, roundId })).json()
    expect(again).toMatchObject({ status: "cashed_out", multiplier: 1.56, totalWin: 156 })
    expect(balance()).toBe(START + 56)
  })

  it("pays nothing on a cash-out after the crash", async () => {
    const app = start(CRASH_AT_192)
    const { sessionId, roundId } = await startRound(app)
    clock.ms += 5000 // 2.11 >= 1.92
    const res = await post(app, "/provider/crash/cashout", { sessionId, roundId })
    expect(await res.json()).toMatchObject({ status: "crashed", multiplier: 1.92, totalWin: 0 })
    expect(balance()).toBe(START - 100)
  })

  it("closes a crashed round when the game polls", async () => {
    const app = start(CRASH_AT_192)
    const { sessionId, roundId } = await startRound(app)
    const path = `/provider/crash/round/${sessionId}/${roundId}`
    clock.ms += 2000
    expect(await get(app, path)).toMatchObject({ status: "running", multiplier: 1.34, crashPoint: null })
    clock.ms += 3000
    expect(await get(app, path)).toMatchObject({ status: "crashed", crashPoint: 1.92 })
    const [coreRound] = await get<CoreRound[]>(app, "/core/rounds")
    expect(coreRound).toMatchObject({ bet: 100, win: 0, status: "finished" })
  })

  it("keeps the two games apart", async () => {
    const app = start(CRASH_AT_192)
    const crash = await openSession(app, "crash")
    const slot = await openSession(app, "fruit-slot")
    expect((await post(app, "/provider/spin", { sessionId: crash.sessionId, bet: 100 })).status).toBe(400)
    expect((await post(app, "/provider/crash/start", { sessionId: slot.sessionId, bet: 100 })).status).toBe(400)
    expect(balance()).toBe(START)
  })
})

describe("operator wallet", () => {
  const bet = {
    playerId: "player-1",
    transactionId: "tx-1",
    roundId: "round-1",
    gameId: "fruit-slot",
    amount: 500,
    currency: "EUR",
  }

  it("takes the same bet only once", async () => {
    const app = start()
    const first = await (await operatorWallet(app, "bet", bet)).json()
    const second = await (await operatorWallet(app, "bet", bet)).json()
    expect(first).toMatchObject({ balance: START - 500, duplicate: false })
    expect(second).toMatchObject({ balance: START - 500, duplicate: true })
    expect(balance()).toBe(START - 500)
  })

  it("rejects a wrong signature", async () => {
    const res = await operatorWallet(start(), "bet", bet, "wrong-secret")
    expect(res.status).toBe(401)
    expect((await res.json()).error.code).toBe("INVALID_SIGNATURE")
    expect(balance()).toBe(START)
  })

  it("returns the money on rollback, once", async () => {
    const app = start()
    await operatorWallet(app, "bet", bet)
    const rollback = { playerId: "player-1", transactionId: "tx-2", originalTransactionId: "tx-1", roundId: "round-1" }
    expect((await operatorWallet(app, "rollback", rollback)).status).toBe(200)
    expect((await operatorWallet(app, "rollback", { ...rollback, transactionId: "tx-3" })).status).toBe(200)
    expect(balance()).toBe(START)
  })

  it("refuses a bet that arrives after its rollback", async () => {
    const app = start()
    const rollback = { playerId: "player-1", transactionId: "tx-2", originalTransactionId: "tx-1", roundId: "round-1" }
    expect((await operatorWallet(app, "rollback", rollback)).status).toBe(200)
    const late = await operatorWallet(app, "bet", bet)
    expect(late.status).toBe(409)
    expect((await late.json()).error.code).toBe("TRANSACTION_ROLLED_BACK")
    expect(balance()).toBe(START)
  })
})

describe("two casinos", () => {
  const bet = {
    playerId: "player-1",
    transactionId: "tx-1",
    roundId: "round-1",
    gameId: "fruit-slot",
    amount: 500,
    currency: "EUR",
  }

  it("lists the casinos", async () => {
    const casinos = await get<{ id: string; theme: string }[]>(start(), "/operator")
    expect(casinos.map((c) => `${c.id}:${c.theme}`)).toEqual([
      "test-casino:plain",
      "brass-cog:steampunk",
    ])
    expect((await start().request("/api/operator/nope/games")).status).toBe(404)
  })

  it("sends each round's money to the casino that launched the game", async () => {
    const app = start(LOSING)
    const here = await openSession(app, "fruit-slot", CASINO)
    const there = await openSession(app, "fruit-slot", OTHER)
    expect(there.balance).toBe(OTHER_START)

    await post(app, "/provider/spin", { sessionId: there.sessionId, bet: 200 })
    expect(balance(OTHER)).toBe(OTHER_START - 200)
    expect(balance(CASINO)).toBe(START)

    await post(app, "/provider/spin", { sessionId: here.sessionId, bet: 50 })
    expect(balance(CASINO)).toBe(START - 50)
    expect(balance(OTHER)).toBe(OTHER_START - 200)

    const rounds = await get<CoreRound[]>(app, "/core/rounds")
    expect(rounds.map((r) => `${r.operatorId}:${r.bet}`)).toEqual([
      "test-casino:50",
      "brass-cog:200",
    ])
    const txs = await get<OperatorTransaction[]>(app, `/operator/${OTHER}/players/player-1/transactions`)
    expect(txs.map((t) => t.amount)).toEqual([0, 200])
  })

  it("keeps the same transaction id apart in two casinos", async () => {
    const app = start()
    const first = await (await operatorWallet(app, "bet", bet)).json()
    const second = await (
      await operatorWallet(app, "bet", bet, operatorSecret(OTHER), OTHER)
    ).json()
    expect(first).toMatchObject({ balance: START - 500, duplicate: false })
    expect(second).toMatchObject({ balance: OTHER_START - 500, duplicate: false })
  })

  it("refuses one casino's secret at the other", async () => {
    const res = await operatorWallet(start(), "bet", bet, operatorSecret(CASINO), OTHER)
    expect(res.status).toBe(401)
    expect(balance(OTHER)).toBe(OTHER_START)
  })

  it("refuses a launch signed by another casino, or by an unknown one", async () => {
    const app = start()
    const asCore = (body: { operatorId: string }, signer: string) =>
      post(app, "/core/launch", body, {
        "x-signature": sign(operatorSecret(signer), JSON.stringify(body)),
      })
    const request = { playerId: "player-1", gameId: "fruit-slot", currency: "EUR" }
    expect((await asCore({ ...request, operatorId: OTHER }, CASINO)).status).toBe(401)
    expect((await asCore({ ...request, operatorId: "nope" }, "nope")).status).toBe(401)
    expect((await asCore({ ...request, operatorId: OTHER }, OTHER)).status).toBe(200)
  })

  it("takes one casino down without touching the other", async () => {
    const app = start(LOSING)
    const here = await openSession(app, "fruit-slot", CASINO)
    const there = await openSession(app, "fruit-slot", OTHER)
    await post(app, `/operator/${OTHER}/fault`, { fault: "down" })
    expect((await post(app, "/provider/spin", { sessionId: there.sessionId, bet: 100 })).status).toBe(502)
    expect((await post(app, "/provider/spin", { sessionId: here.sessionId, bet: 100 })).status).toBe(200)
    expect(balance(OTHER)).toBe(OTHER_START)
  })
})

describe("dog houses", () => {
  // each house rolls 0..99: sleep 0-39, puppy 40-61, hound 62-78, poodle 79-90, golden 91-96, wolf 97-99
  const ring = async (app: App, bet = 100) => {
    const { sessionId } = await openSession(app, "dogs")
    const res = await post(app, "/provider/dogs/ring", { sessionId, bet })
    return { res, body: await res.json() }
  }

  it("returns about 96%, computed exactly", () => {
    expect(dogsRtp()).toBeGreaterThan(0.95)
    expect(dogsRtp()).toBeLessThan(0.97)
  })

  it("pays three or more of a breed anywhere, and breeds add up", () => {
    const yard = ["puppy", "sleep", "hound", "puppy", "hound", "sleep", "puppy", "hound", "wolf"] as const
    const { wins, totalWin } = evaluateYard([...yard], 100)
    expect(wins).toEqual([
      { dog: "puppy", cells: [0, 3, 6], amount: 50 },
      { dog: "hound", cells: [2, 4, 7], amount: 100 },
    ])
    expect(totalWin).toBe(150)
  })

  it("takes the bet and pays a full yard of puppies through the casino", async () => {
    const app = start([40])
    const { res, body } = await ring(app)
    expect(res.status).toBe(200)
    expect(body.yard).toEqual(Array(9).fill("puppy"))
    expect(body.totalWin).toBe(25_000) // 9 puppies: × 250
    expect(balance()).toBe(START - 100 + 25_000)
    expect(body.balance).toBe(balance())
  })

  it("pays nothing when everyone sleeps", async () => {
    const app = start([0])
    const { body } = await ring(app)
    expect(body).toMatchObject({ yard: Array(9).fill("sleep"), wins: [], totalWin: 0 })
    expect(balance()).toBe(START - 100)
  })

  it("refuses an unknown bet and a session of another game", async () => {
    const app = start([0])
    expect((await ring(app, 77)).res.status).toBe(400)
    const { sessionId } = await openSession(app, "fruit-slot")
    const res = await post(app, "/provider/dogs/ring", { sessionId, bet: 100 })
    expect(res.status).toBe(400)
  })

  it("rings a big win on a cheat", async () => {
    const app = start([0])
    const { sessionId } = await openSession(app, "dogs")
    expect((await post(app, "/provider/cheat", { sessionId, slot: "big" })).status).toBe(200)
    const body = await (await post(app, "/provider/dogs/ring", { sessionId, bet: 100 })).json()
    expect(body.totalWin).toBeGreaterThanOrEqual(2_000)
  })
})

describe("mirror lights", () => {
  // rng: the first number picks the first mirror (0-9); then, after each mirror,
  // a roll 0-99 (below 28 the light leaves the ring) and the pick of the next free mirror
  const shineOnce = async (app: App, bet = 100) => {
    const { sessionId } = await openSession(app, "mirrors")
    const res = await post(app, "/provider/mirrors/spin", { sessionId, bet })
    return { res, body: await res.json() }
  }

  it("returns about 96%, computed exactly over every path", () => {
    expect(mirrorsRtp()).toBeGreaterThan(0.95)
    expect(mirrorsRtp()).toBeLessThan(0.97)
  })

  it("lights the crystals the beam crosses", () => {
    // mirrors 0 and 5 face each other across the ring: that beam crosses the middle crystal
    expect(litBy([0, 5])).toContain(3)
    expect(litBy([])).toEqual([])
  })

  it("lets the light out of the ring after the first mirror on a low roll", () => {
    expect(shine(100, () => 0).path).toEqual([0])
  })

  it("never hits more than MAX_HITS mirrors, nor one mirror twice", () => {
    const stops = [3, 99]
    let i = 0
    const { path } = shine(100, () => stops[i++ % stops.length])
    expect(path).toEqual([3, 4, 5, 6, 7, 8])
    expect(path).toHaveLength(MAX_HITS)
  })

  it("takes the bet and pays the lit crystals through the casino", async () => {
    const app = start([3, 99])
    const { res, body } = await shineOnce(app)
    expect(res.status).toBe(200)
    expect(body.path).toEqual([3, 4, 5, 6, 7, 8])
    expect(body.lit).toEqual(litBy(body.path))
    expect(body.totalWin).toBe(Math.floor(MIRROR_PAYS[body.lit.length] * 100))
    expect(balance()).toBe(START - 100 + body.totalWin)
    expect(body.balance).toBe(balance())
  })

  it("refuses an unknown bet and a session of another game", async () => {
    const app = start([0])
    expect((await shineOnce(app, 77)).res.status).toBe(400)
    const { sessionId } = await openSession(app, "dogs")
    const res = await post(app, "/provider/mirrors/spin", { sessionId, bet: 100 })
    expect(res.status).toBe(400)
  })

  it("shines a big win on a cheat", async () => {
    const app = start([0])
    const { sessionId } = await openSession(app, "mirrors")
    expect((await post(app, "/provider/cheat", { sessionId, slot: "big" })).status).toBe(200)
    const body = await (await post(app, "/provider/mirrors/spin", { sessionId, bet: 100 })).json()
    expect(body.totalWin).toBeGreaterThanOrEqual(2_000)
  })
})

describe("rain ridge", () => {
  // rng: five heights (0-4 → 1-5), then the fold roll (below 20 it folds)
  const spinOnce = async (app: App, bet = 100) => {
    const { sessionId } = await openSession(app, "rain")
    const res = await post(app, "/provider/rain/spin", { sessionId, bet })
    return { res, body: await res.json() }
  }

  it("returns about 96%, computed exactly over every relief", () => {
    expect(rainRtp()).toBeGreaterThan(0.95)
    expect(rainRtp()).toBeLessThan(0.97)
    expect(dropOdds().reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10)
  })

  it("keeps water only in the dips", () => {
    expect(waterOn([4, 1, 4, 1, 4])).toEqual([0, 3, 0, 3, 0])
    expect(waterOn([1, 2, 3, 4, 5])).toEqual([0, 0, 0, 0, 0])
    expect(waterOn([5, 1, 2, 1, 3])).toEqual([0, 2, 1, 2, 0])
  })

  it("pays nothing for a small puddle, and folds peaks into valleys", () => {
    expect(evaluateRain([2, 1, 2, 3, 3], false, 100)).toMatchObject({ drops: 1, totalWin: 0 })
    // 4 1 4 1 4 holds 6; folded it is 2 5 2 5 2, which holds 3 more
    const folded = evaluateRain([4, 1, 4, 1, 4], true, 100)
    expect(folded).toMatchObject({ drops: 9, second: [0, 0, 3, 0, 0], totalWin: RAIN_PAYS[9] * 100 })
  })

  it("takes the bet and pays the drops through the casino", async () => {
    const app = start([3, 0, 3, 0, 3, 99]) // 4 1 4 1 4, no fold: 6 drops
    const { res, body } = await spinOnce(app)
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ heights: [4, 1, 4, 1, 4], first: [0, 3, 0, 3, 0], fold: false, drops: 6 })
    expect(body.totalWin).toBe(Math.floor(RAIN_PAYS[6] * 100))
    expect(balance()).toBe(START - 100 + body.totalWin)
    expect(body.balance).toBe(balance())
  })

  it("refuses an unknown bet and a session of another game", async () => {
    const app = start([0])
    expect((await spinOnce(app, 77)).res.status).toBe(400)
    const { sessionId } = await openSession(app, "dogs")
    expect((await post(app, "/provider/rain/spin", { sessionId, bet: 100 })).status).toBe(400)
  })

  it("rains a big win on a cheat", async () => {
    const app = start([0])
    const { sessionId } = await openSession(app, "rain")
    expect((await post(app, "/provider/cheat", { sessionId, slot: "big" })).status).toBe(200)
    const body = await (await post(app, "/provider/rain/spin", { sessionId, bet: 100 })).json()
    expect(body.totalWin).toBeGreaterThanOrEqual(2_000)
  })
})

describe("mines game", () => {
  // rng 0 every time -> the mines sit in cells 0, 1 and 2
  const MINES_FIRST = [0]

  async function startRound(app: App, mines = 3, bet = 100) {
    const { sessionId } = await openSession(app, "mines")
    const res = await post(app, "/provider/mines/start", { sessionId, bet, mines })
    expect(res.status).toBe(200)
    const round = await res.json()
    return { sessionId, roundId: round.roundId as string, round }
  }
  const reveal = async (app: App, ids: { sessionId: string; roundId: string }, cell: number) =>
    (await post(app, "/provider/mines/reveal", { ...ids, cell })).json()

  it("pays the odds of surviving, times the RTP", () => {
    expect(minesMultiplier(3, 0)).toBe(1)
    expect(minesMultiplier(3, 1)).toBe(1.1) // 0.97 x 25/22
    expect(minesMultiplier(3, 2)).toBe(1.25) // x 24/21
    expect(minesMultiplier(10, 1)).toBe(1.61) // 0.97 x 25/15
    expect(placeMines(3, () => 0)).toEqual([0, 1, 2])
    expect(new Set(placeMines(10, (max) => max - 1)).size).toBe(10)
  })

  it("takes the bet at start and hides the mines", async () => {
    const app = start(MINES_FIRST)
    const { round } = await startRound(app)
    expect(round).toMatchObject({ status: "running", revealed: [], multiplier: 1, nextMultiplier: 1.1, mineCells: null })
    expect(balance()).toBe(START - 100)
  })

  it("raises the multiplier with every gem and pays it on cash-out", async () => {
    const app = start(MINES_FIRST)
    const { sessionId, roundId } = await startRound(app)
    const ids = { sessionId, roundId }
    expect(await reveal(app, ids, 10)).toMatchObject({ status: "running", revealed: [10], multiplier: 1.1 })
    expect(await reveal(app, ids, 11)).toMatchObject({ revealed: [10, 11], multiplier: 1.25, nextMultiplier: 1.44 })
    // the same cell again changes nothing
    expect(await reveal(app, ids, 11)).toMatchObject({ revealed: [10, 11], multiplier: 1.25 })
    const paid = await (await post(app, "/provider/mines/cashout", ids)).json()
    expect(paid).toMatchObject({ status: "cashed_out", totalWin: 125, mineCells: [0, 1, 2], balance: START + 25 })
    expect(balance()).toBe(START + 25)
    // a second cash-out, or another cell, pays nothing more
    await post(app, "/provider/mines/cashout", ids)
    await reveal(app, ids, 12)
    expect(balance()).toBe(START + 25)
    const [coreRound] = await get<CoreRound[]>(app, "/core/rounds")
    expect(coreRound).toMatchObject({ gameId: "mines", bet: 100, win: 125, status: "finished" })
  })

  it("ends with nothing on a mine", async () => {
    const app = start(MINES_FIRST)
    const { sessionId, roundId } = await startRound(app)
    const ids = { sessionId, roundId }
    await reveal(app, ids, 10)
    expect(await reveal(app, ids, 1)).toMatchObject({ status: "busted", hit: 1, totalWin: 0, mineCells: [0, 1, 2] })
    expect(balance()).toBe(START - 100)
    const [coreRound] = await get<CoreRound[]>(app, "/core/rounds")
    expect(coreRound).toMatchObject({ bet: 100, win: 0, status: "finished" })
  })

  it("refuses a cash-out before the first cell", async () => {
    const app = start(MINES_FIRST)
    const { sessionId, roundId } = await startRound(app)
    expect((await post(app, "/provider/mines/cashout", { sessionId, roundId })).status).toBe(400)
    expect(balance()).toBe(START - 100)
  })

  it("pays out by itself when every gem is found", async () => {
    const app = start(MINES_FIRST)
    const { sessionId, roundId } = await startRound(app, 10)
    let last
    for (let cell = 10; cell < 25; cell++) last = await reveal(app, { sessionId, roundId }, cell)
    expect(last).toMatchObject({ status: "cashed_out", nextMultiplier: null })
    expect(last.totalWin).toBe(Math.floor(100 * minesMultiplier(10, 15)))
  })
})

describe("demo mode", () => {
  async function openDemo(app: App, gameId = "fruit-slot") {
    const launched = await post(app, `/operator/${CASINO}/launch`, {
      playerId: "player-1",
      gameId,
      mode: "demo",
    })
    expect(launched.status).toBe(200)
    const { token } = await launched.json()
    const res = await post(app, "/provider/session", { token })
    expect(res.status).toBe(201)
    return (await res.json()) as { sessionId: string; balance: number; currency: string; demo: boolean }
  }

  it("opens with play money and says so", async () => {
    const session = await openDemo(start())
    expect(session).toMatchObject({ balance: 100_000, currency: "FUN", demo: true })
    // a real session of the same player is not a demo
    expect(await openSession(start())).toMatchObject({ demo: false })
  })

  it("plays without touching the casino's wallet", async () => {
    const app = start(SEVENS)
    const { sessionId } = await openDemo(app)
    clearEvents()
    const round = await (await post(app, "/provider/spin", { sessionId, bet: 100 })).json()
    expect(round.totalWin).toBeGreaterThan(0)
    expect(round.balance).toBe(100_000 - 100 + round.totalWin)
    // the casino: same balance, no transactions, not one call
    expect(balance()).toBe(START)
    expect(await get<OperatorTransaction[]>(app, `/operator/${CASINO}/players/player-1/transactions`)).toEqual([])
    expect(eventsAfter(0).filter((event) => event.to === "operator")).toEqual([])
    // and no round in the core's books
    expect(await get<CoreRound[]>(app, "/core/rounds")).toEqual([])
    // the play money is remembered
    const again = await get<{ balance: number }>(app, `/provider/session/${sessionId}`)
    expect(again.balance).toBe(round.balance)
  })

  it("runs out like real money does", async () => {
    const app = start()
    const { sessionId } = await openDemo(app, "crash")
    const sessions = await get<{ id: string; mode: string }[]>(app, "/core/sessions")
    const session = coreStore.sessions.get(sessions[0].id)!
    coreStore.sessions.set(session.id, { ...session, demoBalance: 50 })
    const res = await post(app, "/provider/crash/start", { sessionId, bet: 100 })
    expect(res.status).toBe(402)
  })

  it("works while the casino is down", async () => {
    const app = start()
    await post(app, `/operator/${CASINO}/fault`, { fault: "down" })
    const { sessionId } = await openDemo(app)
    expect((await post(app, "/provider/spin", { sessionId, bet: 100 })).status).toBe(200)
  })
})

describe("debug cheats", () => {
  afterEach(() => {
    delete process.env.PORTAL_CHEATS
  })

  it("makes the next spin a win, a big win or a loss, once", async () => {
    const app = start(LOSING)
    const { sessionId } = await openSession(app)
    const spin = async () => (await post(app, "/provider/spin", { sessionId, bet: 100 })).json()
    await post(app, "/provider/cheat", { sessionId, slot: "big" })
    expect((await spin()).totalWin).toBeGreaterThanOrEqual(2000)
    await post(app, "/provider/cheat", { sessionId, slot: "lose" })
    expect((await spin()).totalWin).toBe(0)
    await post(app, "/provider/cheat", { sessionId, slot: "win" })
    expect((await spin()).totalWin).toBeGreaterThan(0)
    // used up: the next spins are drawn normally (the test's rng: the same stops each time)
    const normal = await spin()
    const expected = await spin()
    expect(normal.grid).toEqual(expected.grid)
  })

  it("sets where the next crash round ends, and lets it start part of the way up", async () => {
    const app = start([500_000]) // would crash at 1.92
    const { sessionId } = await openSession(app, "duck")
    await post(app, "/provider/cheat", { sessionId, crashAt: 25, startAt: 19 })
    const started = await (await post(app, "/provider/crash/start", { sessionId, bet: 100 })).json()
    expect(started.multiplier).toBeGreaterThanOrEqual(18.9)
    expect(started.elapsedMs).toBeGreaterThan(19_000)
    clock.ms += 60_000
    const ended = await get<{ status: string; crashPoint: number }>(
      app,
      `/provider/crash/round/${sessionId}/${started.roundId}`
    )
    expect(ended).toMatchObject({ status: "crashed", crashPoint: 25 })
  })

  it("shows where the mines are", async () => {
    const app = start([0])
    const { sessionId } = await openSession(app, "mines")
    const round = await (await post(app, "/provider/mines/start", { sessionId, bet: 100, mines: 3 })).json()
    const peek = await get<{ mineCells: number[] }>(app, `/provider/cheat/mines/${sessionId}/${round.roundId}`)
    expect(peek.mineCells).toEqual([0, 1, 2])
  })

  it("is refused when switched off, and then changes nothing", async () => {
    const app = start([500_000])
    const { sessionId } = await openSession(app, "crash")
    process.env.PORTAL_CHEATS = "off"
    expect(await get<{ enabled: boolean }>(app, "/provider/cheat")).toEqual({ enabled: false })
    expect((await post(app, "/provider/cheat", { sessionId, crashAt: 500 })).status).toBe(404)
    const started = await (await post(app, "/provider/crash/start", { sessionId, bet: 100 })).json()
    clock.ms += 60_000
    const ended = await get<{ crashPoint: number }>(app, `/provider/crash/round/${sessionId}/${started.roundId}`)
    expect(ended.crashPoint).toBe(1.92)
  })

  it("left over from before the switch-off is ignored too", async () => {
    const app = start([500_000])
    const { sessionId } = await openSession(app, "crash")
    await post(app, "/provider/cheat", { sessionId, crashAt: 500 })
    process.env.PORTAL_CHEATS = "off"
    const started = await (await post(app, "/provider/crash/start", { sessionId, bet: 100 })).json()
    clock.ms += 60_000
    const ended = await get<{ crashPoint: number }>(app, `/provider/crash/round/${sessionId}/${started.roundId}`)
    expect(ended.crashPoint).toBe(1.92)
  })
})
