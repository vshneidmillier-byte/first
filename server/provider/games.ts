import {
  SYMBOLS,
  type GameConfig,
  type GameSummary,
} from "@/lib/contracts/provider"
import {
  CRASH_BETS,
  CRASH_RTP,
  GROWTH_PER_SECOND,
  MAX_MULTIPLIER,
} from "./crash-math"
import { BETS, LINES, PAYS, REELS, ROWS, exactRtp } from "./math"
import {
  MINES_BETS,
  MINES_CELLS,
  MINES_OPTIONS,
  MINES_RTP,
  minesMultiplier,
} from "./mines-math"

// The games this provider owns. A new game is registered here; the core and
// the operator lobby pick it up from GET /games.

const slotRtp = exactRtp()

const GAMES: Record<string, { summary: GameSummary; config: GameConfig }> = {
  "fruit-slot": {
    summary: {
      id: "fruit-slot",
      name: "Fruit Slot",
      type: "slot",
      rtp: slotRtp,
      details: `${REELS} × ${ROWS}, ${LINES.length} lines`,
      bets: BETS,
      launchUrl: "/play",
      thumbnailUrl: "/thumbnails/fruit-slot.svg",
    },
    config: {
      id: "fruit-slot",
      name: "Fruit Slot",
      type: "slot",
      symbols: SYMBOLS,
      pays: PAYS,
      lines: LINES,
      bets: BETS,
      rtp: slotRtp,
      currency: "EUR",
    },
  },
  crash: {
    summary: {
      id: "crash",
      name: "Crash",
      type: "crash",
      rtp: CRASH_RTP,
      details: `cash out before it crashes, up to ×${MAX_MULTIPLIER}`,
      bets: CRASH_BETS,
      launchUrl: "/play/crash",
      thumbnailUrl: "/thumbnails/crash.svg",
    },
    config: {
      id: "crash",
      name: "Crash",
      type: "crash",
      bets: CRASH_BETS,
      rtp: CRASH_RTP,
      currency: "EUR",
      growthPerSecond: GROWTH_PER_SECOND,
      maxMultiplier: MAX_MULTIPLIER,
    },
  },
  duck: {
    summary: {
      id: "duck",
      name: "Duck Out!",
      type: "crash",
      rtp: CRASH_RTP,
      details: `a duck flies to space; duck out before something happens, up to ×${MAX_MULTIPLIER}`,
      bets: CRASH_BETS,
      launchUrl: "/play/duck",
      thumbnailUrl: "/thumbnails/duck.png",
    },
    config: {
      id: "duck",
      name: "Duck Out!",
      type: "crash",
      bets: CRASH_BETS,
      rtp: CRASH_RTP,
      currency: "EUR",
      growthPerSecond: GROWTH_PER_SECOND,
      maxMultiplier: MAX_MULTIPLIER,
    },
  },
  mines: {
    summary: {
      id: "mines",
      name: "Gem Mines",
      type: "mines",
      rtp: MINES_RTP,
      details: `${MINES_CELLS} cells, ${MINES_OPTIONS.join(" / ")} mines, cash out any time`,
      bets: MINES_BETS,
      launchUrl: "/play/mines",
      thumbnailUrl: "/thumbnails/mines.png",
    },
    config: {
      id: "mines",
      name: "Gem Mines",
      type: "mines",
      bets: MINES_BETS,
      rtp: MINES_RTP,
      currency: "EUR",
      cells: MINES_CELLS,
      minesOptions: MINES_OPTIONS,
      // multipliers[mines][picks - 1]: what a cash-out pays after that many gems
      multipliers: Object.fromEntries(
        MINES_OPTIONS.map((mines) => [
          mines,
          Array.from({ length: MINES_CELLS - mines }, (_, i) =>
            minesMultiplier(mines, i + 1)
          ),
        ])
      ),
    },
  },
}

export const listGames = () => Object.values(GAMES).map((game) => game.summary)

export const getGame = (id: string): GameConfig | undefined => GAMES[id]?.config
