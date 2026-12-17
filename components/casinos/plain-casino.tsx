"use client"

import { PlusIcon } from "lucide-react"

import type { Casino } from "@/lib/contracts/wallet"
import { useCasino } from "@/hooks/use-casino"
import { money } from "@/lib/format"
import { cn } from "@/lib/utils"
import { GamePlayer } from "@/components/casinos/game-player"
import { TransactionsTable } from "@/components/casinos/transactions-table"
import { PageTitle } from "@/components/page-title"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

/** The test casino: no styling of its own, just the integration on show. */
export function PlainCasino({ casino }: { casino: Casino }) {
  const state = useCasino(casino.id)
  const { player, games, launched } = state

  return (
    <>
      <PageTitle title={casino.name}>{casino.tagline}</PageTitle>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,40rem)_1fr]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>{player?.name ?? "…"}</CardTitle>
              <CardDescription>
                Player {state.playerId} · casino {casino.id}
              </CardDescription>
              <CardAction>
                <Button variant="outline" size="sm" onClick={() => state.deposit()}>
                  <PlusIcon data-icon="inline-start" />
                  Deposit 100
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              <div
                className="font-mono text-3xl font-semibold"
                data-testid="operator-balance"
              >
                {player ? money(player.balance, player.currency) : "…"}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Lobby</CardTitle>
              <CardDescription>
                {games ? `${games.length} game(s) from the core's catalogue` : "…"}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {(games ?? []).map((game) => (
                  <div
                    key={game.id}
                    className={cn(
                      "flex flex-col overflow-hidden rounded-lg border bg-card",
                      launched?.game.id === game.id && "ring-2 ring-primary"
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={game.thumbnailUrl}
                      alt=""
                      className="aspect-[4/3] w-full object-cover"
                    />
                    <div className="flex flex-col gap-0.5 p-3">
                      <span className="text-sm font-medium">{game.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {game.providerName} · RTP {(game.rtp * 100).toFixed(2)}%
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 px-3 pb-3">
                      <Button
                        size="sm"
                        data-testid={`game-tile-${game.id}`}
                        onClick={() => state.play(game)}
                      >
                        Play
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        data-testid={`game-demo-${game.id}`}
                        onClick={() => state.play(game, "demo")}
                      >
                        Demo
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              {games?.length === 0 ? (
                <span className="text-sm text-muted-foreground">
                  The core offers no games right now.
                </span>
              ) : null}
              {state.error ? (
                <Alert variant="destructive">
                  <AlertTitle>Launch failed</AlertTitle>
                  <AlertDescription>{state.error}</AlertDescription>
                </Alert>
              ) : null}
            </CardContent>
          </Card>

          {launched ? (
            <GamePlayer
              casino={casino}
              launched={launched}
              player={player}
              onClose={state.close}
              onSwitch={state.play}
            />
          ) : null}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Wallet transactions</CardTitle>
            <CardDescription>What the core asked this casino to do.</CardDescription>
          </CardHeader>
          <CardContent>
            <TransactionsTable
              transactions={state.transactions}
              empty="No transactions yet. Pick a game and play."
            />
          </CardContent>
        </Card>
      </div>
    </>
  )
}
