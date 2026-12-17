// Plays the .wav files made by tools/sfx/sfx.mjs, with the Web Audio API.
//
// Browsers only allow sound after a click: call unlock() inside a click
// handler; it also starts loading the files.

export type SfxPlayer<Name extends string> = {
  unlock(): void
  /** rate 2 = one octave up; a rate that climbs makes a streak feel like one */
  play(
    name: Name,
    options?: { rate?: number; volume?: number; delay?: number; at?: number }
  ): void
  /** The audio clock, in seconds: pass `at: now() + x` to play() for exact
   *  timing (music). 0 until unlocked. */
  now(): number
  /** A sound that repeats until stopped (wind, an engine). */
  loop(name: Name, options?: { rate?: number; volume?: number }): SfxLoop
  setMuted(muted: boolean): void
  isMuted(): boolean
  /** For checks: which sounds are loaded, how many were played, output level. */
  debug(): { state: string; loaded: string[]; played: Record<string, number>; level: number }
  dispose(): void
}

export type SfxLoop = {
  set(options: { rate?: number; volume?: number }): void
  stop(): void
}

export function createSfx<Name extends string>(
  baseUrl: string,
  names: readonly Name[],
  muteKey = "sfx.muted"
): SfxPlayer<Name> {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let analyser: AnalyserNode | null = null
  const buffers = new Map<string, AudioBuffer>()
  const played: Record<string, number> = {}
  let muted =
    typeof window !== "undefined" && window.localStorage.getItem(muteKey) === "1"

  return {
    unlock() {
      if (!ctx) {
        const context = new AudioContext()
        ctx = context
        master = context.createGain()
        master.gain.value = muted ? 0 : 0.6
        analyser = context.createAnalyser()
        master.connect(analyser).connect(context.destination)
        for (const name of names)
          fetch(`${baseUrl}/${name}.wav`)
            .then((res) => res.arrayBuffer())
            .then((data) => context.decodeAudioData(data))
            .then((buffer) => buffers.set(name, buffer))
            .catch(() => undefined) // a missing sound must never break the game
      }
      if (ctx.state === "suspended") void ctx.resume()
    },

    play(name, { rate = 1, volume = 1, delay = 0, at } = {}) {
      const buffer = buffers.get(name)
      if (!ctx || !master || !buffer) return
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = rate
      const gain = ctx.createGain()
      gain.gain.value = volume
      source.connect(gain).connect(master)
      source.start(at ?? ctx.currentTime + delay)
      played[name] = (played[name] ?? 0) + 1
    },

    now: () => ctx?.currentTime ?? 0,

    loop(name, first = {}) {
      let rate = first.rate ?? 1
      let volume = first.volume ?? 1
      let source: AudioBufferSourceNode | null = null
      let gain: GainNode | null = null
      let stopped = false
      // the file may still be loading: start as soon as it is there
      const begin = () => {
        const buffer = buffers.get(name)
        if (stopped || source || !ctx || !master || !buffer) return
        source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.playbackRate.value = rate
        gain = ctx.createGain()
        gain.gain.value = volume
        source.connect(gain).connect(master)
        source.start()
        played[name] = (played[name] ?? 0) + 1
      }
      begin()
      return {
        set(next) {
          rate = next.rate ?? rate
          volume = next.volume ?? volume
          begin()
          if (!ctx || !source || !gain) return
          source.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.1)
          gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.1)
        },
        stop() {
          stopped = true
          if (ctx && gain && source) {
            gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08)
            source.stop(ctx.currentTime + 0.4)
          }
          source = null
        },
      }
    },

    setMuted(next) {
      muted = next
      window.localStorage.setItem(muteKey, next ? "1" : "0")
      if (ctx && master)
        master.gain.setTargetAtTime(next ? 0 : 0.6, ctx.currentTime, 0.02)
    },

    isMuted: () => muted,

    debug() {
      let level = 0
      if (analyser) {
        const data = new Float32Array(analyser.fftSize)
        analyser.getFloatTimeDomainData(data)
        level = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length)
      }
      return { state: ctx?.state ?? "none", loaded: [...buffers.keys()], played, level }
    },

    dispose() {
      void ctx?.close()
      ctx = null
    },
  }
}
