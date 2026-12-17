"use client"

import * as React from "react"

import type {
  CatalogueGame,
  LaunchResponse,
  OperatorTransaction,
  PlayMode,
  Player,
} from "@/lib/contracts/wallet"
import { usePoll } from "@/hooks/use-poll"

export type LaunchedGame = { game: CatalogueGame; url: string; mode: PlayMode }

/** Everything a casino's lobby page needs, whatever it looks like. */
export function useCasino(operatorId: string, playerId = "player-1") {
  const api = `/api/operator/${operatorId}`
  const [player, refreshPlayer] = usePoll<Player>(`${api}/players/${playerId}`)
  const [transactions] = usePoll<OperatorTransaction[]>(
    `${api}/players/${playerId}/transactions`
  )
  const [games] = usePoll<CatalogueGame[]>(`${api}/games`, 30_000)
  const [launched, setLaunched] = React.useState<LaunchedGame | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const post = (path: string, body: unknown) =>
    fetch(`${api}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })

  /** Open a game for real money, or as a demo on play money. */
  async function play(game: CatalogueGame, mode: PlayMode = "real") {
    setError(null)
    const res = await post("/launch", { playerId, gameId: game.id, mode })
    const body = await res.json()
    if (!res.ok) {
      setError(`${body.error?.code}: ${body.error?.message}`)
      return
    }
    setLaunched({ game, url: (body as LaunchResponse).launchUrl, mode })
  }

  async function deposit(amount = 10_000) {
    await post(`/players/${playerId}/deposit`, { amount })
    refreshPlayer()
  }

  return {
    playerId,
    player,
    transactions,
    games,
    launched,
    error,
    play,
    close: () => setLaunched(null),
    deposit,
  }
}

export type CasinoState = ReturnType<typeof useCasino>
