<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Game art and sound

Before drawing a sprite or making a sound effect, read the guide and use its tool:

- Pixel art: `docs/pixel-art.md` (`tools/pixelart/px.py`: text grids → sprite sheet + a preview to look at)
- Sound effects: `docs/game-sfx.md` (`tools/sfx/sfx.mjs`: jsfxr recipes → WAV + measurements to read)
- Worked example of both: Gem Mines (`art/mines/`, `components/mines-view.ts`, `lib/sfx-player.ts`)

# Testing a game fast: cheats and demo mode

- **Cheats** (`lib/cheats.tsx`, `server/provider/cheats.ts`): every game has codes that play a round with a chosen outcome, without clicking its button. Type the code while the game has focus, click it in the panel behind the bug icon (or press `` ` ``), or call `window.__cheat.run("big")` in the game's page (inside the casino it is the iframe: `iframe.contentWindow.__cheat`). `window.__cheat.codes()` lists them. `auto` in every game toggles autoplay.
  - Fruit Slot: `win`, `big`, `lose` · Crash: `x1`, `low`, `x5`, `x50`, `long` · Duck Out!: `nofly`, `bread`, `goose`, `storm`, `jet`, `ufo`, `space` · Gem Mines: `peek`, `gems`, `boom`
  - Cheats change what a round pays. They are on in development and tests and off when `NODE_ENV=production`; `PORTAL_CHEATS=on|off` overrides. A new game adds its codes with `useCheats([...])`.
- **Demo mode**: a launch with `mode: "demo"` gives a session on play money (1000.00 FUN) kept by the core; the casino's wallet is never called and no round is recorded. Lobbies offer Play and Demo for each game.
