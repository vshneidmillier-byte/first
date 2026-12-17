import type { SfxPlayer } from "@/lib/sfx-player"

// The flight's tune: two samples ("note" at A 440 Hz, "bass" two octaves
// lower) played at different rates. Notes are written as semitones above A.
// It is scheduled a little ahead on the audio clock, so the rhythm does not
// depend on how busy the page is; the tempo follows the multiplier.

const BARS = [
  { root: 0, lead: [0, 4, 7, 4, 12, 7, 4, 7] }, // A
  { root: 5, lead: [5, 9, 12, 9, 17, 12, 9, 12] }, // D
  { root: 0, lead: [0, 4, 7, 4, 12, 7, 4, 7] }, // A
  { root: 7, lead: [7, 11, 14, 11, 16, 14, 11, 7] }, // E
]
const STEPS = 8
const AHEAD = 0.25 // seconds scheduled in advance

const rate = (semitones: number) => 2 ** (semitones / 12)

export type Tune = {
  start(): void
  setMultiplier(multiplier: number): void
  stop(): void
}

export function createTune<Name extends "note" | "bass">(sfx: SfxPlayer<Name>): Tune {
  let timer = 0
  let step = 0
  let next = 0
  let bpm = 132

  function schedule() {
    const now = sfx.now()
    if (!now) return
    if (next < now) next = now + 0.05
    while (next < now + AHEAD) {
      const bar = BARS[Math.floor(step / STEPS) % BARS.length]
      const i = step % STEPS
      sfx.play("note" as Name, { at: next, rate: rate(bar.lead[i]), volume: i % 2 ? 0.1 : 0.16 })
      if (i === 0 || i === 4)
        sfx.play("bass" as Name, { at: next, rate: rate(bar.root), volume: 0.26 })
      if (i === 6)
        sfx.play("bass" as Name, { at: next, rate: rate(bar.root + 7), volume: 0.2 })
      next += 60 / bpm / 2 // eighth notes
      step++
    }
  }

  return {
    start() {
      window.clearInterval(timer)
      step = 0
      next = 0
      bpm = 132
      timer = window.setInterval(schedule, 60)
    },
    setMultiplier(multiplier) {
      // faster as the stakes rise: 132 bpm at x1, 180 from x20 on
      bpm = 132 + 48 * Math.min(1, Math.log(multiplier) / Math.log(20))
    },
    stop() {
      window.clearInterval(timer)
      timer = 0
    },
  }
}
