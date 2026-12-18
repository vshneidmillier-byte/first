"use client"

import * as React from "react"

import type { GameConfig, GameSummary } from "@/lib/contracts/provider"
import { usePoll } from "@/hooks/use-poll"
import { GLYPH, money } from "@/lib/format"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

function GameDetails({ id }: { id: string }) {
  const [config] = usePoll<GameConfig>(`/api/provider/games/${id}`, 60_000)
  if (!config) return null

  if (config.type === "crash") {
    return (
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{config.name}</CardTitle>
          <CardDescription>
            RTP {(config.rtp * 100).toFixed(2)}% at any cash-out point
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">Bets: </span>
            {config.bets.map((bet) => money(bet, config.currency)).join(" · ")}
          </div>
          <div>
            <span className="text-muted-foreground">Multiplier: </span>
            <span className="font-mono">
              e^({config.growthPerSecond} × seconds)
            </span>
            , ×2 after {(Math.log(2) / config.growthPerSecond).toFixed(1)} s, up
            to ×{config.maxMultiplier}
          </div>
          <div>
            <span className="text-muted-foreground">Crash point: </span>
            chance to reach ×m is {config.rtp.toFixed(2)} / m;{" "}
            {((1 - config.rtp) * 100).toFixed(0)}% of rounds crash at ×1.00
          </div>
          <div>
            <span className="text-muted-foreground">Win: </span>
            bet × multiplier at cash-out, on the server&apos;s clock
          </div>
        </CardContent>
      </Card>
    )
  }

  if ("fold" in config) {
    return (
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{config.name}</CardTitle>
          <CardDescription>
            {config.columns} columns, heights 1…{config.maxHeight} · RTP{" "}
            {(config.rtp * 100).toFixed(2)}% (exact)
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">Bets: </span>
            {config.bets.map((bet) => money(bet, config.currency)).join(" · ")}
          </div>
          <div>
            <span className="text-muted-foreground">Rain: </span>
            water stays in the dips between higher columns; each cell is a drop. In{" "}
            {config.fold}% of spins the relief folds over (peaks become valleys) and it rains
            again; drops add up
          </div>
          <div>
            <span className="text-muted-foreground">Drops 0…{config.pays.length - 1}: </span>
            <span className="font-mono">{config.pays.map((m) => `×${m}`).join("  ")}</span>
          </div>
        </CardContent>
      </Card>
    )
  }

  if ("crystals" in config) {
    return (
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{config.name}</CardTitle>
          <CardDescription>
            {config.mirrors.length} mirrors, {config.crystals.length} crystals · RTP{" "}
            {(config.rtp * 100).toFixed(2)}% (exact)
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">Bets: </span>
            {config.bets.map((bet) => money(bet, config.currency)).join(" · ")}
          </div>
          <div>
            <span className="text-muted-foreground">Light: </span>
            hits a random mirror, then after each mirror leaves the ring with {config.escape}%
            or goes on to another one, {config.maxHits} mirrors at most
          </div>
          <div>
            <span className="text-muted-foreground">Crystals lit 0…{config.crystals.length}: </span>
            <span className="font-mono">{config.pays.map((m) => `×${m}`).join("  ")}</span>
          </div>
        </CardContent>
      </Card>
    )
  }

  if ("houses" in config) {
    return (
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{config.name}</CardTitle>
          <CardDescription>
            {config.houses} dog houses · RTP {(config.rtp * 100).toFixed(2)}% (exact)
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">Bets: </span>
            {config.bets.map((bet) => money(bet, config.currency)).join(" · ")}
          </div>
          <div>
            <span className="text-muted-foreground">Each house: </span>
            {Object.entries(config.odds)
              .map(([cell, odds]) => `${cell} ${odds}%`)
              .join(" · ")}
          </div>
          {Object.entries(config.pays).map(([dog, pays]) => (
            <div key={dog}>
              <span className="text-muted-foreground">{dog} ×3…×9: </span>
              <span className="font-mono">{pays.map((m) => `×${m}`).join("  ")}</span>
            </div>
          ))}
          <div>
            <span className="text-muted-foreground">Win: </span>
            3 or more dogs of a breed anywhere, × the bet; breeds add up
          </div>
        </CardContent>
      </Card>
    )
  }

  if (config.type === "mines") {
    return (
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{config.name}</CardTitle>
          <CardDescription>
            RTP {(config.rtp * 100).toFixed(2)}% at any cash-out point
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">Bets: </span>
            {config.bets.map((bet) => money(bet, config.currency)).join(" · ")}
          </div>
          <div>
            <span className="text-muted-foreground">Board: </span>
            {config.cells} cells, {config.minesOptions.join(" / ")} mines
          </div>
          {config.minesOptions.map((mines) => (
            <div key={mines}>
              <span className="text-muted-foreground">{mines} mines pay: </span>
              <span className="font-mono">
                {config.multipliers[mines]
                  .slice(0, 5)
                  .map((m) => `×${m.toFixed(2)}`)
                  .join("  ")}{" "}
                … ×{config.multipliers[mines].at(-1)?.toFixed(2)}
              </span>
            </div>
          ))}
          <div>
            <span className="text-muted-foreground">Win: </span>
            bet × multiplier at cash-out; a mine pays nothing
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{config.name}</CardTitle>
          <CardDescription>
            {config.lines.length} lines · RTP {(config.rtp * 100).toFixed(3)}%
            (exact)
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">Bets: </span>
            {config.bets.map((bet) => money(bet, config.currency)).join(" · ")}
          </div>
          <div>
            <span className="text-muted-foreground">
              Lines (row on each reel):{" "}
            </span>
            <span className="font-mono">
              {config.lines.map((line) => line.join("-")).join("  ")}
            </span>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Paytable</CardTitle>
          <CardDescription>
            Three of a kind on a line, in line bets.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Symbol</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Pays</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {config.symbols.map((symbol) => (
                <TableRow key={symbol}>
                  <TableCell className="text-lg">{GLYPH[symbol]}</TableCell>
                  <TableCell>{symbol}</TableCell>
                  <TableCell className="text-right font-mono">
                    ×{config.pays[symbol]}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

export function ProviderGames() {
  const [games] = usePoll<GameSummary[]>("/api/provider/games", 60_000)
  const [picked, setPicked] = React.useState<string | null>(null)
  const selected = picked ?? games?.[0]?.id ?? null

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Games</CardTitle>
          <CardDescription>
            What this provider publishes to the core. Click a game for its
            details.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Game</TableHead>
                <TableHead>Id</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Details</TableHead>
                <TableHead className="text-right">RTP</TableHead>
                <TableHead>Bets</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(games ?? []).map((game) => (
                <TableRow
                  key={game.id}
                  className="cursor-pointer"
                  data-state={game.id === selected ? "selected" : undefined}
                  onClick={() => setPicked(game.id)}
                >
                  <TableCell className="font-medium">{game.name}</TableCell>
                  <TableCell className="font-mono text-xs">{game.id}</TableCell>
                  <TableCell>{game.type}</TableCell>
                  <TableCell>{game.details}</TableCell>
                  <TableCell className="text-right font-mono">
                    {(game.rtp * 100).toFixed(2)}%
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {game.bets.map((bet) => money(bet)).join(" · ")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {selected ? <GameDetails key={selected} id={selected} /> : null}
    </>
  )
}
