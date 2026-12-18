"use client"

import * as React from "react"
import { CloudRainIcon } from "lucide-react"

import type {
  RainConfig,
  RainRoundResponse,
  SessionResponse,
} from "@/lib/contracts/provider"
import type { RainView } from "@/components/rain-view"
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

// Rain Ridge, concept version: the board is PixiJS (components/rain-view.ts),
// drawn in code with no art yet; this component owns the session, bets and calls.

/** what is happening, for the line under the title */
type Step = "idle" | "rising" | "raining" | "folding" | "raining again" | "done"

export function RainGame({ token }: { token?: string }) {
  const hostRef = React.useRef<HTMLDivElement>(null)
  const viewRef = React.useRef<RainView | null>(null)
  const [config, setConfig] = React.useState<RainConfig | null>(null)
  const [session, setSession] = React.useState<SessionResponse | null>(null)
  const [balance, setBalance] = React.useState(0)
  const [bet, setBet] = React.useState(100)
  const [round, setRound] = React.useState<RainRoundResponse | null>(null)
  const [step, setStep] = React.useState<Step>("idle")
  const done = step === "done"
  const [spinning, setSpinning] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!token) return
    let cancelled = false
    openSession(token)
      .then(async (loaded) => {
        const loadedConfig = await call<RainConfig>(`/games/${loaded.gameId}`)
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
    import("@/components/rain-view")
      .then(({ createRainView }) => createRainView(host, config.columns))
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
    setStep("rising")
    setBalance((current) => current - bet)
    const view = viewRef.current
    try {
      const [answer] = await Promise.all([
        post<RainRoundResponse>("/rain/spin", { sessionId: session.sessionId, bet }),
        view?.sink(),
      ])
      setRound(answer)
      await view?.build(answer.heights)
      setStep("raining")
      await view?.rain(answer.first)
      if (answer.fold && answer.second) {
        setStep("folding")
        await view?.fold(answer.heights.map((h) => config!.maxHeight + 1 - h))
        setStep("raining again")
        await view?.rain(answer.second)
      }
      setStep("done")
      setBalance(answer.balance)
    } catch (e) {
      setStep("idle")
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
    { code: "lose", label: "a dry spin", run: () => rigged("lose") },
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
  const firstDrops = round ? round.first.reduce((a, b) => a + b, 0) : 0
  const big = done && round!.totalWin >= bet * 20

  const message = {
    idle: "Spin: a ridge rises and it rains. Drops saved in the dips pay.",
    rising: "The ridge is rising…",
    raining: "Rain!",
    folding: `${firstDrops} drops saved. The ridge folds: peaks become valleys…`,
    "raining again": "Rain again!",
    done: !round
      ? ""
      : round.totalWin === 0
        ? `${round.drops} ${round.drops === 1 ? "drop" : "drops"} saved, not enough to pay. Spin again?`
        : `${round.fold ? `${firstDrops} + ${round.drops - firstDrops} = ` : ""}${round.drops} drops · ${money(round.totalWin, currency)}`,
  }[step]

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
          data-testid="rain-canvas"
          data-heights={done ? round!.heights.join(",") : ""}
          data-drops={done ? round!.drops : ""}
          data-fold={done ? String(round!.fold) : ""}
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
            <AlertTitle>It did not rain</AlertTitle>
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
          <CloudRainIcon data-icon="inline-start" />
          Spin
        </Button>
      </CardFooter>
      <CheatBar cheats={cheats} />
    </Card>
  )
}
