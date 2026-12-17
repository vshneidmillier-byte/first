#!/usr/bin/env node
// sfx — game sound effects from a JSON recipe, with jsfxr (https://sfxr.me).
//
// An agent cannot hear. So besides writing the .wav files, this tool measures
// every sound (length, loudness, pitch at the start and at the end, how noisy
// it is) and prints the numbers: that is how a sound is chosen and checked.
//
//   node tools/sfx/sfx.mjs explore pickupCoin [--count 8] [--from 1]
//   node tools/sfx/sfx.mjs build   art/mines/sounds.json public/sfx/mines
//   node tools/sfx/sfx.mjs inspect public/sfx/mines/gem.wav [more.wav …]
//
// See docs/game-sfx.md for the recipe format and what each parameter does.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const { sfxr, SoundEffect, Params } = require("jsfxr")

const PRESETS = [
  "pickupCoin", "laserShoot", "explosion", "powerUp", "hitHurt",
  "jump", "blipSelect", "synth", "tone", "click", "random",
]
const WAVES = ["square", "sawtooth", "sine", "noise"]
const RATE = 44100

/** A small seeded generator: the same seed always gives the same numbers. */
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** jsfxr's presets roll dice with Math.random; a seed makes them repeatable. */
function withSeed(seed, fn) {
  const real = Math.random
  Math.random = mulberry32(seed)
  try {
    return fn()
  } finally {
    Math.random = real
  }
}

/** Recipe entry -> full jsfxr parameter object. */
function paramsFor(entry) {
  let params
  if (entry.params) params = { ...new Params(), ...entry.params } // unnamed ones keep jsfxr's defaults
  else if (entry.b58) params = sfxr.b58decode(entry.b58)
  else {
    if (!PRESETS.includes(entry.preset))
      throw new Error(`unknown preset '${entry.preset}' (${PRESETS.join(", ")})`)
    params = { ...withSeed(entry.seed ?? 1, () => sfxr.generate(entry.preset)) }
  }
  for (const [key, value] of Object.entries(entry.set ?? {})) {
    if (!(key in params)) throw new Error(`unknown parameter '${key}'`)
    params[key] = key === "wave_type" && typeof value === "string" ? WAVES.indexOf(value) : value
  }
  params.sample_rate = RATE
  params.sample_size = 16
  params.sound_vol = entry.volume ?? 0.25
  return params
}

/** Float samples, -1..1, and how many of them hit the ceiling.
 *  (sfxr.toBuffer() is no use here: it returns 0..255 integers.) */
function render(params) {
  // noise uses Math.random while rendering, too
  const raw = withSeed(7, () => new SoundEffect(params).getRawBuffer())
  // jsfxr can produce NaN samples (some arpeggio settings) and peaks above 1
  const samples = Float32Array.from(raw.normalized, (v) => (Number.isFinite(v) ? v : 0))
  return { samples, clipped: raw.clipped }
}

/** Scale so the loudest sample sits at `target`: every effect equally loud. */
function normalise(samples, target = 0.85) {
  let peak = 0
  for (const v of samples) peak = Math.max(peak, Math.abs(v))
  if (peak > 0) for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] / peak) * target
  return samples
}

function wavBytes(samples) {
  const data = Buffer.alloc(44 + samples.length * 2)
  data.write("RIFF", 0)
  data.writeUInt32LE(36 + samples.length * 2, 4)
  data.write("WAVEfmt ", 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20) // PCM
  data.writeUInt16LE(1, 22) // mono
  data.writeUInt32LE(RATE, 24)
  data.writeUInt32LE(RATE * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write("data", 36)
  data.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; i++)
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2)
  return data
}

function readWav(path) {
  const data = readFileSync(path)
  let at = 12
  let bits = 16
  let channels = 1
  let rate = RATE
  while (at < data.length - 8) {
    const id = data.toString("ascii", at, at + 4)
    const size = data.readUInt32LE(at + 4)
    if (id === "fmt ") {
      channels = data.readUInt16LE(at + 10)
      rate = data.readUInt32LE(at + 12)
      bits = data.readUInt16LE(at + 22)
    } else if (id === "data") {
      const step = (bits / 8) * channels
      const samples = new Float32Array(Math.floor(size / step))
      for (let i = 0; i < samples.length; i++)
        samples[i] =
          bits === 8
            ? (data.readUInt8(at + 8 + i * step) - 128) / 128
            : data.readInt16LE(at + 8 + i * step) / 32768
      return { samples, rate }
    }
    at += 8 + size + (size % 2)
  }
  throw new Error(`${path}: no data chunk`)
}

/** Pitch of a slice by autocorrelation; clarity near 0 means no note at all
 *  (noise, a thud), near 1 a clean tone. */
function pitch(samples, rate) {
  const n = Math.min(samples.length, 2048)
  if (n < 256) return { hz: 0, clarity: 0 }
  let mean = 0
  for (let i = 0; i < n; i++) mean += samples[i] / n
  let energy = 0
  for (let i = 0; i < n; i++) energy += (samples[i] - mean) ** 2
  if (energy < 1e-4) return { hz: 0, clarity: 0 }
  const maxLag = Math.min(Math.floor(n / 2), Math.floor(rate / 50))
  const ac = new Float32Array(maxLag)
  for (let lag = 1; lag < maxLag; lag++) {
    let sum = 0
    for (let i = 0; i < n - lag; i++) sum += (samples[i] - mean) * (samples[i + lag] - mean)
    ac[lag] = sum / energy
  }
  // skip the first hump (a signal always matches itself), then take the top
  let lag = 1
  while (lag < maxLag && ac[lag] > 0.2) lag++
  let best = 0
  let bestLag = 0
  for (; lag < maxLag; lag++)
    if (ac[lag] > best) {
      best = ac[lag]
      bestLag = lag
    }
  return { hz: bestLag ? Math.round(rate / bestLag) : 0, clarity: best }
}

/** The numbers that stand in for listening. */
function measure(samples, rate = RATE) {
  let peak = 0
  let sum = 0
  let last = 0
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i])
    peak = Math.max(peak, v)
    sum += v * v
    if (v > 0.01) last = i
  }
  const audible = samples.subarray(0, last + 1)
  const third = Math.floor(audible.length / 3)
  const start = pitch(audible.subarray(0, third), rate)
  const end = pitch(audible.subarray(audible.length - third), rate)
  const clarity = (start.clarity + end.clarity) / 2
  return {
    ms: Math.round((audible.length / rate) * 1000),
    peak: +peak.toFixed(2),
    rms: +Math.sqrt(sum / Math.max(1, audible.length)).toFixed(3),
    startHz: start.hz,
    endHz: end.hz,
    // below ~0.4 the sound has no clear note: noise, a thud, a crash
    tone: +clarity.toFixed(2),
    shape:
      clarity < 0.4 ? "noise" : end.hz > start.hz * 1.15 ? "rising" : end.hz < start.hz * 0.87 ? "falling" : "steady",
  }
}

function table(rows) {
  const keys = Object.keys(rows[0])
  const width = (k) => Math.max(k.length, ...rows.map((r) => String(r[k]).length))
  console.log(keys.map((k) => k.padEnd(width(k))).join("  "))
  for (const row of rows) console.log(keys.map((k) => String(row[k]).padEnd(width(k))).join("  "))
}

const [command, ...rest] = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = rest.indexOf(`--${name}`)
  return i >= 0 ? rest[i + 1] : fallback
}

if (command === "explore") {
  // Roll a preset with several seeds and print what each one is like.
  const preset = rest[0]
  const from = Number(flag("from", 1))
  const count = Number(flag("count", 8))
  const out = flag("out", null)
  const rows = []
  for (let seed = from; seed < from + count; seed++) {
    const params = paramsFor({ preset, seed })
    const samples = normalise(render(params).samples)
    if (out) {
      mkdirSync(out, { recursive: true })
      writeFileSync(join(out, `${preset}-${seed}.wav`), wavBytes(samples))
    }
    rows.push({ seed, wave: WAVES[params.wave_type], ...measure(samples) })
  }
  table(rows)
} else if (command === "build") {
  const [recipeFile, outDir] = rest
  const recipe = JSON.parse(readFileSync(recipeFile, "utf8"))
  mkdirSync(outDir, { recursive: true })
  const rows = []
  for (const [name, entry] of Object.entries(recipe)) {
    if (name.startsWith("//")) continue
    const params = paramsFor(entry)
    const samples = normalise(render(params).samples, entry.peak ?? 0.85)
    writeFileSync(join(outDir, `${name}.wav`), wavBytes(samples))
    rows.push({ name, wave: WAVES[params.wave_type], ...measure(samples) })
  }
  table(rows)
  console.log(`\n${rows.length} sounds -> ${outDir}`)
} else if (command === "inspect") {
  table(
    rest.map((path) => {
      const { samples, rate } = readWav(path)
      return { file: path.split("/").pop(), ...measure(samples, rate) }
    })
  )
} else if (command === "params") {
  // The full parameter set of one preset + seed, to copy into a recipe.
  console.log(JSON.stringify(paramsFor({ preset: rest[0], seed: Number(rest[1] ?? 1) }), null, 2))
} else {
  console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 12).join("\n"))
  process.exit(command ? 1 : 0)
}
