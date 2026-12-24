// The three research previews on the home page. Each plays one pass when it comes on screen, then rests on a
// still frame. It has no controls, because the whole card is a link: pointing at the card, or reaching it with
// the keyboard, plays it again. With reduced motion all three hold one clear frame.
import { json, loop, reduced, onMotion, clamp } from './shared.js';
import { createZoom, width, LAST } from './m87-zoom.js';
import { starfield } from './starfield.js';

const near = (el, run) => {                        // start loading a little before the card arrives
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); run(); } }, { rootMargin: '500px' });
  io.observe(el);
};
const arrive = (pane, play) => {                   // the card is in view, pointed at, or focused
  const go = () => { if (!reduced.matches) play(); };
  new IntersectionObserver(([e]) => { if (e.intersectionRatio >= 0.35) go(); }, { threshold: 0.35 }).observe(pane);
  const card = pane.closest('a');
  card.addEventListener('pointerenter', go);
  card.addEventListener('focus', go);
};
const moving = build => {                          // built once motion is allowed: at once, or when reduced motion is switched off
  let built = false;
  const go = reduce => { if (!reduce && !built) { built = true; build(); } };
  go(reduced.matches); onMotion(go);
};
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/* Black-hole accretion: rest at each of the six scales on the way in, then one long pull back out */
function scales(pane) {
  const tag = pane.querySelector('.tag'), REST = 1.5, FALL = 1.7, PULL = 5.5, LEG = REST + FALL, IN = LEG * LAST;
  const CYCLE = IN + 2.4 + PULL;
  const zoom = createZoom(pane.querySelector('canvas'), { own: 900, matched: 600, place: (W, H) => ({ cx: W / 2, cy: H / 2, unit: W * 1.02 }) });
  const depth = t => {
    if (t < IN) { const i = Math.floor(t / LEG); return i + ease(clamp((t - i * LEG - REST) / FALL)); }
    return LAST * (1 - ease(clamp((t - IN - 2.4) / PULL)));
  };
  const name = pc => pc >= 1000 ? `${+(pc / 1000).toPrecision(2)} kpc` : pc >= 1 ? `${+pc.toPrecision(2)} pc` : `${+(pc * 1000).toPrecision(2)} mpc`;
  let t = IN, shown = null, ready = false, left = 0;   // opens on the inner disk, the same picture as the plain image
  near(pane, async () => {
    for (let i = LAST; i >= 0; i--) await zoom.load(i);
    zoom.draw(LAST); pane.classList.add('live'); ready = true;
  });
  new ResizeObserver(() => { if (ready) zoom.draw(depth(t)); }).observe(pane);
  arrive(pane, () => { if (left <= 0) left = CYCLE; });
  loop(pane, dt => {
    if (!ready || left <= 0) return;
    left = reduced.matches ? 0 : left - dt;        // reduced motion switched on with the page open ends the pass
    t = left > 0 ? (t + dt) % CYCLE : IN;          // one pass ends on the picture it began with
    const s = depth(t);
    if (s === shown) return;
    zoom.draw(s); shown = s;
    tag.textContent = `${name(width(s))} across`;
  });
}

/* aweSOM: a slow wipe from the current around two black holes to the sheets found in it, and back */
function sheets(pane) {
  const REST = 2, WIPE = 5, LEG = REST + WIPE;
  const HALF = REST + WIPE / 2;
  let t = HALF, ready = false, left = 0;           // opens half and half, the same picture as the still
  near(pane, async () => {
    await Promise.all([...pane.querySelectorAll('img')].map(im => im.decode()));
    ready = true;
  });
  arrive(pane, () => { if (left <= 0) left = 2 * LEG; });
  loop(pane, dt => {
    if (!ready || left <= 0) return;
    left = reduced.matches ? 0 : left - dt;
    t = left > 0 ? (t + dt) % (2 * LEG) : HALF;
    const e = ease(clamp((t % LEG - REST) / WIPE)), cut = t < LEG ? e : 1 - e;
    pane.style.setProperty('--cut', `${(cut * 108 - 4).toFixed(2)}%`);   // the edge slows and rests out of frame
  });
}

/* Stellar turbulence: the measured stars, turning slowly for a third of a minute */
function stars(pane) {
  near(pane, async () => {
    const map = starfield(pane.querySelector('canvas'), await json('data/fourclouds-stars.json'), { pitch: 0.62, scale: 1.2 });
    let timer = 0;
    map.spin(false);
    onMotion(reduce => { if (reduce) { clearTimeout(timer); timer = 0; } });   // the map has stopped itself; the next arrival may start it
    arrive(pane, () => {
      if (timer) return;
      map.spin(true);
      timer = setTimeout(() => { timer = 0; map.spin(false); }, 20000);
    });
  });
}

moving(() => scales(document.querySelector('.pane.scales')));   // with reduced motion the plain image of the inner disk stays,
moving(() => sheets(document.querySelector('.pane.sheets')));   // and the still stays split down the middle
stars(document.querySelector('.pane.stars'));
