import {
  Application,
  BlurFilter,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  Texture,
} from "pixi.js"

import { SYMBOLS, type Grid, type SymbolId } from "@/lib/contracts/provider"

// The slot's picture, drawn entirely in code: five symbols, three reels that
// really scroll, and a celebration for a win. The component says when to
// start spinning and where to land; everything else runs on PixiJS's ticker.

const W = 560
const H = 486
const CELL_W = 136
const CELL_H = 124
const GAP = 12
const REELS_W = CELL_W * 3 + GAP * 2
const REELS_H = CELL_H * 3
const LEFT = (W - REELS_W) / 2
const TOP = 34
const SPEED = 2700 // px per second at full spin
const MIN_SPIN_MS = 550
const STAGGER_MS = 330
const MAX_PARTICLES = 500

const BG = 0x07070f
const GOLD = 0xfbbf24
const VIOLET = 0xa78bfa
const CYAN = 0x22d3ee
const PINK = 0xf472b6
const LINE_COLORS = [CYAN, GOLD, PINK, 0xa3e635, VIOLET]

export type SlotOutcome = {
  /** the cells of each winning line */
  lines: [reel: number, row: number][][]
  /** e.g. "WIN 5.00 EUR"; null when the spin lost */
  winText: string | null
  /** a win worth making a fuss about */
  big: boolean
}

export type SlotView = {
  show(grid: Grid): void
  /** The reels start turning and keep turning until land() or stop(). */
  startSpin(): void
  /** Stop the reels one by one on `grid`; resolves when the last one stands. */
  land(grid: Grid, outcome: SlotOutcome): Promise<void>
  /** The spin failed: stop where the reels stood before. */
  stop(): Promise<void>
  destroy(): void
}

const randomSymbol = () => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]

/** A soft round dot: bulbs, sparks, coins and the glow behind each symbol. */
function glowTexture() {
  const size = 64
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = size
  const ctx = canvas.getContext("2d")!
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, "rgba(255,255,255,1)")
  gradient.addColorStop(0.25, "rgba(255,255,255,0.55)")
  gradient.addColorStop(1, "rgba(255,255,255,0)")
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return Texture.from(canvas)
}

/** Dark at the top and bottom, clear in the middle: makes a reel look round. */
function shadeTexture() {
  const canvas = document.createElement("canvas")
  canvas.width = 4
  canvas.height = 128
  const ctx = canvas.getContext("2d")!
  const gradient = ctx.createLinearGradient(0, 0, 0, 128)
  gradient.addColorStop(0, "rgba(0,0,0,0.85)")
  gradient.addColorStop(0.22, "rgba(0,0,0,0)")
  gradient.addColorStop(0.78, "rgba(0,0,0,0)")
  gradient.addColorStop(1, "rgba(0,0,0,0.85)")
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 4, 128)
  return Texture.from(canvas)
}

const SYMBOL_GLOW: Record<SymbolId, number> = {
  cherry: 0xef4444,
  lemon: 0xfacc15,
  bell: 0xf59e0b,
  bar: 0x818cf8,
  seven: 0xf43f5e,
}

/** One symbol, centred on 0,0. */
function drawSymbol(id: SymbolId, dot: Texture) {
  const symbol = new Container()
  const glow = new Sprite(dot)
  glow.anchor.set(0.5)
  glow.tint = SYMBOL_GLOW[id]
  glow.alpha = 0.38
  glow.scale.set(2.5)
  const g = new Graphics()
  symbol.addChild(glow, g)

  if (id === "cherry") {
    g.moveTo(-20, 8).quadraticCurveTo(-10, -32, 20, -44)
    g.stroke({ width: 5, color: 0x15803d, cap: "round" })
    g.moveTo(22, 14).quadraticCurveTo(14, -20, 20, -44)
    g.stroke({ width: 5, color: 0x15803d, cap: "round" })
    g.ellipse(36, -42, 17, 8).fill(0x22c55e)
    g.ellipse(36, -44, 10, 3).fill({ color: 0xbbf7d0, alpha: 0.7 })
    for (const [x, y] of [
      [-22, 22],
      [22, 28],
    ]) {
      g.circle(x, y, 25).fill(0x991b1b)
      g.circle(x - 1, y - 1, 22).fill(0xef4444)
      g.circle(x - 3, y - 4, 15).fill(0xf87171)
      g.ellipse(x - 9, y - 11, 7, 4).fill({ color: 0xffffff, alpha: 0.85 })
    }
  } else if (id === "lemon") {
    g.rotation = -0.4
    g.circle(-45, 0, 8).fill(0xca8a04)
    g.circle(45, 0, 8).fill(0xca8a04)
    g.ellipse(0, 0, 45, 33).fill(0xca8a04)
    g.ellipse(0, -1, 42, 30).fill(0xfacc15)
    g.ellipse(-4, -5, 34, 21).fill(0xfde047)
    g.ellipse(-14, -13, 15, 6).fill({ color: 0xffffff, alpha: 0.75 })
    g.ellipse(46, -16, 15, 7).fill(0x22c55e)
  } else if (id === "bell") {
    const bell = (scale: number, color: number) => {
      g.moveTo(-42 * scale, 24)
        .quadraticCurveTo(-27 * scale, 12, -27 * scale, -8)
        .bezierCurveTo(-27 * scale, -50 * scale, 27 * scale, -50 * scale, 27 * scale, -8)
        .quadraticCurveTo(27 * scale, 12, 42 * scale, 24)
        .closePath()
        .fill(color)
    }
    g.circle(0, -44, 7).fill(0xb45309)
    g.circle(0, 38, 10).fill(0x92400e)
    bell(1, 0xb45309)
    bell(0.92, 0xf59e0b)
    bell(0.72, 0xfbbf24)
    g.roundRect(-46, 20, 92, 11, 5.5).fill(0xd97706)
    g.roundRect(-42, 21, 84, 4, 2).fill({ color: 0xfef3c7, alpha: 0.7 })
    g.moveTo(-15, -22).quadraticCurveTo(-10, -34, 2, -37)
    g.stroke({ width: 5, color: 0xfffbeb, alpha: 0.85, cap: "round" })
  } else if (id === "bar") {
    g.roundRect(-56, -30, 112, 60, 12).fill(0xfbbf24)
    g.roundRect(-52, -26, 104, 52, 9).fill(0x1e1b4b)
    g.roundRect(-52, -26, 104, 24, 9).fill({ color: 0x6366f1, alpha: 0.45 })
    const text = new Text({
      text: "BAR",
      style: {
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
        fontSize: 36,
        fontWeight: "900",
        letterSpacing: 4,
        fill: 0xffffff,
        dropShadow: { color: 0x818cf8, blur: 8, distance: 0, alpha: 1 },
      },
    })
    text.anchor.set(0.5)
    text.x = 2
    symbol.addChild(text)
  } else {
    const text = new Text({
      text: "7",
      style: {
        fontFamily: "Georgia, 'Times New Roman', serif",
        fontSize: 112,
        fontWeight: "900",
        fontStyle: "italic",
        fill: 0xef4444,
        stroke: { color: 0xfef08a, width: 6, join: "round" },
        dropShadow: { color: 0xf43f5e, blur: 14, distance: 0, alpha: 1 },
        padding: 20,
      },
    })
    text.anchor.set(0.5)
    text.y = -2
    symbol.addChild(text)
  }
  return symbol
}

type Reel = {
  strip: Container
  /** rows -1, 0, 1, 2 from the top */
  cells: { sprite: Sprite; id: SymbolId }[]
  blur: BlurFilter
  offset: number
  speed: number
  mode: "idle" | "spinning" | "bounce"
  /** symbols still to come in from the top before the reel stops */
  queue: SymbolId[] | null
  landAt: number
  bounce: number
}

type Particle = {
  sprite: Sprite
  vx: number
  vy: number
  gravity: number
  life: number
  span: number
  size: number
}

const INITIAL: Grid = [
  ["lemon", "seven", "cherry"],
  ["bell", "seven", "bar"],
  ["cherry", "seven", "lemon"],
]

export type SlotEvents = {
  /** a reel has just stopped: 0, 1 or 2 */
  onReelStop?(index: number): void
}

export async function createSlotView(
  host: HTMLElement,
  events: SlotEvents = {}
): Promise<SlotView> {
  const app = new Application()
  await app.init({
    width: W,
    height: H,
    background: BG,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  })
  app.canvas.style.width = "100%" // the card decides the size
  app.canvas.style.height = "auto"
  app.canvas.style.borderRadius = "12px"
  host.appendChild(app.canvas)

  const dot = glowTexture()
  const world = new Container() // everything that shakes
  app.stage.addChild(world)

  // ---- each symbol is drawn once and kept as a texture ---------------------
  const frame = new Rectangle(-CELL_W / 2, -CELL_H / 2, CELL_W, CELL_H)
  const textures = {} as Record<SymbolId, Texture>
  for (const id of SYMBOLS) {
    const drawing = drawSymbol(id, dot)
    textures[id] = app.renderer.generateTexture({
      target: drawing,
      frame,
      resolution: 2,
      antialias: true,
    })
    drawing.destroy({ children: true })
  }

  // ---- background -------------------------------------------------------
  const nebula = [
    { tint: 0x6d28d9, x: 0.12, y: 0.2, r: 9 },
    { tint: 0x0e7490, x: 0.9, y: 0.85, r: 10 },
    { tint: 0xbe185d, x: 0.88, y: 0.1, r: 7 },
  ].map((blob) => {
    const sprite = new Sprite(dot)
    sprite.anchor.set(0.5)
    sprite.tint = blob.tint
    sprite.alpha = 0.32
    sprite.scale.set(blob.r)
    sprite.blendMode = "add"
    world.addChild(sprite)
    return { sprite, ...blob }
  })

  // ---- cabinet: a glowing frame with a row of bulbs around it ---------------
  const PAD = 14
  const box = { x: LEFT - PAD, y: TOP - PAD, w: REELS_W + PAD * 2, h: REELS_H + PAD * 2 }
  const cabinet = new Graphics()
  world.addChild(cabinet)
  function drawCabinet(color: number) {
    cabinet.clear()
    cabinet.roundRect(box.x, box.y, box.w, box.h, 18).fill(0x0b0b18)
    for (const [width, alpha] of [[20, 0.05], [13, 0.09], [8, 0.16]])
      cabinet.roundRect(box.x, box.y, box.w, box.h, 18).stroke({ width, color, alpha })
    cabinet.roundRect(box.x, box.y, box.w, box.h, 18).stroke({ width: 3, color })
  }

  const bulbs: Sprite[] = []
  {
    const inset = -11
    const x0 = box.x + inset
    const y0 = box.y + inset
    const w = box.w - inset * 2
    const h = box.h - inset * 2
    const perimeter = 2 * (w + h)
    const count = 44
    for (let i = 0; i < count; i++) {
      let d = (perimeter * i) / count
      let x: number, y: number
      if (d < w) [x, y] = [x0 + d, y0]
      else if ((d -= w) < h) [x, y] = [x0 + w, y0 + d]
      else if ((d -= h) < w) [x, y] = [x0 + w - d, y0 + h]
      else [x, y] = [x0, y0 + h - (d - w)]
      const bulb = new Sprite(dot)
      bulb.anchor.set(0.5)
      bulb.blendMode = "add"
      bulb.x = x
      bulb.y = y
      world.addChild(bulb)
      bulbs.push(bulb)
    }
  }

  // ---- reels ---------------------------------------------------------------
  const shade = shadeTexture()
  const reels: Reel[] = []
  for (let i = 0; i < 3; i++) {
    const x = LEFT + i * (CELL_W + GAP)
    const back = new Graphics()
      .roundRect(x, TOP, CELL_W, REELS_H, 10)
      .fill(0x12121f)
      .stroke({ width: 1, color: 0x2e2e4a })
    const window = new Container()
    window.x = x
    window.y = TOP
    const mask = new Graphics().roundRect(0, 0, CELL_W, REELS_H, 10).fill(0xffffff)
    const strip = new Container()
    window.addChild(mask, strip)
    window.mask = mask
    const cells = [-1, 0, 1, 2].map((row) => {
      const id = row < 0 ? randomSymbol() : INITIAL[i][row]
      const sprite = new Sprite(textures[id])
      sprite.anchor.set(0.5)
      sprite.x = CELL_W / 2
      strip.addChild(sprite)
      return { sprite, id }
    })
    const curve = new Sprite(shade)
    curve.x = x
    curve.y = TOP
    curve.width = CELL_W
    curve.height = REELS_H
    world.addChild(back, window, curve)
    reels.push({
      strip,
      cells,
      blur: new BlurFilter({ strengthX: 0, strengthY: 0, quality: 2 }),
      offset: 0,
      speed: 0,
      mode: "idle",
      queue: null,
      landAt: 0,
      bounce: 0,
    })
  }

  // ---- win lines, particles, banner ------------------------------------------
  const lineGlow = new Graphics()
  lineGlow.blendMode = "add"
  const lines = new Graphics()
  const particleLayer = new Container()
  world.addChild(lineGlow, lines, particleLayer)

  const particles: Particle[] = []
  const spare: Sprite[] = []
  function emit(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    tint: number,
    size: number,
    gravity: number
  ) {
    if (particles.length >= MAX_PARTICLES) return
    const sprite = spare.pop() ?? new Sprite(dot)
    sprite.anchor.set(0.5)
    sprite.blendMode = "add"
    sprite.tint = tint
    sprite.x = x
    sprite.y = y
    sprite.visible = true
    if (!sprite.parent) particleLayer.addChild(sprite)
    particles.push({ sprite, vx, vy, gravity, life, span: life, size })
  }
  function burst(x: number, y: number, count: number, colors: number[], speed: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const v = speed * (0.25 + Math.random() * 0.75)
      emit(
        x,
        y,
        Math.cos(angle) * v,
        Math.sin(angle) * v - 60,
        0.6 + Math.random() * 0.8,
        colors[i % colors.length],
        0.22 + Math.random() * 0.4,
        420
      )
    }
  }

  const banner = new Container()
  const bannerBack = new Graphics()
  const bannerText = new Text({
    text: "",
    style: {
      fontFamily: "ui-sans-serif, system-ui, sans-serif",
      fontSize: 30,
      fontWeight: "900",
      letterSpacing: 2,
      fill: 0xffffff,
      dropShadow: { color: 0xffffff, blur: 16, distance: 0, alpha: 0.9 },
      padding: 24,
    },
  })
  bannerText.anchor.set(0.5)
  bannerText.tint = GOLD
  banner.addChild(bannerBack, bannerText)
  banner.x = W / 2
  banner.visible = false
  world.addChild(banner)

  const flash = new Graphics().rect(0, 0, W, H).fill(0xffffff)
  flash.alpha = 0
  flash.tint = GOLD
  app.stage.addChild(flash)

  // ---- state -----------------------------------------------------------------
  let clock = 0
  let now = 0 // ms on the ticker's clock
  let spinStart = 0
  let shake = 0
  let landed: (() => void) | null = null
  let pending: SlotOutcome | null = null
  let lastGrid: Grid = INITIAL
  let win: (SlotOutcome & { age: number; cells: Set<string> }) | null = null
  let rain = 0 // seconds of coin rain left
  let rainDebt = 0
  let pendingGrid: Grid | null = null
  const blurred = new Set<Reel>()

  const centre = (reel: number, row: number) => ({
    x: LEFT + reel * (CELL_W + GAP) + CELL_W / 2,
    y: TOP + row * CELL_H + CELL_H / 2,
  })

  function setCell(reel: Reel, index: number, id: SymbolId) {
    reel.cells[index].id = id
    reel.cells[index].sprite.texture = textures[id]
  }

  function place(reel: Reel) {
    reel.cells.forEach((cell, index) => {
      cell.sprite.y = (index - 1) * CELL_H + CELL_H / 2 + reel.offset + reel.bounce
    })
  }

  function clearWin() {
    win = null
    rain = 0
    pending = null
    banner.visible = false
    lines.clear()
    lineGlow.clear()
    for (const reel of reels)
      for (const cell of reel.cells) {
        cell.sprite.alpha = 1
        cell.sprite.scale.set(1)
      }
  }

  function celebrate(outcome: SlotOutcome) {
    const cells = new Set(outcome.lines.flat().map(([reel, row]) => `${reel}:${row}`))
    win = { ...outcome, age: 0, cells }
    for (const key of cells) {
      const [reel, row] = key.split(":").map(Number)
      const at = centre(reel, row)
      burst(at.x, at.y, outcome.big ? 34 : 18, [GOLD, 0xffffff, 0xfde68a], outcome.big ? 320 : 220)
    }
    flash.alpha = outcome.big ? 0.5 : 0.2
    shake = outcome.big ? 1 : 0.3
    if (outcome.big) rain = 3

    bannerText.text = outcome.winText ?? ""
    bannerText.style.fontSize = outcome.big ? 46 : 30
    const width = bannerText.width + 56
    const height = outcome.big ? 84 : 0
    bannerBack.clear()
    if (outcome.big) {
      bannerBack
        .roundRect(-width / 2, -height / 2, width, height, 18)
        .fill({ color: 0x07070f, alpha: 0.82 })
        .stroke({ width: 3, color: GOLD })
    }
    // a big win sits over the reels; an ordinary one under them
    banner.y = outcome.big ? TOP + REELS_H / 2 : TOP + REELS_H + PAD + 38
    banner.visible = true
    banner.scale.set(0)
  }

  function update(deltaMs: number) {
    const dt = Math.min(deltaMs, 50) / 1000
    clock += dt
    now += Math.min(deltaMs, 50)
    const spinning = reels.some((reel) => reel.mode === "spinning")

    nebula.forEach((blob, i) => {
      blob.sprite.x = blob.x * W + Math.sin(clock * 0.13 + i * 2) * 26
      blob.sprite.y = blob.y * H + Math.cos(clock * 0.11 + i) * 18
    })

    // bulbs: a slow chase when idle, a fast one while spinning, all on for a win
    const chase = spinning ? 16 : 3
    bulbs.forEach((bulb, i) => {
      let level: number
      if (win) level = 0.55 + 0.45 * Math.sin(clock * 14 + (i % 2) * Math.PI)
      else level = Math.max(0, Math.sin(clock * chase - i * 0.55)) ** 3
      bulb.alpha = 0.25 + 0.75 * level
      bulb.scale.set(0.2 + 0.14 * level)
      bulb.tint = win ? GOLD : i % 2 ? VIOLET : CYAN
    })
    drawCabinet(win ? GOLD : VIOLET)

    // reels
    for (const reel of reels) {
      if (reel.mode === "spinning") {
        reel.speed = Math.min(SPEED, reel.speed + SPEED * 6 * dt)
        reel.offset += reel.speed * dt
        if (!reel.queue && pendingGrid && now >= reel.landAt) {
          const column = pendingGrid[reels.indexOf(reel)]
          reel.queue = [column[2], column[1], column[0], randomSymbol()]
        }
        while (reel.offset >= CELL_H && reel.mode === "spinning") {
          reel.offset -= CELL_H
          // every symbol moves one row down; a new one comes in at the top
          for (let i = 3; i > 0; i--) setCell(reel, i, reel.cells[i - 1].id)
          setCell(reel, 0, reel.queue?.shift() ?? randomSymbol())
          if (reel.queue && reel.queue.length === 0) {
            reel.queue = null
            reel.mode = "bounce"
            reel.offset = 0
            reel.speed = 0
            reel.bounce = 0
            reel.landAt = now
            shake = Math.max(shake, 0.22)
            events.onReelStop?.(reels.indexOf(reel))
          }
        }
        // the faster the reel, the more its symbols smear
        const turning = reel.mode === "spinning"
        reel.blur.strengthY = Math.min(reel.speed / 200, 12)
        if (turning && !blurred.has(reel)) {
          reel.strip.filters = [reel.blur]
          blurred.add(reel)
        } else if (!turning && blurred.delete(reel)) {
          reel.strip.filters = []
        }
      } else if (reel.mode === "bounce") {
        // overshoot, then settle
        const t = (now - reel.landAt) / 1000
        reel.bounce = 22 * Math.exp(-9 * t) * Math.sin(t * 22 + 1.2)
        if (t > 0.45) {
          reel.bounce = 0
          reel.mode = "idle"
          if (reels.every((other) => other.mode === "idle")) {
            pendingGrid = null
            const outcome = pending
            pending = null
            if (outcome?.winText) celebrate(outcome)
            landed?.()
            landed = null
          }
        }
      }
      place(reel)
    }

    // win: dim the rest, pulse the winners, draw the lines
    if (win) {
      win.age += dt
      const pulse = 1 + 0.09 * Math.sin(win.age * 9)
      reels.forEach((reel, r) =>
        reel.cells.forEach((cell, index) => {
          const winner = win!.cells.has(`${r}:${index - 1}`)
          cell.sprite.alpha = winner ? 1 : 0.28
          cell.sprite.scale.set(winner ? pulse : 1)
        })
      )
      lines.clear()
      lineGlow.clear()
      win.lines.forEach((line, n) => {
        const color = LINE_COLORS[n % LINE_COLORS.length]
        const points = line.map(([reel, row]) => centre(reel, row))
        const trace = (g: Graphics) => {
          g.moveTo(points[0].x - CELL_W / 2 + 6, points[0].y)
          for (const point of points) g.lineTo(point.x, point.y)
          const last = points[points.length - 1]
          g.lineTo(last.x + CELL_W / 2 - 6, last.y)
          return g
        }
        const glow = 0.6 + 0.4 * Math.sin(win!.age * 9 + n)
        for (const [width, alpha] of [[20, 0.07], [12, 0.14], [7, 0.25]])
          trace(lineGlow).stroke({ width, color, alpha: alpha * glow, cap: "round", join: "round" })
        trace(lines).stroke({
          width: 2.5,
          color: 0xffffff,
          alpha: 0.5 + 0.4 * glow,
          cap: "round",
          join: "round",
        })
      })

      // banner pops in, then breathes
      const t = Math.min(win.age / 0.35, 1)
      const back = 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2
      banner.scale.set(back * (1 + 0.03 * Math.sin(win.age * 6)))

      if (rain > 0) {
        rain -= dt
        rainDebt += dt * 70
        while (rainDebt >= 1) {
          rainDebt -= 1
          emit(
            Math.random() * W,
            -10,
            (Math.random() - 0.5) * 80,
            120 + Math.random() * 160,
            1.6 + Math.random() * 0.8,
            Math.random() < 0.8 ? GOLD : 0xffffff,
            0.3 + Math.random() * 0.4,
            520
          )
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      p.life -= dt
      if (p.life <= 0) {
        p.sprite.visible = false
        spare.push(p.sprite)
        particles[i] = particles[particles.length - 1]
        particles.pop()
        continue
      }
      p.vy += p.gravity * dt
      p.sprite.x += p.vx * dt
      p.sprite.y += p.vy * dt
      const left = p.life / p.span
      p.sprite.alpha = Math.min(1, left * 2)
      p.sprite.scale.set(p.size * (0.4 + 0.6 * left))
    }

    shake = Math.max(0, shake - dt * 2.6)
    world.x = (Math.random() - 0.5) * 16 * shake * shake
    world.y = (Math.random() - 0.5) * 16 * shake * shake
    flash.alpha = Math.max(0, flash.alpha - dt * 2.8)
  }

  function landOn(grid: Grid, outcome: SlotOutcome | null) {
    return new Promise<void>((resolve) => {
      const first = Math.max(now, spinStart + MIN_SPIN_MS)
      reels.forEach((reel, i) => (reel.landAt = first + i * STAGGER_MS))
      pendingGrid = grid
      pending = outcome
      lastGrid = grid
      landed = resolve
    })
  }

  function show(grid: Grid) {
    clearWin()
    lastGrid = grid
    reels.forEach((reel, r) => {
      reel.mode = "idle"
      reel.offset = 0
      if (blurred.delete(reel)) reel.strip.filters = []
      grid[r].forEach((id, row) => setCell(reel, row + 1, id))
      place(reel)
    })
  }

  drawCabinet(VIOLET)
  reels.forEach(place)
  app.ticker.add((ticker) => update(ticker.deltaMS))

  return {
    show,
    startSpin() {
      clearWin()
      landed?.()
      landed = null
      pendingGrid = null
      spinStart = now
      for (const reel of reels) {
        reel.mode = "spinning"
        reel.queue = null
        reel.bounce = 0
        reel.landAt = Infinity
      }
    },
    land: (grid, outcome) => landOn(grid, outcome),
    stop: () => landOn(lastGrid, null),
    destroy() {
      landed?.()
      app.destroy(true, { children: true, texture: true })
    },
  }
}
