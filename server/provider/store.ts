import type { CrashStatus, MinesStatus } from "@/lib/contracts/provider"
import { Collection } from "../db"

export type Session = {
  id: string
  /** the core's session, named in every wallet call */
  coreSessionId: string
  gameId: string
  currency: string
  rounds: number
  demo?: boolean
}

/** A debug wish for this session's next round; used once. */
export type Cheat = {
  /** slot: what the next spin must be */
  slot?: "win" | "big" | "lose"
  /** crash games: where the next round crashes */
  crashAt?: number
  /** crash games: the next round begins already at this multiplier */
  startAt?: number
}

export type CrashRound = {
  id: string
  sessionId: string
  bet: number
  /** secret until the round ends */
  crashPoint: number
  startedAt: number
  status: CrashStatus
  /** cash-out or crash multiplier, once ended */
  multiplier: number | null
  totalWin: number
  /** fixed at start, so paying the win twice is impossible */
  winTransactionId: string
  balance: number
}

export type MinesRound = {
  id: string
  sessionId: string
  bet: number
  mines: number
  /** secret until the round ends */
  mineCells: number[]
  /** safe cells opened so far, in order */
  revealed: number[]
  /** the mine the player opened, if any */
  hit: number | null
  status: MinesStatus
  totalWin: number
  /** fixed at start, so paying the win twice is impossible */
  winTransactionId: string
  balance: number
}

export const providerStore = {
  sessions: new Collection<Session>("provider.sessions"),
  crashRounds: new Collection<CrashRound>("provider.crashRounds"),
  minesRounds: new Collection<MinesRound>("provider.minesRounds"),
  cheats: new Collection<Cheat>("provider.cheats"),
}

export function resetProvider() {
  providerStore.sessions.clear()
  providerStore.crashRounds.clear()
  providerStore.minesRounds.clear()
  providerStore.cheats.clear()
}
