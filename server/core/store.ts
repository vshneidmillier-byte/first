import type {
  CatalogueGame,
  CoreRound,
  LaunchRequest,
} from "@/lib/contracts/wallet"
import { Collection } from "../db"

export type CoreSession = LaunchRequest & {
  id: string
  createdAt: string
  /** demo sessions only: the play-money wallet, kept here */
  demoBalance?: number
  /** demo sessions only: money calls already answered, by transactionId */
  demoSeen?: Record<string, { amount: number; op: string }>
}

export const coreStore = {
  tokens: new Collection<LaunchRequest & { used: boolean }>("core.tokens"),
  sessions: new Collection<CoreSession>("core.sessions"),
  rounds: new Collection<CoreRound>("core.rounds"),
  games: new Collection<CatalogueGame>("core.games"),
}

export function resetCore() {
  coreStore.tokens.clear()
  coreStore.sessions.clear()
  coreStore.rounds.clear()
  coreStore.games.clear()
}
