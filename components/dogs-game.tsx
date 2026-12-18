"use client"

import * as React from "react"
import { BellRingIcon } from "lucide-react"

import type {
  DogCell,
  DogsConfig,
  DogsRoundResponse,
  SessionResponse,
} from "@/lib/contracts/provider"
import { call, openSession, post } from "@/lib/game-client"
import { CheatBar, CheatButton, DemoBadge, sleep, useCheats, wish } from "@/lib/cheats"
import { fitCard } from "@/lib/game-fit"
import { money } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

// Dog Houses, concept version: plain HTML and emoji, no art yet.
// Ring the bell; the houses open one by one; a winning breed lights up.

const LOOK: Record<DogCell, { face: string; name: string }> = {
  sleep: { face: "💤", name: "asleep" },
  puppy: { face: "🐶", name: "Puppy" },
  hound: { face: "🐕", name: "Hound" },
  poodle: { face: "🐩", name: "Poodle" },
  golden: { face: "🦮", name: "Golden" },
  wolf: { face: "🐺", name: "Wolf?!" },
}

/** One house opens every this many ms after the answer comes. */
const OPEN_MS = 140

export function DogsGame({ token }: { token?: string }) {
  const [config, setConfig] = React.useState<DogsConfig | null>(null)
  const [session, setSession] = React.useState<SessionResponse | null>(null)
  const [balance, setBalance] = React.useState(0)
  const [bet, setBet] = React.useState(100)
  const [round, setRound] = React.useState<DogsRoundResponse | null>(null)
  /** how many houses are open so far, for the one-by-one reveal */
  const [open, setOpen] = React.useState(0)
  const [ringing, setRinging] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!token) return
    let cancelled = false
    openSession(token)
      .then(async (loaded) => {
        const loadedConfig = await call<DogsConfig>(`/games/${loaded.gameId}`)
        if (cancelled) return
        setConfig(loadedConfig)
        setSession(loaded)
        setBalance(loaded.balance)
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [token])

  async function ring() {
    if (!session || ringing) return
    setRinging(true)
    setError(null)
    setRound(null)
    setOpen(0)
    setBalance((current) => current - bet)
    try {
      const answer = await post<DogsRoundResponse>("/dogs/ring", {
        sessionId: session.sessionId,
        bet,
      })
      setRound(answer)
      for (let i = 1; i <= answer.yard.length; i++) {
        await sleep(OPEN_MS)
        setOpen(i)
      }
      setBalance(answer.balance)
    } catch (e) {
      setError((e as Error).message)
      setBalance((current) => current + bet)
    } finally {
      setRinging(false)
    }
  }

  // ---- debug cheats: play without clicking the bell --------------------------
  const [auto, setAuto] = React.useState(false)
  async function rigged(slot: "win" | "big" | "lose") {
    if (!session || ringing) return
    await wish(session.sessionId, { slot })
    await ring()
  }
  const cheats = useCheats([
    { code: "auto", label: "rings by itself", active: auto, run: () => setAuto((on) => !on) },
    { code: "win", label: "a winning ring", run: () => rigged("win") },
    { code: "big", label: "a big win", run: () => rigged("big") },
    { code: "lose", label: "nobody wins", run: () => rigged("lose") },
  ])
  React.useEffect(() => {
    if (!auto || ringing || !session || balance < bet || error) return
    const timer = window.setTimeout(ring, 900)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ring is this render's
  }, [auto, ringing, session, balance, bet, error])

  if (!token) {
    return (
      <Alert className="max-w-md">
        <AlertTitle>No launch token</AlertTitle>
        <AlertDescription>Open this game from a casino lobby.</AlertDescription>
      </Alert>
    )
  }

  const done = Boolean(round) && open === round?.yard.length
  const winning = new Set(done ? round!.wins.flatMap((win) => win.cells) : [])
  const big = done && round!.totalWin >= bet * 20
  const currency = session?.currency ?? ""

  let message = "Ring the bell and see who wakes up."
  if (ringing && !done) message = "Ding dong…"
  else if (done && round!.totalWin === 0) message = "Nobody wants to play. Ring again?"
  else if (done)
    message = round!.wins
      .map((win) => `${win.cells.length} × ${LOOK[win.dog].name} ${money(win.amount, currency)}`)
      .join(" · ")

  return (
    <Card style={fitCard(1)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {config?.name ?? "…"}
          <DemoBadge demo={session?.demo} />
        </CardTitle>
        <CardDescription data-testid="outcome">{message}</CardDescription>
        <CardAction className="flex gap-1">
          <CheatButton cheats={cheats} />
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-3" data-testid="yard">
          {Array.from({ length: config?.houses ?? 9 }, (_, i) => {
            const cell = round && i < open ? round.yard[i] : null
            return (
              <div
                key={i}
                data-testid={`house-${i}`}
                data-cell={cell ?? "closed"}
                className={cn(
                  "relative flex aspect-square flex-col items-center justify-end rounded-lg border-2 bg-muted pb-2 transition-all",
                  winning.has(i) && "border-primary bg-primary/15 shadow-lg",
                  done && cell === "sleep" && "opacity-50"
                )}
              >
                {/* the roof */}
                <div className="absolute -top-px left-1/2 h-0 w-0 -translate-x-1/2 border-x-[3.2rem] border-b-[1.6rem] border-x-transparent border-b-border" />
                <span className={cn("text-5xl", cell && cell !== "sleep" && "animate-bounce")}>
                  {cell ? LOOK[cell].face : "🏠"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {cell ? LOOK[cell].name : "zzz"}
                </span>
              </div>
            )
          })}
        </div>
        {big ? (
          <p className="text-center text-2xl font-bold text-primary">
            BIG WIN {money(round!.totalWin, currency)}
          </p>
        ) : null}
        <div className="grid grid-cols-3 text-center text-sm">
          <div>
            <div className="text-muted-foreground">Balance</div>
            <div className="font-mono" data-testid="balance">
              {money(balance, currency)}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">Bet</div>
            <div className="font-mono">{money(bet, currency)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Win</div>
            <div className="font-mono" data-testid="win">
              {done ? money(round!.totalWin, currency) : "–"}
            </div>
          </div>
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>The bell did not ring</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>

      <CardFooter className="justify-between gap-3">
        <ToggleGroup
          type="single"
          variant="outline"
          value={String(bet)}
          onValueChange={(next) => next && setBet(Number(next))}
          disabled={ringing}
        >
          {(config?.bets ?? []).map((value) => (
            <ToggleGroupItem key={value} value={String(value)}>
              {money(value, currency).replace(` ${currency}`, "")}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          size="lg"
          data-testid="ring"
          onClick={ring}
          disabled={!config || !session || ringing || balance < bet}
        >
          <BellRingIcon data-icon="inline-start" />
          Ring the bell
        </Button>
      </CardFooter>
      <CheatBar cheats={cheats} />
    </Card>
  )
}
