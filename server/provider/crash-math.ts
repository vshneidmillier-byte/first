// Crash game math. The chance that a round reaches multiplier x is RTP / x,
// so cashing out at any x returns RTP on average: no strategy beats it.

export const CRASH_RTP = 0.96
export const GROWTH_PER_SECOND = 0.15
export const MAX_MULTIPLIER = 1000
export const CRASH_BETS = [100, 200, 500, 1000]

/** u is uniform in [0, 1). 4% of rounds crash at once, at 1.00. */
export function crashPointFor(u: number) {
  const raw = Math.floor((CRASH_RTP * 100) / (1 - u)) / 100
  return Math.min(MAX_MULTIPLIER, Math.max(1, raw))
}

/** The multiplier after `ms` on the server's clock, cut to 2 decimals. */
export function multiplierAt(ms: number) {
  return Math.floor(Math.exp((GROWTH_PER_SECOND * ms) / 1000) * 100) / 100
}
