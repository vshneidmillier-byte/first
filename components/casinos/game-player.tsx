"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { ArrowLeftIcon, Maximize2Icon, Minimize2Icon } from "lucide-react"

import type { Casino, Player } from "@/lib/contracts/wallet"
import type { CatalogueGame, PlayMode } from "@/lib/contracts/wallet"
import type { LaunchedGame } from "@/hooks/use-casino"
import { money } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

/** A launched game, the way a casino site shows one: over the whole window,
 *  with a thin bar for the way back and the player's balance. The game itself
 *  is the provider's page in an iframe, as before. */
export function GamePlayer({
  casino,
  launched,
  player,
  onClose,
  onSwitch,
}: {
  casino: Casino
  launched: LaunchedGame
  player: Player | null | undefined
  onClose: () => void
  /** open the same game in the other mode */
  onSwitch: (game: CatalogueGame, mode: PlayMode) => void
}) {
  const rootRef = React.useRef<HTMLDivElement>(null)
  const [fullscreen, setFullscreen] = React.useState(false)
  // the lobby re-renders on every poll: keep one effect for the player's life
  const closeRef = React.useRef(onClose)
  React.useEffect(() => {
    closeRef.current = onClose
  })

  React.useEffect(() => {
    // the lobby behind must not scroll
    const before = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && closeRef.current()
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement))
    window.addEventListener("keydown", onKey)
    document.addEventListener("fullscreenchange", onChange)
    return () => {
      document.body.style.overflow = before
      window.removeEventListener("keydown", onKey)
      document.removeEventListener("fullscreenchange", onChange)
      if (document.fullscreenElement) void document.exitFullscreen()
    }
  }, [])

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void rootRef.current?.requestFullscreen().catch(() => undefined)
  }

  return createPortal(
    <div
      ref={rootRef}
      data-testid="game-player"
      className={cn(
        "fixed inset-0 z-50 flex flex-col bg-background text-foreground",
        casino.theme === "steampunk" && "steampunk"
      )}
    >
      <div className="flex h-12 shrink-0 items-center gap-3 border-b px-3">
        <Button variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeftIcon data-icon="inline-start" />
          Lobby
        </Button>
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="truncate font-medium">{launched.game.name}</span>
          <span className="truncate text-sm text-muted-foreground">
            {casino.name}
          </span>
        </div>
        {launched.mode === "demo" ? (
          <>
            <Badge variant="secondary" data-testid="player-mode">
              Demo · play money
            </Badge>
            <Button size="sm" onClick={() => onSwitch(launched.game, "real")}>
              Play for real
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onSwitch(launched.game, "demo")}
            >
              Try demo
            </Button>
            <span className="font-mono text-sm" data-testid="player-balance">
              {player ? money(player.balance, player.currency) : "…"}
            </span>
          </>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={fullscreen ? "Leave full screen" : "Full screen"}
          onClick={toggleFullscreen}
        >
          {fullscreen ? <Minimize2Icon /> : <Maximize2Icon />}
        </Button>
      </div>
      <iframe
        key={launched.url}
        src={launched.url}
        title={launched.game.name}
        allow="fullscreen; autoplay"
        className="min-h-0 w-full flex-1 border-0"
      />
    </div>,
    document.body
  )
}
