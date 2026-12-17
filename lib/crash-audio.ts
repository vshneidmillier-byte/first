// The crash game's sound, synthesised with the Web Audio API: no audio files.
//
// Browsers only allow sound after a click, so nothing exists until unlock()
// is called from the Bet button's click handler.

const MUTE_KEY = "crash.muted"
const MILESTONES = [2, 5, 10, 20, 50, 100, 500]

export type CrashAudio = {
  /** Call inside a click handler: creates or resumes the audio context. */
  unlock(): void
  /** A round has started: launch sound, engine on. */
  start(): void
  /** The engine follows the multiplier. */
  setMultiplier(multiplier: number): void
  cashOut(): void
  crash(): void
  setMuted(muted: boolean): void
  isMuted(): boolean
  /** For checks: context state, whether the engine runs, output level 0..1. */
  debug(): { state: string; engine: boolean; level: number; peak: number }
  dispose(): void
}

type Engine = {
  oscillators: OscillatorNode[]
  filter: BiquadFilterNode
  gain: GainNode
}

export function createCrashAudio(): CrashAudio {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let analyser: AnalyserNode | null = null
  let noise: AudioBuffer | null = null
  let engine: Engine | null = null
  let lastMultiplier = 1
  let muted =
    typeof window !== "undefined" &&
    window.localStorage.getItem(MUTE_KEY) === "1"

  function unlock() {
    if (!ctx) {
      ctx = new AudioContext()
      master = ctx.createGain()
      master.gain.value = muted ? 0 : 0.5
      // A limiter, so the crash boom cannot clip.
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -10
      limiter.ratio.value = 12
      analyser = ctx.createAnalyser()
      analyser.fftSize = 2048
      master.connect(limiter).connect(analyser).connect(ctx.destination)

      // One second of white noise, reused by the whoosh and the boom.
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
    // Fade with a time constant of a quarter of the length: still clearly
    // audible half-way through, near silent at the end.
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume, at + 0.012)
    gain.gain.setTargetAtTime(0, at + 0.012, seconds / 4)
    osc.connect(gain).connect(master)
    osc.start(at)
    osc.stop(at + seconds * 1.6)
  }

  /** Noise through a filter whose cutoff sweeps from one pitch to another. */
  function sweep(
    type: BiquadFilterType,
    from: number,
    to: number,
    seconds: number,
    volume: number
  ) {
    if (!ctx || !master || !noise) return
    const at = ctx.currentTime
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = type === "bandpass" ? 1.2 : 0.7
    filter.frequency.setValueAtTime(from, at)
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume, at + 0.02)
    gain.gain.setTargetAtTime(0, at + 0.02, seconds / 4)
    source.connect(filter).connect(gain).connect(master)
    source.start(at)
    source.stop(at + seconds * 1.6)
  }

  function stopEngine(fade: number) {
    if (!ctx || !engine) return
    const { oscillators, gain } = engine
    const at = ctx.currentTime
    gain.gain.cancelScheduledValues(at)
    gain.gain.setTargetAtTime(0, at, fade / 4)
    for (const osc of oscillators) osc.stop(at + fade + 0.1)
    engine = null
  }

  function enginePitch(multiplier: number) {
    return 62 * Math.pow(Math.max(multiplier, 1), 0.62)
  }

  return {
    unlock,

    start() {
      if (!ctx || !master) return
      stopEngine(0.05)
      lastMultiplier = 1
      const at = ctx.currentTime

      tone("square", 880, 880, 0.05, 0.12) // click
      sweep("bandpass", 250, 2600, 0.55, 0.35) // launch whoosh

      // Two slightly detuned saws through a low-pass: a warm, rising drone.
      const filter = ctx.createBiquadFilter()
      filter.type = "lowpass"
      filter.frequency.value = 420
      filter.Q.value = 5
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(0.16, at + 0.35)
      const oscillators = [0, 9, -1200].map((detune, i) => {
        const osc = ctx!.createOscillator()
        osc.type = i === 2 ? "sine" : "sawtooth"
        osc.frequency.value = enginePitch(1)
        osc.detune.value = detune
        osc.connect(filter)
        osc.start(at)
        return osc
      })
      filter.connect(gain).connect(master)
      engine = { oscillators, filter, gain }
    },

    setMultiplier(multiplier) {
      if (!ctx || !engine) return
      const at = ctx.currentTime
      for (const osc of engine.oscillators)
        osc.frequency.setTargetAtTime(enginePitch(multiplier), at, 0.05)
      engine.filter.frequency.setTargetAtTime(
        Math.min(420 + 900 * Math.log(Math.max(multiplier, 1)), 6000),
        at,
        0.05
      )
      for (const mark of MILESTONES)
        if (lastMultiplier < mark && multiplier >= mark)
          tone("sine", 1568, 1568, 0.12, 0.14)
      lastMultiplier = multiplier
    },

    cashOut() {
      if (!engine) return // not running: nothing to end, no second chime
      stopEngine(0.25)
      ;[659.25, 880, 1318.5].forEach((note, i) =>
        tone("triangle", note, note, 0.32, 0.3, i * 0.085)
      )
      tone("sine", 2637, 2637, 0.5, 0.08, 0.17) // sparkle on top
    },

    crash() {
      if (!engine) return
      stopEngine(0.04)
      sweep("lowpass", 1400, 60, 1.1, 0.95) // boom
      tone("sine", 150, 32, 0.8, 0.9) // sub drop
      tone("sawtooth", 420, 60, 0.35, 0.18) // the engine dying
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
      return { state: ctx?.state ?? "none", engine: engine !== null, level, peak }
    },

    dispose() {
      stopEngine(0.02)
      void ctx?.close()
      ctx = null
    },
  }
}
