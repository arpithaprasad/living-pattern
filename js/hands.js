// hands.js — MediaPipe hand tracking.
// v1.5: every action has its own hand SHAPE, so the tracker can't confuse them.
//   pose 'open'  → all four fingers out        (sweep, plaster, lift the pen / stop)
//   pose 'point' → index out, the rest curled   (draw)
//   pose 'fist'  → all curled                   (grab flour / paste from a bowl)
//   pose 'pinch' → thumb + index touching       (drop a dot: pinch, then open)
//   pose 'bunch' → all five fingertips together (holding coloured powder)
//   pose 'v'     → index + middle out           (recalibrate, held 1 s)
//   burst        → 'bunch' opening to 'open' quickly (sprinkle the powder)
// A pose only counts once it has been stable for a few frames (no flicker).

import { HandLandmarker, FilesetResolver }
  from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/vision_bundle.mjs';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class Hands {
  constructor() {
    this.present = false;
    this.cursor = null;     // {x, y} normalised, already mirrored (0..1)
    this.pinching = false;
    this.openPalm = false;
    this.rub = 0; this.rubbing = false;
    this.onPinch = () => {};
    this.onSwipe = () => {};
    this._lastVideoTime = -1;
    this._trail = [];
    this._swipeCooldown = 0;
    this.pose = 'none'; this.poseSince = 0; this._raw = 'none'; this._rawN = 0;
    this.grabCount = 0; this.burstCount = 0; this.vHold = 0;
    this.rawCursor = null;   // fingertip before calibration mapping
    this.lastSeen = 0;
  }

  // the hand's shape from the 21 landmarks (P mirrored, size = wrist→middle knuckle)
  _classify(P, size, pinchD) {
    const W = P[0];
    const ext = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([t, p]) => dist(P[t], W) > dist(P[p], W) * 1.12);
    const curled = [[8, 5], [12, 9], [16, 13], [20, 17]].map(([t, m]) => dist(P[t], W) < dist(P[m], W) * 1.25);
    const tips = [4, 8, 12, 16, 20].map((i) => P[i]);
    const cx = tips.reduce((a, p) => a + p.x, 0) / 5, cy = tips.reduce((a, p) => a + p.y, 0) / 5;
    const spread = Math.max(...tips.map((p) => Math.hypot(p.x - cx, p.y - cy))) / size;
    const reach = Math.hypot(cx - W.x, cy - W.y) / size;
    const n = ext.filter(Boolean).length;
    if (spread < 0.42 && reach > 1.05) return 'bunch';
    if (pinchD < 0.34 && !(ext[1] && ext[2] && ext[3])) return 'pinch';
    if (pinchD < 0.34) return 'pinch';
    if (n === 0 && curled.filter(Boolean).length >= 3) return 'fist';
    if (ext[0] && !ext[1] && !ext[2] && !ext[3]) return 'point';
    if (ext[0] && ext[1] && !ext[2] && !ext[3]) return 'v';
    if (n >= 4 && pinchD > 0.5) return 'open';
    return 'other';
  }

  async init() {
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO', numHands: 1,
      minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { this.lm = await HandLandmarker.createFromOptions(fileset, opts('GPU')); }
    catch { this.lm = await HandLandmarker.createFromOptions(fileset, opts('CPU')); }
  }

  update(video, now) {
    if (!this.lm || video.readyState < 2 || video.currentTime === this._lastVideoTime) return;
    this._lastVideoTime = video.currentTime;
    const res = this.lm.detectForVideo(video, now);
    const h = res.landmarks && res.landmarks[0];
    if (!h) { this.cursor = null; this.present = false; this.pinching = false; this.rub = 0; this.rubbing = false; this._trail = []; this.pose = 'none'; this._raw = 'none'; this.vHold = 0; return; }
    this.lastSeen = now;
    this.present = true;

    // mirror x so it matches the selfie view
    const P = h.map(p => ({ x: 1 - p.x, y: p.y }));
    const size = dist(P[0], P[9]) || 0.1;                 // wrist → middle knuckle
    const pinchD = dist(P[4], P[8]) / size;

    // the cursor follows the index fingertip; while the fingers are curled
    // (fist, bunch, pinch) it follows where that fingertip would be, so
    // grabbing or pinching doesn't make the cursor jump
    const shaped = this.pose === 'fist' || this.pose === 'bunch' || this.pose === 'pinch';
    const target = shaped
      ? { x: P[5].x + (P[5].x - P[0].x) * 0.8, y: P[5].y + (P[5].y - P[0].y) * 0.8 }
      : { x: P[8].x, y: P[8].y };
    this.rawCursor = target;
    // One Euro filter: strong smoothing when the hand is nearly still (kills
    // tremor and tracker noise, which calibration would otherwise magnify),
    // light smoothing when it moves fast (so drawing doesn't lag)
    const dtc = Math.min(0.1, Math.max(0.008, (now - (this._ct || now - 16)) / 1000)); this._ct = now;
    if (!this.cursor) { this.cursor = { ...target }; this._dx = 0; this._dy = 0; }
    else {
      const a = (fc) => 1 / (1 + 1 / (2 * Math.PI * fc * dtc));
      const ad = a(1.0);
      this._dx += ((target.x - this.cursor.x) / dtc - this._dx) * ad;
      this._dy += ((target.y - this.cursor.y) / dtc - this._dy) * ad;
      const speed = Math.hypot(this._dx, this._dy);
      const k = a(Hands.SMOOTH.min + Hands.SMOOTH.beta * speed);
      this.cursor = { x: this.cursor.x + (target.x - this.cursor.x) * k, y: this.cursor.y + (target.y - this.cursor.y) * k };
    }

    // pinching drags the index tip toward the thumb, so report where the
    // finger was pointing just *before* the pinch started
    this._hist = (this._hist || []).filter((e) => now - e.t < 400);
    this._hist.push({ t: now, c: this.cursor, d: pinchD });
    // pinch with hysteresis; pinchCursor = where the finger pointed just
    // *before* the pinch closed (pinching drags the tip toward the thumb)
    if (!this.pinching && pinchD < 0.34) {
      this.pinching = true;
      const before = this._hist.find((e) => now - e.t <= 250 && e.d > 0.45) || this._hist[0];
      this.pinchCursor = before ? before.c : this.cursor;
      this.onPinch(this.pinchCursor);
    }
    else if (this.pinching && pinchD > 0.5) { this.pinching = false; this.pinchCursor = null; }

    // rubbing: the thumb tip sliding against the fingertips (to crumble
    // coloured powder). Measured as the thumb's speed relative to the index /
    // middle fingertips, while it stays close to them.
    const ref = { x: (P[8].x + P[12].x) / 2, y: (P[8].y + P[12].y) / 2 };
    const rel = { x: (P[4].x - ref.x) / size, y: (P[4].y - ref.y) / size };
    const close = Math.hypot(rel.x, rel.y) < 0.75;
    if (this._rel && this._relT) {
      const dt = Math.max(0.016, (now - this._relT) / 1000);
      const v = Math.hypot(rel.x - this._rel.x, rel.y - this._rel.y) / dt;
      this.rub += ((close ? Math.min(v, 6) : 0) - this.rub) * 0.3;
    }
    this._rel = rel; this._relT = now;
    this.rubbing = this.rub > 0.9;
    this.pinchD = pinchD;

    // open palm = four fingertips well away from the wrist
    const ext = [[8, 6], [12, 10], [16, 14], [20, 18]]
      .filter(([tip, pip]) => dist(P[tip], P[0]) > dist(P[pip], P[0]) * 1.12).length;
    this.openPalm = ext >= 4 && pinchD > 0.5;

    // pose, debounced: the same raw shape for 3 video frames in a row
    const raw = this._classify(P, size, pinchD);
    this._rawN = raw === this._raw ? this._rawN + 1 : 1; this._raw = raw;
    if (raw !== this.pose && this._rawN >= Hands.SMOOTH.poseFrames && raw !== 'other') {
      const prev = this.pose, prevSince = this.poseSince;
      this.pose = raw; this.poseSince = now;
      if (raw === 'fist') this.grabCount++;
      // burst: powder held in bunched fingers, then flung open quickly
      if (raw === 'open' && (prev === 'bunch' || (this._lastBunch && now - this._lastBunch < 450))) this.burstCount++;
      if (prev === 'bunch') this._lastBunch = now;
    }
    if (this.pose === 'bunch') this._lastBunch = now;
    this.vHold = this.pose === 'v' ? (now - this.poseSince) / 1000 : 0;

    // swipe: open palm travels > 35% of the frame sideways within 400 ms
    this._trail.push({ t: now, x: P[9].x, y: P[9].y });
    while (this._trail.length && now - this._trail[0].t > 400) this._trail.shift();
    if (this.openPalm && now > this._swipeCooldown && this._trail.length > 3) {
      const a = this._trail[0], b = this._trail[this._trail.length - 1];
      if (Math.abs(b.x - a.x) > 0.35 && Math.abs(b.y - a.y) < 0.2) {
        this._swipeCooldown = now + 1200; this._trail = [];
        this.onSwipe(b.x > a.x ? 1 : -1);
      }
    }
  }
}
// tuning: ?smooth=2 = steadier, ?smooth=0.5 = snappier
{ const f = +(new URLSearchParams(location.search).get('smooth') || 1); Hands.SMOOTH = { min: 0.9 / f, beta: 3 / f, poseFrames: 4 }; }
