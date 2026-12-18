import { Application, Container, Graphics, Text } from "pixi.js"

// Rain Ridge in PixiJS, concept graphics: everything is drawn in code.
// The React shell (rain-game.tsx) runs the steps one after another:
// sink → build(heights) → rain(water) → [fold(heights) → rain(water)].

const W = 480
const H = 400
const COL_W = 64
const GAP = 8
const CELL = 44
const GROUND = 322
const SKY = 0x0d2229
const STONE = 0x4a5058
const STONE_LINE = 0x2b2f35
const MOSS = 0x6f9a3a
const WATER = 0x3fe0d0
const WATER_TOP = 0xb9fff6
const BRONZE = 0xc79a5b

export type RainView = {
  /** The columns sink into the ground and the water goes away. */
  sink(): Promise<void>
  /** The columns rise to these heights. */
  build(heights: number[]): Promise<void>
  /** It rains; water fills each column's dip. */
  rain(water: number[]): Promise<void>
  /** Peaks become valleys: the water drains and the columns change to these heights. */
  fold(heights: number[]): Promise<void>
  destroy(): void
}

type Tween = { from: number; to: number; start: number; time: number }

type Column = {
  stone: Graphics
  water: Graphics
  height: Text
  label: Text
  h: Tween
  w: Tween
}

const now = () => performance.now() / 1000
const wait = (seconds: number) => new Promise<void>((r) => setTimeout(r, seconds * 1000))
const at = (tween: Tween, t: number) => {
  const p = Math.max(0, Math.min(1, (t - tween.start) / tween.time))
  return tween.from + (tween.to - tween.from) * (1 - (1 - p) ** 3)
}
const still = (value: number): Tween => ({ from: value, to: value, start: 0, time: 1 })

export async function createRainView(host: HTMLElement, columns: number): Promise<RainView> {
  const app = new Application()
  await app.init({
    width: W,
    height: H,
    background: SKY,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  })
  app.canvas.style.width = "100%" // the card decides the size
  app.canvas.style.height = "auto"
  app.canvas.style.borderRadius = "12px"
  host.appendChild(app.canvas)

  // ---- hills far away, the stone base ---------------------------------------------
  const back = new Graphics()
    .poly([0, 250, 70, 150, 140, 220, 230, 120, 330, 210, 410, 140, 480, 200, 480, 400, 0, 400])
    .fill({ color: 0x143a3c })
    .rect(0, GROUND, W, H - GROUND)
    .fill({ color: 0x1c2a2e })
  const left = (W - (columns * COL_W + (columns - 1) * GAP)) / 2
  back
    .roundRect(left - 18, GROUND, columns * COL_W + (columns - 1) * GAP + 36, 44, 6)
    .fill({ color: 0x343a40 })
    .stroke({ width: 2, color: BRONZE })
  app.stage.addChild(back)

  const rainLayer = new Graphics()
  const board = new Container()
  app.stage.addChild(board, rainLayer)

  const drops = new Text({
    text: "DROPS 0",
    style: { fill: 0xe8f6f3, fontFamily: "Georgia, serif", fontSize: 22, letterSpacing: 2 },
  })
  drops.position.set(16, 12)
  app.stage.addChild(drops)
  let banked = 0 // drops of the first rain, once the ridge folds

  const cols: Column[] = Array.from({ length: columns }, (_, i) => {
    const x = left + i * (COL_W + GAP)
    const water = new Graphics()
    const stone = new Graphics()
    const height = new Text({
      text: "",
      style: { fill: 0xf3e6cf, fontFamily: "Georgia, serif", fontSize: 26 },
    })
    height.anchor.set(0.5)
    height.position.set(x + COL_W / 2, GROUND + 22)
    const label = new Text({
      text: "",
      style: { fill: WATER_TOP, fontFamily: "Georgia, serif", fontSize: 18, fontWeight: "bold" },
    })
    label.anchor.set(0.5, 1)
    board.addChild(water, stone, height, label)
    return { stone, water, height, label, h: still(0), w: still(0) }
  })

  // ---- rain ----------------------------------------------------------------------
  const streaks = Array.from({ length: 140 }, () => ({
    x: Math.random() * W,
    y: Math.random() * -H,
    speed: 520 + Math.random() * 260,
    alive: false,
  }))
  let raining = false

  app.ticker.add((ticker) => {
    const t = now()
    const dt = ticker.deltaMS / 1000
    let total = 0
    cols.forEach((col, i) => {
      const x = left + i * (COL_W + GAP)
      const h = at(col.h, t)
      const w = at(col.w, t)
      total += w
      const top = GROUND - h * CELL

      col.stone.clear()
      if (h > 0.01) {
        col.stone.rect(x, top, COL_W, h * CELL).fill({ color: STONE })
        for (let k = 1; k < Math.ceil(h); k++)
          col.stone.rect(x, GROUND - k * CELL - 2, COL_W, 3).fill({ color: STONE_LINE })
        col.stone.rect(x - 2, top - 4, COL_W + 4, 8).fill({ color: MOSS })
        col.stone.rect(x, top, COL_W, h * CELL).stroke({ width: 2, color: STONE_LINE })
      }
      col.water.clear()
      if (w > 0.01) {
        col.water.rect(x - GAP / 2, top - w * CELL, COL_W + GAP, w * CELL).fill({ color: WATER, alpha: 0.7 })
        col.water.rect(x - GAP / 2, top - w * CELL, COL_W + GAP, 3).fill({ color: WATER_TOP })
      }
      col.height.text = h > 0.5 ? String(Math.round(col.h.to)) : ""
      col.label.text = col.w.to > 0 && w > col.w.to * 0.95 ? `+${col.w.to}` : ""
      col.label.position.set(x + COL_W / 2, top - w * CELL - 6)
    })
    drops.text = `DROPS ${banked + Math.round(total)}`

    rainLayer.clear()
    for (const streak of streaks) {
      if (!streak.alive) {
        if (!raining) continue
        streak.alive = true
        streak.y = -Math.random() * H
        streak.x = Math.random() * W
      }
      streak.y += streak.speed * dt
      if (streak.y > GROUND) streak.alive = false
      rainLayer
        .moveTo(streak.x, streak.y)
        .lineTo(streak.x - 3, streak.y - 16)
        .stroke({ width: 1.5, color: 0xcff7ff, alpha: 0.55 })
    }
  })

  const moveHeights = (heights: number[], time: number, gap: number) => {
    const t = now()
    cols.forEach((col, i) => {
      col.h = { from: at(col.h, t), to: heights[i], start: t + i * gap, time }
    })
    return wait(time + gap * (cols.length - 1))
  }
  const moveWater = (water: number[], time: number) => {
    const t = now()
    cols.forEach((col, i) => {
      col.w = { from: at(col.w, t), to: water[i], start: t, time }
    })
    return wait(time)
  }

  return {
    async sink() {
      banked = 0
      await Promise.all([moveWater(cols.map(() => 0), 0.25), moveHeights(cols.map(() => 0), 0.3, 0.03)])
    },
    build(heights) {
      return moveHeights(heights, 0.55, 0.12)
    },
    async rain(water) {
      raining = true
      await wait(0.35)
      await moveWater(water, 1.2)
      raining = false
      await wait(0.3)
    },
    async fold(heights) {
      banked += cols.reduce((total, col) => total + col.w.to, 0)
      await moveWater(cols.map(() => 0), 0.4)
      await moveHeights(cols.map(() => 0), 0.3, 0.05)
      await moveHeights(heights, 0.55, 0.1)
    },
    destroy() {
      app.destroy(true, { children: true })
    },
  }
}
