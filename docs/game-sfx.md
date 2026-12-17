# Game sound effects: how an agent makes them here

For any AI agent (or person) adding sounds to a game in this project.
Worked example: the Gem Mines game (`art/mines/sounds.json`,
`public/sfx/mines/`, `lib/sfx-player.ts`, `components/mines-game.tsx`).

## The idea

jsfxr (https://sfxr.me, npm package `jsfxr`, already a dependency) makes
8-bit style effects from about 25 numbers. The website is for people with
ears. An agent cannot hear, so `tools/sfx/sfx.mjs` does two things:

- it builds `.wav` files from a JSON recipe, the same result every time;
- it **measures** each sound and prints the numbers. Choosing and checking
  a sound is reading that table.

```
art/<game>/sounds.json
        |  node tools/sfx/sfx.mjs build art/<game>/sounds.json public/sfx/<game>
        v
public/sfx/<game>/<name>.wav   (16-bit mono, 44.1 kHz)
```

## The loop

Run from the project root (Node 22).

```bash
node tools/sfx/sfx.mjs explore pickupCoin --count 8
node tools/sfx/sfx.mjs build art/mines/sounds.json public/sfx/mines
node tools/sfx/sfx.mjs inspect public/sfx/mines/gem.wav
node tools/sfx/sfx.mjs params pickupCoin 3
```

1. `explore <preset>` rolls the preset with seeds 1, 2, 3… and prints one
   line per seed (`--from 20` for other seeds, `--out dir` to also write
   them as WAV for a person to hear).
2. Pick the seed whose numbers fit the job (table below) and add it to the
   recipe.
3. `build`, read the table it prints, adjust with `set`, build again.
4. `inspect` measures any WAV, also ones from elsewhere.
5. `params` prints all numbers of a preset + seed, to copy and edit.

## Reading the numbers

| column | meaning | use |
|---|---|---|
| `ms` | length | click 30–100, pickup 100–250, jump/start 200–350, reward 400–700, explosion 500–900 |
| `peak` | loudest sample, 0–1 | `build` scales every sound to 0.85 (or the recipe's `peak`) |
| `rms` | average loudness | a square wave at the same peak sounds much louder than a decaying noise: lower `peak` for long square sounds |
| `startHz`, `endHz` | pitch in the first and the last part | rising = good news, falling = bad news |
| `tone` | 0–1, how clear the note is | above 0.8 a clean note; below 0.4 noise or a thud (then the Hz columns mean nothing) |
| `shape` | `rising`, `falling`, `steady`, `noise` | a quick summary of the three above |

What fits what:

- Reward (coin, gem, win): `tone` high, `rising`, 800–2500 Hz.
- Button, pick, hover: `steady`, short, quiet (`peak` 0.25–0.5). Sounds
  heard often must be the quietest.
- Start, jump: `rising`, square wave, 300–900 Hz.
- Explosion, hit, lose: `noise` or `falling`, long decay.
- A big win: `powerUp` with `ms` over 400.

## Recipe format

`sounds.json` is one object, a sound per key (keys starting with `//` are
comments). Three ways to describe a sound:

```json
{
  "gem":   { "preset": "pickupCoin", "seed": 3 },
  "bomb":  { "preset": "explosion", "seed": 4, "set": { "p_env_decay": 0.6 } },
  "hover": { "params": { "wave_type": 0, "p_base_freq": 0.55, "p_env_sustain": 0.1, "p_env_decay": 0.17 }, "peak": 0.25 },
  "fromSite": { "b58": "34T6Pks…" }
}
```

- `preset` + `seed`: one of `pickupCoin`, `laserShoot`, `explosion`,
  `powerUp`, `hitHurt`, `jump`, `blipSelect`, `synth`, `tone`, `click`,
  `random`. The seed makes the preset's dice repeatable.
- `set`: change single parameters of that preset.
- `params`: a sound from scratch; parameters not named keep jsfxr's defaults.
- `b58`: the code of a sound made on the sfxr.me page (the text after `#`
  in its share link). This is how a person hands a sound they liked to the
  agent. Not tried here with a real code from the site.
- `peak`: how loud the file is, 0–1, default 0.85.

## The parameters that matter

All are 0–1 unless noted.

| parameter | does |
|---|---|
| `wave_type` | 0 square (classic 8-bit), 1 sawtooth (brighter, buzzy), 2 sine (soft), 3 noise (explosions, hits) |
| `p_env_attack`, `p_env_sustain`, `p_env_decay` | fade in, hold, fade out. Each part lasts about 2270 × p² ms: 0.1 ≈ 23 ms, 0.17 ≈ 65 ms, 0.6 ≈ 820 ms |
| `p_env_punch` | extra kick at the start of the hold |
| `p_base_freq` | pitch. Roughly Hz = 3528 × (f² + 0.001): 0.2 ≈ 145 Hz, 0.35 ≈ 435, 0.55 ≈ 1070, 0.7 ≈ 1730 |
| `p_freq_ramp` | −1…1, pitch slide: positive rises, negative falls |
| `p_freq_dramp` | −1…1, the slide speeds up or slows down |
| `p_arp_mod`, `p_arp_speed` | one jump in pitch after a moment: the two-note "coin" sound |
| `p_vib_strength`, `p_vib_speed` | vibrato |
| `p_duty`, `p_duty_ramp` | square wave only: thin (0) to hollow (0.5) |
| `p_repeat_speed` | restarts the slides: a stutter, good for alarms and power-ups |
| `p_lpf_freq`, `p_hpf_freq` | 1 = low-pass open (bright); raise the high-pass to thin a sound out |
| `p_pha_offset`, `p_pha_ramp` | phaser, for a "whoosh" |

## Things that went wrong, so you can skip them

- `sfxr.toBuffer()` returns integers 0–255, not floats: measuring them gives
  nonsense (every sound "3675 Hz"). The tool uses
  `new SoundEffect(params).getRawBuffer().normalized` instead.
- Some preset + seed pairs produce NaN samples or peaks above 1. The tool
  replaces NaN with silence and scales the rest; a line with odd numbers in
  `explore` (0 Hz start, tone under 0.5 on a tonal preset) is one to skip.
- Presets call `Math.random`. Without a seed, every build gives other
  sounds. Always go through the recipe.
- A sound shorter than about 12 ms cannot be measured for pitch (0 Hz,
  `noise`): the first `hover` was 9 ms and inaudible as a note.
- The envelope numbers are not seconds. Check `ms` after every change.
- The pitch reading can be one octave low on sawtooth sounds. Trust the
  direction (rising, falling) more than the exact Hz.

## Playing them in the game

`lib/sfx-player.ts` loads the WAVs and plays them with the Web Audio API:

```ts
const sfx = createSfx("/sfx/mines", ["start", "pick", "gem", "bomb"] as const, "mines.muted")
sfx.unlock()                      // inside a click handler: browsers require it
sfx.play("gem", { rate: 2 ** (step / 12) })   // each gem one semitone higher
sfx.play("lose", { delay: 0.45 })             // after the explosion
sfx.setMuted(true)                // remembered in localStorage
```

- `rate` changes pitch and length together (2 = an octave up). A rising
  rate over a streak is the cheapest way to make a game feel alive, and
  one file covers 15 steps.
- Layer two sounds with `delay` rather than building one complex sound.
- Every game needs a mute button; the choice is stored per game.
- Checking without ears: in development the player is on `window`
  (`window.__minesSfx.debug()`) and reports which files loaded, how many
  times each sound was played and the output level right now.

## Other formats and editors

WAV works in every browser and these files are small (1–75 KB). To shrink
or convert, ffmpeg is enough (Audacity is not needed):

```bash
ffmpeg -y -i public/sfx/mines/bomb.wav -c:a libmp3lame -q:a 5 bomb.mp3
ffmpeg -y -i in.wav -af "afade=t=out:st=0.4:d=0.2,volume=0.8" out.wav
```

Music and long ambience are outside jsfxr's range. The crash and slot games
synthesise their sound live instead (`lib/crash-audio.ts`,
`lib/slot-audio.ts`): use that approach for engines, whirrs and anything
that must follow a changing value.

## More than single effects: what the duck game added

Second worked example: Duck Out! (`art/duck/sounds.json`, 18 sounds,
`lib/duck-tune.ts`, `components/duck-game.tsx`).

- **Design a sound from a description, not a preset.** A quack is "a nasal
  note that drops": thin square wave (`p_duty` 0.15), falling `p_freq_ramp`,
  some vibrato. Build, read the table (558 → 397 Hz, `falling`, 133 ms),
  done. The same thinking gave a goose honk, a saucer hum and a whoosh.
- **Arrange with `rate` and `delay`.** A sad trombone is one "womp" note
  played four times, each a semitone lower, the last one slowed. A win is a
  power-up, two quacks and eight coins at rising rates.
- **A tune from two samples.** `note` is tuned to A 440 Hz with the formula
  above (`p_base_freq` 0.3516); `bass` two octaves lower. `lib/duck-tune.ts`
  plays them at `rate = 2 ** (semitones / 12)` through a chord pattern
  (A, D, A, E). Notes are scheduled 0.25 s ahead on the audio clock
  (`sfx.now()`, `play(name, { at })`): timing by `setTimeout` alone drifts.
  The tempo follows the multiplier.
- **Loops**: `sfx.loop("wind", { rate, volume })` returns a handle with
  `set()` and `stop()`. Noise loops without a click; a tonal sound would
  need a whole number of periods.
- **Let the view name the sounds.** `duck-view.ts` calls
  `events.cue("bonk")`; the game component owns the player. The picture and
  the sound stay in step, and the view stays testable without audio.
- Levels measured in the browser with music, wind and effects together
  stayed near 0.2 of full scale. Whether the tune is pleasant, nobody has
  heard yet.
