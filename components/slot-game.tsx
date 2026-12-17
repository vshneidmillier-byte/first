"use client"

import * as React from "react"
import { Volume2Icon, VolumeXIcon } from "lucide-react"

import type {
  SessionResponse,
  SlotConfig,
  SpinResponse,
} from "@/lib/contracts/provider"
import { call, openSession, post } from "@/lib/game-client"
import { createSlotAudio, type SlotAudio } from "@/lib/slot-audio"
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
import type { SlotView } from "@/components/slot-view"
import { money } from "@/lib/format"
import { CheatBar, CheatButton, DemoBadge, useCheats, wish } from "@/lib/cheats"
import { fitCard } from "@/lib/game-fit"

export function SlotGame({ token }: { token?: string }) {
  const hostRef = React.useRef<HTMLDivElement>(null)
  const viewRef = React.useRef<SlotView | null>(null)
  const audioRef = React.useRef<SlotAudio | null>(null)
  const [muted, setMuted] = React.useState(false)

  const [config, setConfig] = React.useState<SlotConfig | null>(null)
  const [session, setSession] = React.useState<SessionResponse | null>(null)
  const [balance, setBalance] = React.useState(0)
  const [bet, setBet] = React.useState(100)
  const [spinning, setSpinning] = React.useState(false)
  const [lastWin, setLastWin] = React.useState<number | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    const host = hostRef.current
    if (!host || !token) return

    // PixiJS needs the browser, so it is loaded here and never on the server.
    import("@/components/slot-view")
      .then(({ createSlotView }) =>
        createSlotView(host, {
          onReelStop: (index) => audioRef.current?.reelStop(index),
        })
      )
      .then((view) => {
        if (cancelled) view.destroy()
        else viewRef.current = view
      })

    openSession(token)
      .then(async (loadedSession) => {
        const loadedConfig = await call<SlotConfig>(
          `/games/${loadedSession.gameId}`
        )
        if (cancelled) return
        setConfig(loadedConfig)
        setSession(loadedSession)
        setBalance(loadedSession.balance)
      })
      .catch((e: Error) => !cancelled && setError(e.message))

    const audio = createSlotAudio()
    audioRef.current = audio
    setMuted(audio.isMuted())
    if (process.env.NODE_ENV !== "production")
      (window as unknown as { __slotAudio?: SlotAudio }).__slotAudio = audio

    return () => {
      cancelled = true
      viewRef.current?.destroy()
      viewRef.current = null
      audio.dispose()
      audioRef.current = null
    }
  }, [token])

  async function spin() {
    const view = viewRef.current
    if (!session || !config || !view) return
    setSpinning(true)
    setError(null)
    setLastWin(null)
    setBalance((current) => current - bet)
    audioRef.current?.unlock() // must happen inside the click
    audioRef.current?.spin()
    view.startSpin() // the reels turn while the provider decides
    try {
      const round = await post<SpinResponse>("/spin", {
        sessionId: session.sessionId,
        bet,
      })
      await view.land(round.grid, {
        lines: round.wins.map((win) =>
          config.lines[win.line].map(
            (row, reel) => [reel, row] as [number, number]
          )
        ),
        winText:
          round.totalWin > 0
            ? `${round.totalWin >= bet * 20 ? "BIG WIN" : "WIN"} ${money(round.totalWin, session.currency)}`
            : null,
        big: round.totalWin >= bet * 20,
      })
      if (round.totalWin > 0) audioRef.current?.win(round.totalWin >= bet * 20)
      setBalance(round.balance)
      setLastWin(round.totalWin)
    } catch (e) {
      audioRef.current?.silence()
      await view.stop()
      setError((e as Error).message)
      setBalance((current) => current + bet)
    } finally {
      setSpinning(false)
    }
  }

  // ---- debug cheats: play without clicking Spin ---------------------------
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
    { code: "lose", label: "a losing spin", run: () => rigged("lose") },
  ])
  React.useEffect(() => {
    if (!auto || spinning || !session || balance < bet || error) return
    const timer = window.setTimeout(spin, 450)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- spin is this render's
  }, [auto, spinning, session, balance, bet, error])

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

  return (
    <Card style={fitCard(560 / 486)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {config?.name ?? "…"}
          <DemoBadge demo={session?.demo} />
        </CardTitle>
        <CardDescription>
          3 reels, 5 lines
          {config ? ` · RTP ${(config.rtp * 100).toFixed(2)}%` : ""}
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
        <div ref={hostRef} className="w-full" data-testid="slot-canvas" />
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
              {money(bet, currency)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-muted-foreground">Win</span>
            <span className="font-mono font-medium" data-testid="win">
              {lastWin === null ? "—" : money(lastWin, currency)}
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
          disabled={spinning}
        >
          {(config?.bets ?? []).map((option) => (
            <ToggleGroupItem key={option} value={String(option)}>
              {(option / 100).toFixed(2)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          size="lg"
          onClick={spin}
          disabled={!ready || spinning || balance < bet}
        >
          {spinning ? "Spinning…" : "Spin"}
        </Button>
      </CardFooter>
      <CheatBar cheats={cheats} />
    </Card>
  )
}
