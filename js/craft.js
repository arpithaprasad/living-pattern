// craft.js — one drawing engine for every art, built around Arpitha's vector designs.
import { GLYPH } from './glyphs.js';
// A design (assets/designs.json, extracted from the Figma vectors) gives:
//   strokes  centre-lines to trace, each with its symmetry copies
//   taps     solid shapes to dab (Warli heads and bodies), with copies
//   dots     the pulli to lay (kolam), with copies
//   regions  closed shapes to sprinkle colour into (festival kolam)
//   details  short decorative lines that draw themselves at the end
// Phases: prep (sweep | plaster) → dots → trace → details → colour → done.
// Gestures (same everywhere): open palm prepares the ground, fist takes from the
// bowl, pinch-then-open drops a dot or a dab, point draws, bunch-then-fling sprinkles.
// the board: leaves room for the guide panel on the left and the bowls on the right
export function boardRect(view) {
  const left = Math.min(330, view.w * 0.26), right = Math.min(150, view.w * 0.11);
  const s = Math.min(view.h * 0.84, view.w - left - right - 40);
  return { x: left + (view.w - left - right - s) / 2, y: (view.h - s) / 2, s };
}
const wallRect = boardRect;

const W2S = (r, x, y) => [r.x + x * r.s, r.y + y * r.s];
const ART = {
  kolam: { line: '#f3eee3', ground: '#1c1917', edge: '#3a302a', material: 'flour' },
  warli: { line: '#f1e9d6', ground: '#5a3d2a', edge: '#3a241a', material: 'paste' },
};
const img = (src) => typeof Image !== 'undefined' ? Object.assign(new Image(), { src }) : null;
const WALL = img('assets/tiles/warli-wall.jpg'), WALL_PLAIN = img('assets/tiles/warli-wall-plain.jpg');   // the panel brings its own border
// the original vector linework; your tracing reveals it, so the result is the real design
const ARTS = {};
const artImg = (design) => { const k = design === 'kambi_full' ? 'kambi' : design; return ARTS[k] ||= img(`assets/art/${k}.png`); };
const GLOW = '#a99fe3', DASH = '#cfc6ff';
// which stroke owns each pixel of the artwork (tools/index_map.py): R = task, G = how far along it, B = a second task at crossings, A = is a line
const IDX = {};
function indexMap(design) {
  if (IDX[design]) return IDX[design];
  const e = { ready: false, n: 512 }; IDX[design] = e;
  const im = img(`assets/index/${design}.png`);
  im.onload = () => {
    const c = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }); const x = c.getContext('2d');
    x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, im.width, im.height).data;
    e.n = im.width; e.t = new Uint8Array(e.n * e.n); e.f = new Uint8Array(e.n * e.n); e.on = new Uint8Array(e.n * e.n);
    e.t2 = new Uint8Array(e.n * e.n);
    for (let i = 0; i < e.n * e.n; i++) { e.t[i] = d[i * 4]; e.f[i] = d[i * 4 + 1]; e.t2[i] = d[i * 4 + 2]; e.on[i] = d[i * 4 + 3] > 127 ? 1 : 0; }
    e.ready = true;
  };
  return e;
}
export const COLOURS = [   // the powder colours from the first versions
  { name: 'kumkum pink', c: '#cf3f74' }, { name: 'kaavi red', c: '#b8402f' }, { name: 'saffron', c: '#e2752a' },
  { name: 'turmeric', c: '#e7b52c' }, { name: 'leaf green', c: '#5e9e4f' }, { name: 'indigo', c: '#5b4ea8' },
];
// powder grain, laid over poured colour so it reads as coloured powder, not paint
let GRAIN = null;
function grain(g) {
  if (GRAIN || typeof document === 'undefined') return GRAIN;
  const c = Object.assign(document.createElement('canvas'), { width: 96, height: 96 }), x = c.getContext('2d');
  for (let i = 0; i < 1400; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.45)'; x.fillRect(Math.random() * 96, Math.random() * 96, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5); }
  return (GRAIN = g.createPattern(c, 'repeat'));
}

let DESIGNS = null;
export async function loadDesigns() {
  if (!DESIGNS) DESIGNS = await (await fetch('assets/designs.json')).json();
  return DESIGNS;
}
export const designs = () => DESIGNS;

// a grainy board texture, made once per art
const TEX = {};
function texture(art, size) {
  const k = art + size; if (TEX[k]) return TEX[k];
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.fillStyle = ART[art].ground; g.fillRect(0, 0, size, size);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < size * size / 60; i++) {
    const v = rnd(); g.fillStyle = v > 0.5 ? `rgba(255,255,255,${0.03 + rnd() * 0.06})` : `rgba(0,0,0,${0.15 + rnd() * 0.2})`;
    g.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
  }
  return (TEX[k] = c);
}
function pathOf(g, r, pts) { g.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = W2S(r, x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); }
function line(g, r, pts, col, w, alpha = 1, grain = true) {
  if (!pts || pts.length < 2) return;
  g.save(); g.globalAlpha = alpha; g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
  g.lineWidth = w; pathOf(g, r, pts); g.stroke();
  if (grain) { g.globalAlpha = alpha * 0.35; g.lineWidth = w * 0.5; g.strokeStyle = '#ffffff'; pathOf(g, r, pts); g.stroke(); }
  g.restore();
}
function fillPoly(g, r, pts, col, alpha = 1) { if (!pts || pts.length < 3) return; g.save(); g.globalAlpha = alpha; g.fillStyle = col; pathOf(g, r, pts); g.closePath(); g.fill(); g.restore(); }
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function inside(pt, poly) {
  let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (((yi > pt[1]) !== (yj > pt[1])) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
  } return c;
}
const cen = (poly) => poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]);


// ── the ghost hand: the gesture you need, shown on the art itself, where the action happens
const GHOST_COL = '#f0a830';   // marigold, from the design system
const GHOST = {};
function ghostImg(key) {
  if (GHOST[key] || typeof Image === 'undefined' || !GLYPH[key]) return GHOST[key];
  const svg = GLYPH[key].replace('<svg class="glyph" aria-hidden="true"', '<svg xmlns="http://www.w3.org/2000/svg"')
    .replace('>', `><style>.g-hand{fill:${GHOST_COL};stroke:#2a1712;stroke-width:1.6;paint-order:stroke}.g-mat{fill:#f6eedd}</style>`);
  const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); GHOST[key] = im; return im;
}
// where each glyph's working fingertip sits inside its 96×96 box
const TIP = { point: [19, 41], draw: [38, 64], pinch: [22, 46], drop: [22, 50], tap: [30, 40], dip: [30, 60], sweep: [40, 55], plaster: [40, 55], flick: [30, 40] };
function drawGhost(g, key, x, y, size, alpha, flip = false) {
  const im = ghostImg(key); if (!im || !im.complete || !im.naturalWidth || alpha <= 0.01) return;
  const [tx, ty] = TIP[key] || [48, 48], k = size / 96;
  g.save(); g.globalAlpha = alpha; g.translate(x, y); if (flip) g.scale(-1, 1);
  // a soft dark halo so the hand reads over white lines and bright colour
  const cx = (48 - tx) * k, cy = (48 - ty) * k, hr = size * 0.62;
  const hg = g.createRadialGradient(cx, cy, 0, cx, cy, hr); hg.addColorStop(0, 'rgba(24,14,10,.55)'); hg.addColorStop(1, 'rgba(24,14,10,0)');
  g.fillStyle = hg; g.beginPath(); g.arc(cx, cy, hr, 0, 7); g.fill();
  g.drawImage(im, -tx * k, -ty * k, size, size); g.restore();
}

// "Your own": a 5×5 grid of dots and nothing to trace; whatever you draw is mirrored four ways
function freeDesign() {
  const dots = []; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) dots.push({ x: 0.5 + (i - 2) * 0.13, y: 0.5 + (j - 2) * 0.13, copies: [] });
  return { w: DESIGNS.kambi ? DESIGNS.kambi.w : 0.0155, dotR: 0.0136, dots, alldots: dots.map(d => [d.x, d.y]), strokes: [], taps: [], details: [], fills: [], regions: [], vector: true };
}
export class Craft {
  // spec: { art, design, prep: 'sweep'|'plaster'|null, coats, dots, colour, level }
  constructor(spec) {
    this.spec = spec; this.art = spec.art; this.D = spec.free ? freeDesign() : DESIGNS[spec.design];
    this.free = []; this.freeCur = null;
    this.level = spec.level; this.t = 0; this.events = [];
    this.supply = 0; this.bowl = [1.13, 0.5];
    this.cells = new Float32Array(20 * 20); this.coat = 0; this.coats = spec.coats || 1;
    // tasks: Warli dabs the solid shapes first (as painters do), then the lines
    const taps = (this.D.taps || []).map(t => ({ kind: 'tap', ...t, done: false }));
    const strokes = this.D.strokes.map(s => ({ kind: 'line', ...s, k: 0 }));
    this.tasks = this.art === 'warli' ? [...taps, ...strokes] : [...strokes, ...taps];
    this.ti = 0;
    // Level 1 lays the dots; later levels start with them already laid ('given'), straight to drawing
    this.dots = spec.dots ? (spec.dots === 'given' ? this.D.dots.map(d => ({ ...d, on: true })) : this.D.dots.map(d => ({ ...d, on: false }))) : [];
    if (!spec.prep) { this.supply = 1; this.coat = this.coats; }
    this.regions = spec.colour ? (this.D.regions || []).map(rg => ({ ...rg, col: null })) : [];
    this.fills = []; this.held = null; this.settle = 0; this.history = [];
    // the doorstep's leaves and dust (the sweep from the first versions: they fly with your hand)
    const LEAF = ['#8a6a2f', '#a07a35', '#6f7a3a', '#b58a3c', '#7d5a2a', '#94803f'], rand = (a, b) => a + Math.random() * (b - a);
    this.debris = [];
    const item = (kind) => { const a = rand(0, 6.283), d = Math.sqrt(Math.random()) * 0.42;
      return { kind, x: 0.5 + Math.cos(a) * d, y: 0.5 + Math.sin(a) * d, vx: 0, vy: 0, rot: rand(0, 6.283), spin: 0, alpha: 1,
        size: kind === 'leaf' ? rand(0.022, 0.04) : rand(0.0015, 0.004),
        col: kind === 'leaf' ? LEAF[(Math.random() * LEAF.length) | 0] : `rgba(${rand(110, 160) | 0},${rand(90, 125) | 0},${rand(60, 90) | 0},${rand(0.5, 0.9).toFixed(2)})` }; };
    for (let i = 0; i < 16; i++) this.debris.push(item('leaf'));
    for (let i = 0; i < 220; i++) this.debris.push(item('dust'));
    this.debrisTotal = this.debris.length; this.vel = [0, 0];
    this.phases = spec.free ? ['free', 'done'] : [spec.prep, spec.prep === 'sweep' ? 'water' : null, spec.dots === true && this.dots.length ? 'dots' : null, 'trace', 'details', spec.colour && this.regions.length ? 'colour' : null, 'done'].filter(Boolean);
    this.phase = this.phases[0]; this.detailT = 0;
    this.art_ = this.D.vector ? null : artImg(spec.design); this.idx = this.D.vector ? { ready: false } : indexMap(spec.design); this.mask = null; this.layer = null; this.maskKey = '';
  }
  emit(e) { this.events.push(e); }
  _next() { this.phase = this.phases[this.phases.indexOf(this.phase) + 1]; this.t = 0; this.emit({ type: 'phase', phase: this.phase }); }
  get task() { return this.tasks[this.ti]; }
  get needsMaterial() { return this.phase === 'dots' || this.phase === 'trace' || this.phase === 'free'; }
  get progress() {
    if (this.phase === 'sweep' || this.phase === 'plaster') return Math.min(1, (this._covered || 0) / 0.8);
    if (this.phase === 'dots') return this.dots.filter(d => d.on).length / this.dots.length;
    if (this.phase === 'trace') return this.ti / this.tasks.length;
    if (this.phase === 'colour') return this.regions.filter(r => r.col).length / this.regions.length;
    return 1;
  }
  bowls() { // kolam colour: four bowls in a column beside the board
    if (this.phase === 'colour') return COLOURS.map((c, i) => ({ x: 1.13, y: 0.08 + i * 0.13, col: c, i })); // six bowls
    return [{ x: this.bowl[0], y: this.bowl[1], col: null, i: -1 }];
  }

  update(dt, pt, view, inp) {
    this.events = []; this.t += dt; this.drawing = false;
    if (this._finishSoon) { this._finishSoon = false; this._next(); return this.events; }
    const r = wallRect(view); this.r = r;
    const c = pt ? [(pt.x - r.x) / r.s, (pt.y - r.y) / r.s] : null; this.c = c;
    // the bowl: fist over it (mouse: click it, or rest on it)
    if (c && (this.needsMaterial || this.phase === 'colour')) {
      let hit = null, hd = 0.09; for (const b of this.bowls()) { const q = near(c, [b.x, b.y]); if (q < hd) { hd = q; hit = b; } }
      this.bowlHover = hit && this._lastBowl && hit.i === this._lastBowl.i ? (this.bowlHover || 0) + dt : 0; this._lastBowl = hit;
      // touch the bowl: rest your hand on it for a moment (no fist needed)
      const HOLD = inp.hand ? 0.35 : 0.45;
      const take = hit && (inp.click || this.bowlHover > HOLD);
      this.bowlFill = hit ? Math.min(1, this.bowlHover / HOLD) : 0;
      if (take && this.phase === 'colour') { if (!this.held || this.held.i !== hit.i) { this.held = hit.col; this.held.i = hit.i; this.emit({ type: 'pickup', colour: hit.col.name }); } }
      else if (take && this.supply < 0.95) { this.supply = 1; this.emit({ type: 'pickup' }); }
    }
    const P = this.phase;
    if (P === 'sweep' || P === 'plaster') this._prep(dt, c, inp);
    else if (P === 'dots') this._dots(dt, c, inp);
    else if (P === 'trace') this._trace(dt, c, inp);
    else if (P === 'water') { if (this.t > 2.6) this._next(); }
    else if (P === 'details') { this.detailT += dt; if (this.detailT > 1.8) this._next(); }
    else if (P === 'colour') this._colour(dt, c, inp);
    else if (P === 'free') this._free(dt, c, inp);
    return this.events;
  }

  _sweep(dt, c, inp) {
    // hand velocity (board units / s)
    if (c && this.last) { const vx = (c[0] - this.last[0]) / dt, vy = (c[1] - this.last[1]) / dt; this.vel = [this.vel[0] * 0.6 + vx * 0.4, this.vel[1] * 0.6 + vy * 0.4]; }
    this.last = c;
    const speed = Math.hypot(this.vel[0], this.vel[1]);
    const broom = !inp.hand ? 0.085 : inp.pose === 'open' ? 0.11 : 0.035;   // a flat hand is a wide broom; a finger only nudges
    let touched = 0;
    for (const d of this.debris) {
      if (d.gone) continue;
      if (c && speed > 0.08) {
        const dx = d.x - c[0], dy = d.y - c[1], dist = Math.hypot(dx, dy), reach = broom + (d.kind === 'leaf' ? d.size * 0.5 : 0);
        if (dist < reach) {
          const k = (1 - dist / reach) * (d.kind === 'leaf' ? 0.55 : 0.8);
          d.vx += (this.vel[0] * 1.1 - d.vx) * k + (dx / (dist + 1e-3)) * 0.04 * k;
          d.vy += (this.vel[1] * 1.1 - d.vy) * k + (dy / (dist + 1e-3)) * 0.04 * k;
          d.spin += (this.vel[0] * dy - this.vel[1] * dx) * 1.2 * k; touched++;
        }
      }
      d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.spin * dt;
      const fr = Math.exp(-(d.kind === 'leaf' ? 3.2 : 4.5) * dt); d.vx *= fr; d.vy *= fr; d.spin *= Math.exp(-3 * dt);
      if (Math.hypot(d.x - 0.5, d.y - 0.5) > 0.6 || d.x < -0.02 || d.y < -0.02 || d.x > 1.02 || d.y > 1.02) { d.alpha -= dt * 2.5; if (d.alpha <= 0) d.gone = true; }
    }
    this.prepping = touched > 0; this.sweepSpeed = touched > 0 ? speed : 0;
    const left = this.debris.filter(d => !d.gone);
    this._covered = (1 - left.length / this.debrisTotal) * 0.8;
    if (left.every(d => d.kind !== 'leaf') && left.length < this.debrisTotal * 0.12) {
      for (const d of left) { d.alpha -= dt * 1.5; if (d.alpha <= 0) d.gone = true; }
      this.cleanAt ??= this.t;
      if (this.t - this.cleanAt > 0.8) { this.debris = []; this.emit({ type: 'prepped' }); this._next(); }
    }
  }
  _prep(dt, c, inp) {
    if (this.phase === 'sweep') return this._sweep(dt, c, inp);
    const on = inp.hand ? inp.pose === 'open' : true;   // with a mouse, just move across
    this.prepping = false;
    if (c && on && this.last) {
      const d = near(c, this.last);
      if (d > 0.002 && d < 0.25) {
        this.prepping = true; const N = 20, R = this.phase === 'sweep' ? 0.13 : 0.11;
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
          const q = Math.hypot((i + 0.5) / N - c[0], (j + 0.5) / N - c[1]);
          if (q < R) this.cells[j * N + i] = Math.min(1, this.cells[j * N + i] + d * 10 * (1 - q / R));
        }
        if (this.phase === 'plaster') (this.dabs ||= []).push([c[0], c[1]]);
      }
    }
    this.last = c;
    let s = 0; for (const v of this.cells) s += v; this._covered = s / this.cells.length;
    if (this._covered > 0.8) {
      this.cells.fill(0); this._covered = 0; this.dabs = [];
      if (this.phase === 'plaster' && ++this.coat < this.coats) { this.emit({ type: 'coat', coat: this.coat }); return; }
      this.coat = this.coats; this.emit({ type: 'prepped' }); this._next();
    }
  }

  _dots(dt, c, inp) {
    if (!c) return;
    let m = null, md = 0.05; for (const d of this.dots) { if (d.on) continue; const q = near(c, [d.x, d.y]); if (q < md) { md = q; m = d; } }
    this.target = m;
    this.dwell = m && m === this._lt ? (this.dwell || 0) + dt : 0; this._lt = m;
    if (!m) return;
    if (this.supply <= 0) { if (inp.pinchEnd || inp.click || this.dwell > 1.2) this.emit({ type: 'empty' }); return; }
    if (inp.pinchEnd || inp.click || this.dwell > 1.2) {
      m.on = true; (this.dotHist ||= []).push(m); this.dwell = 0; this.supply = Math.max(0, this.supply - 0.08);
      this.emit({ type: 'dot', x: m.x, y: m.y, n: this.dots.filter(d => d.on).length, of: this.dots.length, how: inp.pinchEnd ? 'pinch' : inp.click ? 'click' : 'hold' });
      if (this.dots.every(d => d.on)) this._next();
    }
  }

  _trace(dt, c, inp) {
    const T = this.task; if (!T) { this._next(); return; }
    this.holding = false; this.farFrom = false;
    if (T.kind === 'tap') {
      if (!c) return;
      const over = inside(c, T.poly) || near(c, [T.x, T.y]) < 0.045;
      this.dwell = over ? (this.dwell || 0) + dt : 0;
      if (over && (inp.pinchEnd || inp.click || this.dwell > 1.2)) {
        if (this.supply <= 0) { this.emit({ type: 'empty' }); return; }
        T.done = true; this.dwell = 0; this.supply = Math.max(0, this.supply - 0.1);
        this.emit({ type: 'tap' }); this._advance();
      }
      return;
    }
    const on = inp.hand ? inp.pose === 'point' : inp.mouseDown;
    this.holding = on;
    // the line follows your finger at a steady, hand-drawn pace instead of snapping ahead
    if (T.tgt == null) { T.tgt = T.k; T.kf = T.k; let L = 0; for (let i = 1; i < T.pts.length; i++) L += near(T.pts[i - 1], T.pts[i]); T.step = Math.max(1e-4, L / Math.max(1, T.pts.length - 1)); }
    if (c && on && this.supply > 0) {
      const tol = 0.05;
      let best = -1, bd = tol;
      const from = Math.floor(T.tgt);
      for (let k = from; k < Math.min(T.pts.length, from + 6); k++) { const q = near(T.pts[k], c); if (q < bd) { bd = q; best = k; } }
      if (best < 0) this.farFrom = near(T.pts[Math.min(from, T.pts.length - 1)], c) > tol * 1.8;
      else { if (T.k === 0 && T.tgt === 0) this.emit({ type: 'lineStart', i: this.ti, of: this.tasks.length }); T.tgt = Math.max(T.tgt, best + 1); }
    }
    if (on && c && this.supply <= 0) { if (!this._emptyShown) { this.emit({ type: 'empty' }); this._emptyShown = true; } }
    else this._emptyShown = false;
    const SPEED = 0.32;   // board widths per second, at most
    const was = T.k;
    if (this.supply > 0) { T.kf = Math.min(T.tgt, T.kf + (SPEED * dt) / T.step); T.k = Math.floor(T.kf); }
    this.supply = Math.max(0, this.supply - (T.k - was) * (this.spec.prep ? 0.0075 : 0.0045));   // later levels: fewer trips to the bowl
    this.drawing = T.k > was;
    if (T.k >= T.pts.length - 1) { T.k = T.pts.length; this.emit({ type: 'lineDone', i: this.ti, of: this.tasks.length }); this._advance(); }
  }
  _advance() { this.history.push(this.ti); this.ti++; if (this.ti >= this.tasks.length) this._next(); }

  _free(dt, c, inp) {
    const on = inp.hand ? inp.pose === 'point' : inp.mouseDown;
    this.holding = on;
    if (c && on && this.supply > 0 && c[0] > 0.02 && c[0] < 0.98 && c[1] > 0.02 && c[1] < 0.98) {
      if (!this.freeCur) { this.freeCur = [c.slice()]; this.free.push(this.freeCur); this.emit({ type: 'lineStart', i: this.free.length, of: 0 }); }
      const last = this.freeCur[this.freeCur.length - 1], d = near(last, c);
      if (d > 0.004) {   // follow the finger, at most a short step a frame so it never jumps
        const n = Math.min(3, Math.ceil(d / 0.012));
        for (let k = 1; k <= n; k++) this.freeCur.push([last[0] + (c[0] - last[0]) * k / n, last[1] + (c[1] - last[1]) * k / n]);
        this.supply = Math.max(0, this.supply - n * 0.0035); this.drawing = true;
      }
    } else {
      if (this.freeCur && this.freeCur.length < 2) this.free.pop();
      this.freeCur = null;
      if (on && c && this.supply <= 0 && !this._emptyShown) { this.emit({ type: 'empty' }); this._emptyShown = true; }
      if (this.supply > 0) this._emptyShown = false;
    }
  }
  _colour(dt, c, inp) {
    this.pouring = false;
    // a pour you walked away from drains back out, so no half-filled blobs are left behind
    for (const rg of this.regions) if (rg !== this._pourReg && rg.pcol && rg.pcol !== rg.col && rg.amt < 1) {
      rg.amt -= dt / 0.6; if (rg.amt <= 0) { rg.pcol = rg.col; rg.amt = rg.col ? 1 : 0; rg.under = null; }
    }
    this._pourReg = null;
    if (!c) return;
    // a space with islands in it (holes) only counts where it is actually open
    const inRing = (pt, poly, holes) => inside(pt, poly) && !(holes || []).some(h => inside(pt, h));
    let reg = null; for (const rg of this.regions) if (inRing(c, rg.poly, rg.holes) || rg.copies.some((p, j) => inRing(c, p, (rg.copyHoles || [])[j]))) reg = rg;
    this.target = reg;
    if (!this.held || !reg) return;
    if (reg.col === this.held.c) return;
    // only a pointing finger pours; an open palm holds the powder back
    this.palmOpen = inp.hand && inp.pose !== 'point';
    if (this.palmOpen) return;                       // already this colour
    // hold your finger over a shape and the powder pours in, spreading from its middle (a pinch or click pours it all)
    if (reg.pcol !== this.held.c) { reg.under = reg.col; reg.pcol = this.held.c; reg.amt = 0; }
    reg.amt = Math.min(1, (reg.amt || 0) + dt / 1.1);
    if (inp.burst || inp.pinchEnd || inp.click) reg.amt = 1;
    this.pouring = true; this.drawing = true; this.pourCol = this.held.c; this._pourReg = reg;
    if (reg.amt >= 1) {
      this.history.push({ reg, prev: reg.col }); reg.col = this.held.c;
      this.emit({ type: 'burst', colour: this.held.name, x: reg.cx, y: reg.cy });
    }
  }
  // what the side panel shows: gesture animation, one instruction, a detail line, and progress
  guide(sym) {
    const k = this.art === 'kolam', P = this.phase, T = this.task;
    if (P === 'sweep') return { demo: 'sweep', title: 'Sweep the leaves away', sub: 'Open your hand flat and wave it across', prog: this.progress };
    if (P === 'plaster') return { demo: 'plaster', title: this.coats > 1 && this.coat > 0 ? 'Now the red ochre' : 'Plaster the wall', sub: 'Open hand, slow circles', prog: this.progress };
    if (this.needsMaterial && this.supply <= 0) return { demo: 'grab', title: k ? 'Take some rice flour' : 'Dip the stick in paste', sub: 'Touch the bowl: rest your hand on it for a moment', prog: this.phase === 'dots' ? this.progress : this.ti / this.tasks.length };
    if (P === 'dots') return { demo: 'dot', title: 'Lay the dots', sub: 'Pinch over a mark, then open your fingers', count: [this.dots.filter(d => d.on).length, this.dots.length] };
    if (P === 'trace' && T) {
      if (T.kind === 'tap') return { demo: 'tap', title: 'Paint the shape', sub: 'Pinch over the outlined shape, then open', steps: [this.ti, this.tasks.length], warn: null };
      return { demo: k ? 'draw' : 'stick', title: 'Follow the dotted line', sub: this.farFrom ? null : sym ? 'Point and trace it: symmetry draws the rest' : 'Point and trace it, every line by hand', warn: this.farFrom ? 'Bring your finger back to the end of your line' : null, steps: [this.ti, this.tasks.length] };
    }
    if (P === 'free') return { demo: 'draw', title: 'Draw your own', sub: 'Point to draw around the dots: every line is mirrored four ways. Tap Done when it’s finished', count: null, prog: null };
    if (P === 'water') return { demo: null, title: 'Sprinkling water', sub: 'so the rice flour holds', prog: Math.min(1, this.t / 2.6) };
    if (P === 'details') return { demo: null, title: 'The details fill in…', sub: '', prog: 1 };
    if (P === 'colour') return this.held
      ? { demo: 'pour', title: 'Pour the colour in', sub: 'Point one finger at a shape and hold. Open your palm to stop the powder falling', count: [this.regions.filter(r => r.col).length, this.regions.length] }
      : { demo: 'grab', title: 'Take a colour', sub: 'Touch a colour bowl: rest your hand on it for a moment', count: [this.regions.filter(r => r.col).length, this.regions.length] };
    return { demo: null, title: '', sub: '' };
  }
  finishColour() { if (this.phase === 'colour' || this.phase === 'free') this._finishSoon = true; }   // handled in update, so the event isn't lost

  get canUndo() {
    if (this.phase === 'dots') return this.dotHist && this.dotHist.length > 0;
    if (this.phase === 'trace') return this.ti > 0 || (this.task && this.task.kind === 'line' && this.task.k > 0);
    if (this.phase === 'colour') return this.history.some(h => h && h.reg);
    if (this.phase === 'free') return this.free.length > 0;
    return false;
  }
  undo() {
    if (this.phase === 'free') { if (this.free.pop()) { this.emit({ type: 'undo' }); return true; } return false; }
    if (this.phase === 'dots') { const d = (this.dotHist || []).pop(); if (d) { d.on = false; this.emit({ type: 'undo' }); return true; } return false; }
    if (this.phase === 'trace') {
      const T = this.task;
      if (T && T.kind === 'line' && T.k > 0) { T.k = 0; T.tgt = null; this.emit({ type: 'undo' }); return true; }
      if (this.ti > 0) { this.ti--; const P = this.tasks[this.ti]; if (P.kind === 'line') { P.k = 0; P.tgt = null; } else P.done = false; this.emit({ type: 'undo' }); return true; }
    }
    if (this.phase === 'colour') { const h = this.history.pop(); if (h && h.reg) { h.reg.col = h.prev || null; h.reg.pcol = h.reg.col; h.reg.amt = h.reg.col ? 1 : 0; this.emit({ type: 'undo' }); return true; } }
    return false;
  }

  // ---------- drawing ----------
  draw(g, view, now) {
    const r = wallRect(view), A = ART[this.art], D = this.D;
    g.fillStyle = '#211712'; g.fillRect(0, 0, view.w, view.h);
    // the board: doorstep stone (kolam) or a mud wall (Warli)
    g.save(); g.fillStyle = A.edge; g.beginPath(); g.roundRect(r.x - 8, r.y - 8, r.s + 16, r.s + 16, 14); g.fill(); g.restore();
    g.drawImage(texture(this.art, 512), r.x, r.y, r.s, r.s);
    if (this.art === 'warli') {
      const ready = this.phase !== 'plaster' || this.coat >= this.coats;
      const wall = this.spec.design === 'panel' ? WALL_PLAIN : WALL;
      if (ready && wall && wall.complete && wall.naturalWidth) g.drawImage(wall, r.x, r.y, r.s, r.s);
      else if (this.coat > 0) { g.fillStyle = '#7a3520'; g.fillRect(r.x, r.y, r.s, r.s); }
      if (this.phase === 'plaster' && this.dabs) {
        g.save(); g.beginPath(); g.rect(r.x, r.y, r.s, r.s); g.clip(); g.fillStyle = '#8a3a22'; g.globalAlpha = 0.55;
        for (const [x, y] of this.dabs) { const [a, b] = W2S(r, x, y); g.beginPath(); g.ellipse(a, b, r.s * 0.09, r.s * 0.07, x * 9, 0, 7); g.fill(); }
        g.restore();
      }
    }
    if (this.art === 'kolam' && this.spec.prep === 'sweep' && this.phase !== 'sweep') {
      const wet = this.phase === 'water' ? Math.min(1, this.t / 1.8) : 1;
      g.save(); g.globalAlpha = 0.22 * wet; g.fillStyle = '#000'; g.fillRect(r.x, r.y, r.s, r.s); g.restore();
    }
    if (this.phase === 'water') {
      g.save(); g.beginPath(); g.rect(r.x, r.y, r.s, r.s); g.clip();
      // drops land at random spots and moments, like water flicked from the fingers
      const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
      for (let i = 0; i < 30; i++) {
        const t0 = rnd(i + 7) * 2.1, age = this.t - t0; if (age < 0 || age > 0.9) continue;
        const ph = age / 0.9, [x, y] = W2S(r, 0.12 + rnd(i) * 0.76, 0.12 + rnd(i + 99) * 0.76);
        g.globalAlpha = (1 - ph) * 0.65; g.strokeStyle = '#a9c2d4'; g.lineWidth = 1.4;
        g.beginPath(); g.arc(x, y, r.s * (0.004 + ph * 0.03), 0, 7); g.stroke();
        if (ph < 0.2) { g.globalAlpha = 1 - ph / 0.2; g.fillStyle = '#cfe0ea'; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); }
        // a wet spot stays where it fell
        g.globalAlpha = 0.12 * Math.min(1, ph * 3); g.fillStyle = '#000'; g.beginPath(); g.arc(x, y, r.s * 0.02, 0, 7); g.fill();
      }
      g.restore();
    }
    if (this.phase === 'sweep') for (const d of this.debris) {   // leaves and dust, as in the first sweep
      if (d.gone) continue;
      const [x, y] = W2S(r, d.x, d.y); g.save(); g.globalAlpha = Math.max(0, d.alpha);
      if (d.kind === 'dust') { g.fillStyle = d.col; g.beginPath(); g.arc(x, y, Math.max(1, d.size * r.s), 0, 7); g.fill(); g.restore(); continue; }
      const sz = d.size * r.s; g.translate(x, y); g.rotate(d.rot); g.fillStyle = d.col;
      g.beginPath(); g.moveTo(-sz, 0); g.quadraticCurveTo(-sz * 0.2, -sz * 0.55, sz, 0); g.quadraticCurveTo(-sz * 0.2, sz * 0.55, -sz, 0); g.fill();
      g.strokeStyle = 'rgba(40,28,14,0.55)'; g.lineWidth = Math.max(1, sz * 0.06); g.beginPath(); g.moveTo(-sz * 1.15, 0); g.lineTo(sz * 0.9, 0); g.stroke();
      g.restore();
    }
    const w = Math.max(3, D.w * r.s * (this.art === 'kolam' ? 0.85 : 1.1));
    // dotted guides for everything still to draw (the look from the first versions)
    const guiding = this.phase === 'dots' || this.phase === 'trace';
    if (guiding) {
      g.save(); g.strokeStyle = DASH; g.lineWidth = 2; g.lineCap = 'round'; g.setLineDash([2, 7]); g.globalAlpha = 0.38;
      this.tasks.forEach((T, i) => { if (T.kind !== 'line' || i < this.ti) return; for (const p of [T.pts, ...T.copies]) { pathOf(g, r, p); g.stroke(); } });
      for (const p of D.details) { pathOf(g, r, p); g.stroke(); }
      for (const T of this.tasks) if (T.kind === 'tap' && !T.done) for (const p of [T.poly, ...T.copies]) { pathOf(g, r, p); g.closePath(); g.stroke(); }
      g.restore();
    }
    // colour sits under the lines
    for (const rg of this.regions) {
      if (!rg.col && !(rg.amt > 0)) continue;
      const all = [[rg.poly, rg.holes], ...rg.copies.map((p, j) => [p, (rg.copyHoles || [])[j]])];
      for (const [poly, holes] of all) {
        const [mx, my] = cen(poly);
        let far = 0; for (const p of poly) far = Math.max(far, near(p, [mx, my]));
        g.save(); g.beginPath();
        for (const ring of [poly, ...(holes || [])]) ring.forEach(([x, y], i) => { const [a, b] = W2S(r, x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }), g.closePath();
        g.clip('evenodd');
        if (rg.under) { g.globalAlpha = 0.92; g.fillStyle = rg.under; g.fillRect(r.x, r.y, r.s, r.s); }
        const k = rg.pcol && rg.amt < 1 ? rg.amt : 1, col = rg.pcol && rg.amt < 1 ? rg.pcol : rg.col;
        const [a, b] = W2S(r, mx, my), rad = far * r.s * 1.05 * Math.sqrt(k);
        g.globalAlpha = 0.92; g.fillStyle = col; g.beginPath(); g.arc(a, b, rad, 0, 7); g.fill();
        const gr = grain(g); if (gr) { g.globalAlpha = 0.28; g.fillStyle = gr; g.beginPath(); g.arc(a, b, rad, 0, 7); g.fill(); }
        g.restore();
      }
    }
    if (this.phase === 'free' || (this.spec.free && this.phase === 'done')) {
      const A2 = ART[this.art], w2 = (this.D.w || 0.0155) * r.s;
      const mir = (pts, mx, my) => pts.map(([x, y]) => [mx ? 1 - x : x, my ? 1 - y : y]);
      for (const st of this.free) for (const [mx, my] of [[0, 0], [1, 0], [0, 1], [1, 1]]) line(g, r, mir(st, mx, my), A2.line, w2);
    }
    // dots
    for (const d of this.dots) {
      const all = [[d.x, d.y], ...d.copies];
      for (const [x, y] of all) {
        const [a, b] = W2S(r, x, y);
        if (d.on) { g.fillStyle = A.line; g.beginPath(); g.arc(a, b, Math.max(3, (D.dotR || 0.01) * r.s), 0, 7); g.fill(); }
        else if (this.phase === 'dots' && x === d.x && y === d.y) { g.save(); g.strokeStyle = A.line; g.globalAlpha = d === this.target ? 0.95 : 0.45; g.setLineDash([3, 4]); g.lineWidth = 2; g.beginPath(); g.arc(a, b, 11, 0, 7); g.stroke(); g.restore(); }
      }
    }
    if (!(this.art_ && this.art_.naturalWidth) && (this.phase === 'done' || this.phase === 'colour' || this.phase === 'details')) for (const [x, y] of (D.alldots || [])) { if (this.dots.length) break; const [a, b] = W2S(r, x, y); g.fillStyle = A.line; g.beginPath(); g.arc(a, b, Math.max(3, w * 0.6), 0, 7); g.fill(); }
    // what you've made: your strokes reveal the real artwork underneath (clean joins, true shapes)
    const ready = this.art_ && this.art_.complete && this.art_.naturalWidth;
    const S = Math.round(r.s);
    if (ready) {
      if (!this.layer || this.layer.width !== S) this.layer = Object.assign(document.createElement('canvas'), { width: S, height: S });
      if (!this.mask) this.mask = document.createElement('canvas');
      const X = this.idx;
      if (X.ready) {
        // rebuild the reveal mask only when progress changes
        const cur = this.task, f = cur && cur.kind === 'line' ? cur.k / cur.pts.length : 0;
        const key = this.ti + ':' + Math.round(f * 254) + ':' + this.tasks.filter(t => t.done).length;
        if (key !== this.maskKey) {
          this.maskKey = key;
          if (!this.maskImg) { this.mask.width = this.mask.height = X.n; this.maskImg = this.mask.getContext('2d').createImageData(X.n, X.n); }
          const px = this.maskImg.data, ti = this.ti, fg = f * 254, done = this.tasks.map(t => t.kind === 'tap' ? t.done : false);
          for (let i = 0, n = X.n * X.n; i < n; i++) {
            let a = 0;
            if (X.on[i]) { const t = X.t[i], t2 = X.t2[i]; if (t !== 255) a = (t < ti || done[t] || (t === ti && f > 0 && X.f[i] <= fg) || (t2 !== 255 && (t2 < ti || done[t2]))) ? 255 : 0; }
            px[i * 4 + 3] = a;
          }
          this.mask.getContext('2d').putImageData(this.maskImg, 0, 0);
        }
      }
      const l = this.layer.getContext('2d');
      l.globalCompositeOperation = 'source-over'; l.clearRect(0, 0, S, S); l.drawImage(this.art_, 0, 0, S, S);
      l.globalCompositeOperation = 'destination-in'; if (this.idx.ready) l.drawImage(this.mask, 0, 0, S, S); else l.clearRect(0, 0, S, S);
      l.globalCompositeOperation = 'source-over';
      g.drawImage(this.layer, r.x, r.y, r.s, r.s);
    } else {
      for (const T of this.tasks) {
        if (T.kind === 'tap') { if (T.done) { fillPoly(g, r, T.poly, A.line); for (const cp of T.copies) fillPoly(g, r, cp, A.line, 0.92); } continue; }
        if (T.k < 2) continue;
        const f = T.k / T.pts.length;
        line(g, r, T.pts.slice(0, T.k), A.line, w, 1, !this.D.vector);
        for (const cp of T.copies) line(g, r, cp.slice(0, Math.max(2, Math.round(cp.length * f))), A.line, w, 0.92);
      }
    }
    // the small details fill in at the end: the whole artwork settles in
    if (this.phase === 'details' || this.phase === 'colour' || this.phase === 'done') {
      const k = this.phase === 'details' ? Math.min(1, this.detailT / 1.4) : 1;
      if (ready) { g.save(); g.globalAlpha = k; g.drawImage(this.art_, r.x, r.y, r.s, r.s); g.restore(); }
      else { for (const p of D.details) line(g, r, p, A.line, w * 0.9); for (const f of (D.fills || [])) fillPoly(g, r, f, A.line); }
    }
    // the current task: a dotted guide and where to start
    if (this.phase === 'trace' && this.task) {
      const T = this.task;
      if (T.kind === 'line') {
        const rest = T.pts.slice(Math.max(0, T.k - 1));
        g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
        g.globalAlpha = 0.22 + 0.08 * Math.sin(now / 300); g.strokeStyle = GLOW; g.lineWidth = Math.max(14, w * 3); pathOf(g, r, rest); g.stroke();
        g.globalAlpha = 0.9; g.strokeStyle = DASH; g.lineWidth = 3; g.setLineDash([7, 7]); pathOf(g, r, rest); g.stroke(); g.restore();
        const [a, b] = W2S(r, ...T.pts[Math.min(T.k, T.pts.length - 1)]);
        g.save(); g.strokeStyle = DASH; g.lineWidth = 3; g.globalAlpha = 0.6 + 0.4 * Math.sin(now / 200); g.beginPath(); g.arc(a, b, 14, 0, 7); g.stroke(); g.restore();
      } else {
        g.save(); g.setLineDash([5, 5]); g.lineWidth = 3; g.strokeStyle = DASH; g.globalAlpha = 0.6 + 0.4 * Math.sin(now / 200); pathOf(g, r, T.poly); g.closePath(); g.stroke(); g.restore();
      }
    }
    if (false) {
      const [a, b] = W2S(r, this.fillAt[0], this.fillAt[1]);
      g.save(); g.lineWidth = 5; g.strokeStyle = this.held.c; g.globalAlpha = 0.95; g.beginPath(); g.arc(a, b, 18, -Math.PI / 2, -Math.PI / 2 + this.fillProg * Math.PI * 2); g.stroke(); g.restore();
    }
    if (this.phase === 'colour') for (const rg of this.regions) if (!rg.col) { g.save(); g.setLineDash([3, 5]); g.strokeStyle = '#f0a830'; g.globalAlpha = rg === this.target ? 0.9 : 0.3; g.lineWidth = 2; pathOf(g, r, rg.poly); g.closePath(); g.stroke(); g.restore(); }
    // bowls
    if (this.needsMaterial || this.phase === 'colour') for (const b of this.bowls()) {
      const [a, y] = W2S(r, b.x, b.y), R = r.s * (this.phase === 'colour' ? 0.045 : 0.055);
      g.save(); g.fillStyle = '#3a241a'; g.beginPath(); g.ellipse(a, y, R, R * 0.6, 0, 0, 7); g.fill();
      g.fillStyle = b.col ? b.col.c : A.line; g.beginPath(); g.ellipse(a, y - R * 0.12, R * 0.8, R * 0.4, 0, 0, 7); g.fill();
      if (this.held && b.col && this.held.i === b.i) { g.strokeStyle = '#f3eee3'; g.lineWidth = 3; g.beginPath(); g.ellipse(a, y, R * 1.15, R * 0.75, 0, 0, 7); g.stroke(); }
      if (this.art === 'warli' && !b.col) { g.strokeStyle = '#c9a36a'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(a + R * 0.2, y - R * 0.3); g.lineTo(a + R * 1.1, y - R * 1.4); g.stroke(); }
      g.restore();
    }
    this._ghost(g, r);
    if (this.needsMaterial || this.phase === 'colour') {
      const bw = this.bowls(), b = this.phase === 'colour' ? bw[bw.length - 1] : bw[0]; const [a, y] = W2S(r, b.x, b.y + 0.085);
      g.save(); g.font = '600 14px Catamaran, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ecdcbc';
      g.fillText(this.phase === 'colour' ? 'touch a colour' : this.art === 'warli' ? 'rice paste · touch to dip' : 'rice flour · touch to take', a, y); g.restore();
    }
  }

  // the ghost hand over the art: shows at the start of a step and whenever you pause, fades while you work
  _ghost(g, r) {
    if (this.events.length || this.drawing || this.prepping || this.pouring) this.lastAct = this.t;
    if (this._ghostPhase !== this.phase) { this._ghostPhase = this.phase; this.lastAct = -10; }
    const idle = this.t - (this.lastAct ?? -10);
    const empty = this.needsMaterial && this.supply <= 0;
    const want = empty || this.farFrom || ((this.t < 4 || idle > 2.2) && !this.holding) ? 1 : 0;
    this.ghostA = (this.ghostA || 0) + (want - (this.ghostA || 0)) * 0.08;
    const a = this.ghostA * 0.92; if (a < 0.02) return;
    const P = (x, y) => W2S(r, x, y), size = Math.max(96, r.s * 0.19), T = this.t, ph = this.phase;
    const bowl = (i = 0) => {
      const b = this.bowls()[i], [x, y] = P(b.x, b.y), k = (T * 0.6) % 1;
      const down = k < 0.3 ? k / 0.3 : k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25, ease = down * down * (3 - 2 * down);
      drawGhost(g, 'sweep', x, y - size * 0.42 + ease * size * 0.3, size, a);
      if (k >= 0.3 && k < 0.75) {   // the hold: a ring fills around the bowl, like the real one
        const f = (k - 0.3) / 0.45; g.save(); g.globalAlpha = a; g.strokeStyle = GHOST_COL; g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, r.s * 0.06, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); g.stroke(); g.restore();
      }
    };
    if (ph === 'sweep') {   // wave the open hand across, like a broom
      const k = (T * 0.45) % 1, s2 = Math.sin(k * Math.PI * 2);
      const [x, y] = P(0.5 + 0.28 * s2, 0.55 + 0.06 * Math.sin(k * Math.PI * 4));
      drawGhost(g, 'sweep', x, y, size * 1.2, a, Math.cos(k * Math.PI * 2) < 0);
      return;
    }
    if (ph === 'plaster') {   // slow circles of the flat hand spread the earth
      const k = (T * 0.35) % 1, ang = k * Math.PI * 2;
      const [x, y] = P(0.5 + 0.2 * Math.cos(ang), 0.52 + 0.16 * Math.sin(ang));
      drawGhost(g, 'plaster', x, y, size * 1.2, a);
      g.save(); g.globalAlpha = a * 0.5; g.strokeStyle = GHOST_COL; g.lineWidth = 2; g.setLineDash([6, 8]);
      const [cx, cy] = P(0.5, 0.52); g.beginPath(); g.ellipse(cx, cy, r.s * 0.2, r.s * 0.16, 0, 0, 7); g.stroke(); g.restore();
      return;
    }
    if (this.needsMaterial && this.supply <= 0) return bowl();
    if (ph === 'dots') {
      const d = this.dots.find(d => !d.on); if (!d) return;
      const [x, y] = P(d.x, d.y), k = (T * 0.8) % 1;
      drawGhost(g, k < 0.55 ? 'pinch' : 'drop', x, y - (k < 0.55 ? size * 0.25 * (1 - k / 0.55) : 0), size, a);
      if (k >= 0.55) { g.save(); g.globalAlpha = a * (1 - (k - 0.55) / 0.45); g.strokeStyle = GHOST_COL; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 6 + 18 * (k - 0.55), 0, 7); g.stroke(); g.restore(); }
      return;
    }
    if (ph === 'trace') {
      const Tk = this.tasks[this.ti]; if (!Tk) return;
      if (Tk.kind === 'tap') {
        const [x, y] = P(Tk.x, Tk.y), k = (T * 0.8) % 1;
        drawGhost(g, k < 0.55 ? 'pinch' : 'drop', x, y - (k < 0.55 ? size * 0.2 * (1 - k / 0.55) : 0), size, a);
        if (k >= 0.55) { g.save(); g.globalAlpha = a * (1 - (k - 0.55) / 0.45); g.fillStyle = GHOST_COL; g.beginPath(); g.arc(x, y, 6 + 22 * (k - 0.55), 0, 7); g.fill(); g.restore(); }
        return;
      }
      const pts = Tk.pts, from = Math.min(pts.length - 1, Tk.k || 0), span = Math.min(pts.length - 1 - from, Math.max(12, Math.round(pts.length * 0.35)));
      const k = (T * 0.55) % 1.25, e = Math.min(1, k), i = from + Math.round(span * (e * e * (3 - 2 * e)));
      const [x, y] = P(...pts[i]);
      drawGhost(g, 'point', x, y, size, a * (k > 1 ? 1 - (k - 1) * 4 : 1), (pts[Math.min(pts.length - 1, i + 1)][0] - pts[i][0]) > 0.002);
      return;
    }
    if (ph === 'free') {
      const k = (T * 0.5) % 1, ang = k * Math.PI * 2 - Math.PI / 2;
      const [x, y] = P(0.5 + 0.065 * Math.cos(ang), 0.5 + 0.065 * Math.sin(ang));
      drawGhost(g, 'point', x, y, size, a, Math.cos(ang) < 0);
      return;
    }
    if (ph === 'colour') {
      if (!this.held) return bowl(2);
      const rg = this.regions.find(q => !q.col); if (!rg) return;
      const [x, y] = P(rg.cx, rg.cy);
      drawGhost(g, 'point', x, y, size, a);
      g.save(); g.fillStyle = this.held.c;
      for (let j = 0; j < 4; j++) { const q = (T * 1.2 + j / 4) % 1; g.globalAlpha = a * (1 - q); g.beginPath(); g.arc(x + (j - 1.5) * 3, y + 6 + q * 26, 2.6, 0, 7); g.fill(); }
      g.restore();
    }
  }

  drawCursor(g, view, pt) {
    const r = wallRect(view), A = ART[this.art];
    g.save();
    if (this.phase === 'sweep' || this.phase === 'plaster') {
      g.strokeStyle = A.line; g.lineWidth = 2; g.globalAlpha = this.prepping ? 0.9 : 0.5;
      g.beginPath(); g.arc(pt.x, pt.y, r.s * (this.phase === 'sweep' ? 0.13 : 0.11), 0, 7); g.stroke();
    } else if (this.phase === 'colour') {
      g.strokeStyle = '#f3eee3'; g.lineWidth = 2; g.beginPath(); g.arc(pt.x, pt.y, 14, 0, 7); g.stroke();
      if (this.held) { g.fillStyle = this.held.c; g.beginPath(); g.arc(pt.x, pt.y, 9, 0, 7); g.fill(); }
      if (this.settle > 0) { g.strokeStyle = '#f0a830'; g.lineWidth = 3; g.beginPath(); g.arc(pt.x, pt.y, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.settle / 0.3)); g.stroke(); }
    } else {
      const on = (this.holding || this.phase === 'dots') && this.supply > 0;
      g.strokeStyle = '#f0a830'; g.lineWidth = 3; if (!on) g.setLineDash([4, 5]);
      g.beginPath(); g.arc(pt.x, pt.y, 12, 0, 7); g.stroke();
      g.setLineDash([]); g.strokeStyle = A.line; g.lineWidth = 4;
      g.beginPath(); g.arc(pt.x, pt.y, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.supply); g.stroke();
      if (this.bowlFill > 0 && this.supply < 0.95) { g.strokeStyle = '#f3eee3'; g.lineWidth = 3; g.beginPath(); g.arc(pt.x, pt.y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.bowlFill); g.stroke(); }
      if (this.dwell > 0) { g.strokeStyle = '#f0a830'; g.lineWidth = 3; g.beginPath(); g.arc(pt.x, pt.y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.dwell / 1.2)); g.stroke(); }
    }
    g.restore();
  }
}

// ---------- the kolam walkthrough, drawn from the kambi vector ----------
// reveal the real artwork through its index map: frac(i) says how much of task i is drawn (0..1)
const WALKC = {};
function revealArt(g, r, design, frac, key, tint = null, clip = null) {
  const art = artImg(design), X = indexMap(design);
  if (!(art && art.complete && art.naturalWidth) || !X.ready) return false;
  const c = WALKC[design] ||= { mask: document.createElement('canvas'), layer: document.createElement('canvas'), key: '' };
  if (c.key !== key) {
    c.key = key; c.mask.width = c.mask.height = X.n;
    const mx = c.mask.getContext('2d'), im = mx.createImageData(X.n, X.n), px = im.data, F = [];
    for (let i = 0; i < 64; i++) F.push(frac(i));
    for (let i = 0, n = X.n * X.n; i < n; i++) {
      if (!X.on[i]) continue;
      const t = X.t[i], t2 = X.t2[i];
      const on = (t !== 255 && F[t] > 0 && X.f[i] <= F[t] * 254) || (t2 !== 255 && F[t2] >= 1);
      if (on) px[i * 4 + 3] = 255;
    }
    mx.putImageData(im, 0, 0);
  }
  const S = Math.round(r.s); if (c.layer.width !== S) c.layer.width = c.layer.height = S;
  const l = c.layer.getContext('2d');
  l.globalCompositeOperation = 'source-over'; l.clearRect(0, 0, S, S); l.drawImage(art, 0, 0, S, S);
  l.globalCompositeOperation = 'destination-in'; l.drawImage(c.mask, 0, 0, S, S);
  if (tint) { l.globalCompositeOperation = 'source-atop'; l.fillStyle = tint; l.fillRect(0, 0, S, S); }
  l.globalCompositeOperation = 'source-over';
  g.save(); if (clip) { g.beginPath(); clip(g); g.clip(); } g.drawImage(c.layer, r.x, r.y, r.s, r.s); g.restore();
  return true;
}
export function drawDesignWalk(g, view, step, t) {
  const Dq = DESIGNS.kambi, Df = DESIGNS.kambi_full, A = ART.kolam;
  const r = wallRect(view); r.x = Math.max(40, Math.min(r.x, view.w * 0.62 - r.s - 40));
  g.fillStyle = '#211712'; g.fillRect(0, 0, view.w, view.h);
  g.save(); g.fillStyle = A.edge; g.beginPath(); g.roundRect(r.x - 8, r.y - 8, r.s + 16, r.s + 16, 14); g.fill(); g.restore();
  g.drawImage(texture('kolam', 512), r.x, r.y, r.s, r.s);
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3), smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const q = (x) => Math.round(x * 96) / 96;   // the mask only rebuilds when a stroke visibly grows
  // dots: clean circles, laid one by one with a soft pop
  const dots = Df.alldots, R = Math.max(3, (Df.dotR || 0.0136) * r.s);
  for (let i = 0; i < dots.length; i++) {
    const k = step === 0 ? smooth((t - i * 0.09) / 0.35) : 1; if (k <= 0) continue;
    const [a, b] = W2S(r, ...dots[i]); g.save(); g.globalAlpha = k; g.fillStyle = A.line; g.beginPath(); g.arc(a, b, R * (0.6 + 0.4 * k), 0, 7); g.fill(); g.restore();
  }
  if (step === 1) {   // the lines weave around the dots, one after another, at an even pace
    const n = Df.strokes.length, per = 0.55, T = t / per;
    const f = (i) => i < n ? q(smooth(T - i)) : 0;
    const all = T >= n;
    revealArt(g, r, 'kambi_full', all ? () => 1 : f, all ? 'all' : 'w' + Array.from({ length: n }, (_, i) => f(i)).join(','));
    if (all) { const k = smooth((T - n) / 1.2); g.save(); g.globalAlpha = k; const a = artImg('kambi'); if (a && a.complete) g.drawImage(a, r.x, r.y, r.s, r.s); g.restore(); }
  }
  if (step === 2) {   // the rules: every dot inside its own loop
    const a = artImg('kambi'); if (a && a.complete) g.drawImage(a, r.x, r.y, r.s, r.s);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    for (const [x, y] of dots) { const [a2, b] = W2S(r, x, y); g.save(); g.strokeStyle = '#f0a830'; g.globalAlpha = pulse; g.lineWidth = 2; g.beginPath(); g.arc(a2, b, R * 2.2, 0, 7); g.stroke(); g.restore(); }
  }
  if (step === 3) {   // symmetry: one quarter drawn in saffron, then it turns into the whole
    const k = q(smooth(t / 2.4)), k2 = q(smooth((t - 2.6) / 1.6));
    const cx = r.x + r.s / 2, cy = r.y + r.s / 2, big = r.s;
    const wedge = (gg) => { gg.moveTo(cx, cy); gg.lineTo(cx + big, cy - big); gg.lineTo(cx + big, cy + big); gg.closePath(); };
    const rest = (gg) => { gg.rect(r.x, r.y, r.s, r.s); gg.moveTo(cx, cy); gg.lineTo(cx + big, cy + big); gg.lineTo(cx + big, cy - big); gg.closePath(); };
    revealArt(g, r, 'kambi', () => k, 'q' + k, '#f0a830', wedge);
    if (k2 > 0) { g.save(); g.globalAlpha = k2; const a = artImg('kambi'); g.beginPath(); rest(g); g.clip('evenodd'); if (a && a.complete) g.drawImage(a, r.x, r.y, r.s, r.s); g.restore(); }
  }
}
