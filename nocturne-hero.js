// The long exposure behind the home page.
//   1,153 trails measured from Trung's photograph grow from points to their recorded length. The
//   shutter then stays open, and each trail runs on along a drift field fitted to those same trails,
//   slowing to a stop. Stars found in the observatory photograph twinkle.
import { json, fit, loop, reduced, clamp } from './shared.js';

const hero = document.querySelector('.hero');
const $ = s => hero.querySelector(s);
const PHOTO = 1432;
const POS = { x: 0.5, y: 0.9 };            // object-position of the star-trail layers in style.css
const EXPOSURE = 7.5;                       // seconds for the trails to reach their photographed length
const LONGEST = 3.2, RUN_ON = 26;           // final trail length in photographed lengths, seconds to get there
const SLOWING = RUN_ON / (EXPOSURE * (LONGEST - 1));   // makes the run-on start at the speed the exposure ends at

const trailCanvas = $('.trails'), twinkleCanvas = $('.twinkle');
const tctx = trailCanvas.getContext('2d'), wctx = twinkleCanvas.getContext('2d');
let clock = 0, drawnTau = -1;

/* A soft round glow, tinted once per colour bucket */
const sprites = new Map();
function glow(r, g, b) {
  const q = v => Math.round(v / 32) * 32, key = `${q(r)},${q(g)},${q(b)}`;
  if (!sprites.has(key)) {
    const c = document.createElement('canvas'); c.width = c.height = 48;
    const x = c.getContext('2d'), gr = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.14, `rgba(${key},.85)`);
    gr.addColorStop(0.4, `rgba(${key},.16)`); gr.addColorStop(1, `rgba(${key},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, 48, 48);
    sprites.set(key, c);
  }
  return sprites.get(key);
}

/* ---------- Star trails ---------- */
const basis = (x, y) => { x = x / PHOTO - 0.5; y = y / PHOTO - 0.5; return [1, x, y, x * x, x * y, y * y]; };

function leastSquares(rows, value) {
  const n = 6, M = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  for (const r of rows) for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) M[i][j] += r.b[i] * r.b[j];
    M[i][n] += r.b[i] * r[value];
  }
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]];
    for (let k = 0; k < n; k++) if (k !== i) {
      const f = M[k][i] / M[i][i];
      for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

let stars = [];
function prepareStars(segs) {
  const list = segs.map(([x1, y1, x2, y2, rgb, peak, core]) =>
    y1 > y2 ? { x0: x1, y0: y1, x1: x2, y1: y2, rgb, peak, core } : { x0: x2, y0: y2, x1, y1, rgb, peak, core });
  // The drift per exposure, fitted to the long, bright trails that the photo's edge does not cut off
  const rows = list.filter(s => s.peak > 45 && Math.hypot(s.x1 - s.x0, s.y1 - s.y0) > 90
    && Math.min(s.x0, s.y1) > 12 && Math.max(s.x1, s.y0) < PHOTO - 12)
    .map(s => ({ b: basis((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2), dx: s.x1 - s.x0, dy: s.y1 - s.y0 }));
  const cx = leastSquares(rows, 'dx'), cy = leastSquares(rows, 'dy');
  const drift = (x, y) => { const b = basis(x, y); let u = 0, v = 0; for (let i = 0; i < 6; i++) { u += cx[i] * b[i]; v += cy[i] * b[i]; } return [u, v]; };
  const inside = (x, y) => x > -30 && y > -30 && x < PHOTO + 30 && y < PHOTO + 30;
  const H = 0.25;
  stars = list.map(s => {
    const [u, v] = drift(s.x0, s.y0);
    const span = clamp(Math.hypot(s.x1 - s.x0, s.y1 - s.y0) / Math.hypot(u, v), 0.03, 1.3);
    const ahead = [];
    for (let x = s.x1, y = s.y1, n = 0; n < 60 && inside(x, y); n++) { const [a, b] = drift(x, y); x += a * H; y += b * H; ahead.push([span + (n + 1) * H, x, y]); }
    const path = [[0, s.x0, s.y0], [span, s.x1, s.y1], ...ahead];
    return { path, span, x0: s.x0, y0: s.y0, to: path[path.length - 1][0], color: `rgb(${s.rgb.map(v => Math.min(255, Math.round(v * 1.3)))})`, peak: s.peak,
      width: Math.max(0.9, Math.min(s.core * 0.7, 3.5)) };
  }).sort((a, b) => a.peak - b.peak);
}

const at = [0, 0];
function pointOn(path, t) {
  let lo = 0, hi = path.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path[m][0] <= t) lo = m; else hi = m; }
  const p = path[lo], q = path[hi], f = clamp((t - p[0]) / (q[0] - p[0] || 1));
  at[0] = p[1] + (q[1] - p[1]) * f; at[1] = p[2] + (q[2] - p[2]) * f;
  return at;
}

function cover(canvas, w, h, px, py) {
  const s = Math.max(canvas.width / w, canvas.height / h);
  return { s, x: (canvas.width - w * s) * px, y: (canvas.height - h * s) * py };
}

function drawTrails(tau) {                    // tau: exposure time, 1 at the photographed length
  if (!fit(trailCanvas, 2) && tau === drawnTau) return;
  drawnTau = tau;
  const c = tctx, m = cover(trailCanvas, PHOTO, PHOTO, POS.x, POS.y);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, trailCanvas.width, trailCanvas.height);
  c.setTransform(m.s, 0, 0, m.s, m.x, m.y);
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.globalCompositeOperation = 'lighter';     // light adds up on the sensor where trails cross
  const top = -m.y / m.s - 40, bottom = (trailCanvas.height - m.y) / m.s + 40;
  for (const st of stars) {
    const end = Math.min(st.span * tau, st.to);
    const [hx, hy] = pointOn(st.path, end);
    if (Math.max(hy, st.y0) < top || Math.min(hy, st.y0) > bottom) continue;
    c.beginPath(); c.moveTo(st.x0, st.y0);
    for (const p of st.path) if (p[0] > 0 && p[0] < end) c.lineTo(p[1], p[2]);
    c.lineTo(hx, hy);
    c.strokeStyle = st.color;
    if (st.peak > 60) { c.globalAlpha = 0.13; c.lineWidth = st.width * 3.4; c.stroke(); }   // halo of the bright stars
    c.globalAlpha = 1; c.lineWidth = st.width; c.stroke();
  }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}

/* ---------- Stars in the observatory photograph ---------- */
let sparks = [];
function findSparks(img) {
  const w = 500, h = 750, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, lum = new Float32Array(w * h), found = [];
  for (let i = 0; i < w * h; i++) lum[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
  for (let j = 5; j < h * 0.8; j++) for (let i = 5; i < w - 5; i++) {
    const v = lum[j * w + i];
    if (v < 110) continue;
    let peak = true;
    for (let b = -2; b <= 2 && peak; b++) for (let a = -2; a <= 2; a++) if ((a || b) && lum[(j + b) * w + i + a] >= v) { peak = false; break; }
    if (!peak) continue;
    const ring = (lum[j * w + i - 5] + lum[j * w + i + 5] + lum[(j - 5) * w + i] + lum[(j + 5) * w + i]) / 4;
    const k = (j * w + i) * 4;
    if (v - ring > 40) found.push({ x: i / w, y: j / h, power: v - ring, sprite: glow(d[k], d[k + 1], Math.max(d[k + 2], 96)), seed: found.length * 2.399 });
  }
  sparks = found.sort((a, b) => b.power - a.power).slice(0, 240);
}

function drawTwinkle(seconds) {
  fit(twinkleCanvas, 1.75);
  const c = wctx, m = cover(twinkleCanvas, 1000, 1500, 0, 1), k = twinkleCanvas.width / twinkleCanvas.clientWidth;
  c.clearRect(0, 0, twinkleCanvas.width, twinkleCanvas.height);
  c.globalCompositeOperation = 'lighter';
  for (const s of sparks) {
    const beat = 0.5 + 0.5 * Math.sin(seconds * (0.9 + s.seed % 2.3) + s.seed) * Math.sin(seconds * 0.37 + s.seed * 1.7);
    const size = (1.6 + s.power * 0.03) * k;
    c.globalAlpha = beat * 0.55;
    c.drawImage(s.sprite, m.x + s.x * 1000 * m.s - size, m.y + s.y * 1500 * m.s - size, size * 2, size * 2);
  }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}

/* ---------- Wiring ---------- */
// Steady to the photographed length, then slowing to a stop at the longest
function exposure(t) {
  if (t < EXPOSURE) return Math.max(t / EXPOSURE, 0.004);
  return 1 + (LONGEST - 1) * (1 - Math.pow(1 - clamp((t - EXPOSURE) / RUN_ON), SLOWING));
}

async function start() {
  const plate = $('.plate'), photo = $('.observatory img');
  const [trails] = await Promise.all([json('sky/trails.json'), plate.decode().catch(() => {}), photo.decode().catch(() => {})]);
  prepareStars(trails.segs);
  try { findSparks(photo); } catch { /* reading pixels can be blocked on file:// */ }
  // With reduced motion, at load or switched on later: the finished exposure, drawn once and again on a resize
  const still = () => { drawnTau = -1; drawTrails(LONGEST); drawTwinkle(0); };
  let held = false;
  if (reduced.matches) { held = true; still(); }
  new ResizeObserver(() => { if (held) still(); }).observe(hero);
  loop(hero, dt => {
    if (reduced.matches) { if (!held) { held = true; still(); } return; }
    held = false;
    clock += dt;
    drawTrails(exposure(clock));
    drawTwinkle(clock);
  });
}
start();
