// The hotel. Five spaces, all built from primitives + procedural textures.
import * as THREE from 'three';
import * as T from './textures.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

/* ------------------------------------------------------------------ shared */

/** Quality knobs, set by main.js before the levels are built. */
export const Q = { refl: 1024, reflRoom: 512, particles: 1 };
export function setQuality(o) { Object.assign(Q, o); }

export function createMaterials(renderer) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {};

  M.marbleFloor = std({ map: T.marbleFloor(7, 6), roughness: 0.16, metalness: 0.06 });
  M.marbleOverlay = std({
    map: T.marbleFloor(7, 6), roughness: 0.22, metalness: 0.02,
    transparent: true, opacity: 0.5, depthWrite: false,
  });
  M.marbleWall = std({ map: T.marbleFloor(3, 2), roughness: 0.3, metalness: 0.05, color: 0x8f8f96 });
  M.wallpaper = std({ map: T.wallpaper(4, 2), roughness: 0.82, metalness: 0.0 });
  M.wallpaperB = std({ map: T.wallpaper(2, 2), roughness: 0.85 });
  M.carpet = std({ map: T.carpet(8, 10), roughness: 0.95, metalness: 0.0 });
  M.wood = std({ map: T.woodPlanks(4, 4), roughness: 0.55, metalness: 0.05 });
  M.woodDark = std({ map: T.woodPlanks(3, 3, true), roughness: 0.5, metalness: 0.08 });
  M.concrete = std({ map: T.concrete(10, 10, 0.8), roughness: 0.85, metalness: 0.02, color: 0x9ba1ab });
  M.facade = std({ map: T.concrete(16, 9, 1.6), roughness: 0.9, metalness: 0.02, color: 0xbcc3ce });
  M.asphalt = std({ map: T.concrete(40, 40, 0.45), roughness: 0.34, metalness: 0.28, color: 0x9aa0ad });
  M.ceiling = std({ map: T.ceilingTile(8, 10), roughness: 0.9 });
  M.metal = std({ color: 0x2b2d31, roughness: 0.38, metalness: 0.92 });
  M.steel = std({ color: 0x9aa0a6, roughness: 0.28, metalness: 1.0 });
  M.brass = std({ color: 0xb08a3e, roughness: 0.32, metalness: 1.0 });
  M.black = std({ color: 0x0a0a0c, roughness: 0.85, metalness: 0.1 });
  M.fabric = std({ color: 0x2a1f1c, roughness: 0.95 });
  M.sheet = std({ color: 0x8d8b84, roughness: 0.9 });
  M.glass = new THREE.MeshPhysicalMaterial({
    color: 0x8fa3b8, roughness: 0.06, metalness: 0.0, transmission: 0.0,
    transparent: true, opacity: 0.18, envMapIntensity: 2.0, side: THREE.DoubleSide,
  });
  M.doorBody = std({ map: T.doorTex(0), roughness: 0.6, metalness: 0.05, color: 0xbbbbbb });
  M.emit = (color, intensity = 1) => new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: new THREE.Color(color), emissiveIntensity: intensity, roughness: 1,
  });
  M.aniso = renderer.capabilities.getMaxAnisotropy();
  for (const k in M) {
    const v = M[k];
    if (v && v.isMaterial) { v.envMapIntensity = v.envMapIntensity ?? 0.7; }
  }
  return M;
}

export class LightRig {
  constructor() { this.items = []; }
  add(light, base = null, opts = {}) {
    this.items.push({
      light, base: base ?? light.intensity,
      flicker: opts.flicker ?? 0.1, speed: opts.speed ?? 6.5,
      phase: Math.random() * 100, dead: false, pos: light.position.clone(),
      always: !!opts.always,
    });
    return light;
  }
  clear() { this.items.length = 0; }
  /** Keep only the N nearest point lights alive — the rest are switched off.
   *  Lights marked `always` (the chandelier, the lift) ignore the budget, so a
   *  room's main light never disappears just because you walked past a sconce. */
  update(camPos, t, budget = 7, globalFlicker = 1) {
    const d = this.items.map((i) => ({ i, d: i.pos.distanceToSquared(camPos) }));
    d.sort((a, b) => a.d - b.d);
    let used = 0;
    for (let k = 0; k < d.length; k++) {
      const { i } = d[k];
      const on = !i.dead && (i.always || used < budget);
      i.light.visible = on;
      if (!on) continue;
      if (!i.always) used++;
      const s = Math.sin(t * i.speed + i.phase) * Math.sin(t * i.speed * 0.37 + i.phase * 1.7);
      let v = 1 - i.flicker * (0.5 + 0.5 * s);
      if (Math.sin(t * 0.63 + i.phase * 2.1) > 0.992) v *= 0.12;
      i.light.intensity = i.base * v * globalFlicker;
    }
  }
  kill(index) { if (this.items[index]) this.items[index].dead = true; }
  killFraction(f, t) {
    const n = Math.floor(this.items.length * f);
    for (let k = 0; k < n; k++) this.items[k].dead = true;
  }
}

class Level {
  constructor(name) {
    this.name = name;
    this.group = new THREE.Group();
    this.colliders = [];
    this.interactables = [];
    this.triggers = [];
    this.updates = [];
    this.spawn = { x: 0, y: 0, z: 0, yaw: 0 };
    this.surface = 'carpet';
    this.fog = { color: 0x05070b, density: 0.035 };
  }
  collider(x0, x1, z0, z1) { this.colliders.push({ x0, x1, z0, z1 }); }
  box(w, h, d, mat, x, y, z, o = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = o.cast !== false;
    m.receiveShadow = o.receive !== false;
    if (o.rotY) m.rotation.y = o.rotY;
    this.group.add(m);
    if (o.solid) this.collider(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
    return m;
  }
  plane(w, h, mat, x, y, z, rx = -Math.PI / 2, ry = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }
  onUpdate(fn) { this.updates.push(fn); }
  interact(mesh, label, cb, dist = 2.6) {
    mesh.userData.interact = { label, cb, dist };
    this.interactables.push(mesh);
    return mesh;
  }
  trigger(x0, x1, z0, z1, cb) { this.triggers.push({ x0, x1, z0, z1, cb, fired: false }); }
  tick(dt, t, camPos) { for (const f of this.updates) f(dt, t, camPos); }
}

/* ------------------------------------------------------------------- props */

export function makeDust(count = 500, spread = 20, height = 4, size = 0.035) {
  count = Math.max(60, Math.round(count * Q.particles));
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    p[i * 3] = (Math.random() - 0.5) * spread;
    p[i * 3 + 1] = Math.random() * height;
    p[i * 3 + 2] = (Math.random() - 0.5) * spread;
    seed[i] = Math.random() * 100;
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.PointsMaterial({
    size, map: T.softDot(32), transparent: true, opacity: 0.5,
    depthWrite: false, blending: THREE.AdditiveBlending, color: 0xb9c4d0, sizeAttenuation: true,
  });
  const pts = new THREE.Points(g, m);
  pts.userData.seed = seed;
  pts.userData.base = p.slice(0);
  return pts;
}

export function animateDust(pts, t) {
  const pos = pts.geometry.attributes.position;
  const b = pts.userData.base;
  for (let i = 0; i < pos.count; i++) {
    const s = pts.userData.seed[i];
    pos.array[i * 3] = b[i * 3] + Math.sin(t * 0.13 + s) * 0.6;
    pos.array[i * 3 + 1] = b[i * 3 + 1] + Math.sin(t * 0.21 + s * 1.3) * 0.25;
    pos.array[i * 3 + 2] = b[i * 3 + 2] + Math.cos(t * 0.11 + s * 0.7) * 0.6;
  }
  pos.needsUpdate = true;
}

/** Tall, thin, featureless thing. */
export function makeEntity(scale = 1) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x05050a, roughness: 0.95, metalness: 0.0 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b1f, toneMapped: false });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.85, 4, 10), mat);
  torso.position.y = 1.28;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), mat);
  head.position.y = 1.86;
  head.scale.set(0.9, 1.25, 0.95);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.16, 6), mat);
  neck.position.y = 1.71;

  const limb = (len, r = 0.045) => new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 6), mat);
  const armL = limb(0.72); armL.position.set(-0.24, 1.32, 0); armL.rotation.z = 0.12;
  const armR = limb(0.72); armR.position.set(0.24, 1.32, 0); armR.rotation.z = -0.12;
  const legL = limb(0.9, 0.055); legL.position.set(-0.1, 0.55, 0);
  const legR = limb(0.9, 0.055); legR.position.set(0.1, 0.55, 0);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), eyeMat);
  eyeL.position.set(-0.045, 1.88, 0.115);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.045;

  g.add(torso, head, neck, armL, armR, legL, legR, eyeL, eyeR);
  g.scale.setScalar(scale);
  g.userData = { head, armL, armR, torso, eyes: [eyeL, eyeR], phase: Math.random() * 10 };
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return g;
}

export function twitchEntity(e, t, intensity = 1) {
  const d = e.userData;
  d.head.rotation.y = Math.sin(t * 1.7 + d.phase) * 0.16 * intensity;
  d.head.rotation.z = Math.sin(t * 3.1 + d.phase) * 0.07 * intensity;
  d.armL.rotation.x = Math.sin(t * 0.8 + d.phase) * 0.12 * intensity;
  d.armR.rotation.x = Math.sin(t * 0.8 + d.phase + 1.5) * 0.12 * intensity;
  e.position.y = Math.sin(t * 1.2 + d.phase) * 0.012;
  const blink = Math.sin(t * 5.3) > 0.9 ? 0.15 : 1;
  d.eyes[0].material.opacity = blink;
}

/* -------------------------------------------------------------------- road */

export function buildRoad(M, rig) {
  const L = new Level('road');
  L.fog = { color: 0x02030a, density: 0.0075 };

  const ground = L.plane(500, 500, M.asphalt, 0, -0.03, 0);
  ground.receiveShadow = true;

  // road surface + centre dashes
  const roadMat = new THREE.MeshStandardMaterial({
    map: T.concrete(6, 80, 0.35), roughness: 0.52, metalness: 0.12, color: 0xa8b0bc,
  });
  L.plane(13, 500, roadMat, 0, 0.0, 0);
  const dashMat = new THREE.MeshStandardMaterial({ color: 0xd9d2b8, roughness: 0.6, emissive: 0x4a4636, emissiveIntensity: 1.0 });
  for (let i = 0; i < 40; i++) {
    L.plane(0.22, 2.4, dashMat, 0, 0.012, -i * 8 + 20);
  }
  for (const s of [-1, 1]) {
    L.plane(0.14, 500, dashMat, s * 6.2, 0.012, 0);
  }

  // ---- car cabin (camera sits inside)
  const cabin = new THREE.Group();
  cabin.position.set(0, 0, 0);
  L.group.add(cabin);

  const plastic = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.62, metalness: 0.2 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.95 });

  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.34, 0.72), plastic);
  dash.position.set(0, 0.78, -0.78);
  const dashTop = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.06, 0.5), plastic);
  dashTop.position.set(0, 0.97, -0.72);
  cabin.add(dash, dashTop);

  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.024, 8, 20), new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.7 }));
  wheel.position.set(-0.47, 0.84, -0.66);
  wheel.rotation.x = -0.42;
  cabin.add(wheel);

  // windshield frame + glass
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.8 });
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 1.0),
    new THREE.MeshPhysicalMaterial({
      color: 0x9fb4cc, transparent: true, opacity: 0.05, roughness: 0.06,
      metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.55,
    })
  );
  glass.position.set(0, 1.42, -1.02);
  glass.rotation.x = -0.22;
  const rainGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 1.0),
    new THREE.MeshBasicMaterial({ map: T.rainGlass(3, 2), transparent: true, opacity: 0.68, depthWrite: false })
  );
  rainGlass.position.set(0, 1.42, -1.015);
  rainGlass.rotation.x = -0.22;

  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.2, 0.12), frameMat);
  pillarL.position.set(-1.0, 1.45, -0.98);
  pillarL.rotation.z = 0.12;
  const pillarR = pillarL.clone(); pillarR.position.x = 1.0; pillarR.rotation.z = -0.12;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 1.4), frameMat);
  roof.position.set(0, 1.95, -0.5);
  cabin.add(glass, rainGlass, pillarL, pillarR, roof);


  // enclose the cabin: door panels, side glass, headliner, rear bulkhead
  const sideGlassMat = new THREE.MeshBasicMaterial({
    map: T.rainGlass(1.2, 1), transparent: true, opacity: 0.5,
    depthWrite: false, side: THREE.DoubleSide, color: 0xa8bcd0,
  });
  for (const s of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.78, 1.7), plastic);
    panel.position.set(s * 1.07, 0.6, -0.25);
    cabin.add(panel);
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.6), sideGlassMat);
    sg.position.set(s * 1.04, 1.3, -0.25);
    sg.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    cabin.add(sg);
  }
  const headliner = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 2.1), plastic);
  headliner.position.set(0, 1.93, -0.3);
  const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 0.06), plastic);
  bulkhead.position.set(0, 0.85, 0.88);
  cabin.add(headliner, bulkhead);

  // dashboard glow
  const radio = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.09), M.emit(0xff5a2a, 2.4));
  radio.position.set(0, 0.83, -0.41);
  radio.rotation.x = -0.5;
  cabin.add(radio);

  // seats + the friend (a silhouette on the right)
  const seat = (x) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.5), seatMat);
    s.position.set(x, 0.55, 0.28);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.66, 0.14), seatMat);
    back.position.set(x, 0.95, 0.56);
    back.rotation.x = -0.16;
    cabin.add(s, back);
  };
  seat(-0.42); seat(0.46);

  const friend = new THREE.Group();
  const fBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.45, 4, 10), new THREE.MeshStandardMaterial({ color: 0x0a0a0d, roughness: 1 }));
  fBody.position.y = 0.95;
  const fHead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: 0x0d0d10, roughness: 1 }));
  fHead.position.y = 1.32;
  friend.add(fBody, fHead);
  friend.position.set(0.46, 0.02, 0.42);
  cabin.add(friend);

  // headlights
  for (const s of [-1, 1]) {
    const sp = new THREE.SpotLight(0xfff2d5, 850, 140, 0.56, 0.55, 1.4);
    sp.position.set(s * 0.62, 0.72, -1.02);
    sp.target.position.set(s * 3.0, -0.7, -40);
    L.group.add(sp, sp.target);
    rig.add(sp, 850, { flicker: 0.015 });
  }
  // bonnet, so the frame has a bottom edge
  const bonnet = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.12, 1.5), new THREE.MeshStandardMaterial({ color: 0x0e1014, roughness: 0.45, metalness: 0.6 }));
  bonnet.position.set(0, 0.94, -1.85);
  cabin.add(bonnet);
  // dashboard spill
  const dashLight = new THREE.PointLight(0xff7a45, 2.2, 3.0, 2);
  dashLight.position.set(0, 1.06, -0.95);
  cabin.add(dashLight);
  const cabinFill = new THREE.PointLight(0x2a3a55, 2.6, 4.5, 2);
  cabinFill.position.set(0.1, 1.85, -0.2);
  cabin.add(cabinFill);

  // the hotel, far ahead
  const hotel = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.95 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(60, 30, 22), bodyMat);
  body.position.set(0, 15, -160);
  hotel.add(body);
  const winGeo = new THREE.PlaneGeometry(1.4, 1.8);
  const winMat = new THREE.MeshBasicMaterial({ toneMapped: false, vertexColors: false });
  const winCount = 19 * 7;
  const wins = new THREE.InstancedMesh(winGeo, winMat, winCount);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let wi = 0;
  for (let f = 0; f < 7; f++) {
    for (let c = 0; c < 19; c++) {
      dummy.position.set(-27 + c * 3, 5 + f * 3.9, -148.9);
      dummy.updateMatrix();
      wins.setMatrixAt(wi, dummy.matrix);
      const lit = Math.random() < 0.17;
      col.setHex(lit ? 0xffcf92 : 0x05070c);
      wins.setColorAt(wi, col);
      wi++;
    }
  }
  wins.instanceMatrix.needsUpdate = true;
  hotel.add(wins);
  // warm porch glow so the place reads as open, not abandoned
  const porch = new THREE.Mesh(new THREE.PlaneGeometry(9, 3), new THREE.MeshBasicMaterial({
    color: 0xffa060, transparent: true, opacity: 0.5, toneMapped: false,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  porch.position.set(0, 1.7, -148.7);
  hotel.add(porch);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(22, 8), new THREE.MeshBasicMaterial({
    map: T.textTex('HOTEL', { w: 1024, h: 384, fg: '#ffd0a0', glow: 60 }), transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  sign.position.set(0, 26, -148.5);
  hotel.add(sign);
  // sits back and to the left of the road, angled toward it; drifts closer each frame
  hotel.rotation.y = 0.45;
  hotel.position.set(38.5, 0, 64.4);
  L.group.add(hotel);

  // trees
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 1 });
  const trees = [];
  for (let i = 0; i < 26; i++) {
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 4.5, 5), treeMat);
    trunk.position.y = 2.2;
    t.add(trunk);
    for (let b = 0; b < 3; b++) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 2.2, 4), treeMat);
      br.position.set((Math.random() - 0.5) * 1.2, 3.4 + Math.random() * 1.2, (Math.random() - 0.5) * 1.2);
      br.rotation.z = (Math.random() - 0.5) * 1.1;
      br.rotation.x = (Math.random() - 0.5) * 1.1;
      t.add(br);
    }
    t.position.set((Math.random() > 0.5 ? 1 : -1) * (9 + Math.random() * 12), 0, -Math.random() * 200);
    trees.push(t);
    L.group.add(t);
  }

  // rain
  const rainCount = 2600;
  const rg = new THREE.BufferGeometry();
  const rp = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rp[i * 3] = (Math.random() - 0.5) * 70;
    rp[i * 3 + 1] = Math.random() * 26;
    rp[i * 3 + 2] = -4 - Math.random() * 90;
  }
  rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.Points(rg, new THREE.PointsMaterial({
    color: 0xaec4dc, size: 0.055, transparent: true, opacity: 0.55,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  L.group.add(rain);

  const flash = new THREE.PointLight(0xcfe0ff, 0, 120, 2);
  flash.position.set(0, 30, -60);
  L.group.add(flash);

  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.78), new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 1 }));
  wiper.position.set(-0.45, 1.06, -1.0);
  wiper.rotation.x = -0.22;
  cabin.add(wiper);

  // camera mount: driver's eye
  const mount = new THREE.Object3D();
  mount.position.set(-0.4, 1.28, 0.12);
  cabin.add(mount);
  L.cameraMount = mount;
  L.cabin = cabin;

  let lightning = 0;
  L.onUpdate((dt, t) => {
    // rain fall
    const pos = rain.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.array[i * 3 + 1] -= dt * 22;
      pos.array[i * 3] -= dt * 1.5;
      if (pos.array[i * 3 + 1] < -1) {
        pos.array[i * 3 + 1] = 26;
        pos.array[i * 3] = (Math.random() - 0.5) * 70;
        pos.array[i * 3 + 2] = -4 - Math.random() * 90;
      }
    }
    pos.needsUpdate = true;

    // passing trees + approaching hotel
    for (const tr of trees) {
      tr.position.z += dt * 26;
      if (tr.position.z > 30) {
        tr.position.z = -220;
        tr.position.x = (Math.random() > 0.5 ? 1 : -1) * (9 + Math.random() * 12);
      }
    }
    hotel.position.z += dt * 1.2;

    wiper.rotation.z = Math.sin(t * 2.4) * 0.5;
    // shake
    cabin.position.y = Math.sin(t * 9.1) * 0.006 + Math.sin(t * 3.3) * 0.004;
    cabin.rotation.z = Math.sin(t * 1.7) * 0.004;

    lightning -= dt;
    if (lightning < 0) {
      lightning = 6 + Math.random() * 9;
      L.flashCb && L.flashCb();
    }
    flash.intensity *= 0.86;
  });
  L.doLightning = () => { flash.intensity = 900; };
  return L;
}

/* ---------------------------------------------------------------- exterior */

export function buildExterior(M, rig) {
  const L = new Level('exterior');
  L.fog = { color: 0x05070c, density: 0.021 };
  L.spawn = { x: 20, z: -3, yaw: 0.52 };
  L.surface = 'marble';

  const ground = L.plane(400, 400, M.asphalt, 0, 0, 0);
  ground.receiveShadow = true;

  // the highway the car came in on — the hotel sits off to its left
  const hwy = new THREE.MeshStandardMaterial({
    map: T.concrete(4, 40, 0.4), roughness: 0.44, metalness: 0.16, color: 0xa9b2c0,
  });
  L.plane(11, 130, hwy, 20, 0.012, -12);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xd9d2b8, roughness: 0.7, emissive: 0x3a3628 });
  for (let i = 0; i < 15; i++) L.plane(0.2, 3, edgeMat, 20, 0.02, 42 - i * 8);
  for (const s of [-1, 1]) L.plane(0.16, 130, edgeMat, 20 + s * 5.3, 0.02, -12);
  // the turn-off from the highway down to the entrance
  const drive = new THREE.Mesh(new THREE.PlaneGeometry(7, 38), M.asphalt);
  drive.rotation.x = -Math.PI / 2;
  drive.rotation.z = 0.62;
  drive.position.set(12.5, 0.008, -22);
  drive.receiveShadow = true;
  L.group.add(drive);

  // moonlight + two uplights washing the facade
  const moon = new THREE.DirectionalLight(0x93b0d8, 1.5);
  moon.position.set(-40, 70, 30);
  moon.target.position.set(0, 12, -50);
  L.group.add(moon, moon.target);
  for (const s of [-1, 1]) {
    const up = new THREE.SpotLight(0xffd2a0, 340, 46, 0.62, 0.85, 1.3);
    up.position.set(s * 7.5, 1.4, -36.6);
    up.target.position.set(s * 9, 26, -39);
    L.group.add(up, up.target);
  }

  // building
  L.box(74, 34, 26, M.facade, 0, 0, -52, { solid: false });
  L.collider(-37, 37, -65, -38.6);
  // entrance gap
  L.collider(-37, -1.7, -39.2, -37.8);
  L.collider(1.7, 37, -39.2, -37.8);

  // window grid
  const winGeo = new THREE.PlaneGeometry(1.5, 1.9);
  const winMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const cols = 23, rows = 8, total = cols * rows;
  const wins = new THREE.InstancedMesh(winGeo, winMat, total);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const litIdx = [];
  let wi = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      dummy.position.set(-33 + c * 3, 10.6 + r * 3.2, -38.9);
      dummy.updateMatrix();
      wins.setMatrixAt(wi, dummy.matrix);
      const lit = Math.random() < 0.09;
      if (lit) litIdx.push(wi);
      col.setHex(lit ? 0xffc98a : 0x04060a);
      wins.setColorAt(wi, col);
      wi++;
    }
  }
  wins.instanceMatrix.needsUpdate = true;
  L.group.add(wins);

  // floor bands, cornice and plinth — this is what gives the facade its scale
  for (let r = 0; r < 8; r++) {
    L.box(72, 0.34, 0.55, M.marbleWall, 0, 8.85 + r * 3.2, -38.75);
  }
  L.box(74.5, 1.0, 1.3, M.marbleWall, 0, 34, -38.5);
  L.box(74.5, 1.3, 0.9, M.concrete, 0, 0, -38.8);
  const flickerWin = litIdx[0] ?? 0;

  // canopy + columns + steps
  L.box(11, 0.5, 4.2, M.concrete, 0, 4.4, -37.2, { solid: false });
  for (const s of [-1, 1]) L.box(0.6, 4.4, 0.6, M.concrete, s * 5.0, 0, -36.0, { solid: true });
  for (let i = 0; i < 3; i++) L.box(9, 0.16, 1.2, M.marbleWall, 0, i * 0.16, -35.4 - i * 0.9, { solid: false });

  // glass doors
  for (const s of [-1, 1]) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.0, 0.09), M.glass);
    d.position.set(s * 0.78, 1.5, -38.5);
    L.group.add(d);
  }
  const doorLight = new THREE.PointLight(0xffc182, 26, 16, 2);
  doorLight.position.set(0, 3.2, -36.4);
  L.group.add(doorLight);
  rig.add(doorLight, 26, { flicker: 0.12, speed: 3 });

  // signs
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(15, 5.4), new THREE.MeshBasicMaterial({
    map: T.textTex('HOTEL', { w: 1024, h: 384, fg: '#ffcf9a', glow: 55 }),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  sign.position.set(0, 7.3, -38.85);
  L.group.add(sign);

  const vac = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.1), new THREE.MeshBasicMaterial({
    map: T.textTex('VACANCY', { w: 512, h: 128, fg: '#ff6a4a', glow: 26, font: 'bold 84px Georgia, serif' }),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  vac.position.set(8.6, 6.15, -38.85);
  L.group.add(vac);

  // street lamp
  const lampG = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 8.5, 8), M.metal);
  pole.position.y = 4.25;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.12), M.metal);
  arm.position.set(0.9, 8.4, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.4), M.metal);
  head.position.set(1.7, 8.3, 0);
  const bulb = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), M.emit(0xffc98a, 6));
  bulb.position.set(1.7, 8.17, 0);
  bulb.rotation.x = Math.PI / 2;
  lampG.add(pole, arm, head, bulb);
  lampG.position.set(9.5, 0, -22);
  L.group.add(lampG);
  const lampLight = new THREE.PointLight(0xffbb7a, 130, 34, 2);
  lampLight.position.set(11.2, 8.2, -22);
  lampLight.castShadow = true;
  lampLight.shadow.mapSize.set(1024, 1024);
  lampLight.shadow.camera.far = 34;
  L.group.add(lampLight);
  rig.add(lampLight, 130, { flicker: 0.22, speed: 4.5 });

  // dead trees
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x0c0e11, roughness: 1 });
  for (let i = 0; i < 7; i++) {
    const tg = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, 5.5, 6), barkMat);
    trunk.position.y = 2.7;
    tg.add(trunk);
    for (let b = 0; b < 5; b++) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.09, 2.6, 4), barkMat);
      br.position.set((Math.random() - 0.5) * 1.6, 3.8 + Math.random() * 1.6, (Math.random() - 0.5) * 1.6);
      br.rotation.z = (Math.random() - 0.5) * 1.4;
      br.rotation.x = (Math.random() - 0.5) * 1.4;
      tg.add(br);
    }
    tg.position.set((i % 2 ? 1 : -1) * (14 + Math.random() * 12), 0, -8 - Math.random() * 26);
    L.group.add(tg);
    L.collider(tg.position.x - 0.4, tg.position.x + 0.4, tg.position.z - 0.4, tg.position.z + 0.4);
  }

  // rusted car
  const carBody = new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.95, metalness: 0.25 });
  const rust = L.box(4.2, 1.1, 1.9, carBody, -9, 0.35, -16, { rotY: 0.35 });
  L.box(2.2, 0.85, 1.75, carBody, -9.3, 1.4, -16, { rotY: 0.35 });
  for (const [x, z] of [[-2, -0.9], [-2, 0.9], [2, -0.9], [2, 0.9]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), M.black);
    w.rotation.z = Math.PI / 2;
    w.position.set(-9 + x * Math.cos(0.35) - z * Math.sin(0.35), 0.42, -16 + x * Math.sin(0.35) + z * Math.cos(0.35));
    L.group.add(w);
  }
  L.collider(-11.2, -6.8, -17.6, -14.4);

  // wet reflections: mirror-ish puddles
  for (let i = 0; i < 5; i++) {
    const p = new THREE.Mesh(
      new THREE.CircleGeometry(1.6 + Math.random() * 2.4, 18),
      new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.06, metalness: 0.9, envMapIntensity: 1.6 })
    );
    p.rotation.x = -Math.PI / 2;
    p.position.set((Math.random() - 0.5) * 30, 0.014, -12 - Math.random() * 22);
    L.group.add(p);
  }

  const dust = makeDust(700, 60, 8, 0.05);
  dust.position.set(0, 0, -18);
  L.group.add(dust);

  // ground mist
  const mistMat = new THREE.MeshBasicMaterial({
    map: T.softDot(128), transparent: true, opacity: 0.16, depthWrite: false,
    blending: THREE.AdditiveBlending, color: 0x2a3444,
  });
  const mists = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mistMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((Math.random() - 0.5) * 40, 0.6 + Math.random() * 0.8, -20 - Math.random() * 20);
    L.group.add(m);
    mists.push(m);
  }

  L.onUpdate((dt, t) => {
    animateDust(dust, t);
    mists.forEach((m, i) => {
      m.position.x += Math.sin(t * 0.1 + i) * dt * 0.5;
      m.rotation.z += dt * 0.02;
    });
    // flicker a window
    const c2 = new THREE.Color();
    c2.setHex(Math.sin(t * 13.0) > 0.2 ? 0xffc98a : 0x100a06);
    wins.setColorAt(flickerWin, c2);
    wins.instanceColor.needsUpdate = true;
    sign.material.opacity = Math.sin(t * 2.1) > -0.85 ? 1 : 0.25;
    vac.material.opacity = Math.sin(t * 7.3) * Math.sin(t * 1.7) > -0.4 ? 1 : 0.1;
  });

  L.trigger(-2.2, 2.2, -38.2, -35.6, () => L.onEnterHotel && L.onEnterHotel());
  return L;
}

/* ------------------------------------------------------------------- lobby */

export function buildLobby(M, rig) {
  const L = new Level('lobby');
  L.fog = { color: 0x07080c, density: 0.028 };
  L.spawn = { x: 0, z: -27, yaw: 0 };
  L.surface = 'marble';

  const W = 26, D = 22, H = 6.6;
  // NOTE: lobby occupies z from -44 .. -22 (behind the entrance doors)
  const z0 = -44, z1 = -22;
  const cz = (z0 + z1) / 2;

  // floor: mirror + marble overlay = polished stone with real reflections
  const mirror = new Reflector(new THREE.PlaneGeometry(W, D), {
    clipBias: 0.003, textureWidth: Q.refl, textureHeight: Q.refl, color: 0x53535e,
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set(0, 0.005, cz);
  L.group.add(mirror);
  L.mirror = mirror;

  const overlay = L.plane(W, D, M.marbleOverlay, 0, 0.02, cz);
  overlay.renderOrder = 1;
  L.floorOverlay = overlay;

  // ceiling
  L.plane(W, D, M.ceiling, 0, H, cz, Math.PI / 2);
  L.box(W, 0.3, 0.4, M.marbleWall, 0, H - 0.3, z1);
  L.box(W, 0.3, 0.4, M.marbleWall, 0, H - 0.3, z0);

  // walls
  L.box(W, H, 0.5, M.marbleWall, 0, 0, z1, { solid: false });
  L.collider(-W / 2, W / 2, z1 - 0.4, z1 + 0.4);
  L.box(W, H, 0.5, M.wallpaper, 0, 0, z0);
  L.collider(-W / 2, W / 2, z0 - 0.4, z0 + 0.4);
  L.box(0.5, H, D, M.wallpaper, -W / 2, 0, cz);
  L.collider(-W / 2 - 0.4, -W / 2 + 0.4, z0, z1);
  L.box(0.5, H, D, M.wallpaper, W / 2, 0, cz);
  L.collider(W / 2 - 0.4, W / 2 + 0.4, z0, z1);

  // wainscot
  for (const [x, z, w, d] of [[0, z0 + 0.28, W, 0.12], [0, z1 - 0.28, W, 0.12], [-W / 2 + 0.28, cz, 0.12, D], [W / 2 - 0.28, cz, 0.12, D]]) {
    L.box(w, 1.1, d, M.woodDark, x, 0, z);
  }

  // pillars
  for (const s of [-1, 1]) {
    for (const zz of [-40, -30]) {
      L.box(1.1, H, 1.1, M.marbleWall, s * 8.2, 0, zz, { solid: true });
    }
  }

  // reception desk
  const deskZ = -41.6;
  L.box(9, 1.15, 1.3, M.woodDark, 0, 0, deskZ, { solid: true });
  L.box(9.4, 0.12, 1.5, M.brass, 0, 1.15, deskZ);
  L.box(9.2, 0.9, 0.1, M.wood, 0, 0.15, deskZ - 0.7);

  // key cubbies behind desk
  const cub = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.35, 0.3), M.wood, 60);
  const dm = new THREE.Object3D();
  let ci = 0;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 10; c++) {
      dm.position.set(-4.1 + c * 0.9, 1.8 + r * 0.55, z0 + 1.2);
      dm.updateMatrix();
      cub.setMatrixAt(ci++, dm.matrix);
    }
  }
  cub.instanceMatrix.needsUpdate = true;
  L.group.add(cub);
  // backing panel so the cubbies read as furniture, not windows
  L.box(9.6, 4.4, 0.12, M.woodDark, 0, 1.4, z0 + 1.0);

  // wall sconces down both sides — depth cues in the dark
  for (const s of [-1, 1]) {
    for (const zz of [-26, -33, -40]) {
      L.box(0.16, 0.5, 0.26, M.emit(0xffc07a, 2.6), s * (W / 2 - 0.35), 2.6, zz);
      const sl = new THREE.PointLight(0xffb070, 13, 11, 2);
      sl.position.set(s * (W / 2 - 0.9), 2.5, zz);
      L.group.add(sl);
      rig.add(sl, 13, { flicker: 0.3, speed: 6 });
    }
  }

  // carpet runner + a downlight over the desk
  L.plane(1.9, 14, M.carpet, 0, 0.03, -34.5);
  const deskSpot = new THREE.SpotLight(0xffc890, 150, 16, 0.8, 0.6, 1.4);
  deskSpot.position.set(0, 5.6, -41.4);
  deskSpot.target.position.set(0, 1.0, -41.6);
  L.group.add(deskSpot, deskSpot.target);
  L.deskSpot = deskSpot;

  // broad ceiling fill — the room has to be walkable, not just moody
  const hemi = new THREE.HemisphereLight(0x35415c, 0x0b0a09, 0.4);
  L.group.add(hemi);
  for (const zz of [-27.5, -38.5]) {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.16, 12), M.emit(0xffd9b0, 2.2));
    can.position.set(0, H - 0.4, zz);
    L.group.add(can);
    const fill = new THREE.PointLight(0xffd6a8, 120, 19, 1.8);
    fill.position.set(0, H - 0.55, zz);
    L.group.add(fill);
    rig.add(fill, 120, { flicker: 0.1, speed: 3.1, always: true });
  }

  // cool rim from the lift side, so the warm room has a cold edge
  const coolRim = new THREE.PointLight(0x5f7fbf, 26, 20, 2);
  coolRim.position.set(11.4, 3.4, -27);
  L.group.add(coolRim);
  rig.add(coolRim, 26, { flicker: 0.18, speed: 3.2 });

  // manager: tall, still, wrong
  const mgr = makeEntity(1.15);
  mgr.position.set(0, 0, deskZ - 1.35);
  L.group.add(mgr);
  L.manager = mgr;
  const mgrLight = new THREE.PointLight(0xffb27a, 9, 7, 2);
  mgrLight.position.set(0, 2.4, deskZ - 1.9);
  L.group.add(mgrLight);
  rig.add(mgrLight, 9, { flicker: 0.5, speed: 9 });

  // chandelier
  const chand = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.055, 6, 28), M.brass);
  ring.rotation.x = Math.PI / 2;
  chand.add(ring);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), M.emit(0xffcf9a, 3));
    c.position.set(Math.cos(a) * 1.8, 0, Math.sin(a) * 1.8);
    chand.add(c);
  }
  const chandLight = new THREE.PointLight(0xffc48a, 280, 38, 1.85);
  chandLight.castShadow = true;
  chandLight.shadow.mapSize.set(1024, 1024);
  chandLight.shadow.bias = -0.0015;
  chandLight.position.set(0, 3.55, -32.5);
  chand.position.set(0, 3.55, -32.5);
  L.group.add(chand, chandLight);
  rig.add(chandLight, 280, { flicker: 0.1, speed: 2.4, always: true });

  // elevator on the right wall
  const elevX = W / 2 - 0.05;
  const elev = new THREE.Group();
  elev.position.set(elevX - 0.1, 0, -30);
  elev.rotation.y = -Math.PI / 2;
  const frameMat = M.steel;
  const fr = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, 0.2), frameMat);
  fr.position.y = 1.6;
  elev.add(fr);
  const doorL = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.0, 0.08), M.metal);
  doorL.position.set(-0.58, 1.5, 0.14);
  const doorR = doorL.clone();
  doorR.position.x = 0.58;
  elev.add(doorL, doorR);
  const ind = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.24), new THREE.MeshBasicMaterial({
    map: T.textTex('7', { w: 128, h: 64, fg: '#ffb347', glow: 14, font: 'bold 44px monospace' }),
    transparent: true, toneMapped: false,
  }));
  ind.position.set(0, 3.4, 0.16);
  elev.add(ind);
  L.group.add(elev);
  L.elevator = { group: elev, doorL, doorR, open: 0 };

  const elevLight = new THREE.PointLight(0xffa860, 44, 15, 1.8);
  elevLight.position.set(elevX - 1.6, 3.0, -30);
  L.group.add(elevLight);
  rig.add(elevLight, 44, { flicker: 0.12, speed: 11, always: true });
  L.elevLight = elevLight;

  // stairs (left wall) — closed risers, and solid: you cannot walk through them
  for (let i = 0; i < 10; i++) {
    L.box(3.2, (i + 1) * 0.22, 0.55, M.marbleWall, -W / 2 + 2.2, 0, -30 - i * 0.55, { solid: false });
  }
  // stringer wall + handrail on the open side
  L.box(0.22, 2.4, 5.9, M.woodDark, -W / 2 + 3.85, 0, -32.7);
  L.box(0.1, 0.1, 5.9, M.brass, -W / 2 + 3.85, 2.4, -32.7);
  L.collider(-W / 2 + 0.4, -W / 2 + 3.95, -35.9, -29.7);

  // grandfather clock
  const clock = new THREE.Group();
  clock.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.6, 0.5), M.woodDark));
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20), M.emit(0xd8c9a0, 0.9));
  face.position.set(0, 0.85, 0.26);
  clock.add(face);
  clock.position.set(-10.4, 1.3, -39);
  L.group.add(clock);

  // portraits
  for (let i = 0; i < 4; i++) {
    const x = -9 + i * 6;
    L.box(1.5, 2.0, 0.12, M.brass, x, 2.4, z0 + 0.3);
    L.box(1.3, 1.8, 0.06, new THREE.MeshStandardMaterial({ color: 0x0b0a0a, roughness: 0.9 }), x, 2.5, z0 + 0.36);
  }

  // potted dead plants
  for (const s of [-1, 1]) {
    const pot = L.box(0.7, 0.8, 0.7, M.concrete, s * 10.5, 0, -37.5, { solid: true });
    const dead = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 5, 1, true), new THREE.MeshStandardMaterial({ color: 0x1a1710, roughness: 1, side: THREE.DoubleSide }));
    dead.position.set(s * 10.5, 1.5, -37.5);
    L.group.add(dead);
  }

  // the key
  const keyG = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.16), M.brass);
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 6, 12), M.brass);
  bow.position.z = -0.09;
  bow.rotation.x = Math.PI / 2;
  const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.015, 0.02), M.brass);
  tooth.position.set(0.02, 0, 0.07);
  // invisible hitbox: a 10 cm key is far too small to aim at, especially on a phone
  const keyHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 8, 6),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  keyG.add(shaft, bow, tooth, keyHit);
  keyG.position.set(0.9, 1.26, deskZ - 0.2);
  keyG.rotation.y = 0.6;
  L.group.add(keyG);
  const keyLight = new THREE.PointLight(0xffd9a0, 2.2, 2.4, 2);
  keyLight.position.copy(keyG.position);
  keyLight.position.y += 0.12;
  L.group.add(keyLight);
  L.key = keyG;
  L.interact(keyG, 'Take key', () => L.onKey && L.onKey(), 3.4);

  // lift call panel — stands proud of the wainscot so the ray can actually reach it
  const panel = L.box(0.09, 0.62, 0.42, M.metal, elevX - 0.36, 1.05, -28.6);
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), M.emit(0xff5522, 4));
  btn.rotation.z = Math.PI / 2;
  btn.position.set(elevX - 0.42, 1.32, -28.6);
  L.group.add(btn);
  const btnHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.9, 0.7),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  btnHit.position.set(elevX - 0.6, 1.25, -28.6);
  L.group.add(btnHit);
  L.btnGlow = btn;
  L.interact(btnHit, 'Call the lift', () => L.onElevator && L.onElevator(), 3.0);

  const dust = makeDust(600, 24, 6, 0.04);
  dust.position.set(0, 0, cz);
  L.group.add(dust);

  // spooky side lights
  for (const s of [-1, 1]) {
    const pl = new THREE.PointLight(0x88aaff, 6, 16, 2);
    pl.position.set(s * 9, 4.5, -24);
    L.group.add(pl);
    rig.add(pl, 6, { flicker: 0.55, speed: 8 });
  }

  L.onUpdate((dt, t, camPos) => {
    animateDust(dust, t);
    // the manager watches you
    if (L.manager.visible && camPos) {
      const dx = camPos.x - L.manager.position.x;
      const dz = camPos.z - L.manager.position.z;
      const want = Math.atan2(dx, dz);
      const cur = L.manager.rotation.y;
      let diff = ((want - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
      L.manager.rotation.y = cur + diff * Math.min(1, dt * 1.6);
    }
    twitchEntity(L.manager, t, 0.35);
    chand.rotation.y = Math.sin(t * 0.4) * 0.05;
    chand.position.x = Math.sin(t * 0.6) * 0.05;
    if (L.elevator.open > 0) {
      L.elevator.doorL.position.x = -0.58 - L.elevator.open * 0.62;
      L.elevator.doorR.position.x = 0.58 + L.elevator.open * 0.62;
    }
  });

  return L;
}

/* --------------------------------------------------------------- corridor */

const NUM_SETS = [
  [[101, 103, 105, 107, 109, 111, 113], [102, 106, 108, 110, 112, 114, 116]],
  [[201, 203, 205, 207, 209, 211, 213], [202, 206, 208, 210, 212, 214, 216]],
  [[301, 303, 305, 307, 309, 311, 313], [302, 306, 308, 310, 312, 314, 316]],
  [[103, 105, 107, 109, 111, 113, 115], [102, 106, 108, 110, 112, 114, 116]],
];

export function buildCorridor(M, rig) {
  const L = new Level('corridor');
  L.fog = { color: 0x04050a, density: 0.048 };
  L.spawn = { x: 0, z: -2, yaw: 0 };
  L.surface = 'carpet';

  const WID = 3.6, LEN = 54, H = 3.1;
  const zEnd = -LEN;

  // floor / ceiling
  L.plane(WID, LEN, M.carpet, 0, 0.01, -LEN / 2);
  L.plane(WID, LEN, M.ceiling, 0, H, -LEN / 2, Math.PI / 2);

  // walls
  for (const s of [-1, 1]) {
    const w = L.box(0.3, H, LEN, M.wallpaper, s * (WID / 2 + 0.15), 0, -LEN / 2, { solid: false });
    L.collider(s * (WID / 2 + 0.15) - 0.15, s * (WID / 2 + 0.15) + 0.15, -LEN, 0);
    // wainscot + dado rail
    L.box(0.12, 1.05, LEN, M.woodDark, s * (WID / 2 - 0.05), 0, -LEN / 2);
    L.box(0.16, 0.08, LEN, M.wood, s * (WID / 2 - 0.05), 1.05, -LEN / 2);
  }
  // end walls
  L.box(WID + 0.6, H, 0.3, M.wallpaper, 0, 0, 0.15, { solid: false });
  L.collider(-WID, WID, -0.05, 0.35);
  L.box(WID + 0.6, H, 0.3, M.wallpaper, 0, 0, zEnd - 0.15, { solid: false });
  L.collider(-WID, WID, zEnd - 0.35, zEnd + 0.05);

  // a window at the far end (rain outside)
  const winMat = new THREE.MeshBasicMaterial({ map: T.rainGlass(1.4, 1.4), transparent: true, opacity: 0.5, color: 0x9fb6d0 });
  const endWin = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.6), winMat);
  endWin.position.set(0, 1.7, zEnd + 0.02);
  L.group.add(endWin);
  const endGlow = new THREE.PointLight(0x9fc0ff, 8, 12, 2);
  endGlow.position.set(0, 1.8, zEnd + 1.2);
  L.group.add(endGlow);
  rig.add(endGlow, 8, { flicker: 0.4, speed: 6 });

  // doors + number plates
  L.doors = [];
  const doorGeo = new THREE.BoxGeometry(0.08, 2.1, 0.95);
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < 7; i++) {
      const z = -5 - i * 6.4;
      const s = side === 0 ? -1 : 1;
      const g = new THREE.Group();
      const body = new THREE.Mesh(doorGeo, M.doorBody);
      body.position.set(s * (WID / 2 - 0.05), 1.05, 0);
      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(0.34, 0.16),
        new THREE.MeshBasicMaterial({ map: T.doorTex(101), toneMapped: false })
      );
      plate.position.set(s * (WID / 2 - 0.105), 1.72, 0);
      plate.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      // brass plate plane faces into the corridor
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.24, 1.09), M.woodDark);
      frame.position.set(s * (WID / 2 - 0.02), 1.12, 0);
      g.add(body, frame, plate);
      g.position.set(0, 0, z);
      L.group.add(g);
      L.doors.push({ g, plate, side, z, body, frame });
    }
  }
  L.setLoop = (loop) => {
    const set = NUM_SETS[Math.min(loop, NUM_SETS.length - 1)];
    L.doors.forEach((d, i) => {
      const idx = Math.floor(i / 2);
      const arr = set[d.side];
      const num = loop >= 3 ? 0 : arr[idx % arr.length];
      d.plate.material.map = T.doorTex(num || (loop >= 3 ? 0 : num));
      d.plate.material.needsUpdate = true;
    });
  };
  L.setLoop(0);

  // ceiling panels + sconces
  L.lights = [];
  for (let i = 0; i < 9; i++) {
    const z = -4 - i * 6;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.3), M.emit(0xffe6c0, 3.2));
    panel.rotation.x = Math.PI / 2;
    panel.position.set(0, H - 0.02, z);
    L.group.add(panel);
    const pl = new THREE.PointLight(0xffd9a8, 11, 9, 2);
    pl.position.set(0, H - 0.25, z);
    L.group.add(pl);
    rig.add(pl, 11, { flicker: 0.25, speed: 5 });
    L.lights.push({ panel, light: pl, z });
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = -8 - i * 12.8;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.2), M.emit(0xffc98a, 2.4));
      box.position.set(s * (WID / 2 - 0.1), 2.05, z);
      L.group.add(box);
      const pl = new THREE.PointLight(0xffb875, 5, 6, 2);
      pl.position.set(s * (WID / 2 - 0.35), 2.0, z);
      L.group.add(pl);
      rig.add(pl, 5, { flicker: 0.35, speed: 7 });
      L.lights.push({ panel: box, light: pl, z });
    }
  }

  // the thing at the end of the hall
  const ent = makeEntity(1.25);
  ent.position.set(0, 0, zEnd + 3.5);
  ent.visible = false;
  L.group.add(ent);
  L.entity = ent;

  // door 104 — hidden until the chase
  const d104 = new THREE.Group();
  const b104 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.1, 0.95), M.doorBody);
  b104.position.set(WID / 2 - 0.05, 1.05, 0);
  const p104 = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), new THREE.MeshBasicMaterial({ map: T.doorTex(104), toneMapped: false }));
  p104.position.set(WID / 2 - 0.106, 1.72, 0);
  p104.rotation.y = -Math.PI / 2;
  const d104hit = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 2.2, 1.1),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  d104hit.position.set(WID / 2 - 0.1, 1.05, 0);
  d104.add(b104, p104, d104hit);
  d104.position.set(0, 0, -3.2);
  d104.visible = false;
  L.group.add(d104);
  L.door104 = d104;
  const spill = new THREE.PointLight(0xffd0a0, 0, 5, 2);
  spill.position.set(WID / 2 - 0.6, 1.2, -3.2);
  L.group.add(spill);
  L.spill = spill;
  L.interact(d104, 'Open room 104', () => L.onDoor104 && L.onDoor104(), 2.6);

  const dust = makeDust(500, 6, 3, 0.028);
  dust.position.set(0, 0, -LEN / 2);
  L.group.add(dust);

  L.onUpdate((dt, t, camPos) => {
    animateDust(dust, t);
    if (L.entity.visible) {
      twitchEntity(L.entity, t, 1.6);
      if (camPos) {
        L.entity.rotation.y = Math.atan2(camPos.x - L.entity.position.x, camPos.z - L.entity.position.z);
      }
    }
    // the end window pulses with lightning
    winMat.opacity = 0.4 + Math.abs(Math.sin(t * 0.7)) * 0.25;
  });

  return L;
}

/* --------------------------------------------------------------- room 104 */

export function buildRoom(M, rig) {
  const L = new Level('room');
  L.fog = { color: 0x05060a, density: 0.045 };
  L.spawn = { x: 0, z: 3.4, yaw: 0 };
  L.surface = 'wood';

  const W = 7, D = 9, H = 3.2;
  const cz = 0;

  L.plane(W, D, M.wood, 0, 0.01, cz);
  L.plane(W, D, M.ceiling, 0, H, cz, Math.PI / 2);
  L.plane(3.4, 5.0, M.carpet, 0, 0.02, -0.5);

  L.box(W, H, 0.3, M.wallpaperB, 0, 0, -D / 2, { solid: false });
  L.collider(-W / 2, W / 2, -D / 2 - 0.3, -D / 2 + 0.15);
  L.box(W, H, 0.3, M.wallpaperB, 0, 0, D / 2, { solid: false });
  L.collider(-W / 2, W / 2, D / 2 - 0.15, D / 2 + 0.3);
  L.box(0.3, H, D, M.wallpaperB, -W / 2, 0, cz, { solid: false });
  L.collider(-W / 2 - 0.3, -W / 2 + 0.15, -D / 2, D / 2);
  L.box(0.3, H, D, M.wallpaperB, W / 2, 0, cz, { solid: false });
  L.collider(W / 2 - 0.15, W / 2 + 0.3, -D / 2, D / 2);

  // bed
  L.box(2.3, 0.35, 3.4, M.woodDark, -1.9, 0, -2.2, { solid: true });
  L.box(2.2, 0.32, 3.2, M.sheet, -1.9, 0.35, -2.2, { solid: false });
  L.box(0.75, 0.16, 0.5, new THREE.MeshStandardMaterial({ color: 0x9a958a, roughness: 0.95 }), -1.9, 0.67, -3.5);
  L.box(2.3, 1.1, 0.18, M.woodDark, -1.9, 0, -3.95, { solid: true });

  // nightstand + lamp
  L.box(0.8, 0.6, 0.8, M.woodDark, 0.35, 0, -3.4, { solid: true });
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.5, 10), M.brass);
  lampBase.position.set(0.35, 0.85, -3.4);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.34, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xffd9a8, emissive: 0xffb060, emissiveIntensity: 1.4, roughness: 1, side: THREE.DoubleSide }));
  shade.position.set(0.35, 1.24, -3.4);
  L.group.add(lampBase, shade);
  const lamp = new THREE.PointLight(0xffb072, 46, 14, 2);
  lamp.position.set(0.35, 1.2, -3.4);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.002;
  L.group.add(lamp);
  rig.add(lamp, 46, { flicker: 0.3, speed: 3.4 });
  // dim ceiling bulb
  L.box(0.5, 0.06, 0.5, M.emit(0xffd8b0, 1.4), 0, H - 0.08, 0.6);
  const ceil = new THREE.PointLight(0xffd0a0, 9, 8, 2);
  ceil.position.set(0, H - 0.3, 0.6);
  L.group.add(ceil);
  rig.add(ceil, 9, { flicker: 0.45, speed: 8 });
  L.lamp = lamp;

  // TV on the right wall
  const tvBody = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 1.5), M.black);
  tvBody.position.set(W / 2 - 0.1, 1.7, -1.2);
  L.group.add(tvBody);
  const tv = T.tvStatic();
  const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8), new THREE.MeshBasicMaterial({ map: tv.texture, toneMapped: false, color: 0x223 }));
  tvScreen.position.set(W / 2 - 0.16, 1.7, -1.2);
  tvScreen.rotation.y = -Math.PI / 2;
  L.group.add(tvScreen);
  L.tv = { ...tv, screen: tvScreen, on: false };

  // mirror (real reflection) on the back wall
  const mir = new Reflector(new THREE.PlaneGeometry(1.3, 1.7), {
    clipBias: 0.003, textureWidth: Q.reflRoom, textureHeight: Q.reflRoom, color: 0x8a8a94,
  });
  mir.position.set(1.9, 1.6, -D / 2 + 0.16);
  L.group.add(mir);
  L.mirror = mir;
  L.box(1.5, 1.9, 0.1, M.brass, 1.9, 0.66, -D / 2 + 0.08);

  // window (left wall) with moonlight
  const winG = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4), new THREE.MeshBasicMaterial({ map: T.rainGlass(1, 1), transparent: true, opacity: 0.6, color: 0x8ea6c8 }));
  winG.position.set(-W / 2 + 0.16, 1.8, -1.4);
  winG.rotation.y = Math.PI / 2;
  L.group.add(winG);
  const moon = new THREE.SpotLight(0x9fc0ff, 22, 14, 0.9, 0.7, 1.5);
  moon.position.set(-W / 2 - 0.4, 3.0, -1.4);
  moon.target.position.set(0.5, 0, -1.0);
  L.group.add(moon, moon.target);
  rig.add(moon, 22, { flicker: 0.12, speed: 2 });

  // wardrobe + chair
  L.box(1.4, 2.1, 0.7, M.woodDark, 2.6, 0, 3.2, { solid: true });
  L.box(0.6, 0.45, 0.6, M.wood, -2.9, 0, 1.6, { solid: true });
  L.box(0.6, 0.9, 0.1, M.wood, -2.9, 0.45, 1.9);

  // the door you came through
  L.box(1.0, 2.15, 0.12, M.doorBody, 0, 0, D / 2 - 0.12);

  // the figure that will stand behind you
  const ent = makeEntity(1.3);
  ent.position.set(0, 0, 2.4);
  ent.visible = false;
  L.group.add(ent);
  L.entity = ent;

  const dust = makeDust(260, 7, 3, 0.025);
  L.group.add(dust);

  L.onUpdate((dt, t) => {
    animateDust(dust, t);
    if (L.tv.on) L.tv.update(dt);
    if (L.entity.visible) twitchEntity(L.entity, t, 1.2);
  });

  return L;
}
