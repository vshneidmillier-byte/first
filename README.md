# Hackathon Portal

A small gambling platform in one Next.js app: a game provider, a core
(aggregator) and two casinos, with four games.

- **Games:** Fruit Slot, Crash, Gem Mines, Duck Out!
- **Casinos:** Test Casino (shows the integration) and Steam Punk Casino (what a player sees)
- **Stack:** Next.js, shadcn/ui, Hono routes, SQLite, PixiJS

## Run

Needs Node.js 22 and pnpm.

```bash
pnpm install
pnpm dev
```

Then open http://localhost:3000.

## Check

```bash
pnpm test
pnpm typecheck
```

## Where to read more

- The "How it works" page in the portal: the components and the money flow.
- `AGENTS.md`: notes for coding agents, including debug cheats and demo mode.
- `docs/pixel-art.md`, `docs/game-sfx.md`: how the art and the sounds are made.
