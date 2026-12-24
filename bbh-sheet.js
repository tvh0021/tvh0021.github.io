// The current sheet between the two jets, in three dimensions.
//   One file holds the sheet surface that aweSOM found and the magnetic field lines traced through the same
//   snapshot. A line is cyan where the field points one way along the sheet and red where it points the other,
//   so the reversal across the sheet shows as the two colours meeting on it.
// Nothing is fetched until the reader is nearly there.
import { ASSETS, fit, reduced, onMotion, motionCheck } from './shared.js';
import { orbit } from './orbit3d.js';

const GROUND = [9 / 255, 20 / 255, 28 / 255];             // .cube-stage background
const CYAN = [0.345, 0.725, 0.839], RED = [0.878, 0.38, 0.345], SAND = [0.84, 0.79, 0.7];
const NOTES = {
  unsupported: 'This view needs WebGL 2, so it stays a still picture here.',
  lost: 'The browser dropped this view. Reload the page to bring it back.',
  failed: 'This view could not load, so it stays a still picture.',
};

const SHEET_VS = `#version 300 es
in vec3 aPos; in vec3 aNormal;
uniform mat4 uView, uProj; uniform vec3 uBox;
out vec3 vEye, vNormal, vWorld;
void main() {
  vWorld = (aPos / 65535.0 * 2.0 - 1.0) * uBox;
  vec4 e = uView * vec4(vWorld, 1.0);
  vEye = e.xyz; vNormal = mat3(uView) * aNormal;
  gl_Position = uProj * e;
}`;
const SHEET_FS = `#version 300 es
precision highp float;
in vec3 vEye, vNormal, vWorld;
uniform vec3 uGround, uTint; uniform float uNear, uFar; uniform vec2 uFade;
out vec4 color;
void main() {
  vec3 n = normalize(vNormal), v = normalize(-vEye);
  float facing = abs(dot(n, v));
  float light = 0.34 + 0.66 * pow(facing, 0.8);                       // lit from the eye, never fully dark
  float rim = pow(1.0 - facing, 3.0) * 0.35;
  float depth = clamp((-vEye.z - uNear) / (uFar - uNear), 0.0, 1.0);  // the far side sinks into the ground
  // the sheet thins out toward the orbital plane, where it joins the thick equatorial layer
  float keep = smoothstep(uFade.x, uFade.y, abs(vWorld.z));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (keep <= grain) discard;
  vec3 c = uTint * light + rim;
  color = vec4(mix(c, uGround, depth * 0.62), 1.0);
}`;
const LINE_VS = `#version 300 es
in vec2 aCorner;                      // x: 0 at the start of the segment, 1 at its end; y: -1 or 1 across it
in vec4 aFrom, aTo;                   // xyz as stored, w the signed strength
uniform mat4 uView, uProj; uniform vec3 uBox; uniform vec2 uPixel; uniform float uWidth;
out float vValue, vAcross, vDepth; out vec3 vWorld;
void main() {
  vec3 a = (aFrom.xyz / 65535.0 * 2.0 - 1.0) * uBox, b = (aTo.xyz / 65535.0 * 2.0 - 1.0) * uBox;
  vec4 ea = uView * vec4(a, 1.0), eb = uView * vec4(b, 1.0);
  vec4 ca = uProj * ea, cb = uProj * eb;
  vec2 dir = (cb.xy / cb.w - ca.xy / ca.w) / uPixel;
  float len = length(dir);
  vec2 nrm = len > 1e-4 ? vec2(-dir.y, dir.x) / len : vec2(0.0, 1.0);
  vec4 c = mix(ca, cb, aCorner.x);
  c.xy += nrm * aCorner.y * uWidth * 0.5 * uPixel * c.w;
  gl_Position = c;
  vValue = mix(aFrom.w, aTo.w, aCorner.x); vAcross = aCorner.y;
  vDepth = -mix(ea.z, eb.z, aCorner.x); vWorld = mix(a, b, aCorner.x);
}`;
const LINE_FS = `#version 300 es
precision highp float;
in float vValue, vAcross, vDepth; in vec3 vWorld;
uniform vec3 uGround, uPlus, uMinus; uniform float uNear, uFar, uAlpha; uniform vec2 uFade; uniform float uReach;
out vec4 color;
void main() {
  float strength = clamp((abs(vValue) - 1.0) / 126.0, 0.0, 1.0);
  vec3 c = (vValue > 0.0 ? uPlus : uMinus) * (0.62 + 0.5 * strength);
  float depth = clamp((vDepth - uNear) / (uFar - uNear), 0.0, 1.0);
  c = mix(c, uGround, depth * 0.7);
  float edge = 1.0 - smoothstep(0.45, 1.0, abs(vAcross));
  float keep = smoothstep(uFade.x, uFade.y, abs(vWorld.z)) * (1.0 - smoothstep(uReach * 0.6, uReach, abs(vWorld.x)));
  color = vec4(c, edge * keep * uAlpha);
}`;
const HOLE_VS = `#version 300 es
in vec2 aCorner;
uniform mat4 uView, uProj; uniform vec3 uCentre; uniform float uRadius;
out vec2 vAt;
void main() {
  vec4 e = uView * vec4(uCentre, 1.0);
  e.xy += aCorner * uRadius * 1.6;
  vAt = aCorner * 1.6;
  gl_Position = uProj * e;
}`;
const HOLE_FS = `#version 300 es
precision highp float;
in vec2 vAt; uniform float uPx;       // one pixel, in hole radii
out vec4 color;
void main() {
  float r = length(vAt);
  if (r > 1.6) discard;
  float disc = 1.0 - smoothstep(1.0 - uPx, 1.0 + uPx, r);
  float ring = smoothstep(1.3 - 2.5 * uPx, 1.3 - uPx, r) * (1.0 - smoothstep(1.3 + uPx, 1.3 + 2.5 * uPx, r));
  float a = max(disc, ring * 0.85);
  if (a < 0.02) discard;
  color = vec4(mix(vec3(0.0), vec3(0.93, 0.95, 0.96), ring * (1.0 - disc)), a);
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
  return { p, u, at: name => gl.getAttribLocation(p, name) };
}

// The file is gzipped by hand, because a web host does not compress binary files. Inside, every list of
// numbers is stored as the difference from the one before, low bytes first and then high bytes.
async function load() {
  const r = await fetch(ASSETS + 'data/bbh-sheet/sheet.bin.gz');
  if (!r.ok) throw new Error(`sheet.bin.gz: ${r.status}`);
  let buf = await r.arrayBuffer();
  const magic = new Uint8Array(buf, 0, 2);
  if (magic[0] === 0x1f && magic[1] === 0x8b)             // still gzipped: the server did not unpack it for us
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const bytes = new Uint8Array(buf), n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n)));
  let at = 4 + n;
  const words = count => {                                // one list: low bytes, then high bytes
    const out = new Uint16Array(count);
    for (let i = 0; i < count; i++) out[i] = bytes[at + i] | bytes[at + count + i] << 8;
    at += 2 * count; return out;
  };
  const V = head.sheet.vertices, T = head.sheet.triangles * 3, L = head.lines.count, P = head.lines.points;
  const pos = new Uint16Array(V * 3);
  for (let k = 0; k < 3; k++) { const d = words(V); for (let i = 0, v = 0; i < V; i++) pos[i * 3 + k] = v = v + d[i] & 0xffff; }
  const idx = words(T);                                   // each entry counts back from the next unused vertex
  for (let i = 0, next = 0; i < T; i++) { const back = idx[i]; idx[i] = next - back; if (!back) next++; }
  const counts = new Uint32Array(buf.slice(at, at + 4 * L)); at += 4 * L;
  const starts = new Uint8Array(P); for (let l = 0, p = 0; l < L; p += counts[l++]) starts[p] = 1;
  const pts = new Uint16Array(P * 3);
  for (let k = 0; k < 3; k++) { const d = words(P); for (let i = 0, v = 0; i < P; i++) pts[i * 3 + k] = v = (starts[i] ? d[i] : v + d[i]) & 0xffff; }
  const vals = new Int8Array(buf, at, P);
  return { head, pos, idx, counts, pts, vals };
}

// Smooth normals from the triangles, packed as signed bytes
function normals(pos, idx, box) {
  const n = new Float32Array(pos.length), s = [box[0] / 32767.5, box[1] / 32767.5, box[2] / 32767.5];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = (pos[b] - pos[a]) * s[0], uy = (pos[b + 1] - pos[a + 1]) * s[1], uz = (pos[b + 2] - pos[a + 2]) * s[2];
    const vx = (pos[c] - pos[a]) * s[0], vy = (pos[c + 1] - pos[a + 1]) * s[1], vz = (pos[c + 2] - pos[a + 2]) * s[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  const out = new Int8Array(pos.length);
  for (let k = 0; k < n.length; k += 3) {
    const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1;
    out[k] = n[k] / l * 127; out[k + 1] = n[k + 1] / l * 127; out[k + 2] = n[k + 2] / l * 127;
  }
  return out;
}

// One instance per line segment: where it starts, where it ends, and the field direction at each end
function segments(counts, pts, vals) {
  let total = 0;
  for (const c of counts) total += c - 1;
  const out = new Float32Array(total * 8);
  let o = 0, p = 0;
  for (const c of counts) {
    for (let i = 0; i < c - 1; i++, o += 8) {
      const a = (p + i) * 3, b = a + 3;
      out[o] = pts[a]; out[o + 1] = pts[a + 1]; out[o + 2] = pts[a + 2]; out[o + 3] = vals[p + i];
      out[o + 4] = pts[b]; out[o + 5] = pts[b + 1]; out[o + 6] = pts[b + 2]; out[o + 7] = vals[p + i + 1];
    }
    p += c;
  }
  return { data: out, count: total };
}

async function viewer(canvas, { onSpin, onState }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) { onState('unsupported'); return null; }
  onState('loading');
  const d = await load(), box = d.head.box;
  const sheet = program(gl, SHEET_VS, SHEET_FS), line = program(gl, LINE_VS, LINE_FS), hole = program(gl, HOLE_VS, HOLE_FS);

  const buffer = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
  const sheetVao = gl.createVertexArray(); gl.bindVertexArray(sheetVao);
  buffer(gl.ARRAY_BUFFER, d.pos); gl.enableVertexAttribArray(sheet.at('aPos')); gl.vertexAttribPointer(sheet.at('aPos'), 3, gl.UNSIGNED_SHORT, false, 0, 0);
  buffer(gl.ARRAY_BUFFER, normals(d.pos, d.idx, box)); gl.enableVertexAttribArray(sheet.at('aNormal')); gl.vertexAttribPointer(sheet.at('aNormal'), 3, gl.BYTE, true, 0, 0);
  buffer(gl.ELEMENT_ARRAY_BUFFER, d.idx);

  const corners = new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), seg = segments(d.counts, d.pts, d.vals);
  const lineVao = gl.createVertexArray(); gl.bindVertexArray(lineVao);
  buffer(gl.ARRAY_BUFFER, corners); gl.enableVertexAttribArray(line.at('aCorner')); gl.vertexAttribPointer(line.at('aCorner'), 2, gl.FLOAT, false, 0, 0);
  buffer(gl.ARRAY_BUFFER, seg.data);
  for (const [name, offset] of [['aFrom', 0], ['aTo', 16]]) {
    const at = line.at(name); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 32, offset); gl.vertexAttribDivisor(at, 1);
  }
  const holeVao = gl.createVertexArray(); gl.bindVertexArray(holeVao);
  buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); gl.enableVertexAttribArray(hole.at('aCorner')); gl.vertexAttribPointer(hole.at('aCorner'), 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const show = { sheet: true, lines: true };
  let raf = 0, last = 0, lost = false, seen = false;
  const DIST = 168, cam = orbit(canvas, { fov: 30, onChange: request, onSpin });
  onSpin?.(cam.spinning);                      // the button was labelled at page load; the preference may have changed since

  function draw() {
    fit(canvas, 2);
    const w = canvas.width, h = canvas.height, dist = cam.distance, near = Math.max(dist - 60, 1), far = dist + 60;
    gl.viewport(0, 0, w, h);
    gl.clearColor(...GROUND, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    const proj = cam.projection(w / h, near, far), fog = [dist - 26, dist + 34];
    if (show.sheet) {
      gl.useProgram(sheet.p); gl.bindVertexArray(sheetVao);
      gl.uniformMatrix4fv(sheet.u.uView, false, cam.view); gl.uniformMatrix4fv(sheet.u.uProj, false, proj);
      gl.uniform3fv(sheet.u.uBox, box); gl.uniform3fv(sheet.u.uGround, GROUND); gl.uniform3fv(sheet.u.uTint, SAND);
      gl.uniform1f(sheet.u.uNear, fog[0]); gl.uniform1f(sheet.u.uFar, fog[1]); gl.uniform2f(sheet.u.uFade, 4.8, 7.2);
      gl.drawElements(gl.TRIANGLES, d.idx.length, gl.UNSIGNED_SHORT, 0);
    }
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (show.lines) {
      gl.useProgram(line.p); gl.bindVertexArray(lineVao);
      gl.uniformMatrix4fv(line.u.uView, false, cam.view); gl.uniformMatrix4fv(line.u.uProj, false, proj);
      gl.uniform3fv(line.u.uBox, box); gl.uniform3fv(line.u.uGround, GROUND); gl.uniform3fv(line.u.uPlus, CYAN); gl.uniform3fv(line.u.uMinus, RED);
      gl.uniform2f(line.u.uPixel, 2 / w, 2 / h); gl.uniform1f(line.u.uWidth, 1.5 * w / canvas.clientWidth);
      gl.uniform1f(line.u.uNear, fog[0]); gl.uniform1f(line.u.uFar, fog[1]); gl.uniform1f(line.u.uAlpha, 0.85);
      gl.uniform2f(line.u.uFade, 2.5, 6.5); gl.uniform1f(line.u.uReach, 11.5);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, seg.count);
    }
    gl.useProgram(hole.p); gl.bindVertexArray(holeVao);
    gl.uniformMatrix4fv(hole.u.uView, false, cam.view); gl.uniformMatrix4fv(hole.u.uProj, false, proj);
    const R = d.head.holeRadius * 1.5;                                 // drawn a little large, so it stays a mark at this distance
    gl.uniform1f(hole.u.uRadius, R);
    gl.uniform1f(hole.u.uPx, 2 * Math.tan(Math.PI / 12) * dist / h / R);
    for (const c of d.head.holes) { gl.uniform3fv(hole.u.uCentre, c); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.bindVertexArray(null);
  }
  function frame(now) {
    raf = 0;
    if (lost) return;
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    motionCheck();
    const turning = seen && !document.hidden && cam.tick(dt);
    draw();
    if (turning) request();
  }
  function request() { if (!raf && !lost) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; onState('lost'); });
  new ResizeObserver(request).observe(canvas);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) request(); }).observe(canvas);
  document.addEventListener('visibilitychange', request);
  // seen a little off the sheet's edge, from just above the orbital plane
  cam.pose({ azimuthDeg: -56, elevationDeg: 8, distance: DIST });
  draw(); onState('ready');
  return { toggle: cam.toggle, layers(on) { Object.assign(show, on); request(); } };
}

function mount(root) {
  const stage = root.querySelector('.cube-stage'), canvas = stage.querySelector('canvas'), note = stage.querySelector('.note');
  const pause = root.querySelector('.pause'), toggles = [...root.querySelectorAll('[data-layer]')];
  let view = null;
  const state = s => {
    stage.dataset.state = s;
    if (s === 'ready') stage.classList.add('live'); else if (s !== 'loading') stage.classList.remove('live');
    note.hidden = !NOTES[s]; note.textContent = NOTES[s] || '';
    root.classList.toggle('still', !!NOTES[s]);
    canvas.tabIndex = NOTES[s] ? -1 : 0;
    if (NOTES[s]) canvas.setAttribute('aria-hidden', 'true'); else canvas.removeAttribute('aria-hidden');
  };
  const spun = on => { pause.setAttribute('aria-pressed', String(!on)); pause.setAttribute('aria-label', on ? 'Stop the rotation' : 'Resume the rotation'); };
  const pressed = () => Object.fromEntries(toggles.map(b => [b.dataset.layer, b.getAttribute('aria-pressed') === 'true']));
  toggles.forEach(b => b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); view?.layers(pressed()); }));
  pause.addEventListener('click', () => view?.toggle());
  pause.hidden = reduced.matches;              // nothing turns on its own, so there is nothing to pause
  if (reduced.matches) spun(false);
  onMotion(reduce => { pause.hidden = reduce; });
  new IntersectionObserver(async ([e], seen) => {
    if (!e.isIntersecting) return;
    seen.disconnect();
    try { view = await viewer(canvas, { onSpin: spun, onState: state }); view?.layers(pressed()); }
    catch (err) { console.error(err); state('failed'); }
  }, { rootMargin: '700px 0px' }).observe(root);
}
document.querySelectorAll('.cube[data-viewer="sheet"]').forEach(mount);
