// Mines math. A 5 × 5 board hides some mines; every safe cell opened raises
// the multiplier by exactly the odds of having survived it, times the RTP
// once. So cashing out after any number of picks returns RTP on average.

export const MINES_RTP = 0.97
export const MINES_CELLS = 25
export const MINES_OPTIONS = [3, 5, 10]
export const MINES_BETS = [100, 200, 500, 1000]

/** What a cash-out pays, as a multiple of the bet, after `picks` safe cells. */
export function minesMultiplier(mines: number, picks: number) {
  if (picks <= 0) return 1
  let odds = 1
  for (let i = 0; i < picks; i++)
    odds *= (MINES_CELLS - i) / (MINES_CELLS - mines - i)
  return Math.floor(MINES_RTP * odds * 100) / 100
}

/** Which cells hold a mine: the first `mines` steps of a shuffle. */
export function placeMines(mines: number, rng: (maxExclusive: number) => number) {
  const cells = Array.from({ length: MINES_CELLS }, (_, i) => i)
  for (let i = 0; i < mines; i++) {
    const j = i + rng(MINES_CELLS - i)
    ;[cells[i], cells[j]] = [cells[j], cells[i]]
  }
  return cells.slice(0, mines).sort((a, b) => a - b)
}
