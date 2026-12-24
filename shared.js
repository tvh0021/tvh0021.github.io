// Helpers used by every module on the site.
export const ASSETS = new URL('./assets/', import.meta.url).href;
export const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// The reader can switch reduced motion with the page open. Chrome reports it at its next drawn frame, so
// anything that draws every frame also calls motionCheck there. onMotion(fn) hears each switch: fn(reduce).
const heard = new Set();
let motion = reduced.matches;
export const motionCheck = () => { if (reduced.matches !== motion) { motion = reduced.matches; heard.forEach(fn => fn(motion)); } };
export const onMotion = fn => { heard.add(fn); };
reduced.addEventListener('change', motionCheck);

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

const cache = new Map();
export function json(path) {
  if (!cache.has(path)) cache.set(path, fetch(ASSETS + path).then(r => {
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json();
  }));
  return cache.get(path);
}

export async function image(path) {
  try { return await fetchImage(path); }
  catch { await new Promise(r => setTimeout(r, 600)); return fetchImage(path); }   // one retry on a dropped connection
}
function fetchImage(path) {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => fail(new Error(`Could not load ${path}`));
    im.src = ASSETS + path;
  });
}

// Match a canvas's pixels to its CSS size. Returns true when the size changed.
export function fit(canvas, cap = 2) {
  const dpr = Math.min(devicePixelRatio || 1, cap);
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width === w && canvas.height === h) return false;
  canvas.width = w; canvas.height = h;
  return true;
}

// Run a frame callback only while the element is on screen and the tab is visible.
export function loop(el, frame) {
  let on = false, raf = 0, last = 0;
  const tick = now => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    motionCheck();
    frame(dt, now / 1000);
    raf = requestAnimationFrame(tick);
  };
  const sync = () => {
    cancelAnimationFrame(raf);
    if (on && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); }
  };
  new IntersectionObserver(([e]) => { on = e.isIntersecting; sync(); }).observe(el);
  document.addEventListener('visibilitychange', sync);
}

// A segmented control is a group of buttons carrying data-value and aria-pressed.
export function segmented(group, onChange) {
  const buttons = [...group.querySelectorAll('button[data-value]')];
  const set = (value, notify = true) => {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
    if (notify) onChange(value);
  };
  buttons.forEach(b => b.addEventListener('click', () => set(b.dataset.value)));
  return set;
}
