import { randomUUID } from "node:crypto"

import type { ErrorCode } from "@/lib/contracts/provider"
import type { WalletResponse } from "@/lib/contracts/wallet"
import { SECRETS, call, isOk, reply } from "../internal"
import type { Session } from "./store"

// How every game of this provider talks to the wallet (through the core).

const WIN_ATTEMPTS = 3

export const fail = (status: number, code: ErrorCode, message: string) =>
  reply(status, { error: { code, message } })

export const core = <T>(path: string, payload: unknown) =>
  call<T>("provider", "core", path, payload, SECRETS.providerCore)

const roundFields = (session: Session, roundId: string) => ({
  sessionId: session.coreSessionId,
  roundId,
  gameId: session.gameId,
  currency: session.currency,
})

type Taken = { ok: true; balance: number } | { ok: false; response: Response }

/** Take the bet. With no clear answer it may or may not have been taken,
 *  so it is rolled back. */
export async function takeBet(
  session: Session,
  roundId: string,
  amount: number
): Promise<Taken> {
  const transactionId = randomUUID()
  const res = await core<WalletResponse>("/wallet/bet", {
    ...roundFields(session, roundId),
    transactionId,
    amount,
  })
  if (isOk(res)) return { ok: true, balance: res.body.balance }

  if (res.status === 0 || res.status >= 500) {
    await core<WalletResponse>("/wallet/rollback", {
      sessionId: session.coreSessionId,
      roundId,
      transactionId: randomUUID(),
      originalTransactionId: transactionId,
    })
    return {
      ok: false,
      response: fail(502, "WALLET_UNAVAILABLE", "The wallet did not answer; the bet was rolled back"),
    }
  }
  const code = "error" in res.body ? res.body.error.code : ""
  return {
    ok: false,
    response:
      code === "INSUFFICIENT_FUNDS"
        ? fail(402, "INSUFFICIENT_FUNDS", "Balance is too low")
        : fail(502, "WALLET_REJECTED", `The wallet refused the bet (${code})`),
  }
}

/** Pay the win and close the round. A win is never rolled back: the same
 *  transaction is repeated until the wallet takes it. */
export async function payWin(
  session: Session,
  roundId: string,
  amount: number,
  transactionId: string = randomUUID()
): Promise<Taken> {
  const request = {
    ...roundFields(session, roundId),
    transactionId,
    amount,
    roundFinished: true,
  }
  let res = await core<WalletResponse>("/wallet/win", request)
  for (let attempt = 1; attempt < WIN_ATTEMPTS && !isOk(res); attempt++)
    res = await core<WalletResponse>("/wallet/win", request)
  return isOk(res)
    ? { ok: true, balance: res.body.balance }
    : {
        ok: false,
        response: fail(502, "WIN_PENDING", "The bet was taken but the win could not be delivered"),
      }
}
