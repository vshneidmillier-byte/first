"use client"

import * as React from "react"
import { RotateCwIcon } from "lucide-react"

import type {
  MirrorsConfig,
  MirrorsRoundResponse,
  SessionResponse,
} from "@/lib/contracts/provider"
import type { MirrorsView } from "@/components/mirrors-view"
import { call, openSession, post } from "@/lib/game-client"
import { CheatBar, CheatButton, DemoBadge, useCheats, wish } from "@/lib/cheats"
import { fitCard } from "@/lib/game-fit"
import { money } from "@/lib/format"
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

// Mirror Lights, concept version: the board is PixiJS (components/mirrors-view.ts),
// drawn in code with no art yet; this component owns the session, bets and calls.

export function MirrorsGame({ token }: { token?: string }) {
  const hostRef = React.useRef<HTMLDivElement>(null)
  const viewRef = React.useRef<MirrorsView | null>(null)
  const [config, setConfig] = React.useState<MirrorsConfig | null>(null)
  const [session, setSession] = React.useState<SessionResponse | null>(null)
  const [balance, setBalance] = React.useState(0)
  const [bet, setBet] = React.useState(100)
  const [round, setRound] = React.useState<MirrorsRoundResponse | null>(null)
  const [done, setDone] = React.useState(false)
  const [spinning, setSpinning] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!token) return
    let cancelled = false
    openSession(token)
      .then(async (loaded) => {
        const loadedConfig = await call<MirrorsConfig>(`/games/${loaded.gameId}`)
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

  // the board needs the geometry from the config
  React.useEffect(() => {
    const host = hostRef.current
    if (!host || !config) return
    let cancelled = false
    import("@/components/mirrors-view")
      .then(({ createMirrorsView }) => createMirrorsView(host, config))
      .then((view) => {
        if (cancelled) return view.destroy()
        viewRef.current = view
      })
    return () => {
      cancelled = true
      viewRef.current?.destroy()
      viewRef.current = null
    }
  }, [config])

  async function spin() {
    if (!session || spinning) return
    setSpinning(true)
    setError(null)
    setRound(null)
    setDone(false)
    setBalance((current) => current - bet)
    viewRef.current?.spin()
    try {
      const answer = await post<MirrorsRoundResponse>("/mirrors/spin", {
        sessionId: session.sessionId,
        bet,
      })
      setRound(answer)
      await viewRef.current?.land(answer.path, answer.lit)
      setDone(true)
      setBalance(answer.balance)
    } catch (e) {
      viewRef.current?.halt()
      setError((e as Error).message)
      setBalance((current) => current + bet)
    } finally {
      setSpinning(false)
    }
  }

  // ---- debug cheats: play without clicking Spin --------------------------------
  const [auto, setAuto] = React.useState(false)
  async function rigged(slot: "win" | "big" | "lose") {
    if (!session || spinning) return
    await wish(session.sessionId, { slot })
    await spin()
  }
  const cheats = useCheats([
    { code: "auto", label: "spins by itself", active: auto, run: () => setAuto((on) => !on) },
    { code: "win", label: "a winning spin", run: () => rigged("win") },
    { code: "big", label: "a big win", run: () => rigged("big") },
    { code: "lose", label: "the light gets away", run: () => rigged("lose") },
  ])
  React.useEffect(() => {
    if (!auto || spinning || !session || balance < bet || error) return
    const timer = window.setTimeout(spin, 900)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- spin is this render's
  }, [auto, spinning, session, balance, bet, error])

  if (!token) {
    return (
      <Alert className="max-w-md">
        <AlertTitle>No launch token</AlertTitle>
        <AlertDescription>Open this game from a casino lobby.</AlertDescription>
      </Alert>
    )
  }

  const currency = session?.currency ?? ""
  const lit = done && round ? round.lit.length : 0
  const big = done && round!.totalWin >= bet * 20

  let message = "Spin the mirrors and follow the light."
  if (spinning && !done) message = "The mirrors are turning…"
  else if (done && round!.totalWin === 0)
    message = lit === 1 ? "One crystal is not enough. Spin again?" : "The light got away. Spin again?"
  else if (done) message = `${lit} crystals lit · ${money(round!.totalWin, currency)}`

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
        <div
          ref={hostRef}
          className="w-full"
          data-testid="mirrors-canvas"
          data-path={done ? round!.path.join(",") : ""}
          data-lit={done ? round!.lit.join(",") : ""}
        />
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
            <AlertTitle>The mirrors did not turn</AlertTitle>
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
          disabled={spinning}
        >
          {(config?.bets ?? []).map((value) => (
            <ToggleGroupItem key={value} value={String(value)}>
              {money(value, currency).replace(` ${currency}`, "")}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          size="lg"
          data-testid="spin"
          onClick={spin}
          disabled={!config || !session || spinning || balance < bet}
        >
          <RotateCwIcon data-icon="inline-start" />
          Spin
        </Button>
      </CardFooter>
      <CheatBar cheats={cheats} />
    </Card>
  )
}
