// Two log-log charts drawn from assets/data/physics-params.json:
// the M87 inflow profile and the velocity structure functions of four star-forming regions.
import { clamp } from './shared.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}, text) => {
  const n = document.createElementNS(NS, name);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text != null) n.textContent = text;
  return n;
};
const log = Math.log10;
const ticks = n => n >= 1 ? String(n) : String(+n.toPrecision(1));
const two = v => String(+v.toPrecision(2));
const nearest = (pts, r) => pts.reduce((a, b) => Math.abs(log(b[0] / r)) < Math.abs(log(a[0] / r)) ? b : a);
const redrawOnResize = (svg, fn) => { let w = 0; new ResizeObserver(() => { if (svg.clientWidth !== w) { w = svg.clientWidth; fn(); } }).observe(svg); };

function frame(svg, { x: [x0, x1], y: [y0, y1], xt, yt, xl, yl, h }) {
  const W = svg.clientWidth || 480, m = { l: 46, r: 14, t: 30, b: 48 };
  svg.replaceChildren(); svg.setAttribute('viewBox', `0 0 ${W} ${h}`); svg.style.height = `${h}px`;
  const X = v => m.l + (log(v) - log(x0)) / (log(x1) - log(x0)) * (W - m.l - m.r), Y = v => h - m.b - (log(v) - log(y0)) / (log(y1) - log(y0)) * (h - m.t - m.b);
  for (const v of yt) svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'grid' }), el('text', { x: m.l - 9, y: Y(v) + 4, 'text-anchor': 'end' }, ticks(v)));
  for (const v of xt) svg.append(el('text', { x: X(v), y: h - m.b + 21, 'text-anchor': 'middle' }, v >= 1000 ? `${v / 1000}k` : ticks(v)));
  svg.append(el('text', { x: (m.l + W - m.r) / 2, y: h - 6, 'text-anchor': 'middle' }, xl), el('text', { x: 4, y: 13 }, yl));
  return { X, Y, W, m, h, inv: px => 10 ** (log(x0) + (clamp(px, m.l, W - m.r) - m.l) / (W - m.l - m.r) * (log(x1) - log(x0))),
    line: (pts, cls) => svg.append(el('path', { d: pts.map((q, i) => `${i ? 'L' : 'M'}${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(''), class: cls })) };
}

/* ---------- Accretion rate against distance ---------- */
export function inflow(svg, out, m87) {
  const d = m87.mdotRadial_930Myr, idle = out.textContent, h = 420, R0 = 0.012, R1 = 20000, STEPS = 60;
  const far = pc => pc >= 1000 ? `${two(pc / 1000)} kpc` : `${two(pc)} pc`;
  const stepOf = r => Math.round((log(r) - log(R0)) / (log(R1) - log(R0)) * STEPS);
  let f, cursor, at = null;                        // the distance being read, in pc
  svg.setAttribute('aria-valuemin', 0); svg.setAttribute('aria-valuemax', STEPS);
  function read(r) {                               // read the three curves at one distance
    at = clamp(r, R0, R1);
    const px = f.X(at), cool = at > 1400 || at < 0.02 ? null : nearest(d.coolInflow, at)[1];
    cursor.setAttribute('x1', px); cursor.setAttribute('x2', px); cursor.setAttribute('visibility', 'visible');
    out.textContent = `At ${far(at)}: net ${two(nearest(d.netInflow, at)[1])}; inflowing hot ${two(nearest(d.hotInflow, at)[1])}${cool ? `, cool ${two(cool)}` : ''} solar masses per year.`;
    svg.setAttribute('aria-valuenow', stepOf(at)); svg.setAttribute('aria-valuetext', out.textContent);
  }
  function clear() {
    at = null; cursor?.setAttribute('visibility', 'hidden'); out.textContent = idle;
    svg.setAttribute('aria-valuenow', STEPS); svg.setAttribute('aria-valuetext', 'No distance chosen');
  }
  redrawOnResize(svg, () => {
    f = frame(svg, { x: [R0, R1], y: [0.005, 60], xt: [0.1, 1, 10, 100, 1000, 10000], yt: [0.01, 0.1, 1, 10], xl: 'Distance from the black hole (pc)', yl: 'Inflow rate (solar masses per year)', h });
    const { X, Y, W, m } = f, keep = pts => pts.filter(p => p[0] <= R1 && p[1] >= 0.005), k = m87.accretionScaling[0];
    // a label goes to the right of its line, or to the left where the right would run off the plot
    const mark = (pc, label, y) => {
      const fits = X(pc) + 6 + label.length * 6.8 <= W - m.r;
      svg.append(el('line', { x1: X(pc), x2: X(pc), y1: m.t, y2: h - m.b, class: 'mark' }), el('text', { x: X(pc) + (fits ? 6 : -6), y, 'text-anchor': fits ? 'start' : 'end' }, label));
    };
    mark(m87.coolGasGone_pc, 'Cool gas heated away', m.t + 12);
    mark(m87.bondiRadius_pc, 'Bondi radius', h - m.b - 10);
    f.line([[0.02, k.norm_Msun_yr_at_1pc * 0.02 ** k.k], [10000, k.norm_Msun_yr_at_1pc * 10000 ** k.k]], 'ref');
    f.line(keep(d.coolInflow), 'cool'); f.line(keep(d.hotInflow), 'hot'); f.line(keep(d.netInflow), 'net');
    svg.append(el('circle', { cx: X(m87.bondiRadius_pc), cy: Y(m87.bondiRate_Msun_yr), r: 5, class: 'bondi' }));
    cursor = el('line', { y1: m.t, y2: h - m.b, class: 'cursor', visibility: 'hidden' }); svg.append(cursor);
    if (at == null) clear(); else read(at);
  });
  probeChart(svg, e => { if (f) read(f.inv(e.clientX - svg.getBoundingClientRect().left)); }, clear);
  svg.addEventListener('keydown', e => {
    if (!f) return;
    const n = at == null ? STEPS : stepOf(at), to = { ArrowLeft: n - 1, ArrowRight: n + 1, Home: 0, End: STEPS }[e.key];
    if (to == null) return;
    e.preventDefault(); read(10 ** (log(R0) + clamp(to, 0, STEPS) / STEPS * (log(R1) - log(R0))));
  });
}

// Reading a chart by pointer. A mouse reads while it is over the chart. A finger has no hover, so a tap or a
// slide reads the chart and the reading stays after the finger lifts, until focus moves somewhere else.
function probeChart(svg, at, clear) {
  svg.addEventListener('pointerdown', at); svg.addEventListener('pointermove', at);
  svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') clear(); });
  svg.addEventListener('blur', clear);
}

/* ---------- Velocity structure functions ---------- */
const NOTE = {
  Orion: 'The bump near 70 pc marks energy added by a supernova about 6 million years ago.',
  Ophiuchus: 'The bump near 25 pc marks energy added by a supernova about 2 to 2.5 million years ago.',
  Perseus: 'The stars’ motions show no sign of a local supernova.',
  Taurus: 'The stars’ motions show no sign of a local supernova.',
};
export function structure(root, vsf) {
  const svg = root.querySelector('svg'), title = root.querySelector('h3'), probe = root.querySelector('.probe'), read = root.querySelector('.read');
  const idle = probe.textContent;
  let name = 'Orion', at = -1, f;
  function draw() {
    const d = vsf.regions[name], bump = vsf.energyInjection[name], small = svg.clientWidth < 420;
    f = frame(svg, { x: [0.9, 220], y: [0.7, 30], xt: [1, 3, 10, 30, 100], yt: [1, 3, 10, 30], xl: 'Separation between two stars (pc)', yl: 'Mean velocity difference (km/s)', h: small ? 340 : 380 });
    const { X, Y, W, m, h } = f;
    // the reference slopes share an arbitrary anchor at the lower right
    const ref = (k, label, x, anchor, dy) => {
      const p = l => 0.82 * Math.pow(l / 8, k);
      f.line([[8, p(8)], [200, p(200)]], 'ref');
      svg.append(el('text', { x: X(x), y: Y(p(x)) + dy, 'text-anchor': anchor, class: 'ref-label' }, label));
    };
    ref(1 / 2, 'Burgers, 1/2', 200, 'end', -11); ref(1 / 3, 'Kolmogorov, 1/3', 24, 'start', 21);
    if (bump) {
      const p = nearest(d.stars, bump.bump_pc), x = X(bump.bump_pc), y = Y(p[1]);
      svg.append(el('circle', { cx: X(p[0]), cy: y, r: 9, class: 'bump' }), el('line', { x1: x, x2: x, y1: m.t + 22, y2: y - 9, class: 'mark' }),
        el('text', { x: Math.min(x, W - m.r - 78), y: m.t + 14, 'text-anchor': 'middle', class: 'bump-label' }, `Supernova bump, ${bump.bump_pc} pc`));
    }
    d.halpha.forEach(([a, b]) => svg.append(el('rect', { x: X(a) - 3, y: Y(b) - 3, width: 6, height: 6, class: 'gas' })));
    d.stars.forEach(([a, b, lo, hi]) => {
      if (hi) svg.append(el('line', { x1: X(a), x2: X(a), y1: Y(Math.max(lo, 0.7)), y2: Y(Math.min(hi, 30)), class: 'err' }));
      svg.append(el('circle', { cx: X(a), cy: Y(b), r: 3.3, class: 'star' }));
    });
    svg.append(el('line', { y1: m.t, y2: h - m.b, class: 'cursor', visibility: 'hidden' }));
    const s = d.starsFit, q = d.halphaFit, slope = (n, g) => `<strong>${g.slope.toFixed(2)} ± ${g.err.toFixed(2)}</strong> for ${n} (${g.range_pc.join(' to ')} pc)`;
    title.textContent = name;
    svg.setAttribute('aria-valuemin', 1); svg.setAttribute('aria-valuemax', d.stars.length);
    read.innerHTML = `Slope: ${slope(`${d.starsUsed.toLocaleString('en-US')} stars`, s)}, ${slope('Hα gas', q)}. ${NOTE[name]}`;
    svg.setAttribute('aria-label', `Velocity structure function of ${name}. Slope ${s.slope} for stars and ${q.slope} for H-alpha gas. Use the arrow keys to read values.`);
    if (at >= 0) point(at);
  }
  function point(i) {                              // read the chart at one measured separation
    const d = vsf.regions[name]; at = clamp(i, 0, d.stars.length - 1);
    const [r, dv, lo, hi] = d.stars[at], gas = nearest(d.halpha, r), cursor = svg.querySelector('.cursor');
    cursor.setAttribute('x1', f.X(r)); cursor.setAttribute('x2', f.X(r)); cursor.setAttribute('visibility', 'visible');
    svg.setAttribute('aria-valuenow', at + 1);
    probe.textContent = `At ${two(r)} pc: stars ${dv.toFixed(1)}${hi ? ` (${lo.toFixed(1)} to ${hi.toFixed(1)})` : ''} km/s${Math.abs(log(gas[0] / r)) < 0.05 ? `, Hα gas ${gas[1].toFixed(1)} km/s` : ''}`;
    svg.setAttribute('aria-valuetext', probe.textContent);
  }
  const clear = () => {
    at = -1; svg.querySelector('.cursor')?.setAttribute('visibility', 'hidden'); probe.textContent = idle;
    svg.setAttribute('aria-valuenow', 1); svg.setAttribute('aria-valuetext', 'No separation chosen');
  };
  probeChart(svg, e => {
    if (!f) return;
    const r = f.inv(e.clientX - svg.getBoundingClientRect().left), pts = vsf.regions[name].stars;
    point(pts.indexOf(nearest(pts, r)));
  }, clear);
  svg.addEventListener('keydown', e => {
    const last = vsf.regions[name].stars.length - 1, to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last }[e.key];
    if (to == null) return;
    e.preventDefault(); point(at < 0 && e.key !== 'End' ? 0 : to);
  });
  redrawOnResize(svg, draw);
  return n => { name = n; clear(); draw(); };
}
