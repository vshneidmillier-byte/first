import type {
  OperatorFault,
  OperatorTransaction,
  Player,
  WalletResponse,
} from "@/lib/contracts/wallet"
import { Collection } from "../db"
import { CASINOS } from "./casinos"

export type StoredTransaction =
  | (OperatorTransaction & { operatorId: string; response: WalletResponse })
  // A rollback arrived for a bet the casino never saw.
  | { id: string; operatorId: string; type: "tombstone" }

// Every document is keyed by casino first, so the same player id or
// transaction id in two casinos never meet.
export const key = (operatorId: string, id: string) => `${operatorId}/${id}`

export const operatorStore = {
  players: new Collection<Player>("operator.players"),
  transactions: new Collection<StoredTransaction>("operator.transactions"),
  settings: new Collection<{ fault: OperatorFault }>("operator.settings"),
}

export const getFault = (operatorId: string): OperatorFault =>
  operatorStore.settings.get(key(operatorId, "fault"))?.fault ?? "none"

/** Gives each casino its first player, unless it already has one. */
function seed() {
  for (const casino of CASINOS) {
    const id = key(casino.id, casino.player.id)
    if (!operatorStore.players.get(id))
      operatorStore.players.set(id, { ...casino.player })
  }
}

export function resetOperator() {
  operatorStore.players.clear()
  operatorStore.transactions.clear()
  operatorStore.settings.clear()
  seed()
}

seed()
