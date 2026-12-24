// The two aweSOM comparators. In both, a beam sweeps across a slice of plasma, and behind it the raw
// current gives way to the structures aweSOM found.
//   binary:  two black holes in a GRMHD simulation, as pairs of registered images split by a clip path
//   scanner: pair-plasma turbulence, drawn from the 128 x 128 cells of the published panels
import { image, fit, loop, segmented, reduced, onMotion, clamp } from './shared.js';

const N = 128, SWEEP = 9;                     // cells per side, seconds per pass
const LOW = 0.004, HIGH = 0.996;              // the beam never quite leaves the frame

// Drag anywhere on the stage, or use the keys on the beam. `move` receives the new position, 0 to 1.
function steer(stage, beam, { step, at, move, enabled = () => true }) {
  let dragging = false;
  const grab = e => { const r = stage.getBoundingClientRect(); move(clamp((e.clientX - r.left) / r.width, LOW, HIGH)); };
  stage.addEventListener('pointerdown', e => {
    if (!enabled() || e.button) return;
    dragging = true; stage.setPointerCapture(e.pointerId); stage.classList.add('dragging'); grab(e);
  });
  stage.addEventListener('pointermove', e => { if (dragging) grab(e); });
  const drop = () => { dragging = false; stage.classList.remove('dragging'); };
  stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);
  beam.addEventListener('keydown', e => {
    const by = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step, PageDown: -10 * step, PageUp: 10 * step, Home: -1, End: 1 }[e.key];
    if (!by) return;
    e.preventDefault(); move(clamp(at() + by, LOW, HIGH));
  });
  return () => dragging;
}

function pauser(button, name) {
  let paused = false;
  button.hidden = reduced.matches;            // nothing moves on its own, so there is nothing to pause
  onMotion(reduce => { button.hidden = reduce; });
  button.addEventListener('click', () => {
    paused = !paused;
    button.setAttribute('aria-pressed', String(paused));
    button.setAttribute('aria-label', `${paused ? 'Resume' : 'Pause'} the ${name}`);
  });
  return () => paused || reduced.matches;
}

function binary(root) {
  const PASS = 12, HOLD = 3.5;                // seconds per pass, and of rest after a touch
  const stage = root.querySelector('.split'), beam = stage.querySelector('.beam');
  const paused = pauser(root.querySelector('.pause'), 'sweep');
  let x = 0.5, hold = 1.5, phase = Math.PI / 2, wanted = root.dataset.plane;
  const show = () => {
    stage.style.setProperty('--cut', `${(x * 100).toFixed(3)}%`);
    const pct = String(Math.round(x * 100));
    if (beam.getAttribute('aria-valuenow') === pct) return;
    beam.setAttribute('aria-valuenow', pct);
    beam.setAttribute('aria-valuetext', `${pct}% of the slice shows what aweSOM found`);
  };
  const load = plane => Promise.all([...stage.querySelectorAll(`img[data-in="${plane}"]`)].map(im => { im.loading = 'eager'; return im.decode(); }));
  const dragging = steer(stage, beam, { step: 0.01, at: () => x, move: v => { x = v; hold = HOLD; show(); } });

  const planes = root.querySelector('.planes');
  segmented(planes, async plane => {
    wanted = plane;
    await load(plane).catch(() => {});        // both pictures arrive before either is shown
    if (wanted !== plane) return;
    root.dataset.plane = plane;
    root.querySelectorAll('[data-in]').forEach(el => { el.hidden = el.dataset.in !== plane; });
  });
  const fetchAll = () => planes.querySelectorAll('button').forEach(b => load(b.dataset.value).catch(() => {}));
  planes.addEventListener('pointerenter', fetchAll, { once: true });
  planes.addEventListener('focusin', fetchAll, { once: true });

  const wave = p => clamp((1 - Math.cos(p)) / 2, LOW, HIGH);
  const first = [...stage.querySelectorAll(`img[data-in="${root.dataset.plane}"]`)];   // lazy, so they arrive with the reader
  loop(stage, dt => {
    if (!first.every(im => im.complete)) return;
    hold = Math.max(0, hold - dt);
    if (paused() || dragging() || hold) return;
    // a cosine sweep: unhurried at the edges, so each whole picture gets a moment
    phase = Math.abs(x - wave(phase)) > 1e-6 ? Math.acos(1 - 2 * x) : phase;
    phase = (phase + dt * Math.PI / PASS) % (2 * Math.PI);
    x = wave(phase); show();
  });
}

// The merged picture arrives in the cluster colours: orange for double sheets, and blue and violet for single sheets
// carrying current against and along the field. Its key has two entries, so both kinds of single sheet take the key's blue.
const MERGED = [[0xff, 0x7f, 0x0e, [0xff, 0x9a, 0x42]], [0x1f, 0x77, 0xb4, [0x8b, 0xb9, 0xe8]], [0x94, 0x67, 0xbd, [0x8b, 0xb9, 0xe8]]];

function cells(img, recolor) {                // recover one pixel per simulation cell
  const src = document.createElement('canvas'); src.width = img.naturalWidth; src.height = img.naturalHeight;
  const s = src.getContext('2d', { willReadFrequently: true }); s.drawImage(img, 0, 0);
  const from = s.getImageData(0, 0, src.width, src.height);
  const out = document.createElement('canvas'); out.width = out.height = N;
  const o = out.getContext('2d'), to = o.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = Math.floor((i + 0.5) * src.width / N), y = Math.floor((j + 0.5) * src.height / N), p = (y * src.width + x) * 4;
    for (let k = 0; k < 4; k++) to.data[(j * N + i) * 4 + k] = from.data[p + k];
  }
  if (recolor) for (let p = 0; p < to.data.length; p += 4) {
    if (!to.data[p + 3]) continue;
    const hit = recolor.find(([r, g, b]) => Math.abs(to.data[p] - r) + Math.abs(to.data[p + 1] - g) + Math.abs(to.data[p + 2] - b) < 48);
    if (hit) [to.data[p], to.data[p + 1], to.data[p + 2]] = hit[3];
  }
  o.putImageData(to, 0, 0);
  const white = document.createElement('canvas'); white.width = white.height = N;   // same shapes, for the flare
  const w = white.getContext('2d'); w.drawImage(out, 0, 0);
  w.globalCompositeOperation = 'source-in'; w.fillStyle = '#fff'; w.fillRect(0, 0, N, N);
  return { canvas: out, white };
}

async function scanner(root) {
  const stage = root.querySelector('.scan-stage'), canvas = stage.querySelector('canvas'), ctx = canvas.getContext('2d');
  const beam = stage.querySelector('.beam'), pause = root.querySelector('.pause');
  let raw, seven, merged;
  try {
    [raw, seven, merged] = (await Promise.all(['jpar-slice', 'clusters-slice', 'clusters-merged'].map(n => image(`figures/panels/plasma-${n}.webp`)))).map((img, i) => cells(img, i === 2 ? MERGED : null));
  } catch { return; }                          // the plain <img> underneath stays visible
  let x = reduced.matches ? 0.62 : 0.06, dir = 1, hold = 0, view = root.dataset.view || 'merged', dirty = true;
  const paused = pauser(pause, 'scan');

  function draw() {
    if (!canvas.clientWidth) return;
    dirty = false;
    fit(canvas);
    const S = canvas.width, layer = view === 'merged' ? merged : seven, bx = x * S;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(raw.canvas, 0, 0, S, S);
    if (view !== 'raw') {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, bx, S); ctx.clip();
      ctx.fillStyle = 'rgba(13,25,34,.86)'; ctx.fillRect(0, 0, S, S);
      ctx.drawImage(layer.canvas, 0, 0, S, S);
      // cells flare as the beam crosses them, then settle to their cluster colour
      const at = Math.floor(x * N), cell = S / N;
      for (let k = 0; k < 18; k++) {
        const col = at - k; if (col < 0) break;
        const a = Math.round(col * cell), b = Math.round((col + 1) * cell);
        ctx.globalAlpha = 0.8 * Math.pow(1 - k / 18, 1.7);
        ctx.drawImage(layer.white, col, 0, 1, N, a, 0, b - a, S);
      }
      ctx.restore();
    }
    beam.style.left = `${x * 100}%`;
    beam.setAttribute('aria-valuenow', Math.round(x * 100));
    beam.setAttribute('aria-valuetext', `${Math.round(x * 100)}% of the slice shows what aweSOM found`);
  }

  const dragging = steer(stage, beam, { step: 1 / N, at: () => x, move: v => { x = v; hold = 3.5; dirty = true; }, enabled: () => view !== 'raw' });
  // Raw current shows the bare slice: no beam, and nothing to pause
  segmented(root.querySelector('.views'), v => {
    view = v; dirty = true;
    root.dataset.view = v; pause.disabled = v === 'raw';
    root.querySelectorAll('[data-legend]').forEach(l => { l.hidden = l.dataset.legend !== v; });
  });
  new ResizeObserver(draw).observe(stage);
  draw();                                    // paint before the plain image is hidden
  stage.classList.add('live');
  loop(root, dt => {
    hold = Math.max(0, hold - dt);
    if (view !== 'raw' && !paused() && !dragging() && !hold) {
      x += dir * dt / SWEEP;
      if (x > 0.985) dir = -1; else if (x < 0.02) dir = 1;
      dirty = true;
    }
    if (dirty) draw();
  });
}
document.querySelectorAll('.binary').forEach(binary);
document.querySelectorAll('.scanner').forEach(scanner);
