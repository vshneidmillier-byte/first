import { Application, Container, Graphics } from "pixi.js"

import type { MirrorsConfig, Point } from "@/lib/contracts/provider"

// Mirror Lights in PixiJS, concept graphics: everything is drawn in code.
// A spin turns every mirror; when the answer comes, the mirrors slow down one
// after another and stop facing the light's path; then the beam runs from the
// light through the mirrors, lighting the crystals it crosses, and leaves the ring.

const SIZE = 440
const MID = SIZE / 2
/** pixels per ring unit: the mirrors stand on the circle of radius 1 */
const UNIT = 170

const NIGHT = 0x0b1230
const GOLD = 0xd9a441
const GLASS = 0xcfd8e6
const BEAM = 0xffd27a
const BEAM_CORE = 0xfff4d6
const DIM = 0x2a4bd7
const LIT = 0x5ff3ff

const SPIN_SPEED = 11 // rad/s while spinning
const LAND_GAP = 0.09 // s between two mirrors stopping
const LAND_TIME = 1.1 // s for one mirror to slow down and stop
const BEAM_SPEED = 950 // px/s

export type MirrorsView = {
  /** Every mirror starts turning; the old beam goes away. */
  spin(): void
  /** The mirrors stop facing the light's path, then the beam runs through it.
   *  Resolves when the beam has left the ring. */
  land(path: number[], lit: number[]): Promise<void>
  /** Stop without a beam (the round failed). */
  halt(): void
  destroy(): void
}

type Mirror = {
  node: Container
  angle: number
  turning: boolean
  /** when landing: start time, from and to angles */
  land: { start: number; from: number | null; to: number } | null
}

const toPx = (p: Point) => ({ x: MID + p.x * UNIT, y: MID + p.y * UNIT })
const norm = (p: Point) => {
  const length = Math.hypot(p.x, p.y) || 1
  return { x: p.x / length, y: p.y / length }
}
const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y })

/** Distance from c to the segment a–b (pixels). */
function distance(a: Point, b: Point, c: Point) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / lengthSq))
  return Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y)
}

/** The angle a mirror at m must have to send light coming from `from` to `to`. */
function facing(m: Point, from: Point, to: Point) {
  const a = norm(sub(from, m))
  const b = norm(sub(to, m))
  const normal = Math.hypot(a.x + b.x, a.y + b.y) < 1e-6 ? a : norm({ x: a.x + b.x, y: a.y + b.y })
  return Math.atan2(normal.y, normal.x) + Math.PI / 2 // the glass runs across the normal
}

export async function createMirrorsView(
  host: HTMLElement,
  config: MirrorsConfig
): Promise<MirrorsView> {
  const app = new Application()
  await app.init({
    width: SIZE,
    height: SIZE,
    background: NIGHT,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  })
  app.canvas.style.width = "100%" // the card decides the size
  app.canvas.style.height = "auto"
  app.canvas.style.borderRadius = "12px"
  host.appendChild(app.canvas)

  // ---- the night sky and the brass ring --------------------------------------
  const sky = new Graphics()
  for (let i = 0; i < 70; i++)
    sky
      .circle(Math.random() * SIZE, Math.random() * SIZE, Math.random() * 1.3 + 0.3)
      .fill({ color: 0xffffff, alpha: Math.random() * 0.5 + 0.1 })
  sky.circle(MID, MID, UNIT * 1.17).stroke({ width: 16, color: GOLD, alpha: 0.9 })
  sky.circle(MID, MID, UNIT * 1.07).stroke({ width: 2, color: GOLD, alpha: 0.5 })
  // brackets: each mirror hangs from the ring
  for (const mirror of config.mirrors) {
    const at = toPx(mirror)
    const ring = toPx({ x: mirror.x * 1.12, y: mirror.y * 1.12 })
    sky.moveTo(at.x, at.y).lineTo(ring.x, ring.y).stroke({ width: 5, color: GOLD, alpha: 0.8 })
  }
  app.stage.addChild(sky)

  // ---- crystals ---------------------------------------------------------------
  const crystals = config.crystals.map((crystal) => {
    const node = new Container()
    const at = toPx(crystal)
    node.position.set(at.x, at.y)
    const gem = (color: number, alpha: number) =>
      new Graphics()
        .poly([0, -11, 9, -3, 6, 9, -6, 9, -9, -3])
        .fill({ color, alpha })
        .stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 })
    const dim = gem(DIM, 0.85)
    const glow = new Graphics().circle(0, 0, 22).fill({ color: LIT, alpha: 0.22 })
    const bright = gem(LIT, 1)
    glow.visible = bright.visible = false
    node.addChild(glow, dim, bright)
    app.stage.addChild(node)
    return { node, at, dim, glow, bright, on: false, since: 0 }
  })
  const lightCrystal = (i: number, now: number) => {
    const crystal = crystals[i]
    crystal.on = true
    crystal.since = now
    crystal.dim.visible = false
    crystal.glow.visible = crystal.bright.visible = true
  }
  const darkenCrystals = () => {
    for (const crystal of crystals) {
      crystal.on = false
      crystal.node.scale.set(1)
      crystal.dim.visible = true
      crystal.glow.visible = crystal.bright.visible = false
    }
  }

  // ---- the beam (under the mirrors, over the crystals) -------------------------
  const beam = new Graphics()
  app.stage.addChild(beam)

  // ---- mirrors ------------------------------------------------------------------
  const mirrors: Mirror[] = config.mirrors.map((point) => {
    const node = new Container()
    const at = toPx(point)
    node.position.set(at.x, at.y)
    node.addChild(
      new Graphics()
        .roundRect(-24, -5, 48, 10, 2)
        .fill({ color: GLASS })
        .stroke({ width: 2, color: GOLD }),
      new Graphics().rect(-20, -2, 22, 2).fill({ color: 0xffffff, alpha: 0.8 }) // shine
    )
    app.stage.addChild(node)
    const angle = Math.random() * Math.PI * 2
    node.rotation = angle
    return { node, angle, turning: false, land: null }
  })

  // ---- the light in the bottom ----------------------------------------------------
  const source = toPx(config.source)
  const light = new Graphics()
    .circle(0, 0, 16)
    .fill({ color: BEAM, alpha: 0.25 })
    .circle(0, 0, 7)
    .fill({ color: BEAM_CORE })
  light.position.set(source.x, source.y)
  app.stage.addChild(light)

  // ---- one round's state ------------------------------------------------------------
  let points: { x: number; y: number }[] = [] // light → mirrors → out of the ring
  let pending: number[] = [] // crystals still to light
  let beamStart = 0
  let phase: "idle" | "spinning" | "landing" | "beam" = "idle"
  let finish: (() => void) | null = null

  const drawBeam = (travelled: number) => {
    beam.clear()
    let left = travelled
    let total = 0
    let head = points[0]
    const drawn: [Point, Point][] = []
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]
      const b = points[i]
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      total += length
      if (left <= 0) continue
      const t = Math.min(1, left / length)
      head = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      drawn.push([a, head])
      left -= length
    }
    for (const [width, color, alpha] of [
      [12, BEAM, 0.18],
      [3, BEAM_CORE, 1],
    ] as const)
      for (const [a, b] of drawn)
        beam.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width, color, alpha, cap: "round" })
    beam.circle(head.x, head.y, 6).fill({ color: BEAM_CORE })
    return { drawn, done: travelled >= total }
  }

  app.ticker.add((ticker) => {
    const now = performance.now() / 1000
    const dt = ticker.deltaMS / 1000
    light.alpha = 0.8 + Math.sin(now * 4) * 0.2

    let stillLanding = false
    for (const mirror of mirrors) {
      const land = mirror.land
      if (land && now >= land.start) {
        if (land.from === null) {
          land.from = mirror.angle
          // at least one more full turn, so the stop looks like a slow-down
          const ahead = (((land.to - mirror.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
          land.to = mirror.angle + Math.PI * 2 + ahead
        }
        const p = Math.min(1, (now - land.start) / LAND_TIME)
        mirror.angle = land.from + (land.to - land.from) * (1 - (1 - p) ** 3)
        if (p >= 1) {
          mirror.land = null
          mirror.turning = false
        } else stillLanding = true
      } else if (mirror.turning) {
        mirror.angle += SPIN_SPEED * dt
        if (land) stillLanding = true
      }
      mirror.node.rotation = mirror.angle
    }

    if (phase === "landing" && !stillLanding) {
      phase = "beam"
      beamStart = now
    }
    if (phase === "beam") {
      const { drawn, done } = drawBeam((now - beamStart) * BEAM_SPEED)
      for (const i of [...pending]) {
        const reach = config.crystalRadius * UNIT
        if (drawn.some(([a, b]) => distance(a, b, crystals[i].at) <= reach)) {
          lightCrystal(i, now)
          pending = pending.filter((other) => other !== i)
        }
      }
      if (done) {
        pending.forEach((i) => lightCrystal(i, now)) // never leave a paid crystal dark
        pending = []
        phase = "idle"
        finish?.()
        finish = null
      }
    }

    for (const crystal of crystals) {
      if (!crystal.on) continue
      const age = now - crystal.since
      crystal.node.scale.set(1 + 0.5 * Math.max(0, 1 - age * 3) + Math.sin(now * 5) * 0.05)
      crystal.glow.alpha = 0.7 + Math.sin(now * 5) * 0.3
    }
  })

  return {
    spin() {
      beam.clear()
      darkenCrystals()
      for (const mirror of mirrors) {
        mirror.turning = true
        mirror.land = null
      }
      phase = "spinning"
    },
    land(path, lit) {
      const at = config.mirrors
      const last = at[path[path.length - 1]]
      const out = { x: last.x * 1.3, y: last.y * 1.3 } // where the light leaves
      const route = [config.source, ...path.map((i) => at[i]), out]
      const target = at.map(() => Math.random() * Math.PI * 2)
      path.forEach((mirror, k) => {
        target[mirror] = facing(at[mirror], route[k], route[k + 2])
      })
      const now = performance.now() / 1000
      mirrors.forEach((mirror, i) => {
        mirror.turning = true
        mirror.land = { start: now + 0.15 + i * LAND_GAP, from: null, to: target[i] }
      })
      points = route.map(toPx)
      pending = [...lit]
      phase = "landing"
      return new Promise<void>((resolve) => {
        finish = resolve
      })
    },
    halt() {
      const now = performance.now() / 1000
      mirrors.forEach((mirror, i) => {
        mirror.land = { start: now + i * LAND_GAP, from: null, to: Math.random() * Math.PI * 2 }
      })
      phase = "idle"
      finish?.()
      finish = null
    },
    destroy() {
      finish?.()
      finish = null
      app.destroy(true, { children: true })
    },
  }
}
