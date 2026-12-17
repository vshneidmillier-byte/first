import {
  AnimatedSprite,
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  TextureSource,
  type FrameObject,
  type Spritesheet,
} from "pixi.js"

// The Mines board in pixel art. Every picture comes from one sprite sheet
// (public/sprites/mines.png + .json), built from the text files in art/mines
// by tools/pixelart/px.py. Pixel art rules followed here: one whole-number
// scale for everything, whole-pixel positions, nearest-neighbour sampling.

const SCALE = 4 // one sprite pixel = 4 screen pixels, everywhere
const TILE = 16 * SCALE
const GAP = SCALE
const SIDE = 5
const BOARD = SIDE * TILE + (SIDE - 1) * GAP
const W = 560
const H = 412
const LEFT = 20
const TOP = 38
const PANEL_X = LEFT + BOARD + 20
const PANEL_W = W - PANEL_X - 20

// the game's palette (art/mines/palette.txt), for everything drawn in code
const INK = 0x1a1c2c
const YELLOW = 0xffcd75
const ORANGE = 0xef7d57
const RED = 0xb13e53
const CYAN = 0x73eff7
const WHITE = 0xf4f4f4
const GREY = 0x94b0c2
const GREEN = 0xa7f070

export type MinesView = {
  /** A fresh board: every cell hidden. */
  reset(): void
  /** Debug cheat: mark the hidden cells that hold a mine. */
  hint(mineCells: number[]): void
  /** Whether cells react to the pointer. */
  setActive(active: boolean): void
  revealGem(cell: number, label: string): void
  revealMine(cell: number): void
  /** The round is over: show what the other cells held. */
  showRest(mineCells: number[]): void
  setMultiplier(value: string, next: string | null, gems: number): void
  /** A cash-out: coins, and the miner cheers. */
  celebrate(): void
  destroy(): void
}

export type MinesEvents = {
  onPick(cell: number): void
  onHover?(): void
}

type Cell = {
  box: Container
  tile: Sprite
  item: AnimatedSprite | null
  open: boolean
  pop: number // seconds since the item appeared
}

type Bit = {
  node: Container
  vx: number
  vy: number
  gravity: number
  life: number
}

export async function createMinesView(
  host: HTMLElement,
  events: MinesEvents,
  font: string
): Promise<MinesView> {
  // before anything is loaded: never smooth a pixel
  TextureSource.defaultOptions.scaleMode = "nearest"

  const app = new Application()
  await app.init({
    width: W,
    height: H,
    background: INK,
    antialias: false,
    roundPixels: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  })
  app.canvas.style.width = "100%" // the card decides the size
  app.canvas.style.height = "auto"
  app.canvas.style.borderRadius = "12px"
  app.canvas.style.imageRendering = "pixelated"
  host.appendChild(app.canvas)

  const [sheet] = await Promise.all([
    Assets.load<Spritesheet>("/sprites/mines.json"),
    document.fonts.load(`16px ${font}`).catch(() => undefined),
  ])
  const tex = (name: string) => sheet.textures[name]
  /** An animation with the frame times written in the .px files. */
  const frames = (name: string): FrameObject[] =>
    sheet.data.animations![name].map((frame) => ({
      texture: sheet.textures[frame],
      time: (sheet.data.frames[frame] as { duration?: number }).duration ?? 100,
    }))
  const animated = (name: string, loop = true) => {
    const sprite = new AnimatedSprite(frames(name))
    sprite.loop = loop
    sprite.anchor.set(0.5)
    sprite.scale.set(SCALE)
    sprite.play()
    return sprite
  }

  const world = new Container() // everything that shakes
  app.stage.addChild(world)

  // ---- cave wall: the same tile, repeated ----------------------------------
  for (let y = 0; y < H; y += TILE)
    for (let x = 0; x < W; x += TILE) {
      const wall = new Sprite(tex("cave"))
      wall.scale.set(SCALE)
      wall.x = x
      wall.y = y
      world.addChild(wall)
    }

  // ---- board -----------------------------------------------------------------
  const frame = new Graphics()
    .rect(LEFT - 8, TOP - 8, BOARD + 16, BOARD + 16)
    .fill(INK)
    .rect(LEFT - 8, TOP - 8, BOARD + 16, BOARD + 16)
    .stroke({ width: 4, color: 0x566c86, alignment: 1 })
  world.addChild(frame)

  let active = false
  const cells: Cell[] = []
  for (let i = 0; i < SIDE * SIDE; i++) {
    const box = new Container()
    box.x = LEFT + (i % SIDE) * (TILE + GAP)
    box.y = TOP + Math.floor(i / SIDE) * (TILE + GAP)
    const tile = new Sprite(tex("tile_hidden"))
    tile.scale.set(SCALE)
    box.addChild(tile)
    const cell: Cell = { box, tile, item: null, open: false, pop: 0 }
    box.eventMode = "static"
    box.on("pointerover", () => {
      if (!active || cell.open) return
      tile.texture = tex("tile_hover")
      events.onHover?.()
    })
    box.on("pointerout", () => {
      if (!cell.open) tile.texture = tex("tile_hidden")
    })
    box.on("pointertap", () => {
      if (active && !cell.open) events.onPick(i)
    })
    world.addChild(box)
    cells.push(cell)
  }
  const centre = (i: number) => ({
    x: cells[i].box.x + TILE / 2,
    y: cells[i].box.y + TILE / 2,
  })

  // ---- side panel: multiplier and the miner ------------------------------------
  const text = (size: number, color: number) => {
    const node = new Text({
      text: "",
      style: { fontFamily: font, fontSize: size, fill: color },
    })
    world.addChild(node)
    return node
  }
  const label = text(8, GREY)
  label.text = "CASH OUT PAYS"
  label.x = PANEL_X
  label.y = TOP
  const value = text(24, YELLOW)
  value.x = PANEL_X
  value.y = TOP + 18
  const nextLabel = text(8, GREY)
  nextLabel.x = PANEL_X
  nextLabel.y = TOP + 62
  const gemIcon = new Sprite(tex("gem_0"))
  gemIcon.scale.set(2)
  gemIcon.x = PANEL_X - 4
  gemIcon.y = TOP + 84
  world.addChild(gemIcon)
  const gemCount = text(16, CYAN)
  gemCount.x = PANEL_X + 34
  gemCount.y = TOP + 92

  const MINER_SCALE = 8
  let miner = animated("miner_idle")
  let minerMood: "idle" | "cheer" | "shock" = "idle"
  let moodLeft = 0
  function setMiner(mood: typeof minerMood, seconds = 0) {
    if (mood === minerMood && mood !== "idle") {
      moodLeft = seconds
      return
    }
    minerMood = mood
    moodLeft = seconds
    world.removeChild(miner)
    miner.destroy()
    miner = animated(`miner_${mood}`)
    miner.scale.set(MINER_SCALE)
    miner.x = PANEL_X + Math.floor(PANEL_W / 2)
    miner.y = H - 20 - (16 * MINER_SCALE) / 2
    world.addChildAt(miner, world.getChildIndex(effects))
  }

  // ---- effects -------------------------------------------------------------------
  const effects = new Container()
  world.addChild(effects)
  const bits: Bit[] = []
  function throwBit(node: Container, x: number, y: number, vx: number, vy: number, life: number, gravity = 900) {
    node.x = x
    node.y = y
    effects.addChild(node)
    bits.push({ node, vx, vy, gravity, life })
  }
  /** Square sparks: one sprite pixel each, in palette colours. */
  function sparks(x: number, y: number, count: number, colors: number[], speed: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const v = speed * (0.4 + Math.random() * 0.6)
      const square = new Graphics().rect(-SCALE / 2, -SCALE / 2, SCALE, SCALE).fill(colors[i % colors.length])
      throwBit(square, x, y, Math.cos(angle) * v, Math.sin(angle) * v - 120, 0.5 + Math.random() * 0.4)
    }
  }
  function floatText(x: number, y: number, content: string, color: number) {
    const node = new Text({
      text: content,
      style: { fontFamily: font, fontSize: 12, fill: color, stroke: { color: INK, width: 4 } },
    })
    node.anchor.set(0.5)
    throwBit(node, x, y, 0, -70, 0.9, 0)
  }

  const flash = new Graphics().rect(0, 0, W, H).fill(WHITE)
  flash.alpha = 0
  app.stage.addChild(flash)

  let shake = 0
  let coinRain = 0
  let coinDebt = 0

  function open(i: number, item: string, loop: boolean) {
    const cell = cells[i]
    cell.open = true
    cell.pop = 0
    cell.tile.texture = tex("tile_open")
    cell.tile.tint = 0xffffff
    cell.tile.alpha = 1
    cell.item?.destroy()
    cell.item = animated(item, loop)
    cell.item.x = TILE / 2
    cell.item.y = TILE / 2
    cell.box.addChild(cell.item)
    return cell
  }

  app.ticker.add((ticker) => {
    const dt = Math.min(ticker.deltaMS, 50) / 1000

    // items pop in: small, too big, then the right size (whole steps, no blur)
    for (const cell of cells) {
      if (!cell.item) continue
      cell.pop += dt
      const step = cell.pop < 0.05 ? 0.5 : cell.pop < 0.13 ? 1.25 : 1
      cell.item.scale.set(SCALE * step)
    }

    for (let i = bits.length - 1; i >= 0; i--) {
      const bit = bits[i]
      bit.life -= dt
      if (bit.life <= 0) {
        bit.node.destroy()
        bits.splice(i, 1)
        continue
      }
      bit.vy += bit.gravity * dt
      bit.node.x += bit.vx * dt
      bit.node.y += bit.vy * dt
      if (bit.life < 0.25) bit.node.alpha = bit.life / 0.25
    }

    if (coinRain > 0) {
      coinRain -= dt
      coinDebt += dt * 26
      while (coinDebt >= 1) {
        coinDebt -= 1
        const coin = animated("coin")
        coin.scale.set(SCALE / 2)
        coin.gotoAndPlay(Math.floor(Math.random() * 4))
        throwBit(
          coin,
          miner.x + (Math.random() - 0.5) * 30,
          miner.y - 40,
          (Math.random() - 0.5) * 420,
          -380 - Math.random() * 260,
          1.4
        )
      }
    }

    if (moodLeft > 0) {
      moodLeft -= dt
      if (moodLeft <= 0) setMiner("idle")
    }

    // shake in whole sprite pixels, so nothing smears
    shake = Math.max(0, shake - dt * 2.4)
    const reach = Math.round(shake * 3)
    world.x = Math.round((Math.random() * 2 - 1) * reach) * SCALE
    world.y = Math.round((Math.random() * 2 - 1) * reach) * SCALE
    flash.alpha = Math.max(0, flash.alpha - dt * 3)
  })

  setMiner("idle")

  const view: MinesView = {
    reset() {
      coinRain = 0
      for (const cell of cells) {
        cell.open = false
        cell.item?.destroy()
        cell.item = null
        cell.tile.texture = tex("tile_hidden")
        cell.tile.alpha = 1
        cell.tile.tint = 0xffffff
      }
      setMiner("idle")
    },
    hint(mineCells) {
      for (const i of mineCells) if (!cells[i].open) cells[i].tile.tint = ORANGE
    },
    setActive(next) {
      active = next
      for (const cell of cells) {
        cell.box.cursor = next && !cell.open ? "pointer" : "default"
        if (!next && !cell.open) cell.tile.texture = tex("tile_hidden")
      }
    },
    revealGem(i, labelText) {
      open(i, "gem", true)
      cells[i].box.cursor = "default"
      const at = centre(i)
      sparks(at.x, at.y, 10, [CYAN, WHITE, 0x41a6f6], 260)
      floatText(at.x, at.y - 28, labelText, GREEN)
    },
    revealMine(i) {
      open(i, "bomb", true)
      const at = centre(i)
      const boom = animated("boom", false)
      boom.scale.set(SCALE * 2)
      boom.x = at.x
      boom.y = at.y
      boom.onComplete = () => boom.destroy()
      effects.addChild(boom)
      sparks(at.x, at.y, 22, [YELLOW, ORANGE, RED, WHITE], 420)
      shake = 1
      flash.tint = ORANGE
      flash.alpha = 0.6
      setMiner("shock", 2.5)
    },
    showRest(mineCells) {
      cells.forEach((cell, i) => {
        if (cell.open) return
        const mine = mineCells.includes(i)
        open(i, mine ? "bomb" : "gem", false)
        cell.item!.gotoAndStop(0)
        cell.item!.alpha = mine ? 0.6 : 0.35
        cell.tile.alpha = 0.6
        cell.pop = 1 // no pop for these
      })
    },
    setMultiplier(amount, next, gems) {
      value.text = amount
      nextLabel.text = next ? `NEXT GEM ${next}` : ""
      gemCount.text = `x${gems}`
    },
    celebrate() {
      coinRain = 1.6
      setMiner("cheer", 2.6)
      flash.tint = YELLOW
      flash.alpha = 0.25
    },
    destroy() {
      // not texture: true — the sprite sheet belongs to Assets' cache and a
      // second view (or React's double mount in dev) needs it again
      app.destroy(true, { children: true })
    },
  }
  return view
}
