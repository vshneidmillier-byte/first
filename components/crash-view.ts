import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
} from "pixi.js"

// The crash game's picture: neon vector on dark, drawn entirely in code.
// The component tells it the multiplier and the phase; everything that moves
// on its own (stars, particles, shake) runs on PixiJS's ticker.

const W = 560
const H = 360
const PAD_L = 46
const PAD_R = 70
const PAD_T = 46
const PAD_B = 34
const MAX_PARTICLES = 420

export type CrashPhase = "idle" | "running" | "cashed_out" | "crashed"

export type CrashView = {
  /** The latest multiplier and phase; growth is per second. */
  render(multiplier: number, phase: CrashPhase, growth: number): void
  destroy(): void
}

const BG = 0x07070f
const CYAN = 0x22d3ee
const VIOLET = 0xa78bfa
const PINK = 0xf472b6
const AMBER = 0xfbbf24
const GREEN = 0xa3e635
const RED = 0xef4444

function mix(a: number, b: number, t: number) {
  const k = Math.min(1, Math.max(0, t))
  const ch = (shift: number) =>
    Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * k)
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/** Cyan at ×1, violet by ×2, pink by ×5, amber from ×10. */
function heat(multiplier: number) {
  if (multiplier < 2) return mix(CYAN, VIOLET, multiplier - 1)
  if (multiplier < 5) return mix(VIOLET, PINK, (multiplier - 2) / 3)
  return mix(PINK, AMBER, (multiplier - 5) / 5)
}

/** A soft round dot: the one texture behind stars, sparks and the nebula. */
function glowTexture() {
  const size = 64
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = size
  const ctx = canvas.getContext("2d")!
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gradient.addColorStop(0, "rgba(255,255,255,1)")
  gradient.addColorStop(0.25, "rgba(255,255,255,0.55)")
  gradient.addColorStop(1, "rgba(255,255,255,0)")
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return Texture.from(canvas)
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

type Star = { sprite: Sprite; depth: number }

const TICK_STEPS = [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500]

export async function createCrashView(host: HTMLElement): Promise<CrashView> {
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

  // ---- background: nebula and stars ---------------------------------
  const nebula = [
    { tint: 0x6d28d9, x: 0.2, y: 0.3, r: 9 },
    { tint: 0x0e7490, x: 0.75, y: 0.7, r: 10 },
    { tint: 0xbe185d, x: 0.85, y: 0.15, r: 7 },
  ].map((blob) => {
    const sprite = new Sprite(dot)
    sprite.anchor.set(0.5)
    sprite.tint = blob.tint
    sprite.alpha = 0.3
    sprite.scale.set(blob.r)
    sprite.blendMode = "add"
    world.addChild(sprite)
    return { sprite, ...blob }
  })

  const stars: Star[] = Array.from({ length: 110 }, () => {
    const sprite = new Sprite(dot)
    sprite.anchor.set(0.5)
    sprite.blendMode = "add"
    sprite.x = Math.random() * W
    sprite.y = Math.random() * H
    world.addChild(sprite)
    return { sprite, depth: 0.25 + Math.random() * 0.75 }
  })

  // ---- scale lines ----------------------------------------------------
  const grid = new Graphics()
  const tickLabels = Array.from({ length: 7 }, () => {
    const text = new Text({
      text: "",
      style: { fontFamily: "ui-monospace, monospace", fontSize: 11, fill: 0x64748b },
    })
    text.anchor.set(1, 0.5)
    text.visible = false
    return text
  })
  world.addChild(grid, ...tickLabels)

  // ---- the curve: wide faint strokes underneath make the glow -------------
  // (no blur filter: a full-screen filter pass every frame is not worth it)
  const curveGlow = new Graphics()
  curveGlow.blendMode = "add"
  const curve = new Graphics()
  world.addChild(curveGlow, curve)

  // ---- particles ------------------------------------------------------
  const particleLayer = new Container()
  world.addChild(particleLayer)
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
    gravity = 0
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

  function burst(x: number, y: number, count: number, colors: number[], speed: number, gravity: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const v = speed * (0.25 + Math.random() * 0.75)
      emit(
        x,
        y,
        Math.cos(angle) * v,
        Math.sin(angle) * v,
        0.6 + Math.random() * 0.9,
        colors[i % colors.length],
        0.25 + Math.random() * 0.5,
        gravity
      )
    }
  }

  // ---- rocket -----------------------------------------------------------
  const rocket = new Container()
  const flame = new Graphics()
  const body = new Graphics()
    .poly([18, 0, 2, -7, -12, -7, -12, 7, 2, 7])
    .fill(0xf8fafc)
    .poly([-12, -7, -20, -13, -8, -7])
    .fill(CYAN)
    .poly([-12, 7, -20, 13, -8, 7])
    .fill(CYAN)
    .circle(4, 0, 3)
    .fill(0x0ea5e9)
  const halo = new Sprite(dot)
  halo.anchor.set(0.5)
  halo.blendMode = "add"
  halo.scale.set(1.6)
  halo.alpha = 0.5
  rocket.addChild(halo, flame, body)
  world.addChild(rocket)

  // ---- multiplier -------------------------------------------------------
  // White text with a white soft shadow, coloured by tint: the colour can
  // change every frame without redrawing the text.
  const label = new Text({
    text: "×1.00",
    style: {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: 64,
      fontWeight: "800",
      fill: 0xffffff,
      dropShadow: { color: 0xffffff, blur: 22, distance: 0, alpha: 0.9 },
      padding: 28,
    },
  })
  const caption = new Text({
    text: "",
    style: {
      fontFamily: "ui-sans-serif, system-ui, sans-serif",
      fontSize: 13,
      fontWeight: "600",
      letterSpacing: 3,
      fill: 0xffffff,
    },
  })
  for (const text of [label, caption]) {
    text.anchor.set(0.5)
    text.x = 196 // top left: the curve never reaches this corner
  }
  label.y = 78
  caption.y = 124
  world.addChild(label, caption)

  const flash = new Graphics().rect(0, 0, W, H).fill(0xffffff)
  flash.alpha = 0
  app.stage.addChild(flash)

  // ---- state --------------------------------------------------------------
  let multiplier = 1
  let phase: CrashPhase = "idle"
  let growth = 0.15
  let clock = 0
  let shake = 0
  let pulse = 0
  let shownLabel = ""
  let shownCaption = ""
  let flying = false // the rocket leaving after a cash-out
  let flySpeed = 0
  let trailDebt = 0
  const tip = { x: PAD_L, y: H - PAD_B, angle: -0.3 }

  /** Screen position of a moment on the curve, in the current scale. */
  function project(seconds: number, spanT: number, spanM: number) {
    return {
      x: PAD_L + (seconds / spanT) * (W - PAD_L - PAD_R),
      y: H - PAD_B - ((Math.exp(growth * seconds) - 1) / spanM) * (H - PAD_T - PAD_B),
    }
  }

  function drawScene(color: number) {
    const seconds = Math.log(Math.max(multiplier, 1)) / growth
    const spanT = Math.max(seconds, 5)
    const spanM = Math.max(multiplier - 1, 0.6)

    // scale lines at round multipliers
    const step = TICK_STEPS.find((s) => spanM / s <= 5) ?? 1000
    grid.clear()
    let used = 0
    for (let value = 1; value <= 1 + spanM + 1e-6 && used < tickLabels.length; value += step) {
      const y = H - PAD_B - ((value - 1) / spanM) * (H - PAD_T - PAD_B)
      grid.moveTo(PAD_L, y).lineTo(W - 12, y)
      const text = tickLabels[used++]
      const wanted = `×${value.toFixed(step < 1 ? 1 : 0)}`
      if (text.text !== wanted) text.text = wanted
      text.x = PAD_L - 6
      text.y = y
      text.visible = true
    }
    for (let i = used; i < tickLabels.length; i++) tickLabels[i].visible = false
    grid.stroke({ width: 1, color: 0x334155, alpha: 0.45 })

    curve.clear()
    curveGlow.clear()
    if (phase === "idle") {
      const start = project(0, spanT, spanM)
      tip.x = start.x
      tip.y = start.y
      tip.angle = -0.35
      return
    }

    const steps = 56
    const points: number[] = []
    for (let i = 0; i <= steps; i++) {
      const point = project((seconds * i) / steps, spanT, spanM)
      points.push(point.x, point.y)
    }
    const endX = points[points.length - 2]
    const endY = points[points.length - 1]

    const trace = (line: Graphics) => {
      line.moveTo(points[0], points[1])
      for (let i = 2; i < points.length; i += 2) line.lineTo(points[i], points[i + 1])
      return line
    }
    for (const [width, alpha] of [[22, 0.05], [15, 0.08], [10, 0.13], [6, 0.22]])
      trace(curveGlow).stroke({ width, color, alpha, cap: "round", join: "round" })
    trace(curve).stroke({ width: 3, color: mix(color, 0xffffff, 0.55), cap: "round", join: "round" })

    if (!flying) {
      // direction of travel: the curve's slope on screen
      const dx = (W - PAD_L - PAD_R) / spanT
      const dy = -((growth * multiplier) / spanM) * (H - PAD_T - PAD_B)
      tip.x = endX
      tip.y = endY
      tip.angle = Math.atan2(dy, dx)
    }
  }

  function update(deltaMs: number) {
    const dt = Math.min(deltaMs, 50) / 1000
    clock += dt
    const running = phase === "running"
    const color =
      phase === "crashed" ? RED : phase === "cashed_out" ? GREEN : heat(multiplier)

    // nebula drifts
    nebula.forEach((blob, i) => {
      blob.sprite.x = blob.x * W + Math.sin(clock * 0.13 + i * 2) * 26
      blob.sprite.y = blob.y * H + Math.cos(clock * 0.11 + i) * 18
    })

    // stars rush past faster as the multiplier climbs
    const rush = running || flying ? 70 + 190 * Math.log(Math.max(multiplier, 1)) : 10
    const angle = Math.PI - 0.5 // down and to the left
    for (const star of stars) {
      const speed = rush * star.depth
      star.sprite.x += Math.cos(angle) * speed * dt
      star.sprite.y += Math.sin(angle) * speed * dt
      if (star.sprite.x < -20 || star.sprite.y > H + 20) {
        if (Math.random() < 0.5) {
          star.sprite.x = W + 10
          star.sprite.y = Math.random() * H
        } else {
          star.sprite.x = Math.random() * W
          star.sprite.y = -10
        }
      }
      star.sprite.rotation = angle
      star.sprite.scale.set(0.09 * star.depth + Math.min(speed / 900, 0.7), 0.09 * star.depth)
      star.sprite.alpha = 0.35 + 0.65 * star.depth
      star.sprite.tint = speed > 220 ? mix(0xffffff, color, 0.5) : 0xffffff
    }

    drawScene(color)

    // rocket
    if (flying) {
      flySpeed += 900 * dt
      tip.x += Math.cos(tip.angle) * flySpeed * dt
      tip.y += Math.sin(tip.angle) * flySpeed * dt
      if (tip.x > W + 60 || tip.y < -60) flying = false
    }
    const rocketShown = phase === "idle" || running || flying
    rocket.visible = rocketShown
    if (rocketShown) {
      const bob = phase === "idle" ? Math.sin(clock * 2.2) * 3 : 0
      rocket.x = tip.x
      rocket.y = tip.y + bob
      rocket.rotation = tip.angle
      halo.tint = color
      const length = (phase === "idle" ? 9 : 20) + Math.random() * 9
      flame
        .clear()
        .poly([-12, -5, -12 - length, 0, -12, 5])
        .fill({ color: AMBER, alpha: 0.95 })
        .poly([-12, -2.5, -12 - length * 0.55, 0, -12, 2.5])
        .fill(0xffffff)

      // exhaust trail
      if (running || flying) {
        trailDebt += dt * (flying ? 160 : 70)
        while (trailDebt >= 1) {
          trailDebt -= 1
          const back = tip.angle + Math.PI + (Math.random() - 0.5) * 0.5
          const v = 50 + Math.random() * 90
          emit(
            rocket.x - Math.cos(tip.angle) * 14,
            rocket.y - Math.sin(tip.angle) * 14,
            Math.cos(back) * v,
            Math.sin(back) * v,
            0.35 + Math.random() * 0.45,
            Math.random() < 0.5 ? AMBER : color,
            0.16 + Math.random() * 0.2
          )
        }
      }
    }

    // particles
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
      p.sprite.alpha = left
      p.sprite.scale.set(p.size * (0.3 + 0.7 * left))
    }

    // multiplier text: recolour every frame, re-render only when it changes
    const wanted = `×${multiplier.toFixed(2)}`
    if (wanted !== shownLabel) {
      shownLabel = wanted
      label.text = wanted
    }
    label.tint = mix(color, 0xffffff, 0.25)
    pulse = Math.max(0, pulse - dt * 2.6)
    const breathe = running ? 1 + Math.sin(clock * 9) * 0.012 : 1
    const scale = (1 + pulse * 0.28) * breathe
    label.scale.set(scale)

    const text =
      phase === "crashed"
        ? "CRASHED"
        : phase === "cashed_out"
          ? "CASHED OUT"
          : phase === "idle"
            ? "READY"
            : ""
    if (text !== shownCaption) {
      shownCaption = text
      caption.text = text
    }
    caption.tint = phase === "idle" ? 0x94a3b8 : color

    // shake and flash fade out
    shake = Math.max(0, shake - dt * 2.4)
    world.x = (Math.random() - 0.5) * 22 * shake * shake
    world.y = (Math.random() - 0.5) * 22 * shake * shake
    flash.alpha = Math.max(0, flash.alpha - dt * 3.2)
  }

  app.ticker.add((ticker) => update(ticker.deltaMS))

  return {
    render(nextMultiplier, nextPhase, nextGrowth) {
      growth = nextGrowth
      const previous = phase
      multiplier = nextMultiplier
      phase = nextPhase
      if (previous === nextPhase) return

      if (nextPhase === "running") {
        flying = false
        pulse = 0.6
      } else if (nextPhase === "crashed") {
        drawScene(RED) // put the tip where the crash happened
        flying = false
        burst(tip.x, tip.y, 110, [RED, AMBER, 0xffffff, PINK], 330, 260)
        shake = 1
        pulse = 1
        flash.tint = 0xff5a5a
        flash.alpha = 0.55
      } else if (nextPhase === "cashed_out") {
        drawScene(GREEN)
        burst(tip.x, tip.y, 70, [GREEN, 0xffffff, CYAN], 240, 120)
        flying = true
        flySpeed = 160
        pulse = 1
        flash.tint = 0xa3e635
        flash.alpha = 0.22
      }
    },
    destroy() {
      app.destroy(true, { children: true, texture: true })
    },
  }
}
