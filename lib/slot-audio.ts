// The slot's sound, synthesised with the Web Audio API: no audio files.
//
// Browsers only allow sound after a click, so nothing exists until unlock()
// is called from the Spin button's click handler.

const MUTE_KEY = "slot.muted"
const WHIRR = 0.9 // band-passed noise carries little energy, so it needs a high gain

export type SlotAudio = {
  /** Call inside a click handler: creates or resumes the audio context. */
  unlock(): void
  /** The reels start: a click, then a rattling whirr until the last stop. */
  spin(): void
  /** One reel has stopped (0, 1, 2). The third one ends the whirr. */
  reelStop(index: number): void
  win(big: boolean): void
  /** The spin failed: just make the whirr stop. */
  silence(): void
  setMuted(muted: boolean): void
  isMuted(): boolean
  /** For checks: context state, whether the whirr runs, output level 0..1. */
  debug(): { state: string; whirr: boolean; level: number; peak: number }
  dispose(): void
}

type Whirr = {
  source: AudioBufferSourceNode
  rattle: OscillatorNode
  gain: GainNode
}

export function createSlotAudio(): SlotAudio {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let analyser: AnalyserNode | null = null
  let noise: AudioBuffer | null = null
  let whirr: Whirr | null = null
  let muted =
    typeof window !== "undefined" &&
    window.localStorage.getItem(MUTE_KEY) === "1"

  function unlock() {
    if (!ctx) {
      ctx = new AudioContext()
      master = ctx.createGain()
      master.gain.value = muted ? 0 : 0.5
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -10
      limiter.ratio.value = 12
      analyser = ctx.createAnalyser()
      analyser.fftSize = 2048
      master.connect(limiter).connect(analyser).connect(ctx.destination)

      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    if (ctx.state === "suspended") void ctx.resume()
  }

  /** A single note: quick attack, smooth fade. */
  function tone(
    type: OscillatorType,
    from: number,
    to: number,
    seconds: number,
    volume: number,
    delay = 0
  ) {
    if (!ctx || !master) return
    const at = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, at)
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + seconds)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume, at + 0.01)
    gain.gain.setTargetAtTime(0, at + 0.01, seconds / 4)
    osc.connect(gain).connect(master)
    osc.start(at)
    osc.stop(at + seconds * 1.6)
  }

  /** A short burst of filtered noise. */
  function hit(frequency: number, seconds: number, volume: number) {
    if (!ctx || !master || !noise) return
    const at = ctx.currentTime
    const source = ctx.createBufferSource()
    source.buffer = noise
    const filter = ctx.createBiquadFilter()
    filter.type = "lowpass"
    filter.frequency.value = frequency
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(volume, at)
    gain.gain.setTargetAtTime(0, at, seconds / 4)
    source.connect(filter).connect(gain).connect(master)
    source.start(at)
    source.stop(at + seconds * 1.6)
  }

  function stopWhirr(fade: number) {
    if (!ctx || !whirr) return
    const at = ctx.currentTime
    whirr.gain.gain.cancelScheduledValues(at)
    whirr.gain.gain.setTargetAtTime(0, at, fade / 4)
    whirr.source.stop(at + fade + 0.1)
    whirr.rattle.stop(at + fade + 0.1)
    whirr = null
  }

  return {
    unlock,

    spin() {
      if (!ctx || !master || !noise) return
      stopWhirr(0.03)
      const at = ctx.currentTime

      tone("square", 220, 110, 0.09, 0.2) // the lever
      hit(2400, 0.08, 0.3)

      // Band-passed noise, chopped 26 times a second: reels rattling past.
      const source = ctx.createBufferSource()
      source.buffer = noise
      source.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = "bandpass"
      filter.frequency.value = 1100
      filter.Q.value = 0.9
      const chop = ctx.createGain()
      chop.gain.value = 0.55
      const rattle = ctx.createOscillator()
      rattle.type = "square"
      rattle.frequency.value = 26
      const depth = ctx.createGain()
      depth.gain.value = 0.45
      rattle.connect(depth).connect(chop.gain)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(WHIRR, at + 0.15)
      source.connect(filter).connect(chop).connect(gain).connect(master)
      source.start(at)
      rattle.start(at)
      whirr = { source, rattle, gain }
    },

    reelStop(index) {
      if (!ctx) return
      hit(700, 0.12, 0.7) // thud
      tone("sine", 150 - index * 12, 70, 0.14, 0.55)
      tone("triangle", 1200 + index * 220, 1200 + index * 220, 0.06, 0.1) // clack
      if (!whirr) return
      if (index >= 2) stopWhirr(0.06)
      else
        whirr.gain.gain.setTargetAtTime(WHIRR * (1 - (index + 1) / 3), ctx.currentTime, 0.03)
    },

    win(big) {
      if (!ctx) return
      // C major, up: a short run for a win, two octaves and a chord for a big one
      const run = big
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568, 2093]
        : [523.25, 659.25, 783.99, 1046.5]
      run.forEach((note, i) => tone("triangle", note, note, 0.3, 0.42, i * 0.08))
      const end = run.length * 0.08
      for (const note of big ? [1046.5, 1318.5, 1568] : [1046.5])
        tone("sine", note, note, big ? 1.1 : 0.5, 0.2, end)
      if (!big) return
      // coins: quick high pings for as long as the coin rain lasts
      for (let i = 0; i < 26; i++)
        tone(
          "sine",
          2600 + Math.random() * 1800,
          2000,
          0.09,
          0.09,
          0.3 + i * 0.1 + Math.random() * 0.05
        )
    },

    silence() {
      stopWhirr(0.1)
    },

    setMuted(next) {
      muted = next
      window.localStorage.setItem(MUTE_KEY, next ? "1" : "0")
      if (ctx && master)
        master.gain.setTargetAtTime(next ? 0 : 0.5, ctx.currentTime, 0.02)
    },

    isMuted: () => muted,

    debug() {
      let level = 0
      let peak = 0
      if (analyser) {
        const data = new Float32Array(analyser.fftSize)
        analyser.getFloatTimeDomainData(data)
        let sum = 0
        for (const sample of data) {
          sum += sample * sample
          peak = Math.max(peak, Math.abs(sample))
        }
        level = Math.sqrt(sum / data.length)
      }
      return { state: ctx?.state ?? "none", whirr: whirr !== null, level, peak }
    },

    dispose() {
      stopWhirr(0.02)
      void ctx?.close()
      ctx = null
    },
  }
}
