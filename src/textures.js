// Procedural texture library — every surface in the hotel is generated at runtime,
// so the whole game ships as a single HTML file with zero external assets.
import * as THREE from 'three';

export function rng(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function cvs(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function grain(x, w, h, amount = 12) {
  const img = x.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  x.putImageData(img, 0, 0);
}

function stains(x, w, h, n = 8, color = '0,0,0', a = 0.35) {
  for (let i = 0; i < n; i++) {
    const cx = Math.random() * w, cy = Math.random() * h, r = 40 + Math.random() * w * 0.3;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(${color},${a})`);
    g.addColorStop(1, `rgba(${color},0)`);
    x.fillStyle = g;
    x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
}

/* ---------------------------------------------------------------- surfaces */

export function marbleFloor(rx = 5, ry = 5) {
  const S = 1024;
  const [c, x] = cvs(S, S);
  const r = rng(11);
  x.fillStyle = '#07070a';
  x.fillRect(0, 0, S, S);
  const N = 4, T = S / N;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const g = 22 + r() * 16;
      x.fillStyle = `rgb(${g | 0},${(g * 1.03) | 0},${(g * 1.18) | 0})`;
      x.fillRect(i * T + 3, j * T + 3, T - 6, T - 6);
      for (let v = 0; v < 10; v++) {
        x.beginPath();
        let px = i * T + r() * T, py = j * T + r() * T;
        x.moveTo(px, py);
        for (let k = 0; k < 7; k++) {
          px += (r() - 0.5) * T * 0.45;
          py += (r() - 0.5) * T * 0.45;
          x.lineTo(px, py);
        }
        const l = 120 + r() * 90;
        x.strokeStyle = `rgba(${l | 0},${l | 0},${(l * 1.1) | 0},${0.03 + r() * 0.12})`;
        x.lineWidth = 0.5 + r() * 2;
        x.stroke();
      }
    }
  }
  stains(x, S, S, 6, '0,0,0', 0.5);
  grain(x, S, S, 10);
  return tex(c, rx, ry);
}

export function woodPlanks(rx = 4, ry = 4, dark = false) {
  const S = 1024;
  const [c, x] = cvs(S, S);
  const r = rng(dark ? 3 : 5);
  const base = dark ? [30, 19, 13] : [58, 36, 22];
  x.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
  x.fillRect(0, 0, S, S);
  const rows = 8, hh = S / rows;
  for (let row = 0; row < rows; row++) {
    let px = -r() * 300;
    while (px < S) {
      const w = 180 + r() * 260;
      const k = 0.7 + r() * 0.6;
      x.fillStyle = `rgb(${(base[0] * k) | 0},${(base[1] * k) | 0},${(base[2] * k) | 0})`;
      x.fillRect(px + 1, row * hh + 1, w - 2, hh - 2);
      // grain lines
      for (let g = 0; g < 26; g++) {
        x.beginPath();
        const gy = row * hh + r() * hh;
        x.moveTo(px, gy);
        for (let s2 = 0; s2 < 5; s2++) {
          x.lineTo(px + (w * (s2 + 1)) / 5, gy + (r() - 0.5) * 6);
        }
        x.strokeStyle = `rgba(0,0,0,${0.05 + r() * 0.12})`;
        x.lineWidth = 0.5 + r();
        x.stroke();
      }
      px += w;
    }
    x.fillStyle = 'rgba(0,0,0,0.55)';
    x.fillRect(0, row * hh, S, 2);
  }
  grain(x, S, S, 14);
  return tex(c, rx, ry);
}

export function wallpaper(rx = 3, ry = 2) {
  const S = 512;
  const [c, x] = cvs(S, S);
  const r = rng(19);
  x.fillStyle = '#2a1a18';
  x.fillRect(0, 0, S, S);
  // vertical stripe
  for (let i = 0; i < S; i += 64) {
    x.fillStyle = i % 128 === 0 ? 'rgba(0,0,0,0.16)' : 'rgba(120,70,50,0.10)';
    x.fillRect(i, 0, 32, S);
  }
  // damask-ish motif grid
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const cx = gx * 128 + 64, cy = gy * 128 + 64;
      x.save();
      x.translate(cx, cy);
      x.strokeStyle = 'rgba(150,105,80,0.20)';
      x.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        x.beginPath();
        x.ellipse(0, 0, 22 + k * 9, 34 + k * 9, (k * Math.PI) / 4, 0, Math.PI * 2);
        x.stroke();
      }
      x.beginPath();
      x.moveTo(0, -40); x.lineTo(22, 0); x.lineTo(0, 40); x.lineTo(-22, 0); x.closePath();
      x.stroke();
      x.restore();
    }
  }
  stains(x, S, S, 10, '12,8,4', 0.4);
  // peeling streaks
  for (let i = 0; i < 22; i++) {
    const px = r() * S, py = r() * S, w = 2 + r() * 10, h = 40 + r() * 200;
    const g = x.createLinearGradient(0, py, 0, py + h);
    g.addColorStop(0, 'rgba(10,6,4,0.45)');
    g.addColorStop(1, 'rgba(10,6,4,0)');
    x.fillStyle = g;
    x.fillRect(px, py, w, h);
  }
  grain(x, S, S, 16);
  return tex(c, rx, ry);
}

export function carpet(rx = 6, ry = 6) {
  const S = 512;
  const [c, x] = cvs(S, S);
  const r = rng(23);
  x.fillStyle = '#2c0d10';
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) {
    x.strokeStyle = `rgba(${90 + r() * 60 | 0},${20 + r() * 20 | 0},${20 + r() * 20 | 0},0.30)`;
    x.lineWidth = 1 + r() * 3;
    x.beginPath();
    const y = r() * S;
    x.moveTo(0, y);
    for (let k = 1; k <= 8; k++) x.lineTo((S * k) / 8, y + Math.sin(k + i) * 6);
    x.stroke();
  }
  // diamond motif
  x.strokeStyle = 'rgba(160,120,70,0.16)';
  x.lineWidth = 3;
  for (let gy = 0; gy < 2; gy++) for (let gx = 0; gx < 2; gx++) {
    const cx = gx * 256 + 128, cy = gy * 256 + 128;
    x.beginPath();
    x.moveTo(cx, cy - 70); x.lineTo(cx + 70, cy); x.lineTo(cx, cy + 70); x.lineTo(cx - 70, cy);
    x.closePath(); x.stroke();
    x.beginPath(); x.arc(cx, cy, 26, 0, Math.PI * 2); x.stroke();
  }
  stains(x, S, S, 12, '0,0,0', 0.4);
  grain(x, S, S, 26);
  return tex(c, rx, ry);
}

export function concrete(rx = 4, ry = 4, dark = 1) {
  const S = 512;
  const [c, x] = cvs(S, S);
  const r = rng(31);
  const b = 46 * dark;
  x.fillStyle = `rgb(${b | 0},${(b * 1.02) | 0},${(b * 1.06) | 0})`;
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 300; i++) {
    const px = r() * S, py = r() * S, rr = r() * 60;
    const g = x.createRadialGradient(px, py, 0, px, py, rr);
    const v = r() > 0.5 ? 255 : 0;
    g.addColorStop(0, `rgba(${v},${v},${v},${0.03 + r() * 0.05})`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    x.fillStyle = g;
    x.fillRect(px - rr, py - rr, rr * 2, rr * 2);
  }
  // cracks
  for (let i = 0; i < 5; i++) {
    x.beginPath();
    let px = r() * S, py = r() * S;
    x.moveTo(px, py);
    for (let k = 0; k < 12; k++) {
      px += (r() - 0.5) * 70; py += (r() - 0.5) * 70;
      x.lineTo(px, py);
    }
    x.strokeStyle = 'rgba(0,0,0,0.5)';
    x.lineWidth = 0.6 + r();
    x.stroke();
  }
  stains(x, S, S, 8, '0,0,0', 0.3);
  grain(x, S, S, 20);
  return tex(c, rx, ry);
}

export function ceilingTile(rx = 6, ry = 6) {
  const S = 512;
  const [c, x] = cvs(S, S);
  const r = rng(41);
  x.fillStyle = '#3b3833';
  x.fillRect(0, 0, S, S);
  const T = S / 2;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    x.fillStyle = `rgb(${52 + r() * 10 | 0},${50 + r() * 10 | 0},${45 + r() * 10 | 0})`;
    x.fillRect(i * T + 2, j * T + 2, T - 4, T - 4);
    // pinholes
    for (let k = 0; k < 300; k++) {
      x.fillStyle = `rgba(0,0,0,${0.1 + r() * 0.3})`;
      x.fillRect(i * T + r() * T, j * T + r() * T, 1.5, 1.5);
    }
  }
  stains(x, S, S, 5, '60,40,10', 0.5);
  grain(x, S, S, 12);
  return tex(c, rx, ry);
}

/** Hotel room door: dark wood, two recessed panels, brass number plate. */
export function doorTex(number) {
  const W = 256, H = 512;
  const [c, x] = cvs(W, H);
  const r = rng(number * 7 + 3);
  const base = [42, 26, 18];
  x.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    x.strokeStyle = `rgba(0,0,0,${0.05 + r() * 0.1})`;
    x.lineWidth = 0.6 + r() * 1.4;
    x.beginPath();
    const px = r() * W;
    x.moveTo(px, 0);
    x.bezierCurveTo(px + 6, H * 0.3, px - 6, H * 0.6, px + 3, H);
    x.stroke();
  }
  // panels
  const panel = (px, py, pw, ph) => {
    x.fillStyle = 'rgba(0,0,0,0.35)';
    x.fillRect(px, py, pw, ph);
    x.strokeStyle = 'rgba(120,88,58,0.35)';
    x.lineWidth = 3;
    x.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
    x.strokeStyle = 'rgba(0,0,0,0.6)';
    x.strokeRect(px, py, pw, ph);
  };
  panel(34, 60, W - 68, 150);
  panel(34, 260, W - 68, 190);
  // brass plate
  x.fillStyle = '#8a6a33';
  x.fillRect(W / 2 - 44, 24, 88, 34);
  x.fillStyle = '#0d0a06';
  x.font = 'bold 26px Georgia, serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(String(number), W / 2, 42);
  // handle
  x.fillStyle = '#6f5a2c';
  x.beginPath(); x.arc(W - 26, 300, 9, 0, Math.PI * 2); x.fill();
  grain(x, W, H, 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Glowing sign / plate text. */
export function textTex(text, opts = {}) {
  const {
    w = 512, h = 256, bg = 'transparent', fg = '#ffd9a0', font = 'bold 150px Georgia, serif',
    glow = 40, line = null,
  } = opts;
  const [c, x] = cvs(w, h);
  if (bg !== 'transparent') { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = font;
  x.shadowColor = fg;
  x.shadowBlur = glow;
  x.fillStyle = fg;
  x.fillText(text, w / 2, line ? h * 0.36 : h / 2);
  if (line) {
    x.font = font.replace(/\d+px/, '48px');
    x.fillText(line, w / 2, h * 0.74);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Grayscale noise used as bump/roughness. */
export function noiseBump(rx = 8, ry = 8, amount = 90) {
  const S = 256;
  const [c, x] = cvs(S, S);
  const img = x.createImageData(S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * amount;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

/** Soft round sprite for dust / fog billboards. */
export function softDot(size = 64) {
  const [c, x] = cvs(size, size);
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Night sky gradient used as scene.environment for cheap reflections. */
export function nightEnv() {
  const [c, x] = cvs(512, 256);
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#05070d');
  g.addColorStop(0.45, '#0a1018');
  g.addColorStop(0.62, '#1a1712');
  g.addColorStop(1, '#05060a');
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 256);
  // horizon city glow
  const g2 = x.createRadialGradient(256, 175, 0, 256, 175, 200);
  g2.addColorStop(0, 'rgba(120,90,50,0.45)');
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g2;
  x.fillRect(0, 0, 512, 256);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Animated TV static: returns { canvas, ctx, texture, update() }. */
export function tvStatic() {
  const S = 128;
  const [c, x] = cvs(S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  let frame = 0;
  const img = x.createImageData(S, S);
  return {
    texture: t,
    update(dt) {
      frame += dt;
      if (frame < 0.04) return;
      frame = 0;
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      t.needsUpdate = true;
    },
  };
}

/** Rain streaks on glass. */
export function rainGlass(rx = 2, ry = 2) {
  const S = 512;
  const [c, x] = cvs(S, S);
  x.fillStyle = 'rgba(0,0,0,0)';
  x.clearRect(0, 0, S, S);
  const r = rng(77);
  for (let i = 0; i < 500; i++) {
    const px = r() * S, py = r() * S, len = 6 + r() * 40;
    const g = x.createLinearGradient(px, py, px, py + len);
    g.addColorStop(0, 'rgba(190,205,220,0.00)');
    g.addColorStop(0.5, `rgba(190,205,220,${0.15 + r() * 0.35})`);
    g.addColorStop(1, 'rgba(190,205,220,0.00)');
    x.strokeStyle = g;
    x.lineWidth = 0.8 + r() * 1.6;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + (r() - 0.5) * 3, py + len);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Lift button panel: 12 floors in two columns, drawn once. */
export function liftPanel() {
  const W = 256, H = 640;
  const [c, x] = cvs(W, H);
  x.fillStyle = '#14161a';
  x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(180,190,205,0.25)';
  x.lineWidth = 3;
  x.strokeRect(8, 8, W - 16, H - 16);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  for (let n = 1; n <= 12; n++) {
    const col = n <= 6 ? 0 : 1;
    const row = (n - 1) % 6;
    const cx = col === 0 ? 76 : 180;
    const cy = 62 + row * 103;
    x.beginPath();
    x.arc(cx, cy, 34, 0, Math.PI * 2);
    x.fillStyle = '#0a0b0e';
    x.fill();
    x.strokeStyle = 'rgba(255,180,90,0.55)';
    x.lineWidth = 2.5;
    x.stroke();
    x.fillStyle = '#ffc079';
    x.font = 'bold 34px monospace';
    x.fillText(String(n), cx, cy + 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
