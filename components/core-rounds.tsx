"use client"

import type { CatalogueGame, CoreRound } from "@/lib/contracts/wallet"
import { usePoll } from "@/hooks/use-poll"
import { money, time } from "@/lib/format"
import { Badge } from "@/components/ui/badge"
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

const STATUS = {
  finished: "secondary",
  open: "outline",
  rolled_back: "destructive",
} as const

export function CoreRounds() {
  const [rounds] = usePoll<CoreRound[]>("/api/core/rounds")
  const [games] = usePoll<CatalogueGame[]>("/api/core/games", 30_000)
  const list = rounds ?? []
  const bet = list.reduce((sum, r) => sum + (r.status === "finished" ? r.bet : 0), 0)
  const win = list.reduce((sum, r) => sum + (r.status === "finished" ? r.win : 0), 0)

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-4">
        {[
          ["Rounds", String(list.length)],
          ["Bets", money(bet)],
          ["Wins", money(win)],
          ["Actual RTP", bet ? `${((win / bet) * 100).toFixed(1)}%` : "—"],
        ].map(([label, value]) => (
          <Card key={label}>
            <CardHeader>
              <CardDescription>{label}</CardDescription>
              <CardTitle className="font-mono text-2xl">{value}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Game catalogue</CardTitle>
          <CardDescription>
            Collected from each provider&apos;s game list. Operators build
            their lobby from it, and a launch is refused for a game that is not
            here.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Game</TableHead>
                <TableHead>Id</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">RTP</TableHead>
                <TableHead>Launch URL</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(games ?? []).map((game) => (
                <TableRow key={game.id}>
                  <TableCell className="font-medium">{game.name}</TableCell>
                  <TableCell className="font-mono text-xs">{game.id}</TableCell>
                  <TableCell>{game.providerName}</TableCell>
                  <TableCell>{game.type}</TableCell>
                  <TableCell className="text-right font-mono">
                    {(game.rtp * 100).toFixed(2)}%
                  </TableCell>
                  <TableCell className="font-mono text-xs">{game.launchUrl}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Round history</CardTitle>
          <CardDescription>Latest 200 rounds, all operators.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Started</TableHead>
                <TableHead>Round</TableHead>
                <TableHead>Operator</TableHead>
                <TableHead>Player</TableHead>
                <TableHead>Game</TableHead>
                <TableHead className="text-right">Bet</TableHead>
                <TableHead className="text-right">Win</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((round) => (
                <TableRow key={round.id}>
                  <TableCell className="font-mono text-xs">{time(round.startedAt)}</TableCell>
                  <TableCell className="font-mono text-xs">{round.id.slice(0, 8)}</TableCell>
                  <TableCell>{round.operatorId}</TableCell>
                  <TableCell>{round.playerId}</TableCell>
                  <TableCell>{round.gameId}</TableCell>
                  <TableCell className="text-right font-mono">{money(round.bet)}</TableCell>
                  <TableCell className="text-right font-mono">{money(round.win)}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS[round.status]}>{round.status}</Badge>
                  </TableCell>
                </TableRow>
              ))}
              {rounds?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground">
                    No rounds yet.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  )
}
