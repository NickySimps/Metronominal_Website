/**
 * visualBus.js
 * Zero-allocation shared reactive state bus bridging:
 *   - js/oscilloscope.js (publishes real Web Audio energy & beats only — never cursor-faked)
 *   - js/interactionFx.js (15 theme-native WebGL + 2D cursor & beat-reactive ambient FX)
 *
 * Strictly read/write floats in-place (0 allocations/frame) so audio scheduling
 * and 60fps GPU rendering never experience GC pauses or idle CPU wakeups.
 */

const beatSubscribers = new Set();
const pointerSubscribers = new Set();
let lastBeatNotifyMs = 0;

export const visualBus = {
  audio: {
    low: 0,
    mid: 0,
    high: 0,
    energy: 0,
    beatPulse: 0,
    tempo: 120,
    isPlaying: false,
  },
  pointer: {
    x: -999,
    y: -999,
    nx: 0.5,
    ny: 0.5,
    vx: 0,
    vy: 0,
    speed: 0,
    inside: false,
    active: 0,
    lastMoveMs: 0,
    clickX: 0,
    clickY: 0,
    clickNx: 0.5,
    clickNy: 0.5,
    clickPulse: 0,
  },

  publishPointerMove(x, y, dx, dy, width, height) {
    const p = this.pointer;
    p.x = x;
    p.y = y;
    p.nx = width > 0 ? Math.max(0, Math.min(1, x / width)) : 0.5;
    p.ny = height > 0 ? Math.max(0, Math.min(1, y / height)) : 0.5;
    p.vx = dx;
    p.vy = dy;
    p.speed = Math.hypot(dx, dy);
    p.inside = true;
    p.active = 1;
    p.lastMoveMs = performance.now();
    for (const fn of pointerSubscribers) {
      try { fn(p); } catch { /* ignore */ }
    }
  },

  publishPointerClick(x, y, width, height) {
    const p = this.pointer;
    p.x = x;
    p.y = y;
    p.nx = width > 0 ? Math.max(0, Math.min(1, x / width)) : 0.5;
    p.ny = height > 0 ? Math.max(0, Math.min(1, y / height)) : 0.5;
    p.clickX = x;
    p.clickY = y;
    p.clickNx = p.nx;
    p.clickNy = p.ny;
    p.clickPulse = 1;
    p.inside = true;
    p.active = 1;
    p.lastMoveMs = performance.now();
    for (const fn of pointerSubscribers) {
      try { fn(p); } catch { /* ignore */ }
    }
  },

  publishPointerLeave() {
    this.pointer.inside = false;
  },

  stepPointerDecay() {
    const p = this.pointer;
    const idleMs = performance.now() - p.lastMoveMs;
    if (!p.inside || idleMs > 1800) {
      p.active *= 0.92;
      if (p.active < 0.004) p.active = 0;
    }
    p.vx *= 0.86;
    p.vy *= 0.86;
    p.speed *= 0.86;
    p.clickPulse *= 0.92;
    if (p.clickPulse < 0.005) p.clickPulse = 0;
  },

  publishAudioFrame(low, mid, high, beatPulse, isPlaying, tempo) {
    const a = this.audio;
    a.low = low;
    a.mid = mid;
    a.high = high;
    a.energy = low * 0.45 + mid * 0.35 + high * 0.2;
    a.beatPulse = beatPulse;
    a.isPlaying = Boolean(isPlaying);
    a.tempo = tempo || 120;

    if (a.isPlaying && beatPulse > 0.62) {
      const now = performance.now();
      if (now - lastBeatNotifyMs > 220) {
        lastBeatNotifyMs = now;
        for (const fn of beatSubscribers) {
          try { fn(a); } catch { /* ignore visual listener errors */ }
        }
      }
    }
  },

  subscribeBeat(fn) {
    if (typeof fn !== 'function') return () => {};
    beatSubscribers.add(fn);
    return () => beatSubscribers.delete(fn);
  },

  subscribePointer(fn) {
    if (typeof fn !== 'function') return () => {};
    pointerSubscribers.add(fn);
    return () => pointerSubscribers.delete(fn);
  },
};

if (typeof window !== 'undefined') {
  window.__metroVisualBus = visualBus;
}

export default visualBus;
