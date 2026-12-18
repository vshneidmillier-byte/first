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
import { DOG_BETS, HOUSES, ODDS, PAYS as DOG_PAYS, dogsRtp } from "./dogs-math"
import {
  CRYSTALS,
  CRYSTAL_R,
  ESCAPE,
  MAX_HITS,
  MIRROR_AT,
  MIRROR_BETS,
  PAYS as MIRROR_PAYS,
  SOURCE,
  mirrorsRtp,
} from "./mirrors-math"
import { COLUMNS, FOLD, MAX_HEIGHT, PAYS as RAIN_PAYS, RAIN_BETS, rainRtp } from "./rain-math"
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
const dogsReturn = dogsRtp()
const mirrorsReturn = mirrorsRtp()
const rainReturn = rainRtp()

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
  dogs: {
    summary: {
      id: "dogs",
      name: "Dog Houses",
      type: "slot",
      rtp: dogsReturn,
      details: "ring the bell: 3 or more dogs of a breed anywhere in the yard pay",
      bets: DOG_BETS,
      launchUrl: "/play/dogs",
      thumbnailUrl: "/thumbnails/dogs.svg",
    },
    config: {
      id: "dogs",
      name: "Dog Houses",
      type: "slot",
      variant: "dogs",
      houses: HOUSES,
      pays: DOG_PAYS,
      odds: ODDS,
      bets: DOG_BETS,
      rtp: dogsReturn,
      currency: "EUR",
    },
  },
  mirrors: {
    summary: {
      id: "mirrors",
      name: "Mirror Lights",
      type: "slot",
      rtp: mirrorsReturn,
      details: "spin the mirrors: the more crystals the light crosses, the more it pays",
      bets: MIRROR_BETS,
      launchUrl: "/play/mirrors",
      thumbnailUrl: "/thumbnails/mirrors.svg",
    },
    config: {
      id: "mirrors",
      name: "Mirror Lights",
      type: "slot",
      variant: "mirrors",
      mirrors: MIRROR_AT,
      source: SOURCE,
      crystals: CRYSTALS,
      crystalRadius: CRYSTAL_R,
      escape: ESCAPE,
      maxHits: MAX_HITS,
      pays: MIRROR_PAYS,
      bets: MIRROR_BETS,
      rtp: mirrorsReturn,
      currency: "EUR",
    },
  },
  rain: {
    summary: {
      id: "rain",
      name: "Rain Ridge",
      type: "slot",
      rtp: rainReturn,
      details: "a relief rises and it rains: the more drops the dips hold, the more it pays",
      bets: RAIN_BETS,
      launchUrl: "/play/rain",
      thumbnailUrl: "/thumbnails/rain.svg",
    },
    config: {
      id: "rain",
      name: "Rain Ridge",
      type: "slot",
      variant: "rain",
      columns: COLUMNS,
      maxHeight: MAX_HEIGHT,
      fold: FOLD,
      pays: RAIN_PAYS,
      bets: RAIN_BETS,
      rtp: rainReturn,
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
