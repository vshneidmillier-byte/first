// Rain Ridge: a spin raises a relief of stone columns, then it rains. Water
// stays only where higher columns hold it on both sides (in the dips), and
// every cell of water saved is one drop. Sometimes (FOLD in 100) the relief then
// folds over, peaks become valleys, and it rains a second time; drops add up.
//
// Drops are not money one to one: almost every relief holds a drop or two, so
// a small puddle pays nothing and the pay grows fast with the drops (PAYS).

export const COLUMNS = 5

/** column heights are 1…MAX_HEIGHT, each equally likely */
export const MAX_HEIGHT = 5

/** Out of 100: the chance the relief folds over and it rains again. */
export const FOLD = 20

/** PAYS[drops]: what that many drops pay, as a multiple of the bet */
export const PAYS = [0, 0, 0, 0.35, 0.8, 1.4, 2.2, 4, 6, 10, 20, 40, 80]

export const RAIN_BETS = [50, 100, 200, 500]

export type Rng = (maxExclusive: number) => number

/** How much water stands on each column after the rain. */
export function waterOn(heights: number[]) {
  return heights.map((height, i) => {
    const left = Math.max(...heights.slice(0, i + 1))
    const right = Math.max(...heights.slice(i))
    return Math.min(left, right) - height
  })
}

/** Peaks become valleys. */
export const folded = (heights: number[]) => heights.map((height) => MAX_HEIGHT + 1 - height)

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

export function evaluateRain(heights: number[], fold: boolean, bet: number) {
  const first = waterOn(heights)
  const second = fold ? waterOn(folded(heights)) : null
  const drops = sum(first) + (second ? sum(second) : 0)
  return {
    heights,
    first,
    fold,
    second,
    drops,
    totalWin: Math.floor((PAYS[drops] ?? PAYS[PAYS.length - 1]) * bet),
  }
}

/** One spin: the relief, then whether it folds. */
export function rain(bet: number, rng: Rng) {
  const heights = Array.from({ length: COLUMNS }, () => rng(MAX_HEIGHT) + 1)
  return evaluateRain(heights, rng(100) < FOLD, bet)
}

/** Debug cheats only: spin until the result is of the wished kind. */
export function rainUntil(bet: number, wish: "win" | "big" | "lose") {
  const fits = (win: number) =>
    wish === "lose" ? win === 0 : wish === "big" ? win >= bet * 20 : win > 0
  const dice: Rng = (max) => Math.floor(Math.random() * max)
  let best = rain(bet, dice)
  for (let i = 0; i < 200_000 && !fits(best.totalWin); i++) {
    const next = rain(bet, dice)
    if (fits(next.totalWin) || (wish !== "lose" && next.totalWin > best.totalWin)) best = next
  }
  return best
}

/** Chance of each number of drops, exactly: every relief, folded or not. */
export function dropOdds() {
  const odds = new Array<number>(PAYS.length).fill(0)
  const reliefs = MAX_HEIGHT ** COLUMNS
  for (let n = 0; n < reliefs; n++) {
    const heights = Array.from(
      { length: COLUMNS },
      (_, i) => (Math.floor(n / MAX_HEIGHT ** i) % MAX_HEIGHT) + 1
    )
    const once = sum(waterOn(heights))
    const twice = once + sum(waterOn(folded(heights)))
    odds[once] += (1 - FOLD / 100) / reliefs
    odds[twice] += FOLD / 100 / reliefs
  }
  return odds
}

/** Exact return to player. */
export function rainRtp() {
  return dropOdds().reduce((total, p, drops) => total + p * PAYS[drops], 0)
}
