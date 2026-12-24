// Research page wiring: the two charts, the star map, and the merger film.
import { json, segmented, reduced, onMotion } from './shared.js';
import { inflow, structure } from './charts.js';
import { starfield } from './starfield.js';

const physics = json('data/physics-params.json');
physics.then(p => inflow(document.querySelector('svg.rate'), document.querySelector('.rate-readout'), p.m87));

/* ---------- Young stars: the map and the chart follow the same choice of region ---------- */
async function clouds(root) {
  const pause = root.querySelector('.pause'), [p, stars] = await Promise.all([physics, json('data/fourclouds-stars.json')]);
  const curve = structure(root.querySelector('.vsf'), p.vsf);
  const pick = segmented(root.querySelector('.regions'), name => { curve(name); map.pick(name); });
  const spun = on => { pause.setAttribute('aria-pressed', String(!on)); pause.setAttribute('aria-label', on ? 'Stop the rotation' : 'Resume the rotation'); };
  const map = starfield(root.querySelector('.space canvas'), stars, { interactive: true, onPick: name => pick(name), onSpin: spun });
  pause.addEventListener('click', map.toggle);
  pause.hidden = reduced.matches;              // nothing turns on its own, so there is nothing to pause
  if (reduced.matches) spun(false);
  onMotion(reduce => { pause.hidden = reduce; });
  pick('Orion');
}
clouds(document.querySelector('#turbulence'));

/* ---------- Neutron-star merger film ---------- */
function film(root) {
  const video = root.querySelector('video'), button = root.querySelector('button');
  video.controls = false;                      // the markup has the browser's controls for readers without scripts
  const label = () => { button.textContent = video.ended ? 'Replay' : video.paused ? 'Play' : 'Pause'; };
  button.addEventListener('click', () => { video.dataset.touched = '1'; if (video.paused || video.ended) video.play(); else video.pause(); });
  ['play', 'pause', 'ended'].forEach(e => video.addEventListener(e, label));
  // the film is not fetched with the page: it starts loading a little before the reader reaches it
  new IntersectionObserver(([e], near) => { if (e.isIntersecting) { near.disconnect(); video.preload = 'auto'; } }, { rootMargin: '800px 0px' }).observe(root);
  new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) { if (!video.ended) video.pause(); return; }
    if (!reduced.matches && !video.dataset.touched && !video.ended) video.play().catch(() => {});
  }, { threshold: 0.5 }).observe(root);
  onMotion(reduce => { if (reduce && !video.dataset.touched) video.pause(); });   // only the play it started itself
}
document.querySelectorAll('.film').forEach(film);
