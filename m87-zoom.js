// A continuous logarithmic zoom through six concentric density projections of one M87 snapshot.
// Each file shows exactly the central tenth of the one before it, so at depth s frame i is drawn
// at scale 10^(s - i) about the shared center, and takes over as its scale crosses 0.1 to 1.
//   createZoom  draws the picture. The home page preview and the Research page both use it.
//   viewer      adds the ruler, the drag and the pause button on the Research page.
import { ASSETS, reduced, onMotion, motionCheck, clamp, smooth } from './shared.js';

const FILES = ['1-25kpc', '2-2500pc', '3-250pc', '4-25pc', '5-2500mpc', '6-250mpc'];
export const LAST = FILES.length - 1;
const ROUND = [0.35, 0.55];
const WIDEST_PC = 25000, RG_PC = 0.000311;

/* The published frames each stretch the color scale to their own range, so a frame laid over its
   parent would show as a square. These tables, measured from the pixels where neighboring frames
   overlap, translate brightness (r + g + b) between the two scales. `up[i]` puts frame i + 1 into the
   colors of frame i; `down[i]` puts frame i into the colors of frame i + 1. Between two depths the
   view is drawn in both scales and dissolved from one to the other. */
const up = [
  [[55,140],[76,173],[107,229],[131,249],[154,275],[179,304],[202,332],[227,370],[251,408],[270,439],[765,700]],
  [[55,190],[180,225],[400,262],[765,305]],
  [[55,303],[83,360],[131,362],[157,370],[178,381],[207,395],[226,422],[252,489],[277,531],[292,559],[321,598],[342,627],[765,740]],
  [[55,263],[88,270],[132,271],[179,275],[209,281],[234,286],[252,289],[276,302],[299,325],[321,361],[344,391],[367,421],[390,442],[419,483],[443,526],[564,619],[592,638],[612,687],[765,725]],
  [[55,299],[85,319],[108,353],[133,365],[178,386],[228,412],[252,430],[299,468],[347,516],[371,535],[397,561],[421,576],[466,602],[514,625],[539,649],[563,702],[609,719],[637,743],[765,755]]
];
const down = [
  [[55,54],[133,55],[155,63],[173,74],[202,86],[228,102],[253,131],[277,156],[300,175],[324,192],[347,207],[370,220],[394,239],[420,255],[445,269],[765,480]],
  [[55,54],[90,55],[101,79],[133,82],[158,93],[181,107],[228,114],[273,117],[297,142],[323,154],[344,163],[366,176],[765,420]],
  [[55,54],[300,55],[346,70],[373,163],[395,207],[417,225],[465,241],[493,254],[518,267],[560,292],[604,322],[660,338],[765,430]],
  [[55,54],[230,55],[254,70],[279,150],[298,268],[320,294],[347,310],[394,340],[440,386],[492,403],[536,437],[584,526],[618,559],[659,602],[707,624],[727,669],[765,715]],
  [[55,54],[270,55],[298,62],[323,93],[353,144],[375,165],[395,201],[419,237],[466,296],[516,344],[540,377],[567,418],[589,450],[611,491],[634,520],[653,541],[682,549],[708,569],[765,600]]
];
// the simulation's own color ramp, indexed by brightness
const RAMP = [[55,23,17,15],[70,68,0,0],[106,93,7,2],[138,114,16,6],[186,150,26,2],[241,185,55,1],[299,214,85,0],[362,242,116,2],[422,254,149,19],[487,254,181,52],[551,254,212,85],[593,253,233,107],[630,253,243,134],[656,253,250,153],[720,254,253,213],[765,255,255,255]];
const along = (table, x, k = 1) => {
  let i = 1;
  while (i < table.length - 1 && table[i][0] < x) i++;
  const p = table[i - 1], q = table[i], t = clamp((x - p[0]) / (q[0] - p[0]), 0, 1);
  return p[k] + (q[k] - p[k]) * t;
};

// Soften each frame's border so it dissolves into the frame around it. The two widest views
// fade in a circle that starts `round` of the way out.
function feather(c, round) {
  const n = c.width, g = c.getContext('2d');
  g.globalCompositeOperation = 'destination-in';
  if (round) {
    const m = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    for (let k = 0; k <= 10; k++) m.addColorStop(round + (1 - round) * k / 10, `rgba(0,0,0,${1 - smooth(0, 1, k / 10)})`);
    g.fillStyle = m; g.fillRect(0, 0, n, n);
    return c;
  }
  for (const [x, y] of [[n, 0], [0, n]]) {
    const m = g.createLinearGradient(0, 0, x, y);
    for (let k = 0; k <= 8; k++) {
      const a = smooth(0, 1, k / 8), d = 0.2 * k / 8;
      m.addColorStop(d, `rgba(0,0,0,${a})`);
      m.addColorStop(1 - d, `rgba(0,0,0,${a})`);
    }
    g.fillStyle = m; g.fillRect(0, 0, n, n);
  }
  return c;
}
function plain(img, n, read = false) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: read });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, n, n);
  return c;
}
function recolor(img, table, round, n) {
  const c = plain(img, n, true), g = c.getContext('2d');
  const px = g.getImageData(0, 0, n, n), d = px.data, lut = new Uint8Array(766 * 3);
  for (let u = 0; u < 766; u++) { const v = along(table, u); for (let k = 0; k < 3; k++) lut[u * 3 + k] = along(RAMP, v, k + 1); }
  for (let i = 0; i < d.length; i += 4) { const u = (d[i] + d[i + 1] + d[i + 2]) * 3; d[i] = lut[u]; d[i + 1] = lut[u + 1]; d[i + 2] = lut[u + 2]; }
  g.putImageData(px, 0, 0);
  return feather(c, round);
}

const three = x => Number(x.toPrecision(3)) >= 100 ? Math.round(Number(x.toPrecision(3))).toString() : x.toPrecision(3);
export const width = s => WIDEST_PC / Math.pow(10, s);        // parsecs across the view at depth s
export const length = pc => pc >= 1000 ? `${three(pc / 1000)} kpc` : pc >= 1 ? `${three(pc)} pc` : `${three(pc * 1000)} mpc`;
const radii = pc => {
  const r = pc / RG_PC;
  return r >= 1e6 ? `${(r / 1e6).toPrecision(2)} million` : Number(r.toPrecision(2)).toLocaleString('en-US');
};

// place(W, H) returns where the shared center sits and how wide frame i is drawn when s = i.
// own and matched cap the pixels kept per frame, as published and in its neighbors' colors.
export function createZoom(canvas, { place, own = 1400, matched = 1000 }) {
  const ctx = canvas.getContext('2d'), under = document.createElement('canvas').getContext('2d');
  const frames = [];
  let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, unit = 0;

  function layout() {
    if (canvas.clientWidth === W && canvas.clientHeight === H) return;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = under.canvas.width = Math.round(W * dpr);
    canvas.height = under.canvas.height = Math.round(H * dpr);
    ({ cx, cy, unit } = place(W, H));
  }

  // Draw one frame at its true scale, copying only the part that lands on screen.
  function put(g, img, depth, alpha = 1) {
    if (!img || alpha <= 0) return;
    const size = unit * Math.pow(10, depth), k = img.width / size;
    const left = cx - size / 2, top = cy - size / 2;
    const x0 = Math.max(0, left), y0 = Math.max(0, top), x1 = Math.min(W, left + size), y1 = Math.min(H, top + size);
    if (x1 <= x0 || y1 <= y0) return;
    g.globalAlpha = alpha;
    g.drawImage(img, (x0 - left) * k, (y0 - top) * k, (x1 - x0) * k, (y1 - y0) * k, x0, y0, x1 - x0, y1 - y0);
    g.globalAlpha = 1;
  }

  function draw(s) {
    layout();
    if (!W) return;
    const i = Math.min(Math.floor(s), LAST), t = s - i;       // frame i has scale 10^t, from 1 to 10
    const mix = smooth(0.3, 0.95, t), appear = smooth(0, 0.16, t);
    const F = n => frames[n] || {};
    for (const g of [ctx, under]) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; }
    // the scene in frame i's colors
    if (i > 0) put(ctx, F(i - 1).down, t + 1);
    put(ctx, F(i).own, t);
    if (i < LAST) put(ctx, F(i + 1).up, t - 1, appear);
    // the same scene in frame i + 1's colors, dissolved over it
    if (mix > 0 && i < LAST) {
      put(under, F(i).down, t);
      put(under, F(i + 1).own, t - 1);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = mix;
      ctx.drawImage(under.canvas, 0, 0);
      ctx.globalAlpha = 1;
    }
  }

  const load = i => new Promise(done => {
    const img = new Image();
    img.onload = () => {
      frames[i] = {
        own: feather(plain(img, Math.min(own, img.naturalWidth)), ROUND[i]),
        up: i > 0 && recolor(img, up[i - 1], ROUND[i], matched),
        down: i < LAST && recolor(img, down[i], ROUND[i], matched),
      };
      done();
    };
    img.onerror = done;
    img.src = `${ASSETS}figures/zoom/m87-920myr-${FILES[i]}.webp`;
  });
  return { draw, load, frames };
}

/* ---------- The viewer on the Research page ---------- */
const CAPTIONS = [
  'Hot gas fills the galaxy. The bright knot at the center holds everything that follows.',
  'Cool gas falls inward as filaments about a kiloparsec long.',
  'The filaments feed a tilted disk.',
  'Closer in, the disk is warped, and we see it nearly edge-on.',
  'The innermost disk turns to face us.',
  'The dark circle is the simulation’s accretion sink, 16 mpc or about 50&nbsp;<i>r</i><sub>g</sub> in radius, where infalling gas is removed.',
];

function viewer(root) {
  const view = root.querySelector('.fall-view'), canvas = view.querySelector('canvas');
  const slider = root.querySelector('.ruler input'), play = root.querySelector('[data-play]'), marks = [...root.querySelectorAll('.marks button')];
  const outWidth = root.querySelector('[data-width]'), outRg = root.querySelector('[data-rg]'), caption = root.querySelector('[data-caption]');
  const still = reduced.matches;
  const zoom = createZoom(canvas, {
    matched: innerWidth > 900 ? 1000 : 700,
    place: (W, H) => W > 900 ? { cx: W * 0.655, cy: H * 0.5, unit: H * 1.06 } : { cx: W / 2, cy: H / 2, unit: Math.max(W, H) * 1.04 },
  });

  /* Motion: hold on the whole galaxy, fall in through five decades, lingering where each frame is at
     its sharpest, rest on the inner disk, pull back out, and go again. Touching the picture or the
     ruler stops it. The first fall waits for every frame it will pass through. */
  let s = still ? LAST : 0, shown = -1;
  let playing = !still, dir = 1, speed = 0, rest = 1.4, jump = null, last = 0, inView = false, raf = 0, settled = 0;

  function show() {
    zoom.draw(s);
    const pc = width(s);
    outWidth.textContent = length(pc);
    outRg.innerHTML = `${radii(pc)} <i>r</i><sub>g</sub> across`;
    slider.value = s;
    slider.setAttribute('aria-valuetext', `${length(pc)} across`);
    const near = clamp(Math.floor(s + 0.3), 0, LAST);
    if (near !== shown) { caption.innerHTML = CAPTIONS[near]; shown = near; }
    marks.forEach(b => b.setAttribute('aria-pressed', String(Math.abs(s - b.dataset.s) < 0.06)));
  }

  function step(now) {
    raf = 0;
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    motionCheck();
    if (jump) {
      const t = clamp((now - jump.t0) / jump.ms);
      s = jump.from + (jump.to - jump.from) * (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      if (t === 1) jump = null;
    } else if (playing) {
      if (settled < FILES.length) rest = Math.max(rest - (view.classList.contains('live') ? dt : 0), 0.01);
      else if (rest > 0) rest -= dt;
      else {
        const off = Math.abs(s - Math.round(s));
        const want = dir > 0 ? 0.5 * (1 - 0.6 * Math.exp(-Math.pow(off / 0.15, 2))) : 0.8;
        const ends = dir > 0 ? smooth(-0.08, 0.3, LAST - s) : smooth(-0.1, 0.45, s);
        speed += (want - speed) * Math.min(1, dt * 2.2);
        s += dir * dt * Math.max(speed * ends, 0.07);
        if (s >= LAST) { s = LAST; dir = -1; rest = 5; speed = 0; }
        if (s <= 0) { s = 0; dir = 1; rest = 1.6; speed = 0; }
      }
    }
    show();
    run();
  }
  function run() {
    if (!raf && (jump || (playing && inView))) { if (!last) last = performance.now(); raf = requestAnimationFrame(step); }
    if (!playing && !jump) last = 0;
  }
  function setPlaying(on) {
    playing = on;
    play.querySelector('span').textContent = on ? 'Pause' : 'Play';
    play.querySelector('path').setAttribute('d', on ? 'M3 2h4v12H3zM9 2h4v12H9z' : 'M3 1.5v13l11-6.5z');
    last = performance.now(); run();
  }

  play.addEventListener('click', () => { jump = null; if (!playing && s >= LAST - 0.01) { dir = -1; rest = 0; } setPlaying(!playing); });
  slider.addEventListener('input', () => { jump = null; dir = 1; rest = 0; if (playing) setPlaying(false); s = Number(slider.value); show(); });
  // The slider's own step is fine enough to drag smoothly, which makes an arrow key crawl: a key moves a tenth of a stage.
  slider.addEventListener('keydown', e => {
    const go = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1 }[e.key];
    if (!go || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); slider.value = clamp(Number(slider.value) + go, 0, LAST); slider.dispatchEvent(new Event('input'));
  });
  onMotion(reduce => { if (!reduce) return; if (jump) { s = jump.to; jump = null; show(); } if (playing) setPlaying(false); });
  marks.forEach(b => b.addEventListener('click', () => {
    const to = Number(b.dataset.s);
    setPlaying(false); dir = 1; rest = 0;
    if (reduced.matches || Math.abs(to - s) < 0.01) { jump = null; s = to; show(); return; }
    jump = { from: s, to, t0: performance.now(), ms: 700 + 750 * Math.abs(to - s) };
    run();
  }));

  /* The picture is a control too: drag right or up to fall in, left or down to pull back. The axis is
     taken from the first few pixels of movement; on touch, vertical swipes still scroll the page. */
  let grab = null;
  canvas.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary) return;
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, s: 0, axis: null };
  });
  canvas.addEventListener('pointermove', e => {
    if (!grab || e.pointerId !== grab.id) return;
    const dx = e.clientX - grab.x, dy = grab.y - e.clientY;
    if (!grab.axis) {
      if (Math.hypot(dx, dy) < 4) return;
      Object.assign(grab, { axis: Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y', x: e.clientX, y: e.clientY, s });
      jump = null; dir = 1; rest = 0; setPlaying(false);
      canvas.setPointerCapture(e.pointerId); view.classList.add('held');
      return;
    }
    const reach = grab.axis === 'x' ? Math.min(canvas.clientWidth * 0.85, 760) : canvas.clientHeight * 0.85;   // pixels for the full range
    s = clamp(grab.s + (grab.axis === 'x' ? dx : dy) / reach * LAST, 0, LAST);
    show();
  });
  const release = () => { grab = null; view.classList.remove('held'); };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => canvas.addEventListener(n, release));

  // True logarithmic subdivisions: a long tick at each frame width, short ones between.
  let lines = '';
  for (let d = 0; d <= LAST; d++) for (let m = 1; m < (d === LAST ? 2 : 10); m++) {
    const x = (d + (m === 1 ? 0 : 1 - Math.log10(11 - m))) / LAST * 100;
    lines += `<line x1="${x}%" x2="${x}%" y1="${m === 1 ? 2 : 12}" y2="${m === 1 ? 32 : 22}"${m === 1 ? ' class="major"' : ''}/>`;
  }
  root.querySelector('.ruler svg').innerHTML = lines;
  marks.forEach(b => { b.style.left = `${b.dataset.s / LAST * 100}%`; });

  new IntersectionObserver(([e]) => { inView = e.isIntersecting; last = performance.now(); run(); }, { threshold: 0.3 }).observe(view);
  new ResizeObserver(() => zoom.draw(s)).observe(view);
  setPlaying(playing); show();

  // The opening frame loads first; the canvas takes over from the plain image once its neighbor is in too.
  const order = still ? [5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5];
  const ready = i => zoom.load(i).then(() => { settled++; if (zoom.frames[order[0]] && settled > 1) view.classList.add('live'); zoom.draw(s); });
  ready(order[0]).then(() => order.slice(1).forEach(ready));
}
document.querySelectorAll('.fall').forEach(viewer);
