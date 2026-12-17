import type { Grid, LineWin, SymbolId } from "@/lib/contracts/provider"

// Three of a kind on a line pays this many line bets.
export const PAYS: Record<SymbolId, number> = {
  cherry: 5,
  lemon: 10,
  bell: 25,
  bar: 60,
  seven: 265,
}

// One strip, used by all three reels: 6 cherry, 5 lemon, 4 bell, 3 bar, 2 seven.
export const STRIP: SymbolId[] = [
  "cherry", "lemon", "bell", "cherry", "bar",
  "lemon", "cherry", "seven", "bell", "lemon",
  "cherry", "bar", "bell", "lemon", "cherry",
  "seven", "bell", "bar", "lemon", "cherry",
]

export const REELS = 3
export const ROWS = 3

// Row index on reel 0, 1, 2: three rows and two diagonals.
export const LINES: number[][] = [
  [0, 0, 0],
  [1, 1, 1],
  [2, 2, 2],
  [0, 1, 2],
  [2, 1, 0],
]

export const BETS = [50, 100, 200, 500]

export type Rng = (maxExclusive: number) => number

export function gridAt(stops: number[]): Grid {
  return stops.map((stop) =>
    Array.from({ length: ROWS }, (_, row) => STRIP[(stop + row) % STRIP.length])
  )
}

export function evaluate(grid: Grid, bet: number) {
  const lineBet = bet / LINES.length
  const wins: LineWin[] = []
  LINES.forEach((rows, line) => {
    const symbol = grid[0][rows[0]]
    if (rows.every((row, reel) => grid[reel][row] === symbol)) {
      wins.push({ line, symbol, amount: PAYS[symbol] * lineBet })
    }
  })
  const totalWin = wins.reduce((sum, win) => sum + win.amount, 0)
  return { wins, totalWin }
}

export function spin(bet: number, rng: Rng) {
  const stops = Array.from({ length: REELS }, () => rng(STRIP.length))
  const grid = gridAt(stops)
  return { stops, grid, ...evaluate(grid, bet) }
}

/** Debug cheats only: draw until the spin is of the wished kind. "big" is
 *  20 × the bet or more, the same line the game draws its big-win show at. */
export function spinUntil(bet: number, wish: "win" | "big" | "lose") {
  const fits = (totalWin: number) =>
    wish === "lose" ? totalWin === 0 : wish === "big" ? totalWin >= bet * 20 : totalWin > 0
  const dice: Rng = (max) => Math.floor(Math.random() * max)
  let best = spin(bet, dice)
  for (let i = 0; i < 50_000 && !fits(best.totalWin); i++) {
    const next = spin(bet, dice)
    if (fits(next.totalWin) || (wish !== "lose" && next.totalWin > best.totalWin)) best = next
  }
  return best
}

/** Exact return to player: every stop combination, counted once. */
export function exactRtp() {
  const n = STRIP.length
  const bet = LINES.length
  let paid = 0
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++)
      for (let c = 0; c < n; c++)
        paid += evaluate(gridAt([a, b, c]), bet).totalWin
  return paid / (n * n * n * bet)
}
