import type { Point } from "@/lib/contracts/provider"

// Mirror Lights: ten mirrors stand on a ring, crystals float inside it, and a
// light sits near the bottom. A spin turns every mirror; the light goes to one
// of them and bounces from mirror to mirror until a mirror lets it out of the
// ring (or it has hit MAX_HITS mirrors). Every crystal the beam crosses lights
// up, and the number of lit crystals is what pays.
//
// Geometry is in "ring units": the mirrors stand on the circle of radius 1
// around (0, 0), y points down. The client draws exactly these points.

export const MIRRORS = 10

/** the mirrors, evenly on the ring, leaving the bottom free for the light */
export const MIRROR_AT: Point[] = Array.from({ length: MIRRORS }, (_, k) => {
  const angle = ((-72 + 36 * k) * Math.PI) / 180
  return { x: round(Math.cos(angle)), y: round(Math.sin(angle)) }
})

export const SOURCE: Point = { x: 0, y: 0.8 }

export const CRYSTALS: Point[] = [
  { x: 0, y: -0.62 },
  { x: -0.42, y: -0.36 },
  { x: 0.42, y: -0.36 },
  { x: 0, y: -0.05 },
  { x: -0.58, y: 0.18 },
  { x: 0.58, y: 0.18 },
  { x: -0.26, y: 0.48 },
  { x: 0.26, y: 0.48 },
]

/** a beam lights a crystal when it passes this close to its centre */
export const CRYSTAL_R = 0.09

/** Out of 100: after a mirror, the chance it sends the light out of the ring. */
export const ESCAPE = 28

/** the light never hits more mirrors than this */
export const MAX_HITS = 6

/** PAYS[n]: what n lit crystals pay, as a multiple of the bet */
export const PAYS = [0, 0, 0.5, 1.25, 3, 8, 25, 80, 300]

export const MIRROR_BETS = [50, 100, 200, 500]

export type Rng = (maxExclusive: number) => number

function round(value: number) {
  return Math.round(value * 1e4) / 1e4
}

/** Distance from point c to the segment a–b. */
function distance(a: Point, b: Point, c: Point) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y)
}

/** Bit mask of the crystals the segment a–b lights. */
function crosses(a: Point, b: Point) {
  let mask = 0
  CRYSTALS.forEach((crystal, i) => {
    if (distance(a, b, crystal) <= CRYSTAL_R) mask |= 1 << i
  })
  return mask
}

// every beam segment there can be, worked out once
const FROM_SOURCE = MIRROR_AT.map((mirror) => crosses(SOURCE, mirror))
const BETWEEN = MIRROR_AT.map((a) => MIRROR_AT.map((b) => (a === b ? 0 : crosses(a, b))))

const bits = (mask: number) => CRYSTALS.flatMap((_, i) => (mask & (1 << i) ? [i] : []))

/** The crystals a path of mirrors lights, in index order. */
export function litBy(path: number[]) {
  let mask = path.length ? FROM_SOURCE[path[0]] : 0
  for (let i = 1; i < path.length; i++) mask |= BETWEEN[path[i - 1]][path[i]]
  return bits(mask)
}

export function evaluatePath(path: number[], bet: number) {
  const lit = litBy(path)
  return { path, lit, totalWin: Math.floor(PAYS[lit.length] * bet) }
}

/** One spin: which mirrors the light hits, in order. */
export function shine(bet: number, rng: Rng) {
  const path = [rng(MIRRORS)]
  while (path.length < MAX_HITS && rng(100) >= ESCAPE) {
    const free = MIRROR_AT.flatMap((_, i) => (path.includes(i) ? [] : [i]))
    path.push(free[rng(free.length)])
  }
  return evaluatePath(path, bet)
}

/** Debug cheats only: spin until the result is of the wished kind. */
export function shineUntil(bet: number, wish: "win" | "big" | "lose") {
  const fits = (win: number) =>
    wish === "lose" ? win === 0 : wish === "big" ? win >= bet * 20 : win > 0
  const dice: Rng = (max) => Math.floor(Math.random() * max)
  let best = shine(bet, dice)
  for (let i = 0; i < 200_000 && !fits(best.totalWin); i++) {
    const next = shine(bet, dice)
    if (fits(next.totalWin) || (wish !== "lose" && next.totalWin > best.totalWin)) best = next
  }
  return best
}

/** Chance of each number of lit crystals, exactly: walks every possible path. */
export function litOdds() {
  const odds = new Array<number>(CRYSTALS.length + 1).fill(0)
  const walk = (path: number[], mask: number, p: number) => {
    const last = path[path.length - 1]
    const count = bits(mask).length
    if (path.length === MAX_HITS) {
      odds[count] += p
      return
    }
    odds[count] += (p * ESCAPE) / 100
    const free = MIRROR_AT.flatMap((_, i) => (path.includes(i) ? [] : [i]))
    const next = (p * (100 - ESCAPE)) / 100 / free.length
    for (const mirror of free) walk([...path, mirror], mask | BETWEEN[last][mirror], next)
  }
  MIRROR_AT.forEach((_, first) => walk([first], FROM_SOURCE[first], 1 / MIRRORS))
  return odds
}

/** Exact return to player. */
export function mirrorsRtp() {
  return litOdds().reduce((sum, p, n) => sum + p * PAYS[n], 0)
}
