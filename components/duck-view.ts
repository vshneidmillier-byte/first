import {
  AnimatedSprite,
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  TextureSource,
  TilingSprite,
  type FrameObject,
  type Spritesheet,
  type Texture,
} from "pixi.js"

// "Duck Out!": a crash game told as the flight of a duck, in pixel art.
//
// The scene is 192 x 120 "art pixels", shown 3 times larger. Everything in
// `scene` is placed in art pixels; only the texts (HUD, speech bubble, end
// banner) live outside it, in screen pixels, so the letters stay sharp.
//
// The pictures: public/sprites/duck.png + .json (sprites, from art/duck/*.px)
// and duck-sky / duck-hills / duck-pond .png (scenery), all made by
// art/duck/draw.py. The duck is built from layers on one 24 x 24 grid:
// body, wing, and whatever it wears.

const S = 3
const LW = 192
const LH = 120
const W = LW * S
const H = LH * S
const SKY_H = 600
const MAX_CAM = SKY_H - LH // camera at the pond
const HILLS_Y = 518
const POND_Y = 560
const SIT = { x: 56, y: 84 }
const FLY = { x: 66, y: 58 }

const INK = 0x1a1c2c
const WHITE = 0xf4f4f4
const YELLOW = 0xffcd75
const ORANGE = 0xef7d57
const RED = 0xb13e53
const GREEN = 0xa7f070
const CYAN = 0x73eff7
const GREY = 0x94b0c2

// ---- the scenario ---------------------------------------------------------------

const ZONES: [number, string][] = [
  [1.5, "POND"],
  [3, "TREETOPS"],
  [8, "CLOUDS"],
  [20, "JET LANE"],
  [Infinity, "SPACE"],
]

/** What the duck says on the way up. */
const LINES: [number, string][] = [
  [1.15, "Quack."],
  [1.5, "Goggles on."],
  [2, "Twice the duck."],
  [3, "Is that my pond?"],
  [4, "Scarf. For style."],
  [5, "Tower, this is Duck One."],
  [7, "No bread up here. Good."],
  [10, "Ten times! Stay humble."],
  [15, "I could duck out. Nah."],
  [20, "Helmet on. Space is cold."],
  [35, "Houston, we have a duck."],
  [60, "I am the goose now."],
  [100, "Send bread."],
]

export type Ending = "nofly" | "bread" | "goose" | "lightning" | "jet" | "ufo"

/** How a flight ends depends on how high it got. */
export function endingFor(crashPoint: number): Ending {
  if (crashPoint <= 1) return "nofly"
  if (crashPoint < 1.5) return "bread"
  if (crashPoint < 3) return "goose"
  if (crashPoint < 8) return "lightning"
  if (crashPoint < 20) return "jet"
  return "ufo"
}

const EPITAPHS: Record<Ending, string[]> = {
  nofly: ["Did not take off. It is Monday.", "Engine failure: duck not fed."],
  bread: ["Saw bread. Priorities.", "Bread beats altitude. Always."],
  goose: ["Goose. It is always a goose.", "HONK means no."],
  lightning: ["Today's special: roast duck.", "Should have read the forecast."],
  jet: ["Lost the right-of-way argument.", "Flight QK-1 is delayed. Forever."],
  ufo: ["Abducted. They needed a duck.", "Probably fine. Probably."],
}
const CHEERS = ["Smart duck.", "The duck keeps the bread.", "Quack while you are ahead."]
const BANNERS = ["DUCK OUT?", "EAT MORE BREAD", "FLY GOOSE AIR. OR DON'T."]
const IDLE_LINES = ["Place a bet. I fly.", "Bread first. Then we talk.", "Quack?", "Ready when you are."]

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

// ---- the view ---------------------------------------------------------------------

export type DuckView = {
  /** A round begins: the duck takes off from the pond. `from` is above 1
   *  only when a debug cheat lets the round begin part of the way up. */
  start(from?: number): void
  /** While flying: the multiplier right now. */
  setMultiplier(multiplier: number): void
  /** The flight ended badly at this multiplier. */
  crash(crashPoint: number): void
  /** The player ducked out in time. */
  cashOut(multiplier: number): void
  /** For checks and screenshots: stage an ending without a round. */
  demo(what: Ending | "cash" | "fly", multiplier?: number): void
  destroy(): void
}

export type DuckEvents = {
  /** A sound to play: the name of a file in public/sfx/duck, or "sad" / "win". */
  cue(name: string, options?: { rate?: number; volume?: number; delay?: number }): void
}

type Bit = { node: Container; vx: number; vy: number; g: number; life: number; spin?: number }
type Passer = { node: Container; x: number; y: number; vx: number; vy: number; label?: Text; turn?: number }
type Cloud = { node: Sprite; x: number; wy: number; depth: number }

export async function createDuckView(
  host: HTMLElement,
  events: DuckEvents,
  font: string
): Promise<DuckView> {
  TextureSource.defaultOptions.scaleMode = "nearest" // before anything loads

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

  const [sheet, skyTex, hillsTex, pondTex] = await Promise.all([
    Assets.load<Spritesheet>("/sprites/duck.json"),
    Assets.load<Texture>("/sprites/duck-sky.png"),
    Assets.load<Texture>("/sprites/duck-hills.png"),
    Assets.load<Texture>("/sprites/duck-pond.png"),
    document.fonts.load(`16px ${font}`).catch(() => undefined),
  ])
  const tex = (name: string) => sheet.textures[name]
  const sprite = (name: string) => new Sprite(tex(name))
  const anim = (name: string, loop = true) => {
    const frames: FrameObject[] = sheet.data.animations![name].map((frame) => ({
      texture: sheet.textures[frame],
      time: (sheet.data.frames[frame] as { duration?: number }).duration ?? 100,
    }))
    const node = new AnimatedSprite(frames)
    node.loop = loop
    node.play()
    return node
  }

  // ---- layers, back to front ---------------------------------------------------
  const scene = new Container()
  scene.scale.set(S)
  app.stage.addChild(scene)

  const sky = new Sprite(skyTex)
  const cloudsBack = new Container()
  const hills = new TilingSprite({ texture: hillsTex, width: LW, height: hillsTex.height })
  const passersLayer = new Container()
  const trail = new Container()
  const beam = new Graphics()
  const duck = new Container()
  const actors = new Container()
  const cloudsFront = new Container()
  const pond = new TilingSprite({ texture: pondTex, width: LW, height: pondTex.height })
  const fx = new Container()
  scene.addChild(sky, cloudsBack, hills, passersLayer, trail, beam, duck, actors, cloudsFront, pond, fx)

  // ---- the duck: layers on one 24 x 24 grid -------------------------------------
  duck.pivot.set(12, 12)
  const chute = sprite("chute")
  chute.x = -12 // 48 wide, centred over the duck
  chute.y = -20
  const body = sprite("duck_body")
  const scarf = anim("scarf")
  const wing = sprite("wing_1")
  const goggles = sprite("goggles")
  const shades = sprite("shades")
  const shock = sprite("shock")
  const helmet = sprite("helmet")
  duck.addChild(chute, body, scarf, wing, goggles, shades, shock, helmet)
  const WING = [tex("wing_0"), tex("wing_1"), tex("wing_2")]
  const FLAP = [0, 1, 2, 1]

  // ---- clouds at fixed heights of the sky ----------------------------------------
  const clouds: Cloud[] = []
  for (let i = 0; i < 16; i++) {
    const front = i % 5 === 0
    const node = sprite(`cloud_${i % 3}`)
    if (!front) node.alpha = 0.85
    ;(front ? cloudsFront : cloudsBack).addChild(node)
    clouds.push({
      node,
      x: Math.random() * (LW + 80) - 40,
      wy: 215 + (i / 16) * 250 + Math.random() * 12,
      depth: front ? 1.3 : 0.4 + (i % 3) * 0.2,
    })
  }

  // ---- texts, in screen pixels ------------------------------------------------------
  const hud = new Container()
  app.stage.addChild(hud)
  const label = (size: number, color: number, stroke = 4) => {
    const node = new Text({
      text: "",
      style: { fontFamily: font, fontSize: size, fill: color, stroke: { color: INK, width: stroke } },
    })
    return node
  }
  const multText = label(28, WHITE, 6)
  multText.x = 16
  multText.y = 14
  const zoneText = label(10, CYAN)
  zoneText.x = 18
  zoneText.y = 52
  const altText = label(10, GREY)
  altText.anchor.set(1, 0)
  altText.x = W - 16
  altText.y = 16
  hud.addChild(multText, zoneText, altText)

  const bubble = new Container()
  const bubbleBg = new Graphics()
  const bubbleText = new Text({ text: "", style: { fontFamily: font, fontSize: 10, fill: INK } })
  bubble.addChild(bubbleBg, bubbleText)
  bubble.visible = false
  hud.addChild(bubble)
  let bubbleLeft = 0
  let bubbleAt: { x: number; y: number } | null = null // art pixels; null = the duck
  function say(message: string, seconds = 1.9, at: { x: number; y: number } | null = null) {
    bubbleText.text = message
    const w = Math.ceil(bubbleText.width) + 18
    const h = 28
    bubbleBg
      .clear()
      .rect(0, 0, w, h)
      .fill(WHITE)
      .rect(0, 0, w, h)
      .stroke({ width: 3, color: INK, alignment: 1 })
      .rect(12, h, 9, 3)
      .fill(INK)
      .rect(12, h - 3, 6, 6)
      .fill(WHITE)
      .rect(9, h + 3, 6, 3)
      .fill(INK)
    bubbleText.x = 9
    bubbleText.y = 9
    bubble.visible = true
    bubbleLeft = seconds
    bubbleAt = at
  }

  const banner = new Container()
  const bannerBg = new Graphics()
  const bannerTitle = label(20, WHITE, 6)
  const bannerSub = label(10, WHITE)
  bannerTitle.anchor.set(0.5, 0)
  bannerSub.anchor.set(0.5, 0)
  banner.addChild(bannerBg, bannerTitle, bannerSub)
  banner.visible = false
  hud.addChild(banner)
  function showBanner(title: string, color: number, sub: string) {
    bannerTitle.text = title
    bannerTitle.style.fill = color
    bannerSub.text = sub
    const w = Math.max(bannerTitle.width, bannerSub.width) + 48
    bannerBg
      .clear()
      .rect(-w / 2, 0, w, 78)
      .fill({ color: INK, alpha: 0.86 })
      .rect(-w / 2, 0, w, 78)
      .stroke({ width: 3, color, alignment: 1 })
    bannerTitle.y = 14
    bannerSub.y = 50
    banner.x = W / 2
    // out of the duck's way: below it in flight, above it on the pond
    banner.y = duck.y > 76 ? 84 : 268
    banner.visible = true
  }

  const flash = new Graphics().rect(0, 0, W, H).fill(WHITE)
  flash.alpha = 0
  app.stage.addChild(flash)

  // ---- state -----------------------------------------------------------------------
  let phase: "idle" | "running" | "ending" = "idle"
  let m = 1
  let t = 0 // seconds in this phase
  let clock = 0
  let cam = MAX_CAM
  let scrollX = 0
  let speed = 3
  let shake = 0
  let flapPhase = 0
  let lastFlap = -1
  let lineIndex = 0
  let lastWhole = 1
  let nextPasser = 2.5
  let idleLine = 3
  let trailDebt = 0
  let coinRain = 0
  let coinDebt = 0
  // how the duck moves while a flight ends
  let move: "none" | "fall" | "dive" | "rise" | "float" | "frozen" = "none"
  let vx = 0
  let vy = 0
  let spin = 0
  let beamOn = false
  let ufoNode: AnimatedSprite | null = null

  const bits: Bit[] = []
  const passers: Passer[] = []
  let timers: { at: number; fn: () => void }[] = []
  const after = (seconds: number, fn: () => void) => timers.push({ at: clock + seconds, fn })

  function throwBit(node: Container, x: number, y: number, bvx: number, bvy: number, life: number, g = 160, spinEvery = 0) {
    node.x = x
    node.y = y
    fx.addChild(node)
    bits.push({ node, vx: bvx, vy: bvy, g, life, spin: spinEvery })
  }
  function feathers(count: number, power = 90) {
    for (let i = 0; i < count; i++) {
      const node = sprite(`feather_${i % 2}`)
      node.anchor.set(0.5)
      const angle = Math.random() * Math.PI * 2
      throwBit(node, duck.x, duck.y, Math.cos(angle) * power * Math.random(), Math.sin(angle) * power * Math.random() - 30, 1.1 + Math.random() * 0.6, 70)
    }
  }
  function squares(x: number, y: number, count: number, colors: number[], power: number) {
    for (let i = 0; i < count; i++) {
      const node = new Graphics().rect(0, 0, 1, 1).fill(colors[i % colors.length])
      const angle = Math.random() * Math.PI * 2
      throwBit(node, x, y, Math.cos(angle) * power * Math.random(), Math.sin(angle) * power * Math.random() - 40, 0.5 + Math.random() * 0.5, 260)
    }
  }
  function smoke(count: number) {
    for (let i = 0; i < count; i++) {
      const node = anim("smoke", false)
      node.anchor.set(0.5)
      node.animationSpeed = 0.5
      throwBit(node, duck.x + (Math.random() - 0.5) * 14, duck.y - 4, (Math.random() - 0.5) * 12, -18 - Math.random() * 14, 0.9, 0)
    }
  }

  function dress() {
    const flying = phase === "running"
    goggles.visible = flying && m >= 1.5
    scarf.visible = flying && m >= 4
    helmet.visible = flying && m >= 20
  }

  function clearStage() {
    timers = []
    for (const bit of bits) bit.node.destroy()
    bits.length = 0
    for (const passer of passers) {
      passer.node.destroy({ children: true })
      passer.label?.destroy()
    }
    passers.length = 0
    actors.removeChildren().forEach((child) => child.destroy({ children: true }))
    trail.removeChildren().forEach((child) => child.destroy())
    beam.clear()
    beamOn = false
    ufoNode = null
    banner.visible = false
    bubble.visible = false
    bubbleLeft = 0
    coinRain = 0
    shake = 0
    flash.alpha = 0
    move = "none"
    duck.rotation = 0
    duck.alpha = 1
    duck.visible = true
    for (const part of [body, wing, scarf]) part.tint = 0xffffff
    chute.visible = shades.visible = shock.visible = false
    goggles.visible = scarf.visible = helmet.visible = false
  }

  function toIdle() {
    clearStage()
    phase = "idle"
    m = 1
    t = 0
    idleLine = 1.2
    duck.x = SIT.x
    duck.y = SIT.y
    wing.texture = WING[1]
  }

  /** Everything that happens once the duck is knocked out of the sky. */
  function tumble(pushX: number, pushY: number) {
    move = "fall"
    vx = pushX
    vy = pushY
    spin = 0
    shock.visible = true
  }
  function epitaph(ending: Ending, crashPoint: number, delay: number) {
    after(delay, () => {
      showBanner(`CRASHED x${crashPoint.toFixed(2)}`, ORANGE, pick(EPITAPHS[ending]))
      events.cue("sad")
    })
  }

  const ENDINGS: Record<Ending, (crashPoint: number) => void> = {
    // The duck never leaves the pond.
    nofly(crashPoint) {
      move = "frozen"
      wing.texture = WING[1]
      say("Nope.", 1.6)
      events.cue("quack", { rate: 0.7 })
      epitaph("nofly", crashPoint, 0.5)
    },

    // Bread drops past; the duck goes after it.
    bread(crashPoint) {
      const bread = sprite("bread")
      bread.anchor.set(0.5)
      bread.x = duck.x + 26
      bread.y = duck.y - 30
      actors.addChild(bread)
      let breadV = 40
      move = "frozen"
      shock.visible = true
      say("BREAD?!", 0.7)
      events.cue("equip", { rate: 1.6 })
      const fall = () => {
        if (bread.destroyed) return
        breadV += 3
        bread.y += breadV / 60
        after(1 / 60, fall)
      }
      fall()
      after(0.4, () => {
        move = "dive"
        vx = 34
        vy = 30
        breadV = 150
        events.cue("quack", { rate: 1.5 })
      })
      after(0.95, () => {
        events.cue("nom")
        events.cue("nom", { delay: 0.12, rate: 1.2 })
        events.cue("splash", { delay: 0.2 })
        squares(duck.x, LH - 4, 16, [CYAN, WHITE, 0x41a6f6], 110)
      })
      epitaph("bread", crashPoint, 1.1)
    },

    // A goose, from the right, at speed.
    goose(crashPoint) {
      const goose = new Container()
      goose.pivot.set(12, 12)
      const gooseWing = sprite("goosewing_0")
      goose.addChild(sprite("goose_body"), gooseWing, sprite("angry"))
      goose.x = LW + 16
      goose.y = duck.y - 2
      actors.addChild(goose)
      events.cue("honk")
      let hit = false
      const fly = () => {
        if (goose.destroyed) return
        goose.x -= 380 / 60
        gooseWing.texture = tex(`goosewing_${FLAP[Math.floor(clock * 14) % 4]}`)
        if (!hit && goose.x <= duck.x + 14) {
          hit = true
          events.cue("bonk")
          flash.tint = WHITE
          flash.alpha = 0.7
          shake = 1
          feathers(14)
          tumble(-70, -130)
          say("HONK", 0.9, { x: goose.x - 30, y: goose.y })
        }
        if (goose.x > -30) after(1 / 60, fly)
      }
      fly()
      epitaph("goose", crashPoint, 1.0)
    },

    // A storm cloud nobody ordered.
    lightning(crashPoint) {
      const storm = sprite("storm")
      storm.x = duck.x - 24
      storm.y = -30
      actors.addChild(storm)
      move = "frozen"
      const targetY = duck.y - 52
      const drop = () => {
        if (storm.destroyed) return
        storm.y += (targetY - storm.y) * 0.3
        if (Math.abs(targetY - storm.y) > 0.5) after(1 / 60, drop)
      }
      drop()
      say("Uh oh.", 0.5)
      after(0.35, () => {
        const bolt = sprite("bolt")
        bolt.x = duck.x - 8
        bolt.y = duck.y - 36
        actors.addChild(bolt)
        events.cue("zap")
        flash.tint = WHITE
        flash.alpha = 1
        shake = 1.2
        for (const part of [body, wing, scarf]) part.tint = INK // a silhouette…
        goggles.visible = helmet.visible = false
        shock.visible = true // …with two very white eyes
        squares(duck.x, duck.y, 18, [YELLOW, WHITE, ORANGE], 150)
        after(0.16, () => bolt.destroy())
        after(0.1, () => smoke(3))
        after(0.4, () => smoke(3))
      })
      after(1.0, () => {
        tumble(0, 0)
        events.cue("quack", { rate: 0.6 })
      })
      epitaph("lightning", crashPoint, 1.1)
    },

    // Bigger traffic.
    jet(crashPoint) {
      const jet = sprite("jet")
      jet.x = LW + 20
      jet.y = duck.y - 14
      actors.addChild(jet)
      events.cue("whoosh")
      say("Is that", 0.3)
      let hit = false
      const fly = () => {
        if (jet.destroyed) return
        jet.x -= 620 / 60
        if (!hit && jet.x <= duck.x + 6) {
          hit = true
          events.cue("bonk", { rate: 0.7 })
          flash.tint = WHITE
          flash.alpha = 0.8
          shake = 1.4
          feathers(20, 150)
          tumble(-190, -170)
        }
        if (jet.x > -60) after(1 / 60, fly)
      }
      fly()
      epitaph("jet", crashPoint, 0.9)
    },

    // Somebody up there collects ducks.
    ufo(crashPoint) {
      const ufo = anim("ufo")
      ufo.x = duck.x - 24
      ufo.y = -30
      actors.addChild(ufo)
      ufoNode = ufo
      move = "frozen"
      events.cue("ufo")
      const targetY = duck.y - 50
      const arrive = () => {
        if (ufo.destroyed || beamOn) return
        ufo.y += (targetY - ufo.y) * 0.16
        after(1 / 60, arrive)
      }
      arrive()
      after(0.55, () => {
        beamOn = true
        move = "rise"
        shock.visible = true
        say("quack?", 0.7)
      })
      after(1.35, () => {
        beamOn = false
        beam.clear()
        duck.visible = false
        events.cue("equip", { rate: 2 })
        const leave = () => {
          if (ufo.destroyed) return
          ufo.x += 9
          ufo.y -= 5
          if (ufo.y > -40) after(1 / 60, leave)
        }
        leave()
      })
      epitaph("ufo", crashPoint, 1.5)
    },
  }

  // ---- passers-by: nothing but scenery and jokes --------------------------------------
  function spawnPasser() {
    const zone = ZONES.findIndex(([limit]) => m < limit)
    const high = Math.random() < 0.5
    const y = high ? 8 + Math.random() * 22 : 84 + Math.random() * 14
    const node = new Container()
    const passer: Passer = { node, x: LW + 10, y, vx: -(speed * 0.5 + 20), vy: 0 }
    const roll = Math.random()
    if (zone <= 2 && roll < 0.6) {
      // other ducks, flying the sensible way
      for (const [dx, dy] of [[0, 0], [7, -4], [7, 4], [14, -8], [14, 8]]) {
        const bird = anim("bird")
        bird.x = dx
        bird.y = dy
        bird.gotoAndPlay(Math.floor(Math.random() * 2))
        node.addChild(bird)
      }
    } else if (zone <= 2) {
      node.addChild(sprite("balloon"))
      passer.vy = -7
      passer.y = 100
    } else if (zone === 3) {
      node.addChild(sprite("jet"))
      passer.vx = -(speed * 0.5 + 70)
      passer.label = new Text({
        text: pick(BANNERS),
        style: { fontFamily: font, fontSize: 10, fill: INK },
      })
      const flag = new Graphics()
      passer.label.addChildAt(flag, 0)
      flag.rect(-6, -5, passer.label.width + 12, 20).fill(YELLOW).rect(-6, -5, passer.label.width + 12, 20).stroke({ width: 2, color: INK })
      // the text has to sit above its own background
      const words = new Text({ text: passer.label.text, style: passer.label.style })
      passer.label.addChild(words)
      hud.addChildAt(passer.label, 0)
    } else if (roll < 0.4) {
      const cow = sprite("cow")
      cow.anchor.set(0.5)
      cow.x = cow.y = 8
      node.addChild(cow)
      passer.turn = 0.35 // a cow in space tumbles, a quarter turn at a time
    } else if (roll < 0.75) {
      node.addChild(sprite("satellite"))
    } else {
      const small = anim("ufo")
      node.addChild(small)
      passer.vx = -(speed * 0.5 + 90)
    }
    passersLayer.addChild(node)
    passers.push(passer)
  }

  // ---- every frame ---------------------------------------------------------------------
  app.ticker.add((ticker) => {
    const dt = Math.min(ticker.deltaMS, 50) / 1000
    clock += dt
    t += dt
    const due = timers.filter((timer) => timer.at <= clock)
    timers = timers.filter((timer) => timer.at > clock)
    for (const timer of due) timer.fn()

    const lift = Math.log(m)

    // the world moves, the duck mostly stays
    const wanted =
      phase === "running" ? 44 + 34 * lift : phase === "idle" ? 3 : move === "float" ? 14 : 6
    speed += (wanted - speed) * Math.min(1, dt * 3)
    scrollX += speed * dt
    const camTarget = MAX_CAM * (1 - Math.min(1, lift / Math.log(40)))
    cam += (camTarget - cam) * Math.min(1, dt * 4)
    const camY = Math.round(cam)
    sky.y = -camY
    hills.y = HILLS_Y - camY
    hills.tilePosition.x = -Math.round(scrollX * 0.25)
    pond.y = POND_Y - camY
    pond.tilePosition.x = -Math.round(scrollX * 0.9)
    for (const cloud of clouds) {
      cloud.x -= speed * cloud.depth * dt
      if (cloud.x < -50) cloud.x += LW + 60 + Math.random() * 40
      cloud.node.x = Math.round(cloud.x)
      cloud.node.y = Math.round(cloud.wy - cam)
    }

    // ---- the duck
    if (phase === "idle") {
      duck.x = SIT.x
      duck.y = SIT.y + (Math.sin(t * 2.2) > 0 ? 0 : 1)
      wing.texture = WING[1]
      idleLine -= dt
      if (idleLine <= 0) {
        say(pick(IDLE_LINES), 2.4)
        idleLine = 6 + Math.random() * 4
      }
    } else if (phase === "running") {
      const p = Math.min(1, t / 0.9)
      const ease = 1 - (1 - p) * (1 - p)
      duck.x = Math.round(SIT.x + (FLY.x - SIT.x) * ease)
      duck.y = Math.round(SIT.y + (FLY.y - SIT.y) * ease + Math.sin(t * 5) * 2 * ease)
      flapPhase += dt * (9 + 2.5 * lift)
      const beat = Math.floor(flapPhase) % 4
      wing.texture = WING[FLAP[beat]]
      if (beat === 2 && lastFlap !== Math.floor(flapPhase)) {
        lastFlap = Math.floor(flapPhase)
        if (lastFlap % 8 === 2) events.cue("flap", { rate: 0.9 + Math.random() * 0.3 })
      }
      dress()

      // what the duck has to say about it
      while (lineIndex < LINES.length && m >= LINES[lineIndex][0]) {
        say(LINES[lineIndex][1])
        events.cue("quack", { rate: 0.9 + Math.random() * 0.4 })
        if (LINES[lineIndex][0] === 1.5 || LINES[lineIndex][0] === 4 || LINES[lineIndex][0] === 20)
          events.cue("equip", { delay: 0.1 })
        lineIndex++
      }
      if (Math.floor(m) > lastWhole) {
        lastWhole = Math.floor(m)
        events.cue("ding", { rate: 2 ** (Math.min(lastWhole - 2, 12) / 12) })
      }

      // a dotted wake
      trailDebt += dt * 22
      while (trailDebt >= 1) {
        trailDebt -= 1
        const dot = new Graphics().rect(0, 0, 1, 1).fill(WHITE)
        dot.x = duck.x - 11
        dot.y = duck.y + 2 + Math.round(Math.random() * 2)
        dot.alpha = 0.8
        trail.addChild(dot)
      }

      nextPasser -= dt
      if (nextPasser <= 0 && t > 1.2) {
        spawnPasser()
        nextPasser = 2.4 + Math.random() * 2.2
      }
    } else {
      // a flight is ending
      if (move === "fall") {
        vy += 420 * dt
        duck.x += vx * dt
        duck.y += vy * dt
        spin += dt
        duck.rotation = (Math.floor(spin / 0.09) % 4) * (Math.PI / 2) // quarter turns only
        if (Math.random() < dt * 9 && duck.y < LH + 10) feathers(1, 20)
      } else if (move === "dive") {
        vy += 520 * dt
        duck.x += vx * dt
        duck.y += vy * dt
        duck.rotation = Math.PI / 2
        wing.texture = WING[0]
      } else if (move === "rise") {
        duck.y -= 42 * dt
        if (ufoNode) duck.x += (ufoNode.x + 24 - duck.x) * Math.min(1, dt * 6)
        duck.alpha = Math.max(0.35, duck.alpha - dt * 0.7)
        wing.texture = WING[Math.floor(clock * 20) % 3]
      } else if (move === "float") {
        duck.y = Math.min(70, duck.y + 7 * dt)
        duck.x = FLY.x + Math.round(Math.sin(t * 1.6) * 3)
        wing.texture = WING[1]
      }
      if (beamOn && ufoNode) {
        const top = ufoNode.y + 17
        beam
          .clear()
          .poly([ufoNode.x + 16, top, ufoNode.x + 32, top, duck.x + 16, duck.y + 14, duck.x - 16, duck.y + 14])
          .fill({ color: YELLOW, alpha: 0.28 + 0.1 * Math.sin(clock * 40) })
      }
      if (coinRain > 0) {
        coinRain -= dt
        coinDebt += dt * 22
        while (coinDebt >= 1) {
          coinDebt -= 1
          const coin = anim("coin")
          coin.anchor.set(0.5)
          coin.gotoAndPlay(Math.floor(Math.random() * 4))
          throwBit(coin, duck.x, duck.y - 6, (Math.random() - 0.5) * 170, -120 - Math.random() * 90, 1.5, 300)
        }
      }
    }

    // ---- everything loose
    for (const dot of [...trail.children]) {
      dot.x -= (speed + 20) * dt
      dot.alpha -= dt * 1.6
      if (dot.alpha <= 0) dot.destroy()
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const bit = bits[i]
      bit.life -= dt
      if (bit.life <= 0) {
        bit.node.destroy()
        bits.splice(i, 1)
        continue
      }
      bit.vy += bit.g * dt
      bit.node.x += bit.vx * dt
      bit.node.y += bit.vy * dt
      if (bit.life < 0.3) bit.node.alpha = bit.life / 0.3
    }
    for (let i = passers.length - 1; i >= 0; i--) {
      const passer = passers[i]
      passer.x += passer.vx * dt
      passer.y += passer.vy * dt
      passer.node.x = Math.round(passer.x)
      passer.node.y = Math.round(passer.y)
      if (passer.turn) passer.node.children[0].rotation = Math.floor(clock / passer.turn) * (Math.PI / 2)
      if (passer.label) {
        passer.label.x = (passer.x + 50) * S
        passer.label.y = (passer.y + 9) * S
      }
      if (passer.x < -180 || passer.y < -30) {
        passer.node.destroy({ children: true })
        passer.label?.destroy({ children: true })
        passers.splice(i, 1)
      }
    }

    // ---- texts
    multText.text = `x${m.toFixed(2)}`
    multText.style.fill = m >= 10 ? ORANGE : m >= 2 ? YELLOW : WHITE
    zoneText.text = phase === "idle" ? "POND INTERNATIONAL" : ZONES.find(([limit]) => m < limit)![1]
    altText.text = `ALT ${Math.round((m - 1) * 1200)} LOAVES`
    if (bubble.visible) {
      bubbleLeft -= dt
      const at = bubbleAt ?? { x: duck.x, y: duck.y }
      bubble.x = Math.max(6, Math.min(W - bubble.width - 6, at.x * S + 14))
      bubble.y = Math.max(74, at.y * S - 78)
      if (bubbleLeft <= 0) bubble.visible = false
    }

    shake = Math.max(0, shake - dt * 2.6)
    const reach = Math.round(shake * 2)
    scene.x = Math.round((Math.random() * 2 - 1) * reach) * S
    scene.y = Math.round((Math.random() * 2 - 1) * reach) * S
    flash.alpha = Math.max(0, flash.alpha - dt * 3.2)
  })

  toIdle()
  cam = MAX_CAM

  function start(from = 1) {
    clearStage()
    phase = "running"
    m = from
    t = 0
    // lines and chimes already passed are not said all at once
    lineIndex = LINES.findIndex(([at]) => at > from)
    if (lineIndex < 0) lineIndex = LINES.length
    lastWhole = Math.floor(from)
    flapPhase = 0
    lastFlap = -1
    nextPasser = 2.2
    duck.x = SIT.x
    duck.y = SIT.y
    events.cue("takeoff", { volume: 0.6 })
    events.cue("splash", { volume: 0.7 })
    squares(SIT.x, SIT.y + 6, 14, [CYAN, WHITE, 0x41a6f6], 90)
  }

  function crash(crashPoint: number) {
    if (phase === "ending") return
    phase = "ending"
    m = crashPoint
    t = 0
    bubble.visible = false
    ENDINGS[endingFor(crashPoint)](crashPoint)
  }

  function cashOut(multiplier: number) {
    if (phase === "ending") return
    phase = "ending"
    m = multiplier
    t = 0
    move = "float"
    chute.visible = true
    shades.visible = true
    goggles.visible = false
    helmet.visible = false
    coinRain = 1.5
    flash.tint = YELLOW
    flash.alpha = 0.3
    say("Deal with it.", 2.2)
    showBanner(`DUCKED OUT x${multiplier.toFixed(2)}`, GREEN, pick(CHEERS))
    events.cue("win")
  }

  return {
    start,
    setMultiplier(multiplier) {
      if (phase === "running") m = multiplier
    },
    crash,
    cashOut,
    demo(what, multiplier) {
      const at = multiplier ?? { nofly: 1, bread: 1.3, goose: 2.2, lightning: 5, jet: 12, ufo: 28, cash: 3.4, fly: 2.4 }[what]
      start()
      m = at
      t = 2
      cam = MAX_CAM * (1 - Math.min(1, Math.log(at) / Math.log(40)))
      while (lineIndex < LINES.length && at >= LINES[lineIndex][0]) lineIndex++
      lastWhole = Math.floor(at)
      duck.x = FLY.x
      duck.y = FLY.y
      dress()
      if (what === "nofly") {
        t = 0
        duck.x = SIT.x
        duck.y = SIT.y
      }
      if (what === "cash") cashOut(at)
      else if (what !== "fly") crash(at)
    },
    destroy() {
      // the sprite sheet stays in the Assets cache for the next mount
      app.destroy(true, { children: true })
    },
  }
}
