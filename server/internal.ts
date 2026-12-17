import { createHmac, timingSafeEqual } from "node:crypto"

import type {
  FlowEvent,
  Party,
  WalletError,
  WalletErrorCode,
} from "@/lib/contracts/wallet"

// Everything the modules share: signed HTTP calls between them, and the log
// of those calls (the money-flow page). No business state lives here.

type Transport = (url: string, init: RequestInit) => Promise<Response>

type Internal = {
  origin: string
  transport: Transport
  events: FlowEvent[]
  seq: number
}

const holder = globalThis as unknown as { __internal?: Internal }
const state: Internal = (holder.__internal ??= {
  origin: process.env.INTERNAL_BASE_URL ?? "",
  transport: (url, init) => fetch(url, init),
  events: [],
  seq: 0,
})

export const SECRETS = {
  providerCore: process.env.PROVIDER_CORE_SECRET ?? "dev-provider-core-secret",
}

/** Each casino shares its own secret with the core:
 *  CORE_OPERATOR_SECRET_TEST_CASINO, CORE_OPERATOR_SECRET_BRASS_COG, … */
export function operatorSecret(operatorId: string) {
  const name = `CORE_OPERATOR_SECRET_${operatorId.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`
  return process.env[name] ?? `dev-core-operator-secret-${operatorId}`
}

const CALL_TIMEOUT_MS = 3000
const MAX_EVENTS = 500

/** The modules reach each other at this origin (set from the first request). */
export function setOrigin(origin: string) {
  if (!process.env.INTERNAL_BASE_URL) state.origin = origin
}

/** Tests replace real HTTP with in-process calls. */
export function setTransport(transport: Transport) {
  state.transport = transport
}

export function sign(secret: string, body: string) {
  return createHmac("sha256", secret).update(body).digest("hex")
}

function verify(secret: string, body: string, signature: string | null) {
  if (!signature) return false
  const expected = Buffer.from(sign(secret, body))
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/** Parsed body of a signed request, or null when the signature is wrong.
 *  When the body itself says who sent it, pass a function that picks the
 *  secret from the body (null = sender unknown). */
export async function readSigned<T>(
  request: Request,
  secret: string | ((body: T) => string | null)
) {
  const text = await request.text()
  let body: T
  try {
    body = JSON.parse(text) as T
  } catch {
    return null
  }
  const expected = typeof secret === "string" ? secret : secret(body)
  if (!expected) return null
  return verify(expected, text, request.headers.get("x-signature")) ? body : null
}

export function reply(status: number, body: unknown) {
  return Response.json(body, { status })
}

export function walletError(
  code: WalletErrorCode,
  message: string,
  retryable = false
): WalletError {
  return { error: { code, message, retryable } }
}

export const badSignature = () =>
  reply(401, walletError("INVALID_SIGNATURE", "Signature does not match"))

export function record(event: Omit<FlowEvent, "id" | "at">) {
  state.events.push({ ...event, id: ++state.seq, at: new Date().toISOString() })
  if (state.events.length > MAX_EVENTS) state.events.shift()
}

export function eventsAfter(id: number) {
  return state.events.filter((event) => event.id > id)
}

export function clearEvents() {
  state.events.length = 0
}

export type CallResult<T> = { status: number; body: T | WalletError }

/** One signed call from a module to another. status 0 = no answer at all. */
export async function call<T>(
  from: Party,
  to: Party,
  path: string,
  payload: unknown,
  secret: string
): Promise<CallResult<T>> {
  const body = JSON.stringify(payload)
  const started = Date.now()
  let result: CallResult<T>
  try {
    const res = await state.transport(`${state.origin}/api/${to}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-signature": sign(secret, body),
        "x-flow-from": from,
      },
      body,
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    })
    result = { status: res.status, body: (await res.json()) as T }
  } catch (e) {
    result = {
      status: 0,
      body: walletError(
        "UPSTREAM_UNAVAILABLE",
        `${to} did not answer: ${(e as Error).message}`,
        true
      ),
    }
  }
  record({
    from,
    to,
    path,
    status: result.status,
    ms: Date.now() - started,
    request: payload,
    response: result.body,
  })
  return result
}

/** A plain read from another module (catalogue data). null = no answer. */
export async function getJson<T>(to: Party, path: string): Promise<T | null> {
  try {
    const res = await state.transport(`${state.origin}/api/${to}${path}`, {
      method: "GET",
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    })
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

export function isOk<T>(result: CallResult<T>): result is { status: 200; body: T } {
  return result.status === 200
}
