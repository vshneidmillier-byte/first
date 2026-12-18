import type { DogCell, DogId, DogWin } from "@/lib/contracts/provider"

// Dog Houses: nine dog houses in a 3 × 3 yard. The player rings the bell
// (that is the bet); in every house, on its own, a dog wakes up or sleeps on.
// No lines: three or more dogs of the same breed anywhere in the yard pay,
// and the more of them come out, the more they pay.

export const DOGS = ["puppy", "hound", "poodle", "golden", "wolf"] as const

export const HOUSES = 9

/** Out of 100: what each house holds when the bell rings. */
export const ODDS: Record<DogCell, number> = {
  sleep: 40,
  puppy: 22,
  hound: 17,
  poodle: 12,
  golden: 6,
  wolf: 3,
}

/** PAYS[dog][n - 3]: what n dogs of that breed pay, as a multiple of the bet. */
export const PAYS: Record<DogId, number[]> = {
  puppy: [0.5, 1.5, 3, 6, 20, 60, 250],
  hound: [1, 2.5, 6, 15, 50, 200, 600],
  poodle: [1.5, 5, 12, 40, 120, 500, 2000],
  golden: [4, 15, 60, 200, 600, 2500, 5000],
  wolf: [12, 60, 250, 1000, 3000, 5000, 10000],
}

export const DOG_BETS = [50, 100, 200, 500]

export type Rng = (maxExclusive: number) => number

const ORDER = Object.keys(ODDS) as DogCell[]

function house(roll: number): DogCell {
  let left = roll
  for (const cell of ORDER) {
    if (left < ODDS[cell]) return cell
    left -= ODDS[cell]
  }
  return "sleep"
}

export function evaluateYard(yard: DogCell[], bet: number) {
  const wins: DogWin[] = []
  for (const dog of DOGS) {
    const cells = yard.flatMap((cell, i) => (cell === dog ? [i] : []))
    if (cells.length >= 3)
      wins.push({ dog, cells, amount: Math.floor(PAYS[dog][cells.length - 3] * bet) })
  }
  return { wins, totalWin: wins.reduce((sum, win) => sum + win.amount, 0) }
}

export function ringBell(bet: number, rng: Rng) {
  const yard = Array.from({ length: HOUSES }, () => house(rng(100)))
  return { yard, ...evaluateYard(yard, bet) }
}

/** Debug cheats only: ring until the result is of the wished kind. */
export function ringUntil(bet: number, wish: "win" | "big" | "lose") {
  const fits = (win: number) =>
    wish === "lose" ? win === 0 : wish === "big" ? win >= bet * 20 : win > 0
  const dice: Rng = (max) => Math.floor(Math.random() * max)
  let best = ringBell(bet, dice)
  for (let i = 0; i < 200_000 && !fits(best.totalWin); i++) {
    const next = ringBell(bet, dice)
    if (fits(next.totalWin) || (wish !== "lose" && next.totalWin > best.totalWin)) best = next
  }
  return best
}

const choose = (n: number, k: number) => {
  let r = 1
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i
  return r
}

/** Exact return to player. Each breed's count is binomial, and a breed's pay
 *  depends only on its own count, so the expectations simply add up. */
export function dogsRtp() {
  let rtp = 0
  for (const dog of DOGS) {
    const p = ODDS[dog] / 100
    for (let n = 3; n <= HOUSES; n++)
      rtp += choose(HOUSES, n) * p ** n * (1 - p) ** (HOUSES - n) * PAYS[dog][n - 3]
  }
  return rtp
}
