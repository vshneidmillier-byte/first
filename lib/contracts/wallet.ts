// Wallet protocol v1, used on both hops: provider -> core and core -> operator.
//
// - Money is integer minor units plus an ISO currency code.
// - Every money call has a unique transactionId. A repeat returns the first
//   answer with duplicate=true and moves no money.
// - Every money call names its roundId; the win with roundFinished closes it.
// - A rollback names the bet it undoes, and succeeds even if that bet never
//   arrived (a bet that arrives later is then refused).
// - The body is signed: header x-signature = hex(HMAC-SHA256(secret, body)).
// - An error says whether the caller may retry.

export type WalletErrorCode =
  | "INVALID_REQUEST"
  | "INVALID_SIGNATURE"
  | "INVALID_TOKEN"
  | "SESSION_NOT_FOUND"
  | "PLAYER_NOT_FOUND"
  | "OPERATOR_NOT_FOUND"
  | "GAME_NOT_FOUND"
  | "INSUFFICIENT_FUNDS"
  | "TRANSACTION_CONFLICT"
  | "TRANSACTION_ROLLED_BACK"
  | "UPSTREAM_UNAVAILABLE"

export type WalletError = {
  error: { code: WalletErrorCode; message: string; retryable: boolean }
}

export type WalletResponse = {
  transactionId?: string
  balance: number
  currency: string
  duplicate: boolean
}

/** provider -> core names the player by sessionId, core -> operator by playerId */
type Who<K extends "sessionId" | "playerId"> = Record<K, string>

export type BalanceRequest<K extends "sessionId" | "playerId"> = Who<K>

export type BetRequest<K extends "sessionId" | "playerId"> = Who<K> & {
  transactionId: string
  roundId: string
  gameId: string
  amount: number
  currency: string
}

export type WinRequest<K extends "sessionId" | "playerId"> = BetRequest<K> & {
  roundFinished: boolean
}

export type RollbackRequest<K extends "sessionId" | "playerId"> = Who<K> & {
  transactionId: string
  originalTransactionId: string
  roundId: string
}

// Launch: the operator asks the core for a game URL with a one-time token,
// and the provider exchanges that token for a session.

export type LaunchRequest = {
  operatorId: string
  playerId: string
  gameId: string
  currency: string
  /** "demo": play money kept by the core; the casino's wallet is never called */
  mode?: PlayMode
}

export type PlayMode = "real" | "demo"

/** Demo sessions play in this currency, starting from this balance. */
export const DEMO_CURRENCY = "FUN"
export const DEMO_BALANCE = 100_000

export type LaunchResponse = { launchUrl: string; token: string }

export type ExchangeRequest = { token: string }

export type ExchangeResponse = {
  sessionId: string
  playerId: string
  gameId: string
  currency: string
  balance: number
  demo: boolean
}

// Catalogue: each provider publishes its games, the core collects them and
// tells operators which games they can offer.

export type CatalogueGame = import("./provider").GameSummary & {
  providerId: string
  providerName: string
}

// What the portal pages read.

/** One casino of the operator module. */
export type Casino = {
  id: string
  name: string
  /** which lobby the portal draws for it */
  theme: "plain" | "steampunk"
  tagline: string
}

export type OperatorTransaction = {
  id: string
  type: "bet" | "win" | "rollback" | "deposit"
  roundId: string | null
  playerId: string
  amount: number
  balanceAfter: number
  at: string
  rolledBack: boolean
}

export type Player = {
  id: string
  name: string
  balance: number
  currency: string
}

export type CoreRound = {
  id: string
  sessionId: string
  operatorId: string
  playerId: string
  gameId: string
  currency: string
  bet: number
  win: number
  status: "open" | "finished" | "rolled_back"
  startedAt: string
  finishedAt: string | null
}

export type Party = "browser" | "provider" | "core" | "operator"

export type FlowEvent = {
  id: number
  at: string
  from: Party
  to: Party
  path: string
  status: number
  ms: number
  request: unknown
  response: unknown
}

export type OperatorFault = "none" | "down"
