"use client"

import * as React from "react"
import { PlayIcon, PlusIcon, SearchIcon } from "lucide-react"

import type { Casino, CatalogueGame } from "@/lib/contracts/wallet"
import type { GameType } from "@/lib/contracts/provider"
import { useCasino } from "@/hooks/use-casino"
import { money } from "@/lib/format"
import { cn } from "@/lib/utils"
import { GamePlayer } from "@/components/casinos/game-player"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

// Steam Punk Casino: what a player sees. A site header with the balance and
// the cashier, a featured game, the lobby with categories and search, and a
// footer. Nothing of the integration shows here: no transaction list, no
// launch URLs. Those are on the Test Casino page and in the flow log.

/** A cog wheel drawn in code: `teeth` trapezoids around a ring. */
function Gear({
  teeth,
  className,
  reverse,
}: {
  teeth: number
  className?: string
  reverse?: boolean
}) {
  return (
    <svg
      viewBox="-50 -50 100 100"
      aria-hidden
      className={cn(reverse ? "sp-gear-reverse" : "sp-gear", className)}
    >
      <g fill="url(#sp-brass)" stroke="#3b2409" strokeWidth={1.2}>
        {Array.from({ length: teeth }, (_, i) => (
          <path
            key={i}
            d="M-5.5 -37 L-3.5 -48 L3.5 -48 L5.5 -37 Z"
            transform={`rotate(${(360 / teeth) * i})`}
          />
        ))}
        <circle r={39} />
      </g>
      <circle r={27} fill="#2a1a0c" stroke="#3b2409" strokeWidth={1.2} />
      <g stroke="url(#sp-brass)" strokeWidth={7} strokeLinecap="round">
        <line x1={-26} x2={26} />
        <line y1={-26} y2={26} />
      </g>
      <circle r={9} fill="url(#sp-brass)" stroke="#3b2409" strokeWidth={1.2} />
      <circle r={3} fill="#2a1a0c" />
    </svg>
  )
}

const CATEGORIES: { id: "all" | GameType; label: string }[] = [
  { id: "all", label: "All games" },
  { id: "slot", label: "Slots" },
  { id: "crash", label: "Crash" },
  { id: "mines", label: "Instant" },
]

function GameTile({
  game,
  onPlay,
  onDemo,
}: {
  game: CatalogueGame
  onPlay: () => void
  onDemo: () => void
}) {
  return (
    <article className="sp-tile group flex flex-col">
      <div className="sp-frame relative overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={game.thumbnailUrl}
          alt=""
          className="sp-picture aspect-[4/3] w-full object-cover"
        />
        <span className="sp-glass" />
        {/* the two ways in: shown on hover and on keyboard focus */}
        <div className="sp-overlay absolute inset-0 flex flex-col items-center justify-center gap-2 p-3">
          <Button
            className="sp-button w-full max-w-40"
            data-testid={`game-tile-${game.id}`}
            onClick={onPlay}
          >
            <PlayIcon data-icon="inline-start" />
            Play
          </Button>
          <Button
            variant="outline"
            className="w-full max-w-40"
            data-testid={`game-demo-${game.id}`}
            onClick={onDemo}
          >
            Demo
          </Button>
        </div>
      </div>
      <div className="sp-nameplate flex flex-col items-center px-2 py-1.5">
        <span className="text-sm font-bold tracking-widest uppercase">
          {game.name}
        </span>
        <span className="text-[11px] opacity-80">{game.providerName}</span>
      </div>
    </article>
  )
}

export function SteampunkCasino({ casino }: { casino: Casino }) {
  const state = useCasino(casino.id)
  const { player, games, launched } = state
  const [category, setCategory] = React.useState<"all" | GameType>("all")
  const [search, setSearch] = React.useState("")

  const featured = games?.find((game) => game.id === "duck") ?? games?.[0]
  const shown = (games ?? []).filter(
    (game) =>
      (category === "all" || game.type === category) &&
      game.name.toLowerCase().includes(search.trim().toLowerCase())
  )
  const initials = (player?.name ?? "")
    .split(" ")
    .map((word) => word[0])
    .join("")
    .slice(0, 2)

  return (
    <div className="steampunk -m-6 flex flex-1 flex-col">
      {/* one gradient for every brass shape on the page */}
      <svg width={0} height={0} className="absolute" aria-hidden>
        <defs>
          <linearGradient id="sp-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f6dc8c" />
            <stop offset="0.45" stopColor="#b8862f" />
            <stop offset="1" stopColor="#6b4514" />
          </linearGradient>
        </defs>
      </svg>

      {/* ---- site header: logo, cashier, account ---- */}
      <header className="sp-topbar sticky top-0 z-10 flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
        <div className="flex items-center gap-3">
          <Gear teeth={10} className="size-9" />
          <span className="sp-brass-text text-xl font-bold tracking-[0.2em] uppercase">
            {casino.name}
          </span>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <div className="sp-purse flex items-center gap-2 py-1 pr-1 pl-3">
            <span className="font-mono text-sm font-bold" data-testid="operator-balance">
              {player ? money(player.balance, player.currency) : "…"}
            </span>
            <Button size="sm" className="sp-button" onClick={() => state.deposit()}>
              <PlusIcon data-icon="inline-start" />
              Deposit
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <span className="sp-avatar flex size-9 items-center justify-center text-sm font-bold">
              {initials}
            </span>
            <span className="hidden text-sm sm:block">{player?.name}</span>
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-8 p-6">
        {/* ---- featured game ---- */}
        {featured ? (
          <section className="sp-panel relative grid items-center gap-6 overflow-hidden p-6 md:grid-cols-[1fr_minmax(0,22rem)]">
            <Gear teeth={14} className="absolute -top-14 -right-12 size-48 opacity-25" />
            <Gear teeth={9} reverse className="absolute right-32 -bottom-10 size-24 opacity-25" />
            <div className="relative flex flex-col items-start gap-3">
              <span className="sp-heading text-xs">Featured machine</span>
              <h1 className="sp-brass-text text-4xl font-bold tracking-wide sm:text-5xl">
                {featured.name}
              </h1>
              <p className="max-w-md text-muted-foreground first-letter:uppercase">
                {featured.details}.
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                <Button
                  size="lg"
                  className="sp-button"
                  onClick={() => state.play(featured)}
                >
                  <PlayIcon data-icon="inline-start" />
                  Play now
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => state.play(featured, "demo")}
                >
                  Try the demo
                </Button>
              </div>
            </div>
            <div className="sp-frame relative overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={featured.thumbnailUrl}
                alt=""
                className="aspect-[4/3] w-full object-cover"
              />
              <span className="sp-glass" />
            </div>
          </section>
        ) : null}

        {/* ---- the lobby ---- */}
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ToggleGroup
              type="single"
              variant="outline"
              value={category}
              onValueChange={(next) =>
                next && setCategory(next as "all" | GameType)
              }
            >
              {CATEGORIES.map((entry) => (
                <ToggleGroupItem key={entry.id} value={entry.id}>
                  {entry.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <div className="relative w-full max-w-56">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Find a game"
                aria-label="Find a game"
                className="pl-8"
              />
            </div>
          </div>

          {state.error ? (
            <Alert variant="destructive">
              <AlertTitle>The machine would not start</AlertTitle>
              <AlertDescription>{state.error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid grid-cols-2 gap-x-5 gap-y-7 md:grid-cols-3 xl:grid-cols-5">
            {shown.map((game) => (
              <GameTile
                key={game.id}
                game={game}
                onPlay={() => state.play(game)}
                onDemo={() => state.play(game, "demo")}
              />
            ))}
          </div>
          {games && shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground italic">
              {games.length === 0
                ? "The works are quiet: no machines today."
                : "No machine by that name."}
            </p>
          ) : null}
        </section>
      </main>

      <footer className="sp-footer flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-6 py-5 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="sp-age">18+</span>
          Play for fun, stop when it stops being fun.
        </span>
        <span>{casino.tagline}</span>
        <span>A demo casino: no real money is taken or paid.</span>
      </footer>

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
  )
}
