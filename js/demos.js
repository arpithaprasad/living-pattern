// demos.js — small looping animations of each gesture, built from the
// illustrated hands (GestureGlyph). Shown in the warm-up tiles and in a
// short "watch, then try" coach card the first time each gesture is needed.
import { GLYPH } from './glyphs.js';

const TRAIL = '<svg class="gd-trail" viewBox="0 0 100 100" aria-hidden="true"><path d="M18 70 C 30 30, 60 20, 82 46" /></svg>';
const SPEC = {
  sweep:   { frames: ['sweep'], fx: '<i class="gd-leaf"></i><i class="gd-leaf"></i><i class="gd-leaf"></i>' },
  grab:    { frames: ['sweep'], fx: '<i class="gd-bowl"></i>' },   // touch the bowl: the open hand dips onto it
  dot:     { frames: ['pinch', 'drop'], fx: '<i class="gd-dot"></i>' },
  draw:    { frames: ['point'], fx: TRAIL },
  burst:   { frames: ['pinch', 'flick'], fx: '<i class="gd-spark"></i><i class="gd-spark"></i><i class="gd-spark"></i><i class="gd-spark"></i><i class="gd-spark"></i>' },
  undo:    { frames: ['sweep'], fx: '<i class="gd-arrow">↶</i>' },
  plaster: { frames: ['plaster'], fx: '<i class="gd-wash"></i>' },
  dip:     { frames: ['dip'], fx: '' },
  stick:   { frames: ['stick'], fx: TRAIL },
  pour:    { frames: ['point'], fx: '<i class="gd-fall"></i><i class="gd-fall"></i><i class="gd-fall"></i><i class="gd-fall"></i><i class="gd-fall"></i>' },
  tap:     { frames: ['tap'], fx: '<i class="gd-dot"></i>' },
};

export function demoHTML(key) {
  const s = SPEC[key]; if (!s) return '';
  const frames = s.frames.map((g, i) => `<div class="gd-f gd-f${i}">${GLYPH[g] || ''}</div>`).join('');
  return `<div class="gd gd--${key}${s.frames.length > 1 ? ' gd--two' : ''}" aria-hidden="true">${s.fx}<div class="gd-hand">${frames}</div></div>`;
}
