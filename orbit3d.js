// One turntable camera for the 3D viewers, so they turn, pause and zoom alike. It looks at the origin.
//
//   const cam = orbit(canvas, { fov: 30, onChange, onSpin });
//     onChange()            the view moved: draw a frame, and keep calling cam.tick while it returns true
//     onSpin(on)            the reader paused or resumed the rotation (drive the pause button from this)
//   cam.pose({ direction, up, distance, axis })
//     direction             unit vector from the origin toward the eye
//     up                    screen-up, any roll
//     axis                  world axis the view turns about, for auto-rotation and sideways drags (default +z)
//   cam.pose({ azimuthDeg, elevationDeg, distance })     the same, z up, azimuth from +x toward +y
//   cam.tick(dt)            advance by dt seconds; true while it is still turning
//   cam.view                Float32Array(16), world to eye, column-major
//   cam.projection(aspect, near, far)                    Float32Array(16)
//   cam.distance, cam.eye   current distance and eye position
//   cam.spin(on), cam.toggle(), cam.spinning, cam.reset(), cam.destroy()
//
// Drag turns (sideways about the axis, up and down about the screen's horizontal). Arrow keys do the same,
// + and - zoom, 0 or Home restores the pose. Pinch zooms, and so does the wheel with Ctrl or Cmd held, which
// is also what a trackpad pinch sends; a bare wheel is left alone so the page keeps scrolling. The canvas
// needs touch-action: pan-y, so a vertical swipe scrolls the page and a sideways one turns the view.
// Auto-rotation rests for a moment after any touch, and never starts under prefers-reduced-motion.
import { reduced, onMotion, clamp } from './shared.js';

export const SPIN = 0.07, DRAG = 0.006, REST = 3.5;       // rad/s, rad/px, seconds of rest after a touch
const ZOOM = [0.5, 1.6], EDGE = 0.1;                      // limits on distance (times the posed one) and on the angle to the axis

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
// Rodrigues: v turned by angle t about the unit axis k
const turn = (v, k, t) => {
  const c = Math.cos(t), s = Math.sin(t), kv = dot(k, v), x = cross(k, v);
  return [0, 1, 2].map(i => v[i] * c + x[i] * s + k[i] * kv * (1 - c));
};

export function orbit(canvas, { fov = 30, onChange = () => {}, onSpin } = {}) {
  let d = [0, -1, 0], u = [0, 0, 1], axis = [0, 0, 1], dist = 10, home = null;
  let spinning = !reduced.matches, rest = 0;
  const view = new Float32Array(16), proj = new Float32Array(16), held = new Map();
  const f = 1 / Math.tan(fov * Math.PI / 360);

  function settle() {                          // keep the frame orthonormal, then write the matrix
    d = unit(d); const r = unit(cross(u, d)); u = cross(d, r);
    view.set([r[0], u[0], d[0], 0, r[1], u[1], d[1], 0, r[2], u[2], d[2], 0, 0, 0, -dist, 1]);
  }
  function yaw(t) { d = turn(d, axis, t); u = turn(u, axis, t); settle(); }
  function pitch(t) {                          // toward screen-up, stopping short of looking along the axis
    const r = cross(u, d), to = turn(d, r, -t), a = Math.acos(clamp(dot(to, axis), -1, 1));
    if (a < EDGE || a > Math.PI - EDGE) return;
    d = to; u = turn(u, r, -t); settle();
  }
  const side = () => (dot(u, axis) < 0 ? -1 : 1);          // which way round "drag right" is
  const zoom = k => { dist = clamp(dist * k, home.distance * ZOOM[0], home.distance * ZOOM[1]); settle(); };
  const touched = () => { rest = REST; onChange(); };

  function pose(p) {
    if (p.direction) { d = p.direction.slice(); u = (p.up || [0, 0, 1]).slice(); }
    else {
      const a = p.azimuthDeg * Math.PI / 180, e = p.elevationDeg * Math.PI / 180;
      d = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
      u = [-Math.sin(e) * Math.cos(a), -Math.sin(e) * Math.sin(a), Math.cos(e)];
    }
    axis = unit(p.axis || [0, 0, 1]); dist = p.distance;
    settle(); home = { d, u, distance: dist }; onChange();
  }
  const reset = () => { if (home) { d = home.d; u = home.u; dist = home.distance; settle(); touched(); } };
  const spin = on => { spinning = on && !reduced.matches; rest = 0; onSpin?.(spinning); onChange(); };
  onMotion(reduce => { if (reduce && spinning) spin(false); });   // switched on with the page open: as if the reader had stopped it

  const span = () => { const [a, b] = [...held.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const on = {
    pointerdown(e) {
      if (e.button) return;
      held.set(e.pointerId, [e.clientX, e.clientY]);
      canvas.setPointerCapture(e.pointerId); canvas.classList.add('held');
    },
    pointermove(e) {
      const from = held.get(e.pointerId);
      if (!from) return;
      const was = held.size === 2 ? span() : 0;
      held.set(e.pointerId, [e.clientX, e.clientY]);
      if (held.size === 2) { if (was > 8) zoom(was / span()); }
      else { yaw(-(e.clientX - from[0]) * DRAG * side()); pitch((e.clientY - from[1]) * DRAG); }
      touched();
    },
    pointerup(e) { held.delete(e.pointerId); if (!held.size) canvas.classList.remove('held'); },
    wheel(e) {
      if (!e.ctrlKey && !e.metaKey) return;    // an ordinary scroll belongs to the page
      e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -60, 60) * 0.01)); touched();
    },
    keydown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;       // Cmd and Ctrl with +, - or 0 zoom the page, not the model
      const k = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
      if (k) { yaw(k[0] * side()); pitch(k[1]); }
      else if (e.key === '+' || e.key === '=') zoom(1 / 1.12);
      else if (e.key === '-' || e.key === '_') zoom(1.12);
      else if (e.key === '0' || e.key === 'Home') return e.preventDefault(), reset();
      else return;
      e.preventDefault(); touched();
    },
  };
  on.pointercancel = on.lostpointercapture = on.pointerup;
  for (const [name, fn] of Object.entries(on)) canvas.addEventListener(name, fn, { passive: name !== 'wheel' && name !== 'keydown' });

  return {
    view, pose, reset, spin,
    toggle: () => spin(!spinning),
    tick(dt) {
      if (!spinning) return false;
      if (held.size) return true;
      if (rest > 0) { rest -= dt; return true; }
      yaw(dt * SPIN); return true;
    },
    projection(aspect, near, far) {
      proj.set([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
      return proj;
    },
    get distance() { return dist; },
    get eye() { return d.map(v => v * dist); },
    get spinning() { return spinning; },
    destroy() { for (const [name, fn] of Object.entries(on)) canvas.removeEventListener(name, fn); },
  };
}
