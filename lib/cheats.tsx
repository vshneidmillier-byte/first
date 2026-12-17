"use client"

import * as React from "react"
import { BugIcon } from "lucide-react"

import { call, post } from "@/lib/game-client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

// Debug cheats, the same way in every game.
//
// A game lists its codes; each one plays a round with a chosen outcome, or
// switches autoplay. A code can be used three ways:
//   - typed on the keyboard while the game has focus (like an old cheat code),
//   - clicked in the panel behind the bug button,
//   - called from the console or by a test agent: window.__cheat.run("big").
// The provider decides whether cheats exist at all (off in production); when
// they are off the bug button is not drawn and the codes do nothing.

export type CheatCode = {
  /** what to type */
  code: string
  /** what it does, in a few words */
  label: string
  run: () => void | Promise<void>
  /** a switch that is on right now (autoplay) */
  active?: boolean
}

/** Ask the provider for the outcome of this session's next round. */
export const wish = (
  sessionId: string,
  cheat: { slot?: "win" | "big" | "lose"; crashAt?: number; startAt?: number }
) => post("/cheat", { sessionId, ...cheat })

export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

export function useCheats(codes: CheatCode[]) {
  const [enabled, setEnabled] = React.useState(false)
  const [open, setOpen] = React.useState(false)
  const [last, setLast] = React.useState<string | null>(null)
  const codesRef = React.useRef(codes)
  React.useEffect(() => {
    codesRef.current = codes
  })

  React.useEffect(() => {
    call<{ enabled: boolean }>("/cheat")
      .then((answer) => setEnabled(answer.enabled))
      .catch(() => setEnabled(false))
  }, [])

  const run = React.useCallback((code: string) => {
    const found = codesRef.current.find((entry) => entry.code === code)
    if (!found) return false
    setLast(code)
    void found.run()
    return true
  }, [])

  React.useEffect(() => {
    if (!enabled) return
    let typed = ""
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.target instanceof HTMLInputElement) return
      if (event.key === "`") return setOpen((now) => !now)
      if (event.key.length !== 1) return
      typed = (typed + event.key.toLowerCase()).slice(-16)
      // the longest code that ends what was typed
      const hit = [...codesRef.current]
        .sort((a, b) => b.code.length - a.code.length)
        .find((entry) => typed.endsWith(entry.code))
      if (hit) {
        typed = ""
        run(hit.code)
      }
    }
    window.addEventListener("keydown", onKey)
    Object.assign(window, {
      __cheat: { codes: () => codesRef.current.map((entry) => entry.code), run },
    })
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled, run])

  return { enabled, open, toggle: () => setOpen((now) => !now), last, run, codes }
}

export type Cheats = ReturnType<typeof useCheats>

/** The bug in the card's corner. Drawn only where cheats exist. */
export function CheatButton({ cheats }: { cheats: Cheats }) {
  if (!cheats.enabled) return null
  return (
    <Button
      variant={cheats.open ? "secondary" : "ghost"}
      size="icon"
      aria-label="Debug cheats"
      data-testid="cheat-toggle"
      onClick={cheats.toggle}
    >
      <BugIcon />
    </Button>
  )
}

/** The codes as buttons. Typing a code does the same as clicking it. */
export function CheatBar({ cheats }: { cheats: Cheats }) {
  if (!cheats.enabled || !cheats.open) return null
  return (
    <div
      className="flex w-full flex-wrap items-center gap-2 border-t px-4 py-3"
      data-testid="cheat-bar"
    >
      <span className="text-xs text-muted-foreground">Type or click:</span>
      {cheats.codes.map((entry) => (
        <Button
          key={entry.code}
          variant={entry.active ? "default" : "outline"}
          size="sm"
          title={entry.label}
          data-testid={`cheat-${entry.code}`}
          onClick={() => cheats.run(entry.code)}
        >
          <span className="font-mono">{entry.code}</span>
          <span className="text-xs opacity-70">{entry.label}</span>
        </Button>
      ))}
    </div>
  )
}

/** Shown in a game that runs on play money. */
export function DemoBadge({ demo }: { demo?: boolean }) {
  return demo ? (
    <Badge variant="secondary" data-testid="demo-badge">
      Demo · play money
    </Badge>
  ) : null
}
