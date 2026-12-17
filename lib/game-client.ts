import type { ErrorResponse, SessionResponse } from "@/lib/contracts/provider"

// What every game client of the provider needs: its API and its session.

const API = "/api/provider"

export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "content-type": "application/json" },
  })
  const body = await res.json()
  if (!res.ok) {
    const { error } = body as ErrorResponse
    throw new Error(`${error.code}: ${error.message}`)
  }
  return body as T
}

export const post = <T>(path: string, body: unknown) =>
  call<T>(path, { method: "POST", body: JSON.stringify(body) })

const opening = new Map<string, Promise<SessionResponse>>()

/** A launch token works once. The session it bought is kept for reloads, and
 *  two callers at the same moment (React runs effects twice in dev) share one
 *  exchange instead of spending the token twice. */
export function openSession(token: string): Promise<SessionResponse> {
  let pending = opening.get(token)
  if (!pending) {
    pending = exchange(token)
    opening.set(token, pending)
  }
  return pending
}

async function exchange(token: string): Promise<SessionResponse> {
  const key = `game.session.${token}`
  const saved = window.sessionStorage.getItem(key)
  if (saved) return call<SessionResponse>(`/session/${saved}`)
  const session = await post<SessionResponse>("/session", { token })
  window.sessionStorage.setItem(key, session.sessionId)
  return session
}
