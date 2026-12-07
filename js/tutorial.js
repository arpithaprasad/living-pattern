// tutorial.js — the gesture warm-up (hands only, v1.4).
// Four tiles, one gesture each, in the order the levels use them:
//   Sweep · Drop a dot · Draw · Sprinkle colour
// Each tile fills as the camera sees the gesture, turns peacock with a ✓,
// and the next one lights up. With a mouse every gesture has a stand-in.

import { demoHTML } from './demos.js';
import { COPY } from './content.js';

const STEPS = COPY.warmup.steps;   // [{ key, name, how, mouse, why }]

export class Tutorial {
  constructor(root, { onDone, onPass }) {
    this.root = root;
    this.onDone = onDone;
    this.onPass = onPass || (() => {});
    this.active = false;
    this.handsReady = false;
    this.handsFailed = false;
    this.step = 0;
    root.querySelector('#tut-skip').onclick = () => this.finish(true);
    root.querySelector('#tut-next').onclick = () => (this.step >= STEPS.length ? this.finish(false) : this.skipStep());
    this.build();
  }

  build() {
    const $ = (s) => this.root.querySelector(s);
    $('#tut-title').textContent = COPY.warmup.title;
    $('#tut-text').textContent = COPY.warmup.sub;
    $('#tut-skip').textContent = COPY.warmup.skip;
    $('#tut-tiles').innerHTML = STEPS.map((s, i) => `
      <div class="lp-gesture" data-i="${i}">
        ${demoHTML(s.key)}
        <div class="lp-gesture__name">${s.name}</div>
        <div class="lp-gesture__how">${s.how}</div>
        <div class="lp-gesture__bar"><span></span></div>
      </div>`).join('');
    this.tiles = [...this.root.querySelectorAll('.lp-gesture')];
  }

  start() {
    this.active = true; this.step = 0; this.t0 = performance.now(); this.times = [];
    this.reset();
    this.render();
    this.root.classList.add('show');
  }

  reset() {
    this.prog = 0; this.stepT = 0; this.last = null; this.drops = 0; this.lastBursts = undefined;
    this.wasPinch = false; this.passed = false;
  }

  render() {
    this.tiles.forEach((t, i) => {
      t.classList.toggle('lp-gesture--done', i < this.step);
      t.classList.toggle('is-current', i === this.step);
      t.classList.toggle('is-next', i > this.step);
      t.querySelector('.lp-gesture__bar span').style.width = i < this.step ? '100%' : '0%';
    });
    const all = this.step >= STEPS.length;
    const nx = this.root.querySelector('#tut-next');
    nx.textContent = all ? COPY.warmup.go : COPY.warmup.skipOne;
    nx.classList.toggle('lp-btn--quiet', !all);
    this.root.querySelector('#tut-count').textContent = all ? COPY.warmup.allDone : `${this.step + 1} / ${STEPS.length}`;
    this.status(all ? COPY.warmup.ready : '');
  }

  status(text, ok = false) {
    const el = this.root.querySelector('#tut-status');
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('ok', ok);
  }

  pass(how = 'gesture') {
    if (this.passed) return;
    this.passed = true;
    const s = STEPS[this.step];
    this.times.push(`${s.key} ${((performance.now() - this.t0) / 1000).toFixed(1)}s${how === 'gesture' ? '' : ' (' + how + ')'}`);
    this.onPass(s.key, how);
    this.tiles[this.step].querySelector('.lp-gesture__bar span').style.width = '100%';
    this.status(COPY.warmup.nice, true);
    setTimeout(() => {
      if (!this.active) return;
      this.step++; this.reset(); this.render();
    }, 900);
  }

  skipStep() { if (this.step < STEPS.length) this.pass('skipped'); }

  finish(skipped) {
    if (!this.active) return;
    this.active = false;
    this.root.classList.remove('show');
    const missed = this.times.filter((t) => t.includes('(skipped)')).map((t) => t.split(' ')[0]);
    this.summary = { skipped: skipped && this.step < STEPS.length ? STEPS[this.step].key : null, missed,
                     secs: (performance.now() - this.t0) / 1000, times: this.times.join(' · ') };
    this.onDone(this.summary);
  }

  // with a mouse, each click is a dot (counted on release, so a quick click is never missed)
  mouseUp() {
    const k = this.active && !this.passed && STEPS[this.step] && STEPS[this.step].key;
    if (k === 'dot' || k === 'burst') this.drops++;
    if (k === 'grab') this.prog = 1;
  }

  // a swipe event from the hand tracker counts as a sweep straight away
  swiped(dir = 0) { const k = this.active && STEPS[this.step] && STEPS[this.step].key; if (k === 'sweep' || (k === 'undo' && dir <= 0)) this.pass(); }
  undoKey() { if (this.active && STEPS[this.step] && STEPS[this.step].key === 'undo') this.pass(); }

  // every frame. inp: { hand, cursor:{x,y} 0..1 of the screen, pinching, open, rubbing, mouseDown }
  update(dt, now, inp) {
    if (!this.active || this.passed || this.step >= STEPS.length) return;
    const s = STEPS[this.step];
    this.stepT += dt;
    const c = inp.cursor, moved = c && this.last ? Math.hypot(c.x - this.last.x, c.y - this.last.y) : 0;
    const dx = c && this.last ? Math.abs(c.x - this.last.x) : 0;
    this.last = c;
    const hand = inp.hand;
    let gain = 0;

    if (s.key === 'sweep') {
      // an open hand travelling sideways (or, with a mouse, just moving across)
      if (hand ? inp.pose === 'open' : !!c) gain = dx / 0.9;
    } else if (s.key === 'grab') {
      // a fist, held for a moment
      if (hand) gain = inp.pose === 'fist' ? dt / 0.4 : 0;
    } else if (s.key === 'dot') {
      // a pinch that opens again = one dot. Two dots and you have it.
      this.handActive = hand;
      if (hand) { const p = inp.pose === 'pinch'; if (this.wasPinch && !p) this.drops++; this.wasPinch = p; }
      this.prog = this.drops / 2;
    } else if (s.key === 'draw') {
      // point while the hand moves: the flour trails behind
      if (hand ? inp.pose === 'point' : inp.mouseDown) gain = moved / 0.4;
    } else if (s.key === 'pour') {
      // a pointing finger held still: the powder pours
      if (hand ? inp.pose === 'point' : !!c) gain = moved < 0.012 ? dt / 1.0 : 0;
      else this.prog = Math.max(0, this.prog - dt);
    } else if (s.key === 'undo') {
      // the hand tracker's leftward wave calls swiped(); with a mouse, Z
      gain = 0;
    }
    if (s.key !== 'dot' && s.key !== 'burst') this.prog = Math.min(1, this.prog + gain);
    this.tiles[this.step].querySelector('.lp-gesture__bar span').style.width = `${Math.round(this.prog * 100)}%`;
    if (this.prog >= 1) { this.pass(); return; }

    // what to say under the tiles
    const W = COPY.warmup;
    if (!this.handsReady && !this.handsFailed) this.status(W.waking);
    else if (this.handsFailed) this.status(s.mouse);
    else if (!hand) this.status(this.stepT > 2 ? W.showHand : '');
    else if (s.key === 'sweep' && inp.pose !== 'open') this.status(W.openUp);
    else if (inp.pose && this.stepT > 2) this.status(W.seeing(inp.pose));
    else if ((s.key === 'dot' || s.key === 'burst') && this.drops === 1) this.status(W.oneMore);
    else if (this.prog > 0.05) this.status(W.keepGoing);
    else this.status(this.stepT > 6 ? s.why : '');
  }
}
