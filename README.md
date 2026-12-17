# THE SURVIVAL FOR DIMENSIONS

**Chapter One — Hotel 104** · a playable horror demo

A single-file WebGL horror demo built around your storyline: 1 A.M. on Route 9, a car,
a hotel with two hundred rooms, key to **104** on the **seventh floor**, and a corridor
that will not let you leave it.

Everything — geometry, textures, lighting, sound — is generated at runtime. No assets,
no network, no install.

![Title](screenshots/title.jpg)

| | |
|---|---|
| ![The car](screenshots/01-car.jpg) | ![The hotel](screenshots/02-hotel.jpg) |
| ![The lobby](screenshots/03-lobby.jpg) | ![The seventh floor](screenshots/04-corridor.jpg) |

![Room 104](screenshots/05-room104.jpg)

---

## 1. Run it

Open **`dist/TheSurvivalForDimensions.html`** in a browser (Chrome, Edge, Firefox or Safari,
WebGL2). Double-click is enough. Tap **Check in** to start — that tap is required by browsers
before audio can play.

For the best first impression: full screen (F11), headphones, lights off.

### 3D assets

The hotel exterior and the people come from two glTF files:

- `assets/haunted_hotel.glb` — 33 MB, 286k triangles, 38 textures. Loaded over http only.
- `male_player.glb` — 4.7k triangles, rigged. **Embedded in the HTML**, so the characters
  always work even from `file://`.

Put both files in an `assets/` folder next to the HTML. If the hotel cannot load (for
example when you double-click the file instead of serving it), the game falls back to the
procedural facade automatically and everything still plays.

Because of that, **serve the folder** rather than opening the file directly:

```
python -m http.server 8000
```

The 3D hotel is hidden when you are inside the building (its own rooms would fight the
lobby) and at **Low** graphics, where the cheap procedural shell is used instead.

**On a phone** it adapts on its own: an on-screen stick and buttons appear, the frame rate
drops to a mobile profile, and the page goes fullscreen and locks to **landscape** on start
(if the lock is refused, a "turn your phone sideways" card covers the screen until you do).
Nothing to configure.

| Desktop | Touch | Action |
|---|---|---|
| `W A S D` | left stick | move (speed follows how far you push) |
| Mouse | drag anywhere | look |
| `Shift` | push the stick to the rim | run |
| `E` | the labelled button | interact: open doors, take the key, call the lift, pick a floor |
| `F` | **light** | flashlight on-off |
| `Esc` | **II** | pause |
| `I` | **inv** | inventory |

The demo is ~8–12 minutes if you explore, ~4 if you run.

### Settings

The **settings** button (top right, in game) opens two options, both remembered between visits:

- **Graphics — Low / Medium / High.** Low skips the entire post-processing chain (bloom,
  grain, aberration), turns off shadows, drops to 3 lights per room, hides the dust, and
  renders at 0.7× resolution. Medium keeps the post chain at 5 lights. High adds shadow
  maps and full resolution.
- **Reflections — Off / Low / Med / High.** Its own control, because mirrors are the most
  expensive thing in the scene. Off removes them entirely (the marble floor becomes matte
  stone); Low/Med/High run the planar mirrors at 256/512/1024 px. Applies to the lobby
  floor, the room mirror and the mirror inside the lift.
- **On-screen controls — Off / On.** Shows or hides the stick and buttons on any device,
  so a PC player can switch them on and a phone player can switch them off.

### How the mobile mode is chosen

A device gets the touch UI only when its **primary pointer is a finger**
(`any-pointer: coarse` and not `any-pointer: fine`). A touchscreen laptop with a mouse
therefore keeps the desktop controls. You can force either mode for testing:

- `?touch=1` — show touch controls on a PC
- `?pc=1` — hide them on a tablet

![Touch controls](screenshots/06-mobile.jpg)

On touch the renderer also drops to a mobile profile: no shadow maps, 384²/256² reflection
targets instead of 1024²/512², 45% of the dust particles, pixel ratio capped at 1.3 and a
wider 80° field of view for portrait screens.

---

## 2. What is actually in the demo

Five spaces, each built to show one technique well.

**I. The car** — rain on glass, headlights cutting wet asphalt, lightning, passing trees,
the hotel appearing out of the fog. Cutscene with subtitles; `E` skips it.

**II. The car park** — a 74 × 34 m facade: 184 instanced windows (one flickers), floor
bands and cornice for scale, two uplights washing the stone, a broken `HOTEL` sign, a
`VACANCY` sign on a dying circuit, dead trees, a rusted car, ground mist, puddles that
mirror the entrance.

**III. The lobby** — **real planar reflections**: the floor is a mirror render target with
a semi-transparent marble layer over it, so you see the chandelier and the wall sconces
reflected in polished stone. The manager behind the desk turns his head to follow you
and is not there any more once you take the key.

The lobby is **inside the hotel**, not a separate page: the front doors open onto the
real interior and you walk straight in, in the same continuous space.

The lift is a real car behind a doorway: sliding doors, a floor display above them that
counts and shows the direction, twelve selectable floor buttons, and a polished interior
with its own working mirror. Pick any floor; the car travels, the display counts, the
doors open.

**IV. The seventh floor (the loop)** — the centrepiece. A 54 m corridor with 28 full
doors (casing, recessed panels, brass handle, number plate).
Walk to the end and you are back at the start; the room numbers change, lights die in
batches, and the thing at the far end gets closer every time. On the fourth pass the
door marked 104 appears and it starts walking.

**V. Room 104** — the mirror on the wall is a second real reflection. What it shows
standing behind you is not there when you turn around.

Technical bits worth stealing:

- **Reflections:** two `THREE.Reflector` planar mirrors (lobby floor, room mirror),
  1024² and 512², each tinted and layered under a translucent surface material.
- **Light budget:** the corridor has 30+ point lights but only the 7 nearest to the camera
  are enabled each frame, each with its own flicker waveform and random dropout. This is
  how you get a lit hotel without killing the frame rate.
- **Post chain:** render → bloom → tone map (ACES) → custom grade pass with film grain,
  vignette, chromatic aberration that widens with tension, and a scare flash.
- **Camera feel:** head bob tied to walk speed, footstep audio triggered on the bob's
  zero-crossing, camera shake, breathing sway, flashlight flicker that intensifies in
  the chase.
- **The loop:** a fade-out, a teleport to the corridor start, a texture swap on the door
  plates, and a light-kill pass. Cheap, and it reads as an endless hallway.

---

## 3. Sound — where your Gemini files go

The demo ships with a **fully synthesised** soundtrack (Web Audio: rain, drone, heartbeat,
creaks, whispers, stingers, thunder, footsteps, door slams, TV static). It works with no
files at all.

To use your own sounds, make a folder called **`sounds`** next to the HTML file and drop
files in with these exact names (`.ogg`, `.mp3` or `.wav`). Any file that exists replaces
the synth version; anything missing keeps the synthesised one. You do not have to supply
all of them.

| File name | What it should be | Length |
|---|---|---|
| `amb_rain.ogg` | steady rain on a car roof, no music | 20–30 s loop |
| `amb_wind.ogg` | low wind around a building | 20–30 s loop |
| `amb_drone.ogg` | sub-bass dread drone, no melody | 20–30 s loop |
| `step_1/2/3.ogg` | three footfalls on carpet | 0.3 s each |
| `creak.ogg` | old door hinge, slow | 1–2 s |
| `whisper.ogg` | unintelligible whisper, close | 1–2 s |
| `stinger.ogg` | jump-scare hit: strings + noise swell | 1–3 s |
| `thunder.ogg` | distant thunder rumble | 3–5 s |
| `door_slam.ogg` | heavy door slamming shut | 1 s |
| `elevator.ogg` | lift doors grinding | 2 s |
| `heartbeat.ogg` | single heartbeat (lub-dub) | 0.6 s |
| `breath.ogg` | one shaky exhale | 1 s |
| `key.ogg` | keys/brass jingle | 1 s |
| `tv_static.ogg` | CRT white noise | 5 s loop |
| `chime.ogg` | lift arrival chime | 1.5 s |

**Important:** browsers block `fetch()` on `file://`, so custom sound files only load when
the folder is served over http. In the folder:

```
python -m http.server 8000
```
then open `http://localhost:8000/TheSurvivalForDimensions.html`.

---

## 4. Source

The source is in this repository:

```
src/main.js       engine, player controller, chapter scripts, post-processing
src/world.js      the five levels, the entity, the light rig
src/textures.js   every texture, generated on a canvas
src/audio.js      the WebAudio synth
src/index.html    UI, subtitles, overlays, CSS
build.mjs         esbuild bundle → single HTML
```

Rebuild:

```
npm install
node build.mjs      # writes dist/TheSurvivalForDimensions.html
```

Dev shortcuts (add to the URL):

- `?chapter=lobby` — jump straight to a space (`road`, `exterior`, `lobby`, `corridor`, `room`)
- `?auto` — skip the start screen (no audio, no pointer lock)

`window.TSFD` (alias `window.HOTEL`) is exposed in the console: `scene`, `camera`, `renderer`, `levels`, `enter()`,
`player`, `audio`, `fadeTo()`.

---

## 5. Porting it to Unity / Unreal later

The demo is a working prototype of the *feel*; the real build will want an engine. These
are the numbers and tricks that transfer directly:

- **Scale:** corridor 3.6 m wide × 3.1 m high × 54 m long, doors every 6.4 m; lobby
  26 × 22 × 6.6 m; room 7 × 9 × 3.2 m; ceiling 3.2 m; eye height 1.66 m.
- **Pace:** walk 3.0 m/s, run 5.6 m/s, entity 2.6 m/s. The chase is only tense if the
  player is faster but has further to run.
- **Light:** warm interiors (≈ 2700 K), one cold rim per room, everything else black.
  Fog density 0.048 in the corridor is what makes the far end disappear.
- **Reflections:** planar mirrors only where they matter (floor, bathroom mirror). Screen-space
  reflections are enough everywhere else and far cheaper.
- **The loop:** do not build a real loop. Teleport + texture swap + relight. Players cannot
  tell, and it keeps the level small.
- **The scare in Room 104** works because the mirror shows the entity while the room does
  not. Build it as an object that only exists in the reflection probe's culling mask.

---

## 6. Known limits of this demo

- Mobile runs on a reduced profile (no dynamic shadows) and is meant for landscape.
- One entity, one scare type; no combat. Your "many fights" section is not built yet.
- Floors other than seven are the same corridor with that floor's numbers; only floor 7
  runs the loop and the chase.
- The manager and the entity are placeholder silhouettes — no rigged animation, only
  procedural sway and head-turn.
- No save, no settings menu, no subtitles in other languages.
- The story text is a first pass written to match your outline. It is yours to rewrite —
  every line lives in `scriptRoad`, `scriptExterior`, `scriptLobby`, `scriptCorridor` and
  `scriptRoom` in `src/main.js`.

Build stamp is in the bottom-right corner of the running demo.

---

## Inventory

30 cells: 15 for you, 15 for your friend, and you can manage both from your own screen.
Objects are stored **by size, not by count** — a small object takes 1 cell, medium 2,
large 3, very large 4, and the item is drawn as one block spanning its cells rather than
as several separate slots. Open it with `I` or the **inv** button.

Whatever you pick up stays visible in your hand (the key is the first one).
