"use client"

import * as React from "react"
import { Volume2Icon, VolumeXIcon } from "lucide-react"

import type {
  MinesConfig,
  MinesRoundResponse,
  SessionResponse,
} from "@/lib/contracts/provider"
import { call, openSession, post } from "@/lib/game-client"
import { money } from "@/lib/format"
import { CheatBar, CheatButton, DemoBadge, sleep, useCheats } from "@/lib/cheats"
import { fitCard } from "@/lib/game-fit"
import { createSfx, type SfxPlayer } from "@/lib/sfx-player"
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
import type { MinesView } from "@/components/mines-view"

const SOUNDS = ["start", "pick", "gem", "bomb", "cashout", "lose", "hover"] as const
type Sound = (typeof SOUNDS)[number]

export function MinesGame({ token, font }: { token?: string; font: string }) {
  const hostRef = React.useRef<HTMLDivElement>(null)
  const viewRef = React.useRef<MinesView | null>(null)
  const sfxRef = React.useRef<SfxPlayer<Sound> | null>(null)
  // what the canvas's click handler needs, always current
  const live = React.useRef<{
    session: SessionResponse | null
    round: MinesRoundResponse | null
    busy: boolean
  }>({ session: null, round: null, busy: false })

  const [config, setConfig] = React.useState<MinesConfig | null>(null)
  const [session, setSession] = React.useState<SessionResponse | null>(null)
  const [balance, setBalance] = React.useState(0)
  const [bet, setBet] = React.useState(100)
  const [mines, setMines] = React.useState(3)
  const [round, setRound] = React.useState<MinesRoundResponse | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [muted, setMuted] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const running = round?.status === "running"

  function apply(next: MinesRoundResponse) {
    live.current.round = next
    setRound(next)
    setBalance(next.balance)
    viewRef.current?.setMultiplier(
      `x${next.multiplier.toFixed(2)}`,
      next.nextMultiplier ? `x${next.nextMultiplier.toFixed(2)}` : null,
      next.revealed.length
    )
  }

  /** The round is over, one way or the other. */
  function end(next: MinesRoundResponse) {
    const view = viewRef.current
    view?.setActive(false)
    if (next.status === "cashed_out") {
      view?.celebrate()
      sfxRef.current?.play("cashout")
    }
    view?.showRest(next.mineCells ?? [])
  }

  async function pick(cell: number) {
    const { session: current, round: at } = live.current
    if (!current || at?.status !== "running" || live.current.busy) return
    live.current.busy = true
    sfxRef.current?.play("pick")
    try {
      const next = await post<MinesRoundResponse>("/mines/reveal", {
        sessionId: current.sessionId,
        roundId: at.roundId,
        cell,
      })
      if (next.hit === cell) {
        viewRef.current?.revealMine(cell)
        sfxRef.current?.play("bomb")
        sfxRef.current?.play("lose", { delay: 0.45 })
      } else if (next.revealed.includes(cell)) {
        viewRef.current?.revealGem(cell, `x${next.multiplier.toFixed(2)}`)
        // each gem of a streak sounds one semitone higher than the last
        const step = Math.min(next.revealed.length - 1, 14)
        sfxRef.current?.play("gem", { rate: 2 ** (step / 12) })
      }
      apply(next)
      if (next.status !== "running") end(next)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      live.current.busy = false
    }
  }
  const pickRef = React.useRef(pick)
  React.useEffect(() => {
    pickRef.current = pick
  })

  // Open the session and create the canvas.
  React.useEffect(() => {
    let cancelled = false
    const host = hostRef.current
    if (!host || !token) return

    const sfx = createSfx<Sound>("/sfx/mines", SOUNDS, "mines.muted")
    sfxRef.current = sfx
    setMuted(sfx.isMuted())
    if (process.env.NODE_ENV !== "production")
      (window as unknown as { __minesSfx?: SfxPlayer<Sound> }).__minesSfx = sfx

    import("@/components/mines-view")
      .then(({ createMinesView }) =>
        createMinesView(
          host,
          {
            onPick: (cell) => void pickRef.current(cell),
            onHover: () => sfx.play("hover"),
          },
          font
        )
      )
      .then((view) => {
        if (cancelled) return view.destroy()
        viewRef.current = view
        view.setMultiplier("x1.00", null, 0)
      })

    openSession(token)
      .then(async (loadedSession) => {
        const loadedConfig = await call<MinesConfig>(
          `/games/${loadedSession.gameId}`
        )
        if (cancelled) return
        live.current.session = loadedSession
        setConfig(loadedConfig)
        setSession(loadedSession)
        setBalance(loadedSession.balance)
        setMines(loadedConfig.minesOptions[0])
      })
      .catch((e: Error) => !cancelled && setError(e.message))

    return () => {
      cancelled = true
      viewRef.current?.destroy()
      viewRef.current = null
      sfx.dispose()
      sfxRef.current = null
    }
  }, [token, font])

  async function start() {
    if (!session || !viewRef.current) return
    sfxRef.current?.unlock() // must happen inside the click
    setBusy(true)
    setError(null)
    try {
      const next = await post<MinesRoundResponse>("/mines/start", {
        sessionId: session.sessionId,
        bet,
        mines,
      })
      viewRef.current.reset()
      viewRef.current.setActive(true)
      sfxRef.current?.play("start")
      apply(next)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function cashOut() {
    const at = live.current.round // not the state: autoplay calls this from a loop
    if (!session || !at) return
    setBusy(true)
    try {
      const next = await post<MinesRoundResponse>("/mines/cashout", {
        sessionId: session.sessionId,
        roundId: at.roundId,
      })
      apply(next)
      end(next)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // ---- debug cheats: play without clicking -----------------------------------
  const [auto, setAuto] = React.useState(false)
  const autoOn = React.useRef(false)
  const isRunning = () => live.current.round?.status === "running"

  /** Where the mines are; also marks them on the board. */
  async function peek() {
    const { session: current, round: at } = live.current
    if (!current || at?.status !== "running") return null
    const { mineCells } = await call<{ mineCells: number[] }>(
      `/cheat/mines/${current.sessionId}/${at.roundId}`
    )
    viewRef.current?.hint(mineCells)
    return mineCells
  }
  /** A whole round: start, three safe cells, cash out. False if it could not start. */
  async function autoRound() {
    if (!isRunning()) await start()
    const mineCells = await peek()
    if (!mineCells) return false
    const safe = Array.from({ length: 25 }, (_, cell) => cell)
      .filter((cell) => !mineCells.includes(cell) && !live.current.round?.revealed.includes(cell))
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
    for (const cell of safe) {
      await sleep(350)
      await pick(cell)
    }
    await sleep(450)
    if (isRunning()) await cashOut()
    return true
  }
  const cheats = useCheats([
    {
      code: "auto",
      label: "plays whole rounds by itself",
      active: auto,
      run: async () => {
        autoOn.current = !autoOn.current
        setAuto(autoOn.current)
        while (autoOn.current) {
          if (!(await autoRound())) break
          await sleep(1600)
        }
        autoOn.current = false
        setAuto(false)
      },
    },
    { code: "peek", label: "shows the mines", run: async () => void ((await peek()) ?? (await start(), await peek())) },
    { code: "gems", label: "a round that wins", run: async () => void (await autoRound()) },
    {
      code: "boom",
      label: "a round that hits a mine",
      run: async () => {
        if (!isRunning()) await start()
        const mineCells = await peek()
        if (!mineCells) return
        await sleep(600)
        await pick(mineCells[0])
      },
    },
  ])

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
  const outcome = !round
    ? "Pick a bet and start digging"
    : round.status === "running"
      ? round.revealed.length
        ? "Dig on, or cash out"
        : "Pick a cell"
      : round.status === "busted"
        ? "Boom. The bet is lost"
        : `Cashed out at ×${round.multiplier.toFixed(2)}`

  return (
    <Card style={fitCard(560 / 412)}>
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
        <div ref={hostRef} className="w-full" data-testid="mines-canvas" />
        <div className="grid w-full grid-cols-3 gap-4 text-center text-sm">
          <div className="flex flex-col">
            <span className="text-muted-foreground">Balance</span>
            <span className="font-mono font-medium" data-testid="balance">
              {ready ? money(balance, currency) : "…"}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-muted-foreground">Bet · mines</span>
            <span className="font-mono font-medium">
              {money(round && running ? round.bet : bet, currency)} ·{" "}
              {round && running ? round.mines : mines}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-muted-foreground">Win</span>
            <span className="font-mono font-medium" data-testid="win">
              {!round || running ? "—" : money(round.totalWin, currency)}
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
        <div className="flex flex-wrap items-center gap-3">
          <ToggleGroup
            type="single"
            variant="outline"
            value={String(bet)}
            onValueChange={(next) => next && setBet(Number(next))}
            disabled={running || busy}
          >
            {(config?.bets ?? []).map((option) => (
              <ToggleGroupItem key={option} value={String(option)}>
                {(option / 100).toFixed(2)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ToggleGroup
            type="single"
            variant="outline"
            value={String(mines)}
            onValueChange={(next) => next && setMines(Number(next))}
            disabled={running || busy}
            aria-label="Mines"
          >
            {(config?.minesOptions ?? []).map((option) => (
              <ToggleGroupItem key={option} value={String(option)}>
                {option} mines
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        {running ? (
          <Button
            size="lg"
            onClick={cashOut}
            disabled={busy || round.revealed.length === 0}
          >
            Cash out {money(Math.floor(round.bet * round.multiplier))}
          </Button>
        ) : (
          <Button size="lg" onClick={start} disabled={!ready || busy || balance < bet}>
            Start
          </Button>
        )}
      </CardFooter>
      <CheatBar cheats={cheats} />
    </Card>
  )
}
