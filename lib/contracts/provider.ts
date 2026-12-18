// Game <-> provider contract. All money is in minor units (cents), as integers.

export const SYMBOLS = ["cherry", "lemon", "bell", "bar", "seven"] as const
export type SymbolId = (typeof SYMBOLS)[number]

/** grid[reel][row], 3 reels x 3 rows */
export type Grid = SymbolId[][]

export type LineWin = {
  line: number
  symbol: SymbolId
  amount: number
}

export type GameType = "slot" | "crash" | "mines"

/** Dog Houses: what a house holds after the bell. */
export type DogId = "puppy" | "hound" | "poodle" | "golden" | "wolf"
export type DogCell = DogId | "sleep"
/** three or more dogs of one breed, anywhere in the yard */
export type DogWin = { dog: DogId; cells: number[]; amount: number }

export type DogsConfig = {
  id: string
  name: string
  type: "slot"
  variant: "dogs"
  houses: number
  /** pays[dog][n - 3]: what n dogs of that breed pay, × the bet */
  pays: Record<DogId, number[]>
  /** out of 100: what one house holds after the bell */
  odds: Record<DogCell, number>
  bets: number[]
  rtp: number
  currency: string
}

export type DogsRoundResponse = {
  roundId: string
  bet: number
  /** nine houses, row by row */
  yard: DogCell[]
  wins: DogWin[]
  totalWin: number
  balance: number
}

/** Mirror Lights: a point in ring units (mirrors on the circle of radius 1, y down). */
export type Point = { x: number; y: number }

export type MirrorsConfig = {
  id: string
  name: string
  type: "slot"
  variant: "mirrors"
  mirrors: Point[]
  source: Point
  crystals: Point[]
  crystalRadius: number
  /** out of 100: after each mirror, the chance the light leaves the ring */
  escape: number
  maxHits: number
  /** pays[n]: what n lit crystals pay, × the bet */
  pays: number[]
  bets: number[]
  rtp: number
  currency: string
}

export type MirrorsRoundResponse = {
  roundId: string
  bet: number
  /** the mirrors the light hits, in order; after the last one it leaves the ring */
  path: number[]
  /** the crystals the beam crossed */
  lit: number[]
  totalWin: number
  balance: number
}

export type RainConfig = {
  id: string
  name: string
  type: "slot"
  variant: "rain"
  columns: number
  maxHeight: number
  /** out of 100: the chance the relief folds over and it rains again */
  fold: number
  /** pays[drops]: what that many drops pay, × the bet */
  pays: number[]
  bets: number[]
  rtp: number
  currency: string
}

export type RainRoundResponse = {
  roundId: string
  bet: number
  /** column heights, 1…maxHeight, left to right */
  heights: number[]
  /** water standing on each column after the first rain */
  first: number[]
  /** whether the relief folded over (peaks became valleys) for a second rain */
  fold: boolean
  /** water on each column of the folded relief, or null */
  second: number[] | null
  drops: number
  totalWin: number
  balance: number
}

/** One line of the provider's game list. */
export type GameSummary = {
  id: string
  name: string
  type: GameType
  rtp: number
  /** one short line for a table, e.g. "3 × 3, 5 lines" */
  details: string
  bets: number[]
  /** where the game client lives; the core adds ?token=… */
  launchUrl: string
  /** the game's picture for a lobby, 4:3 */
  thumbnailUrl: string
}

export type SlotConfig = {
  id: string
  name: string
  type: "slot"
  symbols: readonly SymbolId[]
  /** payout for three of a kind, as a multiple of the line bet */
  pays: Record<SymbolId, number>
  /** each line is the row index on reel 0, 1, 2 */
  lines: number[][]
  bets: number[]
  rtp: number
  currency: string
}

export type CrashConfig = {
  id: string
  name: string
  type: "crash"
  bets: number[]
  rtp: number
  currency: string
  /** the multiplier is e^(growthPerSecond × seconds) */
  growthPerSecond: number
  maxMultiplier: number
}

export type MinesConfig = {
  id: string
  name: string
  type: "mines"
  bets: number[]
  rtp: number
  currency: string
  cells: number
  minesOptions: number[]
  /** multipliers[mines][picks - 1]: the cash-out multiple after that many gems */
  multipliers: Record<number, number[]>
}

export type GameConfig = SlotConfig | CrashConfig | MinesConfig | DogsConfig | MirrorsConfig | RainConfig

export type SessionResponse = {
  sessionId: string
  gameId: string
  balance: number
  currency: string
  /** play money: nothing reaches the casino's wallet */
  demo: boolean
}

export type SessionRequest = { token: string }

export type SpinRequest = {
  sessionId: string
  bet: number
}

export type SpinResponse = {
  roundId: string
  bet: number
  grid: Grid
  wins: LineWin[]
  totalWin: number
  balance: number
}

export type ErrorCode =
  | "INVALID_REQUEST"
  | "INVALID_BET"
  | "SESSION_NOT_FOUND"
  | "GAME_NOT_FOUND"
  | "INSUFFICIENT_FUNDS"
  | "INVALID_TOKEN"
  // the wallet did not answer; the bet was rolled back
  | "WALLET_UNAVAILABLE"
  // the wallet refused the bet
  | "WALLET_REJECTED"
  // the bet was taken but the win could not be delivered yet
  | "WIN_PENDING"
  // debug cheats are switched off on this server
  | "CHEATS_OFF"

export type ErrorResponse = {
  error: { code: ErrorCode; message: string }
}

// ---- crash game ---------------------------------------------------------
// The bet is taken at start. The multiplier grows with time on the server's
// clock; the crash point is drawn at start and kept secret until the round
// ends. Cashing out before the crash pays bet × multiplier.

export type CrashStartRequest = { sessionId: string; bet: number }

export type CrashCashoutRequest = { sessionId: string; roundId: string }

export type CrashStatus = "running" | "cashed_out" | "crashed"

export type CrashRoundResponse = {
  roundId: string
  status: CrashStatus
  bet: number
  elapsedMs: number
  /** now while running; the cash-out or crash multiplier once ended */
  multiplier: number
  /** revealed only when the round has ended */
  crashPoint: number | null
  totalWin: number
  balance: number
}

// ---- mines game ---------------------------------------------------------
// The bet is taken at start and the mines are placed, secretly. Every safe
// cell opened raises the multiplier; a mine ends the round with nothing.
// Cashing out after at least one safe cell pays bet × multiplier.

export type MinesStartRequest = { sessionId: string; bet: number; mines: number }

export type MinesRevealRequest = { sessionId: string; roundId: string; cell: number }

export type MinesStatus = "running" | "cashed_out" | "busted"

export type MinesRoundResponse = {
  roundId: string
  status: MinesStatus
  bet: number
  mines: number
  /** safe cells opened so far: 0 is top left, 24 bottom right */
  revealed: number[]
  /** what a cash-out pays now, as a multiple of the bet */
  multiplier: number
  /** what it would pay after one more safe cell; null when the round is over */
  nextMultiplier: number | null
  /** revealed only when the round has ended */
  mineCells: number[] | null
  /** the mine the player opened, if any */
  hit: number | null
  totalWin: number
  balance: number
}
