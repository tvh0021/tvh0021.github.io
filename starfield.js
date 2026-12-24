// 3,419 young stars in four regions around the Sun, in 3D. Positions are measured; the view turns, the stars do not.
// The home page shows it as a slowly turning preview. The Research page adds dragging and the choice of region.
import { reduced, onMotion, motionCheck, clamp } from './shared.js';

const HOME = [-130, -20, -75];                 // parsecs from the Sun, Galactic axes

// soft round star, drawn once per color
const sprite = rgb => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, `rgba(${rgb},1)`); r.addColorStop(0.22, `rgba(${rgb},.85)`); r.addColorStop(0.5, `rgba(${rgb},.18)`); r.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = r; g.fillRect(0, 0, 32, 32); return c;
};

export function starfield(canvas, data, { interactive = false, pitch = 0.42, scale = 1.0, onPick, onSpin } = {}) {
  const ctx = canvas.getContext('2d');
  const PALE = sprite('176,200,218'), LIT = sprite('88,196,232'), SUN = sprite('238,243,246');
  const regions = Object.entries(data.regions).map(([name, r]) => ({ name, p: Float32Array.from(r.xyz, v => v / 10), mid: r.medianXYZ_pc, lit: 0 }));
  let yaw = -0.7, picked = null, target = HOME.slice(), span = 1, spinning = !reduced.matches, dragging = false;
  let W = 0, H = 0, dpr = 1, raf = 0, last = 0, visible = false, hits = [], f = 1;

  function project(x, y, z) {
    const a = x - target[0], b = y - target[1], c = z - target[2];
    const cs = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const rx = a * cs - b * sn, ry = a * sn + b * cs;
    const k = f / (900 + ry * cp - c * sp);
    return [W / 2 + rx * k, H * 0.5 - (ry * sp + c * cp) * k, k];
  }

  function draw() {
    if (!W) return;
    f = Math.min(W, H * 1.15) * scale * span;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // distance rings around the Sun, in the plane of the Galaxy
    ctx.lineWidth = 1; ctx.font = '500 12.5px "Plus Jakarta Sans", sans-serif'; ctx.textAlign = 'left';
    for (const r of [100, 200, 400]) {
      ctx.strokeStyle = 'rgba(144,168,186,.26)'; ctx.beginPath();
      for (let i = 0; i <= 96; i++) { const t = i / 48 * Math.PI, q = project(r * Math.cos(t), r * Math.sin(t), 0); ctx.lineTo(q[0], q[1]); }
      ctx.stroke();
      if (!interactive || r === 100) continue;
      const q = project(-r * Math.sin(yaw), -r * Math.cos(yaw), 0);
      ctx.fillStyle = 'rgba(144,168,186,.9)'; if (q[0] < W - 52) ctx.fillText(`${r} pc`, q[0] + 5, q[1] - 5);
    }
    ctx.globalCompositeOperation = 'lighter';
    hits = [];
    for (const g of regions) {
      const dim = picked ? 0.42 + 0.58 * g.lit : 0.85, dot = g.lit > 0.5 ? LIT : PALE;
      for (let i = 0; i < g.p.length; i += 3) {
        const q = project(g.p[i], g.p[i + 1], g.p[i + 2]);
        if (q[0] < -9 || q[0] > W + 9 || q[1] < -9 || q[1] > H + 9) continue;
        const size = clamp(q[2] * 7.2, 3.4, 11);
        ctx.globalAlpha = dim * clamp(q[2] * 1.15, 0.35, 1);
        ctx.drawImage(dot, q[0] - size / 2, q[1] - size / 2, size, size);
        if (i % 9 === 0) hits.push(q[0], q[1], g);
      }
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(9,18,25,.85)';
    const sun = project(0, 0, 0);
    ctx.drawImage(SUN, sun[0] - 11, sun[1] - 11, 22, 22);
    ctx.fillStyle = '#eef3f6'; ctx.strokeText('Sun', sun[0] + 11, sun[1] + 5); ctx.fillText('Sun', sun[0] + 11, sun[1] + 5);
    // region names, nudged apart when they would collide
    const used = [[sun[0] + 11, sun[1] + 5, 30]];
    ctx.font = `${W < 480 ? 20 : 23}px "Instrument Serif", serif`;
    for (const g of regions) {
      const q = project(g.mid[0], g.mid[1], g.mid[2] + (g.name === 'Orion' ? 66 : 36)), wide = ctx.measureText(g.name).width;
      const x = clamp(q[0] - wide / 2, 10, W - wide - 10);
      let y = clamp(q[1] - 6, 24, H - 16);
      for (let n = 0; n < 6 && used.some(u => Math.abs(u[1] - y) < 23 && x < u[0] + u[2] + 8 && u[0] < x + wide + 8); n++) y -= 23;
      used.push([x, y, wide]);
      ctx.strokeText(g.name, x, y);
      ctx.fillStyle = !picked || g.name === picked ? '#eef3f6' : '#90a8ba';
      ctx.fillText(g.name, x, y);
      hits.push(x + wide / 2, y - 5, g);
    }
  }

  function tick(now) {
    raf = 0;
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    motionCheck();
    const turning = spinning && !reduced.matches;
    if (turning && !dragging) yaw += dt * 0.07;
    let moving = false;
    const goal = picked ? regions.find(g => g.name === picked).mid : null, e = reduced.matches ? 1 : Math.min(1, dt * 4);
    HOME.forEach((h, i) => { const to = goal ? h + (goal[i] - h) * 0.3 : h, d = to - target[i]; target[i] += d * e; if (Math.abs(d) > 0.3) moving = true; });
    const zoom = picked ? 1.1 : 1; if (Math.abs(zoom - span) > 0.002) { span += (zoom - span) * e; moving = true; }
    for (const g of regions) { const to = g.name === picked ? 1 : 0; if (Math.abs(to - g.lit) > 0.01) { g.lit += (to - g.lit) * e; moving = true; } }
    draw();
    if (visible && (turning || moving)) request();
  }
  const request = () => { if (!raf) { if (performance.now() - last > 200) last = performance.now() - 16; raf = requestAnimationFrame(tick); } };
  const spin = on => { spinning = on; onSpin?.(on); request(); };
  onMotion(reduce => { if (reduce && spinning) spin(false); });   // switched on with the page open: as if the reader had stopped it

  if (interactive) {
    let from = null, moved = 0;
    canvas.addEventListener('pointerdown', e => { if (e.button) return; dragging = true; moved = 0; from = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = e.clientX - from[0], dy = e.clientY - from[1]; from = [e.clientX, e.clientY];
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 5 && spinning) spin(false);
      yaw += dx * 0.006; pitch = clamp(pitch + dy * 0.006, -1.5, 1.5); request();
    });
    canvas.addEventListener('pointercancel', () => { dragging = false; });
    canvas.addEventListener('pointerup', e => {
      if (!dragging) return;
      dragging = false;
      if (moved > 5) return;
      const b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      let best = 34 * 34, who = null;
      for (let i = 0; i < hits.length; i += 3) { const d = (hits[i] - x) ** 2 + (hits[i + 1] - y) ** 2; if (d < best) { best = d; who = hits[i + 2]; } }
      if (who) onPick?.(who.name);
    });
    canvas.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
      if (!k) return;
      e.preventDefault(); if (spinning) spin(false);
      yaw += k[0]; pitch = clamp(pitch + k[1], -1.5, 1.5); request();
    });
  }
  new ResizeObserver(() => {
    dpr = Math.min(devicePixelRatio || 1, 2); W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); draw();
  }).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) request(); }).observe(canvas);
  document.fonts?.ready.then(draw);
  return { pick: name => { picked = name; request(); }, toggle: () => spin(!spinning), spin };
}
