// HOTEL 104 — playable horror demo.
// Engine: three.js r166 + custom grade pass. All content procedural.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MALE_PLAYER_B64 } from './character.js';
import * as T from './textures.js';
import * as W from './world.js';
import { HorrorAudio, SOUND_SLOTS } from './audio.js';

const BUILD = 'v1.9.0 · ' + __BUILDTIME__;
const PARAMS = new URLSearchParams(location.search);
const AUTO = PARAMS.has('auto');
const START_CHAPTER = PARAMS.get('chapter') || 'road';

/* ------------------------------------------------------------ device profile */

// Touch UI appears only when the device's primary pointer is a finger.
// Force it either way with ?touch=1 / ?pc=1 (useful for testing).
const TOUCH = PARAMS.has('pc') ? false
  : PARAMS.has('touch') ? PARAMS.get('touch') !== '0'
  : (matchMedia('(any-pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
if (TOUCH) document.documentElement.classList.add('touch-device');

/* ------------------------------------------------------------------ render */

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !TOUCH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, TOUCH ? 1.3 : 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !TOUCH;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070b);
scene.fog = new THREE.FogExp2(0x05070b, 0.03);

const ASPECT0 = window.innerWidth / window.innerHeight;
const camera = new THREE.PerspectiveCamera(TOUCH ? (ASPECT0 < 1 ? 86 : 62) : 72, ASPECT0, 0.06, 400);
camera.rotation.order = 'YXZ';
scene.add(camera);

const env = T.nightEnv();
scene.environment = env;

// flashlight
const flash = new THREE.SpotLight(0xffe6c4, 95, 90, 0.5, 0.72, 1.15);
flash.position.set(0.12, -0.12, 0);
flash.castShadow = !TOUCH;
flash.shadow.mapSize.set(1024, 1024);
flash.shadow.camera.near = 0.1;
flash.shadow.camera.far = 55;
flash.shadow.bias = -0.0018;
flash.target.position.set(0.1, -0.1, -6);
camera.add(flash);
camera.add(flash.target);
let flashOn = true;
let flashFlicker = 0;

/* ------------------------------------------------------------------- grade */

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.075 },
    uVignette: { value: 1.0 },
    uFlash: { value: 0.0 },
    uAberr: { value: 1.0 },
    uDesat: { value: 0.18 },
    uFade: { value: 0.0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uVignette, uFlash, uAberr, uDesat, uFade;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float d = dot(c, c);
      float ab = uAberr * (0.0009 + d * 0.008);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ab).b;

      // film grain
      float n = hash(uv * vec2(1024.0, 1024.0) + fract(uTime) * 91.7);
      col += (n - 0.5) * uGrain;

      // subtle scanline / projection wobble
      col *= 0.975 + 0.025 * sin(uv.y * 1100.0);

      // vignette
      col *= smoothstep(1.05, 0.22, d * 2.2 * uVignette);

      // cold desaturation
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l) * vec3(0.92, 0.96, 1.08), uDesat);

      // scare flash
      col = mix(col, vec3(1.0, 0.93, 0.88), uFlash);

      // fade to black
      col *= (1.0 - uFade);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.58, 0.72, 0.68);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass(GradeShader);
composer.addPass(grade);

/* ------------------------------------------------------------------- audio */

const audio = new HorrorAudio();

/* ------------------------------------------------------------------- world */

// phones get a cheaper frame: no shadow maps, smaller reflection targets, fewer particles
W.setQuality(TOUCH
  ? { refl: 384, reflRoom: 256, particles: 0.45 }
  : { refl: 1024, reflRoom: 512, particles: 1 });

const M = W.createMaterials(renderer);
const rigs = {};
function build(name) {
  const rig = new W.LightRig();
  rigs[name] = rig;
  let lvl;
  if (name === 'road') lvl = W.buildRoad(M, rig);
  else if (name === 'exterior') lvl = W.buildExterior(M, rig);
  else if (name === 'lobby') lvl = W.buildLobby(M, rig);
  else if (name === 'corridor') lvl = W.buildCorridor(M, rig);
  else lvl = W.buildRoom(M, rig);
  lvl.rig = rig;
  return lvl;
}

const levels = {
  road: build('road'),
  exterior: build('exterior'),
  lobby: build('lobby'),
  corridor: build('corridor'),
  room: build('room'),
};

let cur = null;
let chapter = 'none';

/* --------------------------------------------------------------- 3D assets */

const hotelRoot = new THREE.Group();
hotelRoot.visible = false;
let hotelLoaded = false;
let characterScene = null;

function prepHotel(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      const n = (m.name || '').toLowerCase();
      const metal = /iron|glass|trim|roof/.test(n);
      m.metalness = metal ? 0.55 : 0.0;
      m.roughness = metal ? 0.5 : 0.88;
      m.envMapIntensity = 0.5;
      // windows and sign are lit from inside in the texture: make them emit
      if (n === 'glow' && m.map) {
        m.emissive = new THREE.Color(0xffcf9a);
        m.emissiveMap = m.map;
        m.emissiveIntensity = 2.4;
      } else if (n === 'sign' && m.map) {
        m.emissive = new THREE.Color(0xffd9a8);
        m.emissiveMap = m.map;
        m.emissiveIntensity = 1.1;
      }
      m.needsUpdate = true;
    }
  });
}

function placeCharacters() {
  if (!characterScene) return;
  const L = levels.lobby;
  const mgr = SkeletonUtils.clone(characterScene);
  mgr.position.copy(L.manager.position);
  mgr.rotation.y = 0;
  mgr.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  L.group.add(mgr);
  L.manager.visible = false;
  L.manager = mgr;

  const road = levels.road;
  if (road.friend && road.cabin) {
    const f = SkeletonUtils.clone(characterScene);
    f.position.copy(road.friend.position);
    f.rotation.copy(road.friend.rotation);
    f.scale.copy(road.friend.scale);
    f.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    road.cabin.add(f);
    road.friend.visible = false;
    road.friendModel = f;
  }
}

async function loadAssets() {
  const loader = new GLTFLoader();
  try {
    const bin = Uint8Array.from(atob(MALE_PLAYER_B64), (c) => c.charCodeAt(0));
    const gltf = await new Promise((res, rej) => loader.parse(bin.buffer, '', res, rej));
    characterScene = gltf.scene;
  } catch (e) { console.warn('character model failed:', e.message); }

  if (location.protocol !== 'file:') {
    try {
      const g = await loader.loadAsync('assets/haunted_hotel.glb');
      const root = g.scene;
      root.traverse((o) => { if (o.name === 'ground') o.visible = false; });
      prepHotel(root);
      // its front wall (local z 14.7) lands on our doorway at z = -39
      root.position.set(0, 0, -53.7);
      hotelRoot.add(root);
      hotelLoaded = true;
    } catch (e) { console.warn('hotel model failed:', e.message); }
  }
  placeCharacters();
  applyQuality(qualityName, false);
}

// The lobby sits inside the hotel shell, so opening the front doors reveals the
// real interior and you simply walk in. No teleport, no separate page.
(function joinHotel() {
  const ext = levels.exterior;
  const lob = levels.lobby;
  const DZ = -17;                       // slide the lobby into the building
  lob.group.position.z = DZ;
  ext.group.add(lob.group);
  for (const c of lob.colliders) ext.colliders.push({ x0: c.x0, x1: c.x1, z0: c.z0 + DZ, z1: c.z1 + DZ, off: c.off });
  for (const t of lob.triggers) ext.triggers.push({ x0: t.x0, x1: t.x1, z0: t.z0 + DZ, z1: t.z1 + DZ, cb: t.cb, fired: false });
  ext.interactables.push(...lob.interactables);
  ext.updates.push(...lob.updates);
  for (const it of lob.rig.items) { it.pos.z += DZ; ext.rig.items.push(it); }
  ext.hotelLobby = lob;
  ext.group.add(hotelRoot);
})();

/* ------------------------------------------------------------------ player */

const player = {
  pos: new THREE.Vector3(0, 0, 0),
  yaw: 0, pitch: 0,
  vel: new THREE.Vector3(),
  eye: 1.66, radius: 0.34,
  bobPhase: 0, bobAmp: 0, lastSign: 0,
  sprint: false, moving: 0,
};

const keys = Object.create(null);
let locked = false;
let dragging = false;

const ui = {
  sub: document.getElementById('sub'),
  line: document.getElementById('line'),
  who: document.getElementById('who'),
  objective: document.getElementById('objective'),
  prompt: document.getElementById('prompt'),
  card: document.getElementById('card'),
  fade: document.getElementById('fade'),
  flash: document.getElementById('flash'),
  start: document.getElementById('start'),
  end: document.getElementById('end'),
  endStats: document.getElementById('endStats'),
  pause: document.getElementById('pause'),
  fps: document.getElementById('fps'),
  stamp: document.getElementById('stamp'),
  loading: document.getElementById('loading'),
};
ui.stamp.textContent = BUILD;

/* --------------------------------------------------------------- touch input */

const touchUI = {
  stick: document.getElementById('stick'),
  knob: document.getElementById('stickKnob'),
  btnE: document.getElementById('btnE'),
  btnF: document.getElementById('btnF'),
  btnP: document.getElementById('btnP'),
};
const stick = { id: null, x: 0, y: 0, mag: 0, cx: 0, cy: 0, r: 52 };
let lookId = null;
let lookPrev = { x: 0, y: 0 };

function stickTo(cx, cy) {
  const dx = cx - stick.cx;
  const dy = cy - stick.cy;
  const len = Math.hypot(dx, dy) || 1;
  const cl = Math.min(len, stick.r);
  const nx = (dx / len) * cl;
  const ny = (dy / len) * cl;
  touchUI.knob.style.transform = `translate(${nx.toFixed(1)}px, ${ny.toFixed(1)}px)`;
  stick.x = nx / stick.r;
  stick.y = ny / stick.r;
  stick.mag = Math.min(1, len / stick.r);
}

let touchUIOn = TOUCH;
{
  touchUI.stick.addEventListener('pointerdown', (e) => {
    if (!touchUIOn) return;
    e.preventDefault();
    const r = touchUI.stick.getBoundingClientRect();
    stick.cx = r.left + r.width / 2;
    stick.cy = r.top + r.height / 2;
    stick.id = e.pointerId;
    try { touchUI.stick.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
    stickTo(e.clientX, e.clientY);
  });
  touchUI.stick.addEventListener('pointermove', (e) => {
    if (!touchUIOn || e.pointerId !== stick.id) return;
    e.preventDefault();
    stickTo(e.clientX, e.clientY);
  });
  const releaseStick = (e) => {
    if (e.pointerId !== stick.id) return;
    stick.id = null;
    stick.x = stick.y = stick.mag = 0;
    touchUI.knob.style.transform = 'translate(0px, 0px)';
  };
  touchUI.stick.addEventListener('pointerup', releaseStick);
  touchUI.stick.addEventListener('pointercancel', releaseStick);

  // drag anywhere else on the canvas to look around
  canvas.addEventListener('pointerdown', (e) => {
    if (!touchUIOn || e.target !== canvas) return;
    if (e.cancelable) e.preventDefault();
    lookId = e.pointerId;
    lookPrev = { x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
  });
  // window-level so the view keeps turning even if the finger slides off the
  // canvas or the browser retargets the pointer
  const onLookMove = (e) => {
    if (lookId === null || e.pointerId !== lookId) return;
    if (e.cancelable) e.preventDefault();
    const dx = e.clientX - lookPrev.x;
    const dy = e.clientY - lookPrev.y;
    lookPrev = { x: e.clientX, y: e.clientY };
    if (!dx && !dy) return;
    player.yaw -= dx * 0.0052;
    player.pitch -= dy * 0.0052;
    player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch));
  };
  const releaseLook = (e) => { if (e.pointerId === lookId) lookId = null; };
  addEventListener('pointermove', onLookMove, { passive: false });
  addEventListener('pointerup', releaseLook);
  addEventListener('pointercancel', releaseLook);

  touchUI.btnF.addEventListener('click', () => {
    if (!touchUIOn) return;
    flashOn = !flashOn;
    touchUI.btnF.classList.toggle('on', flashOn);
  });
  touchUI.btnP.addEventListener('click', () => { if (touchUIOn) ui.pause.classList.toggle('show'); });
  ui.pause.addEventListener('click', () => ui.pause.classList.remove('show'));
  touchUI.btnE.addEventListener('click', () => {
    if (!touchUIOn) return;
    if (chapter === 'road') { if (window.__skipRoad) window.__skipRoad(); }
    else if (hovered && hovered.userData.interact) hovered.userData.interact.cb();
  });

}

if (TOUCH) {
  document.querySelector('.keys').innerHTML = [
    '<div><b>Left stick</b> move</div>',
    '<div><b>Drag screen</b> look</div>',
    '<div><b>Push to the rim</b> run</div>',
    '<div><b>Light</b> torch</div>',
  ].join('');
  document.getElementById('pauseHint').textContent = 'tap anywhere to resume';
}

/* ------------------------------------------------------ quality + settings */

const QUALITY = {
  low:    { shadows: false, bloom: false, post: false, pr: 0.7,  lights: 3, dust: false,
            label: 'No post-processing, no shadows, 3 lights. Lowest detail.' },
  medium: { shadows: false, bloom: true,  post: true,  pr: 1.0,  lights: 5, dust: true,
            label: 'Bloom, no shadows, 5 lights.' },
  high:   { shadows: true,  bloom: true,  post: true,  pr: 1.75, lights: 7, dust: true,
            label: 'Full post-processing, shadows, 7 lights.' },
};
let qualityName = 'high';
let postOn = true;
let lightBudget = 7;

const REFLECT = { off: 0, low: 256, medium: 512, high: 1024 };
let reflectName = 'high';

function applyReflections(name, save = true) {
  reflectName = REFLECT[name] !== undefined ? name : 'high';
  const base = REFLECT[reflectName];
  const on = base > 0;
  const mirrors = [
    [levels.lobby && levels.lobby.mirror, base],
    [levels.room && levels.room.mirror, Math.max(128, Math.round(base / 2))],
    [levels.lobby && levels.lobby.liftMirror, Math.max(128, Math.round(base / 2))],
  ];
  for (const [m, size] of mirrors) {
    if (!m) continue;
    m.visible = on;
    if (on) m.getRenderTarget().setSize(size, size);
  }
  if (levels.lobby) levels.lobby.reflOn = on;
  const wet = levels.exterior && levels.exterior.wetMats;
  if (wet) {
    for (const m of wet) {
      m.metalness = on ? (m.userData.baseMetal ?? 0.2) : 0.04;
      m.envMapIntensity = on ? 1 : 0.15;
    }
  }
  if (levels.lobby && levels.lobby.floorOverlay) {
    levels.lobby.floorOverlay.material.opacity = on ? 0.5 : 1.0;
  }
  if (save) { try { localStorage.setItem('tsfd.reflect', reflectName); } catch (e) { /* private mode */ } }
  syncSettingsUI();
}

function syncSettingsUI() {
  document.querySelectorAll('#settings [data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === qualityName));
  document.querySelectorAll('#settings [data-r]').forEach((b) => b.classList.toggle('on', b.dataset.r === reflectName));
  document.querySelectorAll('#settings [data-t]').forEach((b) => b.classList.toggle('on', (b.dataset.t === '1') === touchUIOn));
  const h = document.getElementById('qHint');
  if (h) h.textContent = QUALITY[qualityName].label;
  const rh = document.getElementById('rHint');
  if (rh) {
    rh.textContent = reflectName === 'off'
      ? 'No mirrors at all. The floor is matte stone.'
      : 'Mirrors at ' + REFLECT[reflectName] + ' px. Lower is faster.';
  }
}

function applyQuality(name, save = true) {
  qualityName = QUALITY[name] ? name : 'high';
  const q = QUALITY[qualityName];
  applyReflections(reflectName, false);
  if (renderer.shadowMap.enabled !== q.shadows) {
    renderer.shadowMap.enabled = q.shadows;
    scene.traverse((o) => {
      if (!o.material) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; });
    });
  }
  const useModel = hotelLoaded && qualityName !== 'low';
  hotelRoot.visible = useModel;
  if (levels.exterior.facade) levels.exterior.facade.visible = !useModel;
  bloom.enabled = q.bloom;
  postOn = q.post;
  lightBudget = q.lights;
  for (const L of Object.values(levels)) {
    L.group.traverse((o) => { if (o.userData && o.userData.isDust) o.visible = q.dust; });
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  if (save) { try { localStorage.setItem('tsfd.quality', qualityName); } catch (e) { /* private mode */ } }
  syncSettingsUI();
}

function setTouchUI(on, save = true) {
  touchUIOn = !!on;
  document.documentElement.classList.toggle('touch', touchUIOn);
  if (save) { try { localStorage.setItem('tsfd.touch', on ? '1' : '0'); } catch (e) { /* private mode */ } }
  syncSettingsUI();
}

const settingsEl = document.getElementById('settings');
let settingsOpen = false;

function openSettings() {
  settingsOpen = true;
  settingsEl.classList.add('show');
  ui.pause.classList.remove('show');
  if (document.pointerLockElement) document.exitPointerLock();
}
function closeSettings() {
  settingsOpen = false;
  settingsEl.classList.remove('show');
  if (!TOUCH && chapter !== 'none') canvas.requestPointerLock?.();
}

document.getElementById('gear').addEventListener('click', (e) => { e.stopPropagation(); openSettings(); });
document.getElementById('closeSettings').addEventListener('click', closeSettings);
document.querySelectorAll('#settings [data-q]').forEach((b) => b.addEventListener('click', () => applyQuality(b.dataset.q)));
document.querySelectorAll('#settings [data-r]').forEach((b) => b.addEventListener('click', () => applyReflections(b.dataset.r)));
document.querySelectorAll('#settings [data-t]').forEach((b) => b.addEventListener('click', () => setTouchUI(b.dataset.t === '1')));

(function restoreSettings() {
  let q = TOUCH ? 'medium' : 'high';
  let r = TOUCH ? 'medium' : 'high';
  let controls = TOUCH;
  try {
    const st = localStorage.getItem('tsfd.touch');
    if (st !== null) controls = st === '1';
    const sq = localStorage.getItem('tsfd.quality');
    if (sq && QUALITY[sq]) q = sq;
    const sr = localStorage.getItem('tsfd.reflect');
    if (sr && REFLECT[sr] !== undefined) r = sr;
  } catch (e) { /* private mode: keep defaults */ }
  setTouchUI(controls, false);   // always sets the html.touch class
  reflectName = r;
  applyQuality(q, false);
  applyReflections(r, false);
})();

/* ------------------------------------------------------------------ helpers */

let fadeState = null;
function fadeTo(alpha, dur = 0.6, cb = null) {
  fadeState = { from: grade.uniforms.uFade.value, to: alpha, dur, t: 0, cb };
}

let subTimer = 0;
function say(text, who = '', dur = null) {
  ui.line.textContent = text;
  ui.who.textContent = who;
  ui.who.style.opacity = who ? 1 : 0;
  ui.sub.style.opacity = 1;
  subTimer = dur ?? Math.max(2.6, Math.min(7.5, text.length * 0.055));
}

function objective(text) { ui.objective.textContent = text; }
function prompt(text) { ui.prompt.textContent = text || ''; ui.prompt.style.opacity = text ? 1 : 0; }
function card(text, ms = 2600) {
  ui.card.textContent = text;
  ui.card.style.opacity = 1;
  setTimeout(() => { ui.card.style.opacity = 0; }, ms);
}

class Timeline {
  constructor() { this.t = 0; this.events = []; }
  at(time, fn) { this.events.push({ time, fn, done: false }); return this; }
  update(dt) {
    this.t += dt;
    for (const e of this.events) if (!e.done && this.t >= e.time) { e.done = true; e.fn(); }
  }
  reset() { this.t = 0; this.events = []; }
}

let story = new Timeline();
let tension = 0;
let shake = 0;
let scareFlash = 0;

function scare(amount = 1) { scareFlash = Math.min(1, scareFlash + amount); shake = Math.min(1, shake + amount); }

/* ------------------------------------------------------------- interactions */

const ray = new THREE.Raycaster();
ray.far = 4.2;
const centre = new THREE.Vector2(0, 0);
let hovered = null;

function syncTouch() {
  if (!touchUIOn) return;
  let label = '';
  if (chapter === 'road') label = 'PULL OVER';
  else if (hovered) label = hovered.userData.interact.label;
  touchUI.btnE.textContent = label;
  touchUI.btnE.style.display = label ? 'flex' : 'none';
}

function updateInteract() {
  hovered = null;
  if (!cur || chapter === 'road') {
    prompt('');
    syncTouch();
    return;
  }
  const cands = cur.interactables.filter((o) => o.visible && o.parent && o.parent.visible);
  ray.setFromCamera(centre, camera);
  // recursive: some interactables are Groups (the key, the door), so the hit
  // lands on a child mesh — walk back up to the object that owns the callback
  const hits = ray.intersectObjects(cands, true);
  let text = '';
  if (hits.length) {
    let o = hits[0].object;
    while (o && !o.userData.interact) o = o.parent;
    const info = o && o.userData.interact;
    if (info && hits[0].distance < info.dist) {
      hovered = o;
      text = touchUIOn ? '' : '[E]  ' + info.label;
    }
  }
  prompt(text);
  syncTouch();
}

/* ------------------------------------------------------------------ physics */

function collide(p, r) {
  if (!cur) return;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of cur.colliders) {
      if (c.off) continue;
      const cx = Math.max(c.x0, Math.min(p.x, c.x1));
      const cz = Math.max(c.z0, Math.min(p.z, c.z1));
      const dx = p.x - cx, dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-7) {
          const d = Math.sqrt(d2);
          const push = (r - d) / d;
          p.x += dx * push;
          p.z += dz * push;
        } else {
          const tl = p.x - c.x0, tr = c.x1 - p.x, tb = p.z - c.z0, tf = c.z1 - p.z;
          const m = Math.min(tl, tr, tb, tf);
          if (m === tl) p.x = c.x0 - r;
          else if (m === tr) p.x = c.x1 + r;
          else if (m === tb) p.z = c.z0 - r;
          else p.z = c.z1 + r;
        }
      }
    }
  }
}

/* ----------------------------------------------------------------- chapters */

function clearChapter() {
  story.reset();
  tension = 0;
  prompt('');
  subTimer = 0;
  ui.sub.style.opacity = 0;
  ui.who.style.opacity = 0;
  syncTouch();
}

function enter(name) {
  if (cur) scene.remove(cur.group);
  cur = levels[name];
  scene.add(cur.group);
  scene.fog.color.setHex(cur.fog.color);
  scene.fog.density = cur.fog.density;
  scene.background.setHex(cur.fog.color);
  chapter = name;
  clearChapter();

  player.pos.set(cur.spawn.x, 0, cur.spawn.z);
  player.yaw = cur.spawn.yaw;
  player.pitch = 0;
  player.vel.set(0, 0, 0);
  player.bobPhase = 0;
  player.bobAmp = 0;

  if (name === 'road') {
    if (camera.parent !== cur.cameraMount) cur.cameraMount.add(camera);
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    flashOn = false;
    audio.startAmbience('rain');
    scriptRoad();
  } else {
    if (camera.parent !== scene) scene.add(camera);
    // lit rooms don't need the torch — it is for the dark and the blackout
    flashOn = name === 'corridor';
    if (TOUCH) touchUI.btnF.classList.toggle('on', flashOn);
    if (name === 'exterior') { audio.startAmbience('rain'); scriptExterior(); }
    if (name === 'lobby') { audio.startAmbience('rain'); audio.ambienceLevel(0.05); scriptLobby(); }
    if (name === 'corridor') { audio.startAmbience('rain'); audio.ambienceLevel(0.02); scriptCorridor(); }
    if (name === 'room') { audio.startAmbience('rain'); audio.ambienceLevel(0.03); scriptRoom(); }
  }
}

/* ---------------------------------------------------- inventory + held item */

// Size classes: how many of the 15 cells an object eats. Items are drawn as one
// block spanning those cells, so a large object reads as a single big slot.
const SIZE_SLOTS = { small: 1, medium: 2, large: 3, huge: 4 };
const inv = { you: [], friend: [] };

function invFreeRow(bag, need) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c + need <= 5; c++) {
      const clash = bag.some((it) => it.row === r && !(it.col + SIZE_SLOTS[it.size] <= c || c + need <= it.col));
      if (!clash) return { row: r, col: c };
    }
  }
  return null;
}

function addItem(who, item) {
  const bag = inv[who];
  const need = SIZE_SLOTS[item.size] || 1;
  const spot = invFreeRow(bag, need);
  if (!spot) return false;
  bag.push(Object.assign({}, item, spot));
  renderInv();
  return true;
}

function renderInv() {
  for (const who of ['you', 'friend']) {
    const el = document.querySelector('#inv .grid[data-who="' + who + '"]');
    if (!el) continue;
    el.innerHTML = '';
    for (let i = 0; i < 15; i++) {
      const c = document.createElement('div');
      c.className = 'cell';
      el.appendChild(c);
    }
    for (const it of inv[who]) {
      const d = document.createElement('div');
      d.className = 'item ' + it.size;
      d.style.gridColumn = (it.col + 1) + ' / span ' + SIZE_SLOTS[it.size];
      d.style.gridRow = String(it.row + 1);
      d.textContent = it.name;
      el.appendChild(d);
    }
  }
}

const invEl = document.getElementById('inv');
let invOpen = false;
function openInv() {
  invOpen = true;
  invEl.classList.add('show');
  ui.pause.classList.remove('show');
  settingsEl.classList.remove('show');
  settingsOpen = false;
  if (document.pointerLockElement) document.exitPointerLock();
  renderInv();
}
function closeInv() {
  invOpen = false;
  invEl.classList.remove('show');
  if (!touchUIOn && chapter !== 'none') canvas.requestPointerLock?.();
}
document.getElementById('closeInv').addEventListener('click', closeInv);
document.getElementById('btnI').addEventListener('click', () => { if (touchUIOn) openInv(); });

// whatever you pick up stays in your hand
const heldKey = new THREE.Group();
{
  const m = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.3, metalness: 1 });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.11), m);
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.007, 6, 12), m);
  bow.position.z = -0.062;
  bow.rotation.x = Math.PI / 2;
  const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.01, 0.012), m);
  tooth.position.set(0.014, 0, 0.048);
  heldKey.add(shaft, bow, tooth);
  heldKey.position.set(0.23, -0.2, -0.4);
  heldKey.rotation.set(0.15, -0.6, 0.25);
  heldKey.visible = false;
  camera.add(heldKey);
}
renderInv();

/* ---- chapter 1: the car --------------------------------------------------- */

function scriptRoad() {
  card('CHAPTER I', 2400);
  fadeTo(1, 0.01);
  fadeTo(0, 1.4);
  story.at(0.8, () => say('1:04 AM. Route 9.'));
  story.at(4.0, () => say('You have not passed a single car in an hour.', 'YOU'));
  story.at(8.0, () => { say("Pull over, man. You're not blinking.", 'FRIEND'); levels.road.camYaw = -1.15; });
  story.at(11.5, () => { levels.road.camYaw = 0; });
  story.at(12.0, () => say("There's nothing to pull over *to*.", 'YOU'));
  story.at(15.5, () => {
    say("Then wake me when there is.", 'FRIEND');
  });
  story.at(17.0, () => { levels.road.doLightning(); audio.thunder(0.9); });
  story.at(19.5, () => say('...Wait. Look at that.'));
  story.at(23.0, () => {
    objective('Stop at the hotel   ·   [E]');
    say('Two hundred rooms. Every light off except one.');
  });
  story.at(30.0, () => { if (chapter === 'road') toExterior(); });
  window.__skipRoad = () => { if (chapter === 'road') toExterior(); };
}

function toExterior() {
  fadeTo(1, 0.8, () => {
    enter('exterior');
    fadeTo(0, 1.2);
  });
  audio.doorSlam(0.3);
}

/* ---- chapter 2: the car park --------------------------------------------- */

function scriptExterior() {
  card('CHAPTER II  ·  THE HOTEL', 2800);
  objective('Get inside');
  fadeTo(1, 0.01);
  fadeTo(0, 1.2);
  story.at(1.5, () => say('It has been open since 1961. It has never once been full.'));
  story.at(6.5, () => say('The doors are shut. They were open a second ago.', 'YOU'));
  const X = levels.exterior;
  X.doorsOpen = false;
  X.doorCols.forEach((c) => { c.off = false; });
  X.onFrontDoor = () => {
    if (chapter !== 'exterior') return;
    X.doorsOpen = !X.doorsOpen;
    X.doorCols.forEach((c) => { c.off = X.doorsOpen; });
    if (X.doorHit) X.doorHit.userData.interact.label = X.doorsOpen ? 'Close the doors' : 'Open the doors';
    audio.creak(0.85);
    if (X.doorsOpen) { objective('Go inside'); say('They swing in on their own weight.'); }
    else { objective('Open the doors'); audio.doorSlam(0.5); }
  };
  X.onEnterHotel = () => {
    if (chapter !== 'exterior' || hotelEntered) return;
    hotelEntered = true;
    audio.creak(0.6);
    objective('Talk to the manager');
    const T = story.t;
    story.at(T + 0.8, () => say('Wet carpet. Old flowers. Something sweet underneath.'));
    story.at(T + 4.5, () => { say('Room one-oh-four. Seventh floor.', 'MANAGER'); audio.creak(0.4); });
    story.at(T + 6.5, () => { if (X.hotelLobby) X.hotelLobby.startKeyDrop(); });
    story.at(T + 9.0, () => say('Two hundred rooms. You are the only guest.', 'MANAGER'));
    story.at(T + 12.5, () => {
      say("Don't stop on six.", 'MANAGER');
      objective('Take the key from the desk');
    });
  };
  setupLobby();
}

/* ---- chapter 3: the lobby ------------------------------------------------ */

let hotelEntered = false;

/** Wires the lobby up. Called when the hotel chapter starts; the beats start
 *  when the player actually steps inside. */
function setupLobby() {
  const L = levels.lobby;
  L.manager.visible = true;
  L.key.visible = true;
  L.elevator.open = 0;
  L.blackedOut = false;
  hotelEntered = false;

  L.onKey = () => {
    if (chapter !== 'exterior' || !L.key.visible) return;
    L.key.visible = false;
    audio.key(0.9);
    audio.stinger(0.5);
    scare(0.25);
    L.manager.visible = false;
    objective('Call the lift');
    say('The manager is not behind the desk any more.', 'YOU');
    addItem('you', { id: 'key104', name: 'Room 104 key', size: 'small', icon: 'key' });
    heldKey.visible = true;
    setTimeout(() => { if (chapter === 'exterior') say('One-oh-four. Seventh floor.', 'MANAGER'); }, 4200);
    setTimeout(() => { if (chapter === 'exterior') blackout(); }, 3200);
  };

  const setDoors = (target, ms, done) => {
    const from = L.elevator.open;
    const t0 = performance.now();
    const anim = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      L.elevator.open = from + (target - from) * k;
      if (k < 1) requestAnimationFrame(anim);
      else if (done) done();
    };
    anim();
  };

  L.onElevator = () => {
    if (chapter !== 'exterior') return;
    if (L.elevator.open > 0.05 || L.elevator.opening || L.elevator.busy) return;
    L.elevator.opening = true;
    audio.chime(0.7);
    audio.creak(0.8);
    setDoors(1, 2000, () => {
      L.elevator.opening = false;
      objective('Step in and pick a floor');
    });
  };

  // pick any of the twelve floors
  L.onFloor = (n) => {
    if (chapter !== 'exterior' || L.elevator.busy) return;
    L.elevator.busy = true;
    objective('Floor ' + n);
    audio.chime(0.55);
    setDoors(0, 900, () => {
      let cur = L.elevator.floor;
      const dir = Math.sign(n - cur) || 1;
      L.setDisplay(cur, dir);
      const step = () => {
        if (cur === n) {
          L.setDisplay(n, 0);
          L.elevator.floor = n;
          audio.chime(0.7);
          setTimeout(() => {
            setDoors(1, 1100, () => {
              fadeTo(1, 1.0, () => {
                pendingFloor = n;
                enter('corridor');
                fadeTo(0, 1.2);
              });
            });
          }, 380);
          return;
        }
        cur += Math.sign(n - cur);
        L.elevator.floor = cur;
        L.setDisplay(cur, Math.sign(n - cur) || 0);
        audio.creak(0.12);
        setTimeout(step, 300);
      };
      setTimeout(step, 260);
    });
  };
}

/* ---- the power cut: everything dies except the lift's emergency light ---- */

function blackout() {
  const L = levels.lobby;
  if (!L || L.blackedOut) return;
  L.blackedOut = true;
  audio.creak(0.9);
  scare(0.3);
  say('The lights go out. Somewhere a fuse gives up.');
  objective('Find the lift  ·  ' + (TOUCH ? 'LIGHT' : 'F') + ' for the torch');

  const doomed = L.rig.items.filter((i) => i.light !== L.elevLight);
  doomed.forEach((it, k) => setTimeout(() => { it.dead = true; }, k * 70));

  setTimeout(() => {
    L.rig.items.forEach((i) => { if (i.light !== L.elevLight) i.dead = true; });
    if (L.deskSpot) L.deskSpot.intensity = 0;
    audio.doorSlam(0.45);
    audio.stinger(0.6);
    scare(0.45);
    flashOn = true;
    if (TOUCH) touchUI.btnF.classList.add('on');
    say('The torch is the only light left.');
  }, doomed.length * 70 + 420);
}

/* ---- chapter 4: the corridor loop --------------------------------------- */

let loop = 0;
let chase = null;
let looping = false;
let pendingFloor = 7;

function scriptCorridor() {
  const L = levels.corridor;
  loop = 0;
  chase = null;
  looping = false;
  L.entity.visible = false;
  L.door104.visible = false;
  L.spill.intensity = 0;
  L.onDoor104 = openRoom104;
  const floor = pendingFloor || 7;
  L.setFloor(floor, 0);
  // reset all lights alive
  levels.corridor.rig.items.forEach((i) => { i.dead = false; });
  objective(floor === 7 ? 'Find room 104' : 'Floor ' + floor);
  card(floor === 7 ? 'SEVENTH FLOOR' : 'FLOOR ' + floor, 2600);
  fadeTo(1, 0.01);
  fadeTo(0, 1.4);
  story.at(1.6, () => say(floor === 7 ? 'Seventh floor.' : 'Floor ' + floor + '.'));
  story.at(5.0, () => say('The carpet is newer than the rest of the hotel.'));
  story.at(9.0, () => say('Room 104. It has to be down here.', 'YOU'));
}

function loopAgain() {
  if (looping) return;
  looping = true;
  const L = levels.corridor;
  loop++;
  fadeTo(1, 0.45, () => {
    player.pos.set(0, 0, -2);
    player.yaw = 0;
    player.vel.set(0, 0, 0);
    if (L.floorNo === 7) L.setLoop(Math.min(loop, 3));
    looping = false;
    fadeTo(0, 0.7);
  });
  audio.creak(0.6);
  if (L.floorNo !== 7) {
    if (loop === 1) say('Floor ' + L.floorNo + '. Nobody gets off here.');
    return;
  }

  const rig = L.rig;
  if (loop === 1) {
    rig.items.forEach((i, k) => { if (k % 5 === 0) i.dead = true; });
    say('You were just here.', 'YOU');
    setTimeout(() => { if (chapter === 'corridor') say('Room 104. It has to be here.'); }, 3600);
  }
  if (loop === 2) {
    rig.items.forEach((i, k) => { if (k % 3 === 0) i.dead = true; });
    L.entity.visible = true;
    L.entity.position.set(0, 0, -50);
    audio.whisper(0.9);
    say('Someone is standing at the end of the hall.');
  }
  if (loop === 2) {
    L.door104.visible = true;
    L.spill.intensity = 8;
  }
  if (loop >= 3) {
    rig.items.forEach((i, k) => { if (k % 2 === 0) i.dead = true; });
    L.entity.visible = true;
    L.entity.position.set(0, 0, -50);
    L.door104.visible = true;
    L.spill.intensity = 14;
    objective('RUN BACK TO 104');
    say('RUN.', 'YOU');
    audio.stinger(0.9);
    chase = { active: true, speed: 2.6 };
  }
}

function openRoom104() {
  if (chapter !== 'corridor') return;
  audio.doorSlam(0.8);
  audio.creak(0.6);
  fadeTo(1, 0.9, () => {
    enter('room');
    fadeTo(0, 1.2);
  });
}

function caught() {
  if (chase && chase.caught) return;
  if (chase) chase.caught = true;
  audio.stinger(1.2);
  scare(1.0);
  fadeTo(1, 0.18, () => {
    player.pos.set(0, 0, -2);
    player.yaw = 0;
    player.vel.set(0, 0, 0);
    const L = levels.corridor;
    L.entity.position.set(0, 0, -50);
    if (chase) chase.caught = false;
    fadeTo(0, 0.9);
  });
  say('It put you back at the beginning.', 'YOU');
}

/* ---- chapter 5: room 104 ------------------------------------------------- */

function scriptRoom() {
  const L = levels.room;
  L.entity.visible = false;
  L.tv.on = false;
  L.tv.screen.material.color.setHex(0x0a0a10);
  card('ROOM 104', 3000);
  objective('...');
  fadeTo(1, 0.01);
  fadeTo(0, 1.4);
  audio.doorSlam(1.0);
  scare(0.3);

  story.at(1.5, () => say('The door closed on its own.'));
  story.at(5.5, () => say('The room is warm. The bed is made.'));
  story.at(9.5, () => {
    say("Someone's been here.");
    objective('Look around');
  });
  story.at(14.0, () => {
    audio.tvStatic(true, 0.22);
    L.tv.on = true;
    L.tv.screen.material.color.setHex(0xffffff);
    audio.creak(0.7);
    say('The television is on. There is no cable out here.');
  });
  story.at(20.0, () => {
    L.entity.visible = true;
    L.entity.position.set(0, 0, 2.6);
    audio.breath(0.9);
    say('The mirror is wrong.');
    objective('Do not turn around');
  });
  story.at(30.0, () => {
    if (chapter === 'room') {
      L.tv.on = false;
      audio.tvStatic(false);
      audio.doorSlam(1.2);
      audio.stinger(1.1);
      scare(0.8);
      fadeTo(1, 1.6, () => showEnd());
    }
  });
}

/* ------------------------------------------------------------------- ending */

function showEnd() {
  const L = levels.room;
  L.entity.visible = false;
  ui.endStats.innerHTML =
    `Loops survived: <b>${loop + 1}</b><br>` +
    `Floor: <b>7</b> · Room: <b>104</b> · Guests: <b>2</b>`;
  ui.end.classList.add('show');
  if (document.pointerLockElement) document.exitPointerLock();
}

/* -------------------------------------------------------------------- input */

addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyE') {
    if (chapter === 'road' && window.__skipRoad) window.__skipRoad();
    else if (hovered && hovered.userData.interact) hovered.userData.interact.cb();
  }
  if (e.code === 'KeyF') { flashOn = !flashOn; audio.chime(0.15); }
  if (e.code === 'KeyR') { if (chapter === 'corridor') { loopAgain(); } }
  if (e.code === 'KeyI') { if (invOpen) closeInv(); else openInv(); }
  if (e.code === 'Escape') {
    if (invOpen) closeInv();
    else if (settingsOpen) closeSettings();
    else ui.pause.classList.toggle('show');
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

canvas.addEventListener('mousedown', (e) => {
  if (touchUIOn) return;   // on-screen controls mean drag-to-look, not pointer lock
  if (!locked) {
    canvas.requestPointerLock?.();
    dragging = true;
  }
});
addEventListener('mouseup', () => { dragging = false; });

addEventListener('mousemove', (e) => {
  if (TOUCH) return;
  if (!locked && !dragging) return;
  const s = 0.0022;
  player.yaw -= e.movementX * s;
  player.pitch -= e.movementY * s;
  player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch));
});

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (!locked && chapter !== 'none' && !settingsOpen && !touchUIOn) ui.pause.classList.add('show');
  if (locked) ui.pause.classList.remove('show');
});

addEventListener('resize', () => {
  const a = window.innerWidth / window.innerHeight;
  camera.aspect = a;
  camera.fov = TOUCH ? (a < 1 ? 86 : 62) : 72;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloom.setSize(window.innerWidth, window.innerHeight);
});

/* ---------------------------------------------------------------- main loop */

let last = performance.now();
let tGlobal = 0;
let fpsAcc = 0, fpsN = 0, fpsT = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tGlobal += dt;

  if (fadeState) {
    fadeState.t += dt;
    const k = Math.min(1, fadeState.t / fadeState.dur);
    grade.uniforms.uFade.value = fadeState.from + (fadeState.to - fadeState.from) * k;
    if (k >= 1) { const cb = fadeState.cb; fadeState = null; if (cb) cb(); }
  }

  story.update(dt);

  // subtitles fade
  if (subTimer > 0) {
    subTimer -= dt;
    if (subTimer <= 0) { ui.sub.style.opacity = 0; ui.who.style.opacity = 0; }
  }

  if (chapter !== 'none') {
    // ---------- movement (walking chapters)
    if (chapter !== 'road') {
      const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
      const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
      const wish = new THREE.Vector3();
      if (keys.KeyW || keys.ArrowUp) wish.add(fwd);
      if (keys.KeyS || keys.ArrowDown) wish.sub(fwd);
      if (keys.KeyD || keys.ArrowRight) wish.add(right);
      if (keys.KeyA || keys.ArrowLeft) wish.sub(right);
      if (stick.mag > 0.06) {
        wish.addScaledVector(fwd, -stick.y).addScaledVector(right, stick.x);
      }
      player.sprint = !!(keys.ShiftLeft || keys.ShiftRight) || stick.mag > 0.86;
      const target = player.sprint ? 5.6 : 3.0;
      if (wish.lengthSq() > 1e-6) {
        // analogue on touch: speed follows how far the stick is pushed
        const analog = stick.mag > 0.06 ? Math.min(1, stick.mag) : 1;
        wish.normalize().multiplyScalar(target * analog);
      }
      player.vel.lerp(wish, Math.min(1, dt * 12));
      if (player.vel.lengthSq() < 0.0009) player.vel.set(0, 0, 0); // crisp stop, no drift
      player.pos.addScaledVector(player.vel, dt);
      collide(player.pos, player.radius);
      player.moving = Math.min(1, player.vel.length() / 3);

      // head bob: the amplitude eases to zero, so stopping settles the camera
      // instead of freezing it mid-step (that was the "stuck" feeling)
      const bobSpeed = player.sprint ? 12.5 : 8.2;
      player.bobPhase += dt * bobSpeed * player.moving;
      player.bobAmp += (player.moving - player.bobAmp) * Math.min(1, dt * 9);
      if (player.bobAmp < 0.02) player.bobAmp = 0;
      const sign = Math.sign(Math.sin(player.bobPhase));
      if (sign !== player.lastSign && player.moving > 0.35) {
        player.lastSign = sign;
        audio.footstep(cur?.surface || 'carpet');
      }
      const bobY = Math.sin(player.bobPhase) * (player.sprint ? 0.042 : 0.026) * player.bobAmp;
      const bobX = Math.cos(player.bobPhase * 0.5) * 0.018 * player.bobAmp;

      camera.position.set(
        player.pos.x + right.x * bobX,
        player.eye + bobY,
        player.pos.z + right.z * bobX
      );
      camera.rotation.set(player.pitch, player.yaw, Math.sin(player.bobPhase * 0.5) * 0.005 * player.bobAmp);

      // triggers
      for (const tr of cur.triggers) {
        if (tr.fired) continue;
        if (player.pos.x > tr.x0 && player.pos.x < tr.x1 && player.pos.z > tr.z0 && player.pos.z < tr.z1) {
          tr.fired = true;
          if (tr.cb() === false) tr.fired = false; // re-arm (e.g. the doors are shut)
        }
      }
    }

    // ---------- the 3D hotel is the outside; hide it once you are through the door
    if (hotelLoaded) {
      const inside = player.pos.z < -39.5;
      hotelRoot.visible = qualityName !== 'low' && !inside;
      if (levels.exterior.facade) levels.exterior.facade.visible = !hotelRoot.visible;
    }

    // ---------- the lift opens by itself as you walk up to it
    if (chapter === 'exterior' && hotelEntered) {
      const L = levels.lobby;
      if (L.elevator.open < 0.05 && !L.elevator.opening) {
        const d = Math.hypot(player.pos.x - 11.0, player.pos.z + 30);
        if (d < 3.8) L.onElevator();
      }
    }

    // ---------- corridor loop + chase
    if (chapter === 'corridor') {
      const L = levels.corridor;
      if (player.pos.z < -51) loopAgain();

      if (chase && chase.active) {
        const e = L.entity;
        const dir = new THREE.Vector3(player.pos.x - e.position.x, 0, player.pos.z - e.position.z);
        const dist = dir.length();
        if (dist > 0.001) {
          dir.normalize();
          e.position.addScaledVector(dir, chase.speed * dt);
        }
        tension = Math.max(tension, 1 - Math.min(1, dist / 40));
        if (dist < 1.15) caught();
      } else if (L.entity.visible) {
        const d = Math.abs(player.pos.z - L.entity.position.z);
        tension = Math.max(tension, Math.min(1, (52 - d) / 60));
      }
    }

    // ---------- room 104 mirror scare
    if (chapter === 'room') {
      const L = levels.room;
      if (L.entity.visible) {
        const toE = new THREE.Vector3().subVectors(L.entity.position, player.pos);
        const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
        const dot = toE.clone().normalize().dot(fwd);
        tension = Math.max(tension, 0.55);
        if (dot > 0.9 && toE.length() < 7) {
          L.entity.visible = false;
          audio.stinger(1.0);
          scare(0.9);
          say('Nothing there. The mirror still shows it.', 'YOU');
        }
      }
    }

    // ---------- lights + level updates
    if (cur) {
      cur.tick(dt, tGlobal, camera.position);
      if (cur.rig) cur.rig.update(camera.position, tGlobal, Math.min(lightBudget, chapter === 'exterior' ? 5 : 99));
    }

    updateInteract();
  }

  // ---------- flashlight flicker
  if (flashOn) {
    flashFlicker = Math.max(0, flashFlicker - dt * 2);
    const base = 95;
    let v = base;
    if (Math.sin(tGlobal * 13.7) * Math.sin(tGlobal * 3.1) > 0.965) v *= 0.25;
    if (chapter === 'corridor' && loop >= 3) v *= 0.85 + Math.sin(tGlobal * 21) * 0.15;
    if (flashFlicker > 0) v *= 1 - flashFlicker * 0.8;
    flash.intensity = v;
    flash.visible = true;
  } else {
    flash.visible = false;
  }

  // ---------- audio
  audio.tick(dt, chapter === 'corridor' || chapter === 'room' ? Math.max(tension, 0.25) : tension * 0.4);

  // ---------- post uniforms
  scareFlash = Math.max(0, scareFlash - dt * 1.8);
  shake = Math.max(0, shake - dt * 2.2);
  grade.uniforms.uTime.value = tGlobal;
  grade.uniforms.uFlash.value = scareFlash * 0.85;
  grade.uniforms.uAberr.value = 1 + scareFlash * 6 + tension * 1.5;
  grade.uniforms.uGrain.value = 0.06 + tension * 0.05;
  grade.uniforms.uVignette.value = 1 + tension * 0.35;
  bloom.strength = 0.58 + scareFlash * 0.5;

  // camera shake
  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.09;
    camera.position.y += (Math.random() - 0.5) * shake * 0.09;
  }

  // ---------- render
  if (postOn) {
    composer.render();
    if (ui.fade.style.opacity !== '0') ui.fade.style.opacity = 0;
    if (ui.flash.style.opacity !== '0') ui.flash.style.opacity = 0;
  } else {
    // no post chain at all; fade and flash move to cheap DOM overlays
    renderer.render(scene, camera);
    ui.fade.style.opacity = grade.uniforms.uFade.value.toFixed(3);
    ui.flash.style.opacity = Math.min(1, scareFlash * 0.85).toFixed(3);
  }

  // ---------- fps
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { fpsT = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; ui.fps.textContent = fpsT + ' fps'; }

  requestAnimationFrame(frame);
}

/* -------------------------------------------------------------------- boot */

async function startGame() {
  ui.start.classList.remove('show');
  ui.loading.style.display = 'flex';
  ui.loading.textContent = 'OPENING THE HOTEL\u2026';
  await loadAssets();
  ui.loading.style.display = 'none';
  audio.init().catch((e) => console.warn('audio init failed', e));
  loadOptionalSounds();          // never blocks the first frame
  if (TOUCH || touchUIOn) {
    try {
      const p = document.documentElement.requestFullscreen?.();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* fullscreen refused — not fatal */ }
    try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch (e) { /* iOS ignores this */ }
    touchUI.btnF.classList.toggle('on', flashOn);
  } else {
    canvas.requestPointerLock?.();
  }
  enter(START_CHAPTER);
  requestAnimationFrame(frame);
}

/** If ./sounds/<name>.(ogg|mp3|wav) exists next to the HTML, use it instead of the synth. */
async function loadOptionalSounds() {
  if (!audio.ready) return;
  // fetch() cannot read file:// URLs — serve the folder over http:// to use real audio files
  if (location.protocol === 'file:') return;
  const exts = ['ogg', 'mp3', 'wav'];
  let found = 0;
  for (const name of SOUND_SLOTS) {
    for (const ext of exts) {
      try {
        const r = await fetch(`sounds/${name}.${ext}`);
        if (!r.ok) continue;
        const ab = await r.arrayBuffer();
        audio.files[name] = await audio.ctx.decodeAudioData(ab);
        found++;
        break;
      } catch (e) { /* missing is fine */ }
    }
  }
  if (found) console.log(`[audio] using ${found} external sound file(s)`);
}

ui.loading.style.display = 'none';
ui.start.classList.add('show');
document.getElementById('begin').addEventListener('click', startGame);
document.getElementById('again').addEventListener('click', () => location.reload());

if (AUTO) { ui.start.classList.remove('show'); enter(START_CHAPTER); requestAnimationFrame(frame); loadAssets(); }

// expose a couple of handles for debugging from the console
window.TSFD = window.HOTEL = { scene, camera, renderer, levels, enter, player, audio, fadeTo, flash, bloom, inv, heldKey,
  get fade() { return fadeState; }, get chapter() { return chapter; }, get loop() { return loop; } };
