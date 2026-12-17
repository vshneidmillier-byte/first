"use client"

import * as React from "react"
import { Volume2Icon, VolumeXIcon } from "lucide-react"

import type {
  CrashConfig,
  CrashRoundResponse,
  SessionResponse,
} from "@/lib/contracts/provider"
import { createTune, type Tune } from "@/lib/duck-tune"
import { call, openSession, post } from "@/lib/game-client"
import { money } from "@/lib/format"
import { CheatBar, CheatButton, DemoBadge, useCheats, wish } from "@/lib/cheats"
import { fitCard } from "@/lib/game-fit"
import { createSfx, type SfxLoop, type SfxPlayer } from "@/lib/sfx-player"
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
import type { DuckView } from "@/components/duck-view"

const POLL_MS = 250
const SOUNDS = [
  "quack", "honk", "flap", "takeoff", "ding", "equip", "splash", "nom", "bonk",
  "zap", "whoosh", "ufo", "womp", "cashout", "coin", "note", "bass", "wind",
] as const
type Sound = (typeof SOUNDS)[number]
type Phase = "idle" | "running" | "cashed_out" | "crashed"

export function DuckGame({ token, font }: { token?: string; font: string }) {
  const hostRef = React.useRef<HTMLDivElement>(null)
  const viewRef = React.useRef<DuckView | null>(null)
  const sfxRef = React.useRef<SfxPlayer<Sound> | null>(null)
  const tuneRef = React.useRef<Tune | null>(null)
  const windRef = React.useRef<SfxLoop | null>(null)
  const [muted, setMuted] = React.useState(false)

  const [config, setConfig] = React.useState<CrashConfig | null>(null)
  const [session, setSession] = React.useState<SessionResponse | null>(null)
  const [balance, setBalance] = React.useState(0)
  const [bet, setBet] = React.useState(100)
  const [phase, setPhase] = React.useState<Phase>("idle")
  const [round, setRound] = React.useState<CrashRoundResponse | null>(null)
  const [live, setLive] = React.useState(1)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const headStart = React.useRef(0)

  // Open the session, create the canvas and the sound.
  React.useEffect(() => {
    let cancelled = false
    const host = hostRef.current
    if (!host || !token) return

    const sfx = createSfx<Sound>("/sfx/duck", SOUNDS, "duck.muted")
    sfxRef.current = sfx
    tuneRef.current = createTune(sfx)
    setMuted(sfx.isMuted())

    /** The view names a sound; two of the names are little arrangements. */
    function cue(name: string, options?: { rate?: number; volume?: number; delay?: number }) {
      if (name === "sad") {
        // a sad trombone: four notes going down, the last one long
        ;[0, -1, -2, -3].forEach((semitones, i) =>
          sfx.play("womp", {
            delay: 0.15 + i * 0.3,
            rate: 2 ** (semitones / 12) * (i === 3 ? 0.62 : 1),
            volume: 0.8,
          })
        )
      } else if (name === "win") {
        sfx.play("cashout")
        sfx.play("quack", { delay: 0.5, rate: 1.2 })
        sfx.play("quack", { delay: 0.68, rate: 1.5 })
        for (let i = 0; i < 8; i++)
          sfx.play("coin", { delay: 0.1 + i * 0.11, rate: 1 + i * 0.05 })
      } else if ((SOUNDS as readonly string[]).includes(name)) {
        sfx.play(name as Sound, options)
      }
    }

    import("@/components/duck-view")
      .then(({ createDuckView }) => createDuckView(host, { cue }, font))
      .then((view) => {
        if (cancelled) return view.destroy()
        viewRef.current = view
        if (process.env.NODE_ENV !== "production")
          Object.assign(window, { __duckView: view, __duckSfx: sfx })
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

    return () => {
      cancelled = true
      viewRef.current?.destroy()
      viewRef.current = null
      tuneRef.current?.stop()
      windRef.current?.stop()
      sfx.dispose()
      sfxRef.current = null
    }
  }, [token, font])

  const growth = config?.growthPerSecond ?? 0.15
  const roundId = round?.roundId
  const sessionId = session?.sessionId

  const finish = React.useCallback((ended: CrashRoundResponse) => {
    setRound(ended)
    setPhase(ended.status as Phase)
    setBalance(ended.balance)
    setLive(ended.multiplier)
    tuneRef.current?.stop()
    windRef.current?.stop()
    windRef.current = null
    if (ended.status === "crashed") viewRef.current?.crash(ended.multiplier)
    else viewRef.current?.cashOut(ended.multiplier)
  }, [])

  // While the duck flies: the multiplier comes from a local clock, and the
  // provider is asked a few times a second whether the flight is over.
  React.useEffect(() => {
    if (phase !== "running" || !roundId || !sessionId) return
    let active = true
    const startedAt = performance.now() - headStart.current

    let frame = requestAnimationFrame(function draw() {
      if (!active) return
      const seconds = (performance.now() - startedAt) / 1000
      const multiplier = Math.floor(Math.exp(growth * seconds) * 100) / 100
      viewRef.current?.setMultiplier(multiplier)
      tuneRef.current?.setMultiplier(multiplier)
      const lift = Math.min(1, Math.log(multiplier) / Math.log(20))
      windRef.current?.set({ rate: 0.8 + lift * 0.9, volume: 0.12 + lift * 0.3 })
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
    if (!session || !viewRef.current) return
    sfxRef.current?.unlock() // must happen inside the click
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
      viewRef.current.start(started.multiplier)
      tuneRef.current?.start()
      windRef.current?.stop()
      windRef.current = sfxRef.current?.loop("wind", { rate: 0.8, volume: 0.1 }) ?? null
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
    // one code per ending of the story
    { code: "nofly", label: "never takes off", run: () => rigged(1) },
    { code: "bread", label: "ends at ×1.3: bread", run: () => rigged(1.3) },
    { code: "goose", label: "ends at ×2.2: goose", run: () => rigged(2.2) },
    { code: "storm", label: "from ×4, ends at ×5.5: lightning", run: () => rigged(5.5, 4) },
    { code: "jet", label: "from ×9, ends at ×12: jet", run: () => rigged(12, 9) },
    { code: "ufo", label: "from ×19, ends at ×25: saucer", run: () => rigged(25, 19) },
    { code: "space", label: "from ×19, a long flight", run: () => rigged(1000, 19) },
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
          Open the game from a casino lobby: the operator asks the core for a
          launch URL with a one-time token.
        </AlertDescription>
      </Alert>
    )
  }

  const currency = session?.currency ?? ""
  const ready = Boolean(session && config)
  const running = phase === "running"
  const outcome =
    phase === "crashed"
      ? `The flight ended at ×${round?.crashPoint?.toFixed(2)}`
      : phase === "cashed_out"
        ? `Ducked out at ×${round?.multiplier.toFixed(2)} · the flight would have ended at ×${round?.crashPoint?.toFixed(2)}`
        : running
          ? "Duck out before something happens"
          : "Place a bet and the duck takes off"

  return (
    <Card style={fitCard(576 / 360)}>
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
              sfxRef.current?.unlock()
              sfxRef.current?.setMuted(!muted)
              setMuted(!muted)
            }}
          >
            {muted ? <VolumeXIcon /> : <Volume2Icon />}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4">
        <div ref={hostRef} className="w-full" data-testid="duck-canvas" />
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
            Duck out {round ? money(Math.floor(round.bet * live)) : ""}
          </Button>
        ) : (
          <Button
            size="lg"
            onClick={() => start()}
            disabled={!ready || busy || balance < bet}
          >
            Fly
          </Button>
        )}
      </CardFooter>
      <CheatBar cheats={cheats} />
    </Card>
  )
}
