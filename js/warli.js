// warli.js — the second art form: Warli wall painting (Palghar / Thane, Maharashtra).
// Same hand vocabulary as the kolam:
//   open palm, moving   → plaster the wall (earth, then red ochre geru)
//   fist over the bowl  → dip the bamboo stick in rice paste
//   point               → paint with the stick
//   pinch, then open    → tap a dot
// Coordinates are wall-normalised (0..1 on a square wall panel).

// the plastered wall, textured, with a painted border (same art as the Level 1 tile)
const WALL = typeof Image !== 'undefined' ? Object.assign(new Image(), { src: 'assets/tiles/warli-wall.jpg' }) : null;
// the module's own designs, so the walkthrough shows exactly what you'll paint
let DZ = null; if (typeof fetch !== 'undefined') fetch('assets/designs.json').then(r => r.json()).then(d => { DZ = d; }).catch(() => {});
const CIRCLE_ART = typeof Image !== 'undefined' ? Object.assign(new Image(), { src: 'assets/art/circle.png' }) : null;
const PASTE = '#f1e9d6', GERU = '#8a3a22', EARTH = '#6e4a30', RAW = '#5a3d2a';

// ---------- shapes ----------
function circle(cx, cy, r, n = 40) { const P = []; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + i / n * Math.PI * 2; P.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return P; }
function poly(pts, step = 0.012) {
  const P = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 1; k <= n; k++) P.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]);
  }
  return P;
}
// one Warli person: circle head, two triangles meeting at the waist, stick limbs
export function figureParts(cx, cy, s, pose = 0) {
  const X = (x) => cx + x * s, Y = (y) => cy + y * s;
  const armL = pose === 1 ? [[-0.1, -0.16], [-0.26, -0.06], [-0.34, 0.02]] : [[-0.1, -0.16], [-0.24, -0.04], [-0.2, 0.08]];
  const armR = pose === 1 ? [[0.1, -0.16], [0.26, -0.06], [0.34, 0.02]] : [[0.1, -0.16], [0.24, -0.28], [0.3, -0.4]];
  return [
    { key: 'head', pts: circle(X(0), Y(-0.36), 0.075 * s) },
    { key: 'torso', pts: poly([[-0.13, -0.24], [0.13, -0.24], [0, 0.02], [-0.13, -0.24]].map(([x, y]) => [X(x), Y(y)])) },
    { key: 'hips', pts: poly([[0, 0.02], [0.13, 0.26], [-0.13, 0.26], [0, 0.02]].map(([x, y]) => [X(x), Y(y)])) },
    { key: 'arms', pts: poly(armL.map(([x, y]) => [X(x), Y(y)])), pts2: poly(armR.map(([x, y]) => [X(x), Y(y)])) },
    { key: 'legs', pts: poly([[-0.06, 0.26], [-0.1, 0.46]].map(([x, y]) => [X(x), Y(y)])), pts2: poly([[0.06, 0.26], [0.1, 0.46]].map(([x, y]) => [X(x), Y(y)])) },
  ];
}
function spiral() {
  const P = [], turns = 1.35, n = 260;
  for (let i = 0; i <= n; i++) { const t = i / n, a = -Math.PI / 2 + t * turns * Math.PI * 2, r = 0.13 + t * 0.27; P.push([0.5 + Math.cos(a) * r, 0.53 + Math.sin(a) * r]); }
  return P;
}

// ---------- drawing helpers ----------
export function wallRect(view) {
  const s = Math.min(view.w * 0.62, view.h * 0.8);
  return { x: (view.w - s) / 2, y: (view.h - s) / 2 + view.h * 0.02, s };
}
const W2S = (r, x, y) => [r.x + x * r.s, r.y + y * r.s];
function stroke(g, r, pts, w, alpha = 1, seed = 1) {
  if (pts.length < 2) return;
  g.save(); g.globalAlpha = alpha; g.strokeStyle = PASTE; g.lineCap = 'round'; g.lineJoin = 'round';
  // chewed-bamboo stroke: two slightly offset passes, the second thinner and broken
  g.lineWidth = w; g.beginPath();
  pts.forEach(([x, y], i) => { const [a, b] = W2S(r, x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke();
  g.globalAlpha = alpha * 0.35; g.lineWidth = w * 0.45; g.beginPath();
  pts.forEach(([x, y], i) => { const j = Math.sin(i * 1.7 + seed) * w * 0.25; const [a, b] = W2S(r, x, y); i ? g.lineTo(a + j, b - j) : g.moveTo(a + j, b - j); }); g.stroke();
  g.restore();
}
export function drawFigure(g, r, cx, cy, s, pose = 0, w = 3) {
  for (const p of figureParts(cx, cy, s, pose)) {
    if (p.key === 'torso' || p.key === 'hips') {
      g.save(); g.fillStyle = PASTE; g.beginPath(); p.pts.forEach(([x, y], i) => { const [a, b] = W2S(r, x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.fill(); g.restore();
    } else if (p.key === 'head') {
      const [a, b] = W2S(r, cx, cy - 0.36 * s); g.save(); g.fillStyle = PASTE; g.beginPath(); g.arc(a, b, 0.075 * s * r.s, 0, 7); g.fill(); g.restore();
    } else { stroke(g, r, p.pts, w); if (p.pts2) stroke(g, r, p.pts2, w); }
  }
}
function tarpaPlayer(g, r, w) {
  drawFigure(g, r, 0.5, 0.52, 0.14, 0, w);
  stroke(g, r, poly([[0.5, 0.47], [0.57, 0.43], [0.62, 0.4]]), w * 1.6);
  const [a, b] = W2S(r, 0.63, 0.395); g.save(); g.fillStyle = PASTE; g.beginPath(); g.arc(a, b, r.s * 0.016, 0, 7); g.fill(); g.restore();
}

// ---------- the module ----------
export class Warli {
  constructor(level) {
    this.level = level; this.t = 0; this.events = [];
    this.supply = 0; this.dipped = false; this.bowl = [1.12, 0.5];       // beside the wall, at elbow height: easy to reach
    this.coatCells = new Float32Array(24 * 24); this.coat = 0;
    this.layers = [null, null];             // offscreen plaster coats
    this.strokes = [];                      // finished paste strokes (wall coords)
    this.cur = null;                        // stroke in progress
    if (level === 1) { this.phases = ['earth', 'geru', 'done']; }
    if (level === 2) {
      this.phases = ['paint', 'done'];
      const parts = figureParts(0.5, 0.5, 0.95, 1);
      this.guides = [];
      for (const p of parts) { this.guides.push({ key: p.key, pts: p.pts, k: 0 }); if (p.pts2) this.guides.push({ key: p.key + '2', pts: p.pts2, k: 0 }); }
    }
    if (level === 3) {
      this.phases = ['spiral', 'dots', 'done'];
      this.guides = [{ key: 'spiral', pts: spiral(), k: 0 }];
      this.dancers = [];
      this.marks = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; this.marks.push({ x: 0.5 + Math.cos(a) * 0.47, y: 0.53 + Math.sin(a) * 0.43, on: false }); }
    }
    this.line = 0; this.phase = this.phases[0];
    this.plastered = level !== 1;
  }
  emit(e) { this.events.push(e); }
  _next() { this.phase = this.phases[this.phases.indexOf(this.phase) + 1]; this.t = 0; this.emit({ type: 'phase', phase: this.phase }); }
  get needsPaste() { return this.phase === 'paint' || this.phase === 'spiral'; }
  get progress() {
    if (this.phase === 'earth' || this.phase === 'geru') return this._covered || 0;
    if (this.phase === 'dots') return this.marks.filter(m => m.on).length / this.marks.length;
    if (!this.guides) return 1;
    const tot = this.guides.reduce((a, g) => a + g.pts.length, 0), got = this.guides.reduce((a, g) => a + g.k, 0);
    return got / tot;
  }

  update(dt, pt, view, inp) {
    this.events = []; this.t += dt; this.inp = inp;
    const r = wallRect(view);
    const c = pt ? [(pt.x - r.x) / r.s, (pt.y - r.y) / r.s] : null;
    this.c = c;
    // bowl of rice paste: a fist over it (or, with a mouse, a click or a short hover)
    if (this.needsPaste && c) {
      const nearBowl = Math.hypot(c[0] - this.bowl[0], c[1] - this.bowl[1]) < 0.12;
      this.bowlHover = nearBowl ? (this.bowlHover || 0) + dt : 0;
      if (nearBowl && (inp.grab || (!inp.hand && this.bowlHover > 0.6) || (inp.hand && inp.pose === 'fist' && this.bowlHover > 0.4)) && this.supply < 0.95) {
        this.supply = 1; this.emit({ type: 'dip', grab: !!inp.grab });
      }
    }
    if (this.phase === 'earth' || this.phase === 'geru') this._plaster(dt, c, inp);
    else if (this.phase === 'paint' || this.phase === 'spiral') this._paint(dt, c, inp);
    else if (this.phase === 'dots') this._dots(dt, c, inp);
    return this.events;
  }

  _plaster(dt, c, inp) {
    const on = inp.hand ? inp.pose === 'open' : inp.mouseDown;
    this.plastering = false;
    if (c && on && this.last) {
      const d = Math.hypot(c[0] - this.last[0], c[1] - this.last[1]);
      if (d > 0.002 && d < 0.2) {
        this.plastering = true;
        const R = 0.11, N = 24;
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
          const x = (i + 0.5) / N, y = (j + 0.5) / N, q = Math.hypot(x - c[0], y - c[1]);
          if (q < R) this.coatCells[j * N + i] = Math.min(1, this.coatCells[j * N + i] + d * 9 * (1 - q / R));
        }
        (this.dabs ||= []).push([c[0], c[1], d]);
      }
    }
    this.last = c;
    let s = 0; for (const v of this.coatCells) s += v; this._covered = s / this.coatCells.length;
    if (this._covered > 0.86) {
      this.coat++; this.emit({ type: 'coat', coat: this.coat });
      this.coatCells.fill(0); this._covered = 0; this.dabs = [];
      this.layers[this.coat - 1] = 'full';
      this._next();
    }
  }

  _paint(dt, c, inp) {
    const g = this.guides[this.line]; if (!g) return;
    const on = inp.hand ? inp.pose === 'point' : inp.mouseDown;
    this.holding = on;
    this.farFrom = false;
    if (!c || !on) { if (this.cur) { this.cur = null; } return; }
    if (this.supply <= 0) { if (!this._emptyShown) { this.emit({ type: 'empty' }); this._emptyShown = true; } return; }
    this._emptyShown = false;
    // advance along the guide: look a little way ahead of where you are
    const tol = this.phase === 'spiral' ? 0.06 : 0.05;
    let best = -1, bd = tol;
    for (let k = g.k; k < Math.min(g.pts.length, g.k + 9); k++) { const d = Math.hypot(g.pts[k][0] - c[0], g.pts[k][1] - c[1]); if (d < bd) { bd = d; best = k; } }
    if (best < 0) { this.farFrom = Math.hypot(g.pts[g.k][0] - c[0], g.pts[g.k][1] - c[1]) > tol * 2; return; }
    if (g.k === 0 && best >= 0) this.emit({ type: 'lineStart', line: this.line, key: g.key });
    const was = g.k; g.k = Math.max(g.k, best + 1);
    this.supply = Math.max(0, this.supply - (g.k - was) * (this.phase === 'spiral' ? 0.006 : 0.012));
    // tarpa: a dancer joins the circle every few steps along the spiral
    if (this.phase === 'spiral') {
      const every = 17;
      while (this.dancers.length < Math.floor(g.k / every)) {
        const p = g.pts[Math.min(g.pts.length - 1, (this.dancers.length + 1) * every)];
        const rr = Math.hypot(p[0] - 0.5, p[1] - 0.53);
        this.dancers.push({ x: p[0], y: p[1] - 0.02, s: 0.06 + rr * 0.11, born: this.t });
        this.emit({ type: 'dancer', n: this.dancers.length });
      }
    }
    if (g.k >= g.pts.length - 1) {
      g.k = g.pts.length;
      this.emit({ type: 'lineDone', line: this.line, of: this.guides.length, key: g.key });
      this.line++;
      if (this.line >= this.guides.length) this._next();
    }
  }

  _dots(dt, c, inp) {
    if (!c) return;
    let m = null, md = 0.06;
    for (const k of this.marks) { if (k.on) continue; const d = Math.hypot(k.x - c[0], k.y - c[1]); if (d < md) { md = d; m = k; } }
    this.target = m;
    this.dwell = m && m === this._lastTarget ? (this.dwell || 0) + dt : 0; this._lastTarget = m;
    const tap = inp.pinchEnd || inp.click || this.dwell > 1.4;
    if (m && tap) { m.on = true; this.dwell = 0; this.emit({ type: 'dot', x: m.x, y: m.y }); if (this.marks.every(k => k.on)) this._next(); }
  }

  undo() {
    if (this.phase === 'paint' && this.guides[this.line] && this.guides[this.line].k > 0) { this.guides[this.line].k = 0; this.emit({ type: 'undo' }); return true; }
    return false;
  }

  // ---------- drawing ----------
  draw(g, view, now) {
    const r = wallRect(view);
    // the hut wall around the panel
    g.fillStyle = '#2a1a12'; g.fillRect(0, 0, view.w, view.h);
    g.save(); g.fillStyle = RAW; g.beginPath(); g.roundRect(r.x - 6, r.y - 6, r.s + 12, r.s + 12, 10); g.fill(); g.restore();
    // plaster coats
    const coats = this.level === 1 ? this.coat : 2;
    if (coats >= 1) { g.fillStyle = EARTH; g.fillRect(r.x, r.y, r.s, r.s); }
    if (coats >= 2) { if (WALL && WALL.complete && WALL.naturalWidth) g.drawImage(WALL, r.x, r.y, r.s, r.s); else { g.fillStyle = GERU; g.fillRect(r.x, r.y, r.s, r.s); } }
    if (this.dabs && this.dabs.length) {
      g.save(); g.fillStyle = this.phase === 'earth' ? EARTH : GERU; g.beginPath(); g.rect(r.x, r.y, r.s, r.s); g.clip();
      for (const [x, y, d] of this.dabs) { const [a, b] = W2S(r, x, y); g.globalAlpha = 0.5; g.beginPath(); g.ellipse(a, b, r.s * 0.09, r.s * 0.075, x * 9, 0, 7); g.fill(); }
      g.restore();
    }
    // grain
    g.save(); g.globalAlpha = 0.08; g.fillStyle = '#000';
    for (let i = 0; i < 140; i++) { const x = (Math.sin(i * 91.7) * 0.5 + 0.5) * r.s, y = (Math.sin(i * 37.3) * 0.5 + 0.5) * r.s; g.fillRect(r.x + x, r.y + y, 2, 2); }
    g.restore();
    const w = Math.max(2.5, r.s * 0.007);

    if (this.level === 2) {
      for (let i = 0; i < this.guides.length; i++) {
        const gd = this.guides[i];
        if (i >= this.line) { g.save(); g.setLineDash([6, 8]); g.globalAlpha = i === this.line ? 0.6 : 0.18; stroke(g, r, gd.pts, w * 0.6, 1); g.restore(); }
        stroke(g, r, gd.pts.slice(0, gd.k), w * 1.3, 1, i);
      }
      if (this.phase === 'done') drawFigure(g, r, 0.5, 0.5, 0.95, 1, w * 1.3);
    }
    if (this.level === 3) {
      const sp = this.guides[0];
      if (this.phase === 'spiral') { g.save(); g.setLineDash([6, 8]); g.globalAlpha = 0.35; stroke(g, r, sp.pts.slice(sp.k), w * 0.6); g.restore(); }
      tarpaPlayer(g, r, w);
      // hands linked along the spiral
      const ds = this.dancers;
      for (let i = 0; i < ds.length; i++) {
        const d = ds[i], a = Math.min(1, (this.t - d.born) * 3 + (this.phase !== 'spiral' ? 1 : 0));
        g.save(); g.globalAlpha = a; drawFigure(g, r, d.x, d.y, d.s, 1, w * 0.8); g.restore();
        if (i) {
          // join the nearest pair of hands
          const p = ds[i - 1], H = (q) => [[q.x - 0.34 * q.s, q.y + 0.02 * q.s], [q.x + 0.34 * q.s, q.y + 0.02 * q.s]];
          let best = null, bd = 9; for (const a of H(p)) for (const b of H(d)) { const dd = Math.hypot(a[0] - b[0], a[1] - b[1]); if (dd < bd) { bd = dd; best = [a, b]; } }
          stroke(g, r, best, w * 0.7);
        }
      }
      if (this.phase === 'dots' || this.phase === 'done') {
        for (const m of this.marks) {
          const [a, b] = W2S(r, m.x, m.y);
          g.save();
          if (m.on) { g.fillStyle = PASTE; g.beginPath(); g.arc(a, b, r.s * 0.012, 0, 7); g.fill(); }
          else { g.strokeStyle = PASTE; g.globalAlpha = m === this.target ? 0.9 : 0.4; g.lineWidth = 2; g.setLineDash([3, 4]); g.beginPath(); g.arc(a, b, r.s * 0.02, 0, 7); g.stroke(); }
          g.restore();
        }
      }
    }
    // the paste bowl
    if (this.needsPaste) {
      const [a, b] = W2S(r, this.bowl[0], this.bowl[1]), R = r.s * 0.06;
      g.save(); g.fillStyle = '#3a241a'; g.beginPath(); g.ellipse(a, b, R, R * 0.6, 0, 0, 7); g.fill();
      g.fillStyle = PASTE; g.globalAlpha = 0.9; g.beginPath(); g.ellipse(a, b - R * 0.12, R * 0.8, R * 0.42, 0, 0, 7); g.fill();
      g.globalAlpha = 1; g.strokeStyle = '#c9a36a'; g.lineWidth = 3; g.beginPath(); g.moveTo(a + R * 0.2, b - R * 0.3); g.lineTo(a + R * 1.1, b - R * 1.3); g.stroke();
      g.restore();
    }
  }

  drawCursor(g, view, pt) {
    const r = wallRect(view);
    g.save();
    if (this.phase === 'earth' || this.phase === 'geru') {
      g.strokeStyle = PASTE; g.lineWidth = 2; g.globalAlpha = this.plastering ? 0.9 : 0.5;
      g.beginPath(); g.arc(pt.x, pt.y, r.s * 0.11, 0, 7); g.stroke();
    } else if (this.needsPaste) {
      const on = this.holding && this.supply > 0;
      g.strokeStyle = '#f2b23c'; g.lineWidth = 3; if (!on) g.setLineDash([4, 5]);
      g.beginPath(); g.arc(pt.x, pt.y, 12, 0, 7); g.stroke();
      // paste left on the stick
      g.setLineDash([]); g.strokeStyle = PASTE; g.lineWidth = 4;
      g.beginPath(); g.arc(pt.x, pt.y, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.supply); g.stroke();
    } else {
      g.strokeStyle = PASTE; g.lineWidth = 2; g.beginPath(); g.arc(pt.x, pt.y, 10, 0, 7); g.stroke();
      if (this.target && this.dwell > 0) { g.lineWidth = 3; g.beginPath(); g.arc(pt.x, pt.y, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.dwell / 1.4)); g.stroke(); }
    }
    g.restore();
  }
}

// small preview for the level picker
export function warliThumb(c, level) {
  const g = c.getContext('2d'), r = { x: 0, y: (c.height - c.width) / 2, s: c.width };
  g.fillStyle = level === 1 ? EARTH : GERU; g.fillRect(0, 0, c.width, c.height);
  if (level === 1) { g.fillStyle = GERU; g.beginPath(); g.ellipse(c.width * 0.55, c.height * 0.55, c.width * 0.42, c.height * 0.36, 0.4, 0, 7); g.fill(); }
  if (level === 2) drawFigure(g, r, 0.5, 0.52, 0.9, 1, 4);
  if (level === 3) { tarpaPlayer(g, r, 2.5); const sp = spiral(); for (let i = 17; i < sp.length; i += 17) { const [x, y] = sp[i]; drawFigure(g, r, x, y - 0.02, 0.06 + Math.hypot(x - 0.5, y - 0.53) * 0.11, 1, 1.6); } }
}

// ---------- walkthrough: how Warli is painted (drawn behind the explore card) ----------
export function drawWalk(g, view, step, t) {
  const r = wallRect(view); r.x = Math.max(40, Math.min(r.x, view.w * 0.62 - r.s - 40));   // leave room for the card on the right
  const w = Math.max(2.5, r.s * 0.007);
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  g.fillStyle = '#2a1a12'; g.fillRect(0, 0, view.w, view.h);
  g.fillStyle = RAW; g.fillRect(r.x, r.y, r.s, r.s);
  // step 0: the coats go on, left to right
  const coat = step === 0 ? ease(t / 2.5) : 1, geru = step === 0 ? ease((t - 2.5) / 2.5) : 1;
  g.fillStyle = EARTH; g.fillRect(r.x, r.y, r.s * coat, r.s);
  if (geru >= 1 && WALL && WALL.complete && WALL.naturalWidth) g.drawImage(WALL, r.x, r.y, r.s, r.s); else { g.fillStyle = GERU; g.fillRect(r.x, r.y, r.s * geru, r.s); }
  if (step === 1) {
    const cx = r.x + r.s * 0.5, cy = r.y + r.s * 0.58, R = r.s * 0.16;
    g.fillStyle = '#3a241a'; g.beginPath(); g.ellipse(cx, cy, R, R * 0.55, 0, 0, 7); g.fill();
    g.fillStyle = PASTE; g.beginPath(); g.ellipse(cx, cy - R * 0.1, R * 0.8, R * 0.38, 0, 0, 7); g.fill();
    const dip = Math.sin(t * 2) * 0.06;
    g.strokeStyle = '#c9a36a'; g.lineWidth = 8; g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx + R * 0.1, cy - R * (0.2 - dip)); g.lineTo(cx + R * 1.2, cy - R * (1.9 - dip)); g.stroke();
    g.strokeStyle = PASTE; g.lineWidth = 10; g.beginPath(); g.moveTo(cx + R * 0.1, cy - R * (0.2 - dip)); g.lineTo(cx + R * 0.25, cy - R * (0.42 - dip)); g.stroke();
  }
  if (step === 2) {
    const k = ease(t / 1.2), k2 = ease((t - 1.2) / 1.2), k3 = ease((t - 2.4) / 1.2);
    const circ = circle(0.22, 0.5, 0.11); stroke(g, r, circ.slice(0, Math.ceil(circ.length * k)), w * 1.4);
    const tri = poly([[0.5, 0.38], [0.61, 0.6], [0.39, 0.6], [0.5, 0.38]]); stroke(g, r, tri.slice(0, Math.ceil(tri.length * k2)), w * 1.4);
    const sq = poly([[0.68, 0.39], [0.89, 0.39], [0.89, 0.6], [0.68, 0.6], [0.68, 0.39]]); stroke(g, r, sq.slice(0, Math.ceil(sq.length * k3)), w * 1.4);
  }
  if (step === 3 && DZ && DZ.dancer) {   // the Level 1 dancer: dab the shapes, then the limbs
    const d = DZ.dancer, S = 0.62, m = ([x, y]) => [0.5 + (x - 0.5) * S, 0.54 + (y - 0.5) * S];
    const W2 = (p) => [r.x + p[0] * r.s, r.y + p[1] * r.s];
    let i = 0;
    for (const tp of d.taps) {
      const k = ease(t * 1.4 - i * 0.6); i++; if (k <= 0) continue;
      g.save(); g.globalAlpha = k; g.fillStyle = PASTE; g.beginPath(); tp.poly.map(m).map(W2).forEach(([a, b], j) => j ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath(); g.fill(); g.restore();
    }
    for (const st of d.strokes) {
      const k = ease(t * 1.4 - i * 0.6); i++; if (k <= 0) continue;
      const pts = st.pts.map(m), n = Math.max(2, Math.ceil(pts.length * k));
      g.save(); g.strokeStyle = PASTE; g.lineWidth = Math.max(3, d.w * S * r.s); g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); pts.slice(0, n).map(W2).forEach(([a, b], j) => j ? g.lineTo(a, b) : g.moveTo(a, b)); g.stroke(); g.restore();
    }
  }
  if (step === 4 && CIRCLE_ART && CIRCLE_ART.complete && CIRCLE_ART.naturalWidth) {   // the Level 2 circle dance, joining hands all the way round
    const k = ease(t / 3.5), cx = r.x + r.s / 2, cy = r.y + r.s / 2;
    g.save(); g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r.s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); g.closePath(); g.clip();
    g.drawImage(CIRCLE_ART, r.x, r.y, r.s, r.s); g.restore();
  }
}
