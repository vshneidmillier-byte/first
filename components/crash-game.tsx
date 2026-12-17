"use client"

import * as React from "react"
import { Volume2Icon, VolumeXIcon } from "lucide-react"

import type {
  CrashConfig,
  CrashRoundResponse,
  SessionResponse,
} from "@/lib/contracts/provider"
import { createCrashAudio, type CrashAudio } from "@/lib/crash-audio"
import { call, openSession, post } from "@/lib/game-client"
import { money } from "@/lib/format"
import { CheatBar, CheatButton, DemoBadge, useCheats, wish } from "@/lib/cheats"
import { fitCard } from "@/lib/game-fit"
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
import type { CrashPhase, CrashView } from "@/components/crash-view"

const POLL_MS = 250

export function CrashGame({ token }: { token?: string }) {
  const hostRef = React.useRef<HTMLDivElement>(null)
  const viewRef = React.useRef<CrashView | null>(null)
  const audioRef = React.useRef<CrashAudio | null>(null)
  const [muted, setMuted] = React.useState(false)

  const [config, setConfig] = React.useState<CrashConfig | null>(null)
  const [session, setSession] = React.useState<SessionResponse | null>(null)
  const [balance, setBalance] = React.useState(0)
  const [bet, setBet] = React.useState(100)
  const [phase, setPhase] = React.useState<CrashPhase>("idle")
  const [round, setRound] = React.useState<CrashRoundResponse | null>(null)
  const [live, setLive] = React.useState(1)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const headStart = React.useRef(0)

  // Open the session and create the canvas.
  React.useEffect(() => {
    let cancelled = false
    const host = hostRef.current
    if (!host || !token) return

    import("@/components/crash-view")
      .then(({ createCrashView }) => createCrashView(host))
      .then((view) => {
        if (cancelled) view.destroy()
        else viewRef.current = view
      })

    openSession(token)
      .then(async (loadedSession) => {
        const loadedConfig = await call<CrashConfig>(
          `/games/${loadedSession.gameId}`
        )
        if (cancelled) return
        setConfig(loadedConfig)
        setSession(loadedSession)
        setBalance(loadedSession.balance)
      })
      .catch((e: Error) => !cancelled && setError(e.message))

    const audio = createCrashAudio()
    audioRef.current = audio
    setMuted(audio.isMuted())
    if (process.env.NODE_ENV !== "production")
      (window as unknown as { __crashAudio?: CrashAudio }).__crashAudio = audio

    return () => {
      cancelled = true
      viewRef.current?.destroy()
      viewRef.current = null
      audio.dispose()
      audioRef.current = null
    }
  }, [token])

  const growth = config?.growthPerSecond ?? 0.15
  const roundId = round?.roundId
  const sessionId = session?.sessionId

  const finish = React.useCallback(
    (ended: CrashRoundResponse) => {
      setRound(ended)
      setPhase(ended.status)
      setBalance(ended.balance)
      setLive(ended.multiplier)
      viewRef.current?.render(ended.multiplier, ended.status, growth)
      if (ended.status === "crashed") audioRef.current?.crash()
      else audioRef.current?.cashOut()
    },
    [growth]
  )

  // While a round runs: draw the multiplier from a local clock, and ask the
  // provider a few times a second whether it has crashed.
  React.useEffect(() => {
    if (phase !== "running" || !roundId || !sessionId) return
    let active = true
    const startedAt = performance.now() - headStart.current

    let frame = requestAnimationFrame(function draw() {
      if (!active) return
      const seconds = (performance.now() - startedAt) / 1000
      const multiplier = Math.floor(Math.exp(growth * seconds) * 100) / 100
      viewRef.current?.render(multiplier, "running", growth)
      audioRef.current?.setMultiplier(multiplier)
      setLive(multiplier)
      frame = requestAnimationFrame(draw)
    })

    const timer = window.setInterval(() => {
      call<CrashRoundResponse>(`/crash/round/${sessionId}/${roundId}`)
        .then((latest) => {
          if (active && latest.status !== "running") finish(latest)
        })
        .catch(() => undefined)
    }, POLL_MS)

    return () => {
      active = false
      cancelAnimationFrame(frame)
      window.clearInterval(timer)
    }
  }, [phase, roundId, sessionId, growth, finish])

  async function start(cheat?: { crashAt: number; startAt?: number }) {
    if (!session) return
    audioRef.current?.unlock() // must happen inside the click
    setBusy(true)
    setError(null)
    try {
      if (cheat) await wish(session.sessionId, cheat)
      const started = await post<CrashRoundResponse>("/crash/start", {
        sessionId: session.sessionId,
        bet,
      })
      setRound(started)
      setBalance(started.balance)
      setLive(started.multiplier)
      headStart.current = started.elapsedMs // not 0 when a cheat gave a head start
      setPhase("running")
      audioRef.current?.start()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function cashOut() {
    if (!session || !round) return
    setBusy(true)
    try {
      finish(
        await post<CrashRoundResponse>("/crash/cashout", {
          sessionId: session.sessionId,
          roundId: round.roundId,
        })
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // ---- debug cheats: play without clicking -----------------------------------
  const [auto, setAuto] = React.useState(false)
  const cashing = React.useRef(false)
  const idle = phase !== "running" && Boolean(session && config) && !busy
  const rigged = (crashAt: number, startAt?: number) => {
    if (idle) void start({ crashAt, startAt })
  }
  const cheats = useCheats([
    { code: "auto", label: "bets and takes ×1.5 by itself", active: auto, run: () => setAuto((on) => !on) },
    { code: "x1", label: "crashes at once", run: () => rigged(1) },
    { code: "low", label: "crashes at ×1.4", run: () => rigged(1.4) },
    { code: "x5", label: "from ×4, crashes at ×5.5", run: () => rigged(5.5, 4) },
    { code: "x50", label: "from ×35, crashes at ×50", run: () => rigged(50, 35) },
    { code: "long", label: "a flight that lasts", run: () => rigged(1000) },
  ])
  React.useEffect(() => {
    if (!auto || !idle || balance < bet || error) return
    // after a round, leave its ending on screen for a moment
    const timer = window.setTimeout(() => start(), phase === "idle" ? 300 : 2400)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start is this render's
  }, [auto, idle, phase, balance, bet, error])
  React.useEffect(() => {
    if (phase !== "running") cashing.current = false
    else if (auto && live >= 1.5 && !cashing.current) {
      cashing.current = true
      void cashOut()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cashOut is this render's
  }, [auto, phase, live])

  if (!token) {
    return (
      <Alert className="max-w-xl">
        <AlertTitle>No launch token</AlertTitle>
        <AlertDescription>
          Open the game from the operator lobby: the operator asks the core for
          a launch URL with a one-time token.
        </AlertDescription>
      </Alert>
    )
  }

  const currency = session?.currency ?? ""
  const ready = Boolean(session && config)
  const running = phase === "running"
  const outcome =
    phase === "crashed"
      ? `Crashed at ×${round?.crashPoint?.toFixed(2)}`
      : phase === "cashed_out"
        ? `Cashed out at ×${round?.multiplier.toFixed(2)} · it crashed at ×${round?.crashPoint?.toFixed(2)}`
        : running
          ? "Cash out before it crashes"
          : "Place a bet to start"

  return (
    <Card style={fitCard(560 / 360)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {config?.name ?? "…"}
          <DemoBadge demo={session?.demo} />
        </CardTitle>
        <CardDescription>
          {config ? `RTP ${(config.rtp * 100).toFixed(2)}% · ` : ""}
          <span data-testid="outcome">{outcome}</span>
        </CardDescription>
        <CardAction className="flex gap-1">
          <CheatButton cheats={cheats} />
          <Button
            variant="ghost"
            size="icon"
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
            onClick={() => {
              audioRef.current?.unlock()
              audioRef.current?.setMuted(!muted)
              setMuted(!muted)
            }}
          >
            {muted ? <VolumeXIcon /> : <Volume2Icon />}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4">
        <div ref={hostRef} className="w-full" data-testid="crash-canvas" />
        <div className="grid w-full grid-cols-3 gap-4 text-center text-sm">
          <div className="flex flex-col">
            <span className="text-muted-foreground">Balance</span>
            <span className="font-mono font-medium" data-testid="balance">
              {ready ? money(balance, currency) : "…"}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-muted-foreground">Bet</span>
            <span className="font-mono font-medium">
              {money(running && round ? round.bet : bet, currency)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-muted-foreground">Win</span>
            <span className="font-mono font-medium" data-testid="win">
              {phase === "idle" || running || !round
                ? "—"
                : money(round.totalWin, currency)}
            </span>
          </div>
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
      <CardFooter className="flex flex-wrap items-center justify-between gap-4">
        <ToggleGroup
          type="single"
          variant="outline"
          value={String(bet)}
          onValueChange={(value) => value && setBet(Number(value))}
          disabled={running || busy}
        >
          {(config?.bets ?? []).map((option) => (
            <ToggleGroupItem key={option} value={String(option)}>
              {(option / 100).toFixed(2)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {running ? (
          <Button size="lg" onClick={cashOut} disabled={busy}>
            Cash out {round ? money(Math.floor(round.bet * live)) : ""}
          </Button>
        ) : (
          <Button
            size="lg"
            onClick={() => start()}
            disabled={!ready || busy || balance < bet}
          >
            Bet
          </Button>
        )}
      </CardFooter>
      <CheatBar cheats={cheats} />
    </Card>
  )
}
