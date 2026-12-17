import type { Casino } from "@/lib/contracts/wallet"

// The casinos this operator module runs. Each has its own players, its own
// transactions and its own secret with the core; they share only the code.

export type CasinoSetup = Casino & {
  /** the player every fresh database starts with */
  player: { id: string; name: string; balance: number; currency: string }
}

export const CASINOS: CasinoSetup[] = [
  {
    id: "test-casino",
    name: "Test Casino",
    theme: "plain",
    tagline: "A plain lobby for checking the integration.",
    player: { id: "player-1", name: "Test Player", balance: 100_000, currency: "EUR" },
  },
  {
    id: "brass-cog",
    name: "Steam Punk Casino",
    theme: "steampunk",
    tagline: "Brass, steam and fair odds. Est. 1887.",
    player: { id: "player-1", name: "Phileas Cogsworth", balance: 250_000, currency: "EUR" },
  },
]

export const findCasino = (id: string) => CASINOS.find((casino) => casino.id === id)

export const publicCasino = ({ player: _player, ...casino }: CasinoSetup): Casino => casino
