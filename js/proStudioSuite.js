/* js/proStudioSuite.js
 * Pro Studio & Performance Suite (#6, #7, #9, #10, #19):
 *   - #6  Live Mic Timing-Accuracy Coach (real-time onset detection + Early/Locked/Late ms scatter meter + accuracy %)
 *   - #7  Live Quantized Tap-to-Record Groove Entry (Tap Pad / Space / MIDI with quantize strength & Hit/Accent/Rest modes)
 *   - #9  24 PPQN MIDI Clock Out (0xF8 / 0xFA / 0xFC) + Live Track Pad/Keyboard Trigger & Mute/Solo Mapping
 *   - #10 Loop Export (WAV / MIDI) & Instant Offline QR Code Groove Share (+ #groove= URL loader)
 *   - #19 Multi-Pattern Haptic Rhythm Pulse Engine (Off / Subtle / Crisp / Punchy tactile signatures)
 */

import AppState from './appState.js';
import BarDisplayController from './barDisplayController.js';
import BarControlsController from './barControlsController.js';
import UIController from './uiController.js';
import MidiController from './midiController.js';
import SoundSynth from './soundSynth.js';
import { sendState } from './webrtc.js';
import { getVisualBeatSlots } from './beatTiming.js';
import { drawQrToCanvas } from './qrEncoder.js';
import { exportGrooveWav, exportGrooveMidi } from './studioUpgrades.js';

const HAPTIC_PREF_KEY = 'metronominalHapticLevel';
const PAD_MAP_PREF_KEY = 'metronominalPadMapMode';

const HAPTIC_LEVELS = [
  { id: 'off', label: 'Off', downbeat: 0, accent: 0, normal: 0, sub: 0 },
  { id: 'subtle', label: 'Subtle', downbeat: 16, accent: 12, normal: 7, sub: 4 },
  { id: 'crisp', label: 'Crisp', downbeat: 28, accent: 20, normal: 12, sub: 6 },
  { id: 'punchy', label: 'Punchy', downbeat: [38, 22, 18], accent: 30, normal: 18, sub: 10 },
];

// Shared live beat clock reference (updated on every metronomebeatprogress event)
const liveClock = {
  playing: false,
  lastBeatAt: 0,
  beatIntervalMs: 500,
  bar: 0,
  beat: 0,
};

function getSelectedTrackBar() {
  const trackIdx = Math.max(0, AppState.getSelectedTrackIndex?.() || 0);
  const barIdx = Math.max(0, AppState.getSelectedBarIndexInContainer?.() || 0);
  const tracks = AppState.getTracks?.() || [];
  const track = tracks[trackIdx];
  const bar = track?.barSettings?.[barIdx];
  return { trackIdx, barIdx, track, bar };
}

function broadcastState() {
  void Promise.resolve(AppState.getCurrentStateForPreset?.(true)).then((s) => sendState?.(s));
}

function encodeCompactGroove() {
  const tracks = AppState.getTracks?.() || [];
  const payload = {
    t: Math.round(AppState.getTempo?.() || 120),
    tr: tracks.slice(0, 4).map((tr) => ({
      m: tr.mainBeatSound?.sound || 'Kick',
      s: tr.subdivisionSound?.sound || 'HiHat',
      b: (tr.barSettings || []).slice(0, 4).map((b) => [
        b.beats || 4,
        b.subdivision || 1,
        (b.rests || []).slice(0, 16),
        Object.entries(b.velocities || {}).filter(([, v]) => v >= 0.95 || v <= 0.35).slice(0, 12),
      ]),
    })),
  };
  const json = JSON.stringify(payload);
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#groove=${b64}`;
}

export function tryLoadGrooveFromUrlHash() {
  try {
    const hash = String(window.location.hash || '');
    const m = hash.match(/[#&]groove=([A-Za-z0-9_-]+)/);
    if (!m) return false;
    const raw = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = raw + '='.repeat((4 - (raw.length % 4)) % 4);
    const data = JSON.parse(decodeURIComponent(escape(atob(pad))));
    if (!data || !Array.isArray(data.tr) || data.tr.length === 0) return false;
    if (Number.isFinite(Number(data.t))) {
      AppState.setTempo?.(Math.max(20, Math.min(300, Number(data.t))));
    }
    const existing = AppState.getTracks?.() || [];
    for (let i = 0; i < Math.min(data.tr.length, existing.length); i++) {
      const src = data.tr[i];
      const barSettings = (src.b || []).map(([beats, subdivision, rests, vels]) => {
        const velocities = {};
        if (Array.isArray(vels)) {
          for (const [idx, v] of vels) velocities[idx] = Number(v);
        }
        return { beats: Number(beats) || 4, subdivision: Number(subdivision) || 1, rests: Array.isArray(rests) ? rests : [], velocities, beatSounds: {} };
      });
      if (barSettings.length > 0) {
        AppState.updateTrack?.(i, {
          barSettings,
          ...(src.m ? { mainBeatSound: { ...(existing[i].mainBeatSound || {}), sound: src.m } } : {}),
          ...(src.s ? { subdivisionSound: { ...(existing[i].subdivisionSound || {}), sound: src.s } } : {}),
        });
      }
    }
    document.dispatchEvent(new CustomEvent('barstructurechanged'));
    UIController.showTemporaryMessage?.('Loaded shared QR groove!', 'info');
    return true;
  } catch {
    return false;
  }
}

export async function initializeProStudioSuite(container) {
  if (!container) return;

  // Check URL hash once on startup for shared QR grooves (#10)
  if (!window.__metroGrooveHashChecked) {
    window.__metroGrooveHashChecked = true;
    setTimeout(() => tryLoadGrooveFromUrlHash(), 450);
  }

  let hapticLevel = 'off';
  try {
    const saved = localStorage.getItem(HAPTIC_PREF_KEY);
    if (HAPTIC_LEVELS.some((h) => h.id === saved)) hapticLevel = saved;
  } catch { /* ignore */ }

  let padMode = 'trigger'; // 'trigger' | 'mute' | 'solo'
  try {
    const savedP = localStorage.getItem(PAD_MAP_PREF_KEY);
    if (['trigger', 'mute', 'solo'].includes(savedP)) padMode = savedP;
  } catch { /* ignore */ }

  container.innerHTML = `
    <div class="pro-studio-shell" data-pro-studio="1">
      <div class="pro-studio-header">
        <strong>🎛️ Pro Studio &amp; Performance Suite</strong>
        <div class="pro-tab-row" role="tablist" aria-label="Pro studio tools">
          <button type="button" class="pro-tab-btn is-active" role="tab" aria-selected="true" data-pro-tab="coach">🎤 Timing</button>
          <button type="button" class="pro-tab-btn" role="tab" aria-selected="false" data-pro-tab="tap">🥁 Tap Rec</button>
          <button type="button" class="pro-tab-btn" role="tab" aria-selected="false" data-pro-tab="midi">🎹 MIDI &amp; Pads</button>
          <button type="button" class="pro-tab-btn" role="tab" aria-selected="false" data-pro-tab="export">📤 Export / QR</button>
          <button type="button" class="pro-tab-btn" role="tab" aria-selected="false" data-pro-tab="haptics">📳 Haptics</button>
        </div>
      </div>

      <!-- #6: Live Mic Timing-Accuracy Coach -->
      <div class="pro-panel" data-pro-panel="coach">
        <div class="pro-row">
          <button type="button" class="pro-btn pro-mic-toggle">🎤 Start Mic Coach</button>
          <button type="button" class="pro-btn pro-coach-tap" title="Test or tap timing manually (no mic needed)">✋ Tap Hit</button>
          <button type="button" class="pro-btn pro-coach-reset">↺ Reset</button>
          <label class="pro-inline-label">Sens:
            <input type="range" class="pro-mic-sens" min="10" max="90" value="42" aria-label="Microphone onset sensitivity" />
          </label>
        </div>
        <div class="pro-coach-metrics">
          <span class="pro-metric">Accuracy: <strong class="pro-acc-val">—</strong></span>
          <span class="pro-metric">Offset: <strong class="pro-off-val">0ms</strong></span>
          <span class="pro-metric">Status: <strong class="pro-verdict-val">Ready</strong></span>
          <span class="pro-metric">Streak: <strong class="pro-streak-val">0</strong></span>
        </div>
        <canvas class="pro-timing-canvas" width="420" height="78" aria-label="Early to late timing accuracy scatter graph"></canvas>
      </div>

      <!-- #7: Live Quantized Tap-to-Record Groove Entry -->
      <div class="pro-panel" data-pro-panel="tap" hidden>
        <div class="pro-row">
          <button type="button" class="pro-btn pro-tap-arm" aria-pressed="false">⏺ Arm Tap Entry</button>
          <select class="pro-tap-mode" aria-label="Tap entry action">
            <option value="accent">Punch Accent</option>
            <option value="hit">Punch Hit (Un-Rest)</option>
            <option value="rest">Punch Rest</option>
            <option value="cycle">Cycle Accent / Ghost</option>
          </select>
          <label class="pro-inline-label">Quantize: <span class="pro-quant-val">85%</span>
            <input type="range" class="pro-quant-slider" min="0" max="100" value="85" aria-label="Quantize snap strength" />
          </label>
        </div>
        <button type="button" class="pro-tap-pad">🥁 TAP HERE (or press Space when armed)</button>
        <div class="pro-sub-status pro-tap-status">Arm Tap Entry while playing to record accents/hits straight into the selected bar.</div>
      </div>

      <!-- #9: MIDI Clock Out & Live Track Pad Mapping -->
      <div class="pro-panel" data-pro-panel="midi" hidden>
        <div class="pro-row">
          <button type="button" class="pro-btn pro-midi-connect">🔌 Connect MIDI</button>
          <select class="pro-midi-out-select" aria-label="MIDI clock output device">
            <option value="">No MIDI Output</option>
          </select>
          <button type="button" class="pro-btn pro-midi-clock-toggle" aria-pressed="false">⏱ Clock Out: Off</button>
        </div>
        <div class="pro-row">
          <label class="pro-inline-label">Live Pad Mode:
            <select class="pro-pad-mode" aria-label="Live pad action">
              <option value="trigger">Trigger Track Sound</option>
              <option value="mute">Toggle Track Mute</option>
              <option value="solo">Toggle Track Solo</option>
            </select>
          </label>
          <button type="button" class="pro-btn pro-key-pads-toggle" aria-pressed="false">⌨ Keys 1-8: Off</button>
        </div>
        <div class="pro-pad-grid" role="group" aria-label="Live performance pads"></div>
        <div class="pro-sub-status pro-midi-status">Outputs 24 PPQN MIDI Clock (0xF8/FA/FC) &amp; maps MIDI notes 36–43 or pads to tracks 1–8.</div>
      </div>

      <!-- #10: WAV / MIDI Export & Instant Offline QR Share -->
      <div class="pro-panel" data-pro-panel="export" hidden>
        <div class="pro-row">
          <button type="button" class="pro-btn pro-exp-wav">⬇ Export WAV Loop</button>
          <button type="button" class="pro-btn pro-exp-mid">⬇ Export MIDI (.mid)</button>
          <button type="button" class="pro-btn pro-exp-qr">📱 Refresh QR</button>
          <button type="button" class="pro-btn pro-copy-link">🔗 Copy Link</button>
          <button type="button" class="pro-btn pro-dl-qr">🖼 Save QR PNG</button>
        </div>
        <div class="pro-qr-wrap">
          <canvas class="pro-qr-canvas" width="168" height="168" aria-label="Scannable groove share QR code"></canvas>
          <div class="pro-qr-caption">Scan on any phone to open your exact multi-track groove offline-ready.</div>
        </div>
      </div>

      <!-- #19: Multi-Pattern Haptic Rhythm Pulse Engine -->
      <div class="pro-panel" data-pro-panel="haptics" hidden>
        <div class="pro-row pro-haptic-row" role="group" aria-label="Haptic pulse intensity"></div>
        <div class="pro-sub-status pro-haptic-status"></div>
      </div>
    </div>
  `;

  // Tab switching
  const tabBtns = [...container.querySelectorAll('.pro-tab-btn')];
  const panels = [...container.querySelectorAll('.pro-panel')];
  const selectTab = (id) => {
    tabBtns.forEach((b) => {
      const on = b.dataset.proTab === id;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    panels.forEach((p) => { p.hidden = p.dataset.proPanel !== id; });
    if (id === 'export') refreshQr();
    if (id === 'midi') refreshPadGrid();
  };
  tabBtns.forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.proTab)));

  // === Live Beat Clock Listener (drives #6 Coach, #7 Tap Rec, #9 MIDI Clock, #19 Haptics) ===
  document.addEventListener('metronomebeatprogress', (e) => {
    const d = e.detail || {};
    if (d.stopped) {
      liveClock.playing = false;
      MidiController.stopClockStream();
      return;
    }
    const now = performance.now();
    const bpm = AppState.getTempo?.() || 120;
    const tracks = AppState.getTracks?.() || [];
    const sub = tracks[0]?.barSettings?.[d.bar || 0]?.subdivision || 1;
    const expectedMs = 60000 / Math.max(20, bpm * sub);
    if (liveClock.playing && liveClock.lastBeatAt > 0) {
      const dt = now - liveClock.lastBeatAt;
      if (dt > 40 && dt < 2500) liveClock.beatIntervalMs = dt * 0.4 + expectedMs * 0.6;
      else liveClock.beatIntervalMs = expectedMs;
    } else {
      liveClock.beatIntervalMs = expectedMs;
      if (MidiController.isClockOutEnabled()) MidiController.startClockStream(bpm, true);
    }
    liveClock.playing = true;
    liveClock.lastBeatAt = now;
    liveClock.bar = d.bar || 0;
    liveClock.beat = d.beat || 0;
    MidiController.setClockTempo(bpm);
  });

  document.addEventListener('tempochange', () => {
    if (liveClock.playing) MidiController.setClockTempo(AppState.getTempo?.() || 120);
  });

  // === #19: Multi-Pattern Haptic Rhythm Pulse Engine ===
  const hapticRow = container.querySelector('.pro-haptic-row');
  const hapticStatus = container.querySelector('.pro-haptic-status');
  const hasVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  const renderHapticBtns = () => {
    hapticRow.innerHTML = '';
    for (const lvl of HAPTIC_LEVELS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pro-btn${hapticLevel === lvl.id ? ' is-active' : ''}`;
      btn.textContent = lvl.label;
      btn.setAttribute('aria-pressed', String(hapticLevel === lvl.id));
      btn.addEventListener('click', () => {
        hapticLevel = lvl.id;
        try { localStorage.setItem(HAPTIC_PREF_KEY, hapticLevel); } catch { /* ignore */ }
        renderHapticBtns();
        if (hasVibrate && lvl.downbeat) {
          try { navigator.vibrate(lvl.downbeat); } catch { /* ignore */ }
        }
      });
      hapticRow.appendChild(btn);
    }
    hapticStatus.textContent = hasVibrate
      ? `Haptic Engine (${hapticLevel}): distinct pulse widths for downbeats, accents, beats, and subdivisions.`
      : 'Vibration API not supported on this device/browser (works on Android Chrome/Edge mobile).';
  };
  renderHapticBtns();

  document.addEventListener('metronometrackbeat', (e) => {
    const d = e.detail || {};
    if (d.stopped || hapticLevel === 'off' || !hasVibrate) return;
    if (d.trackIndex !== (AppState.getSelectedTrackIndex?.() || 0)) return;
    const cfg = HAPTIC_LEVELS.find((h) => h.id === hapticLevel);
    if (!cfg || !cfg.downbeat) return;
    const tracks = AppState.getTracks?.() || [];
    const bar = tracks[d.trackIndex]?.barSettings?.[d.bar];
    if (!bar) return;
    if ((bar.rests || []).includes(d.beat)) return;
    const vel = bar.velocities?.[d.beat] ?? (d.beat === 0 ? 1.0 : 0.7);
    const pat = d.beat === 0 ? cfg.downbeat : vel >= 0.95 ? cfg.accent : vel <= 0.35 ? cfg.sub : cfg.normal;
    try { navigator.vibrate(pat); } catch { /* ignore */ }
  });

  // === #6: Live Mic Timing-Accuracy Coach ===
  const micBtn = container.querySelector('.pro-mic-toggle');
  const coachTapBtn = container.querySelector('.pro-coach-tap');
  const coachResetBtn = container.querySelector('.pro-coach-reset');
  const sensSlider = container.querySelector('.pro-mic-sens');
  const accEl = container.querySelector('.pro-acc-val');
  const offEl = container.querySelector('.pro-off-val');
  const verdictEl = container.querySelector('.pro-verdict-val');
  const streakEl = container.querySelector('.pro-streak-val');
  const timingCanvas = container.querySelector('.pro-timing-canvas');
  const tCtx = timingCanvas.getContext('2d');

  let micStream = null, micAnalyser = null, micRaf = 0, micLastHitMs = 0, micPrevRms = 0;
  const hitHistory = []; // { ms: -80..80, locked: bool }
  let streak = 0;

  function drawTimingGraph() {
    const w = timingCanvas.width, h = timingCanvas.height;
    tCtx.clearRect(0, 0, w, h);
    // Background band + center locked green zone (±14ms)
    tCtx.fillStyle = 'rgba(12, 16, 24, 0.78)';
    tCtx.fillRect(0, 0, w, h);
    const midY = h * 0.5;
    const maxMs = 75;
    const lockH = (14 / maxMs) * (h * 0.44);
    tCtx.fillStyle = 'rgba(34, 197, 94, 0.18)';
    tCtx.fillRect(0, midY - lockH, w, lockH * 2);
    tCtx.strokeStyle = 'rgba(74, 222, 128, 0.65)';
    tCtx.lineWidth = 1.2;
    tCtx.beginPath(); tCtx.moveTo(0, midY); tCtx.lineTo(w, midY); tCtx.stroke();

    tCtx.fillStyle = 'rgba(255,255,255,0.55)';
    tCtx.font = '10px system-ui, sans-serif';
    tCtx.fillText('LATE +75ms', 6, 12);
    tCtx.fillText('EARLY -75ms', 6, h - 5);

    const n = hitHistory.length;
    const stepX = Math.max(8, (w - 92) / 28);
    for (let i = 0; i < n; i++) {
      const hit = hitHistory[i];
      const x = 84 + i * stepX;
      const clamped = Math.max(-maxMs, Math.min(maxMs, hit.ms));
      const y = midY - (clamped / maxMs) * (h * 0.42);
      tCtx.fillStyle = hit.locked ? '#4ade80' : (Math.abs(hit.ms) < 28 ? '#facc15' : '#f87171');
      tCtx.beginPath();
      tCtx.arc(x, y, 4.2, 0, Math.PI * 2);
      tCtx.fill();
    }
  }
  drawTimingGraph();

  function recordTimingHit(nowMs) {
    const interval = Math.max(80, liveClock.beatIntervalMs || (60000 / Math.max(20, AppState.getTempo?.() || 120)));
    let delta = 0;
    if (liveClock.lastBeatAt > 0) {
      const since = (nowMs - liveClock.lastBeatAt) % interval;
      delta = since > interval * 0.5 ? since - interval : since;
    }
    const ms = Math.round(delta);
    const locked = Math.abs(ms) <= 14;
    hitHistory.push({ ms, locked });
    if (hitHistory.length > 28) hitHistory.shift();
    streak = locked ? streak + 1 : 0;
    const avgAbs = hitHistory.reduce((s, x) => s + Math.abs(x.ms), 0) / hitHistory.length;
    const score = Math.max(0, Math.min(100, Math.round(100 - (avgAbs / 60) * 100)));
    accEl.textContent = `${score}%`;
    offEl.textContent = `${ms >= 0 ? '+' : ''}${ms}ms`;
    verdictEl.textContent = locked ? '🎯 LOCKED' : (ms < 0 ? '⏪ Early' : '⏩ Late');
    streakEl.textContent = String(streak);
    drawTimingGraph();
  }

  function stopMicCoach() {
    if (micRaf) { cancelAnimationFrame(micRaf); micRaf = 0; }
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
    }
    micAnalyser = null;
    micBtn.textContent = '🎤 Start Mic Coach';
    micBtn.classList.remove('is-active');
  }

  micBtn.addEventListener('click', async () => {
    if (micStream) { stopMicCoach(); return; }
    if (!navigator.mediaDevices?.getUserMedia) {
      verdictEl.textContent = 'Mic unavailable';
      return;
    }
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const actx = AppState.getAudioContext?.() || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') await actx.resume();
      const src = actx.createMediaStreamSource(micStream);
      micAnalyser = actx.createAnalyser();
      micAnalyser.fftSize = 512;
      src.connect(micAnalyser);
      const buf = new Float32Array(micAnalyser.fftSize);
      micBtn.textContent = '⏹ Stop Mic Coach';
      micBtn.classList.add('is-active');
      verdictEl.textContent = 'Listening…';
      const scan = () => {
        if (!micAnalyser) return;
        micAnalyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        const sens = Number(sensSlider.value) || 42;
        const thresh = 0.015 + ((100 - sens) / 100) * 0.16;
        const now = performance.now();
        if (rms > thresh && rms > micPrevRms * 1.45 && (now - micLastHitMs) > 110) {
          micLastHitMs = now;
          recordTimingHit(now);
        }
        micPrevRms = rms * 0.72 + micPrevRms * 0.28;
        micRaf = requestAnimationFrame(scan);
      };
      micRaf = requestAnimationFrame(scan);
    } catch {
      verdictEl.textContent = 'Mic denied';
      stopMicCoach();
    }
  });

  coachTapBtn.addEventListener('click', () => recordTimingHit(performance.now()));
  coachResetBtn.addEventListener('click', () => {
    hitHistory.length = 0;
    streak = 0;
    accEl.textContent = '—';
    offEl.textContent = '0ms';
    verdictEl.textContent = 'Ready';
    streakEl.textContent = '0';
    drawTimingGraph();
  });

  // === #7: Live Quantized Tap-to-Record Groove Entry ===
  const tapArmBtn = container.querySelector('.pro-tap-arm');
  const tapModeSel = container.querySelector('.pro-tap-mode');
  const quantSlider = container.querySelector('.pro-quant-slider');
  const quantValEl = container.querySelector('.pro-quant-val');
  const tapPadBtn = container.querySelector('.pro-tap-pad');
  const tapStatusEl = container.querySelector('.pro-tap-status');

  let tapArmed = false;
  let manualStepCursor = 0;
  quantSlider.addEventListener('input', () => { quantValEl.textContent = `${quantSlider.value}%`; });
  tapArmBtn.addEventListener('click', () => {
    tapArmed = !tapArmed;
    tapArmBtn.setAttribute('aria-pressed', String(tapArmed));
    tapArmBtn.classList.toggle('is-active', tapArmed);
    tapArmBtn.textContent = tapArmed ? '⏺ Armed (Tap / Space)' : '⏺ Arm Tap Entry';
  });

  function punchQuantizedTap(velocityNorm = 1.0) {
    const { trackIdx, barIdx, track, bar } = getSelectedTrackBar();
    if (!track || !bar) return;
    const slots = getVisualBeatSlots(bar);
    if (!slots.length) return;
    const quantPct = (Number(quantSlider.value) || 85) / 100;
    let targetIdx = 0;
    if (liveClock.playing && liveClock.lastBeatAt > 0) {
      const interval = Math.max(60, liveClock.beatIntervalMs);
      const frac = (performance.now() - liveClock.lastBeatAt) / interval;
      const snapAhead = frac >= (1 - quantPct * 0.5) ? 1 : 0;
      targetIdx = (liveClock.beat + snapAhead) % slots.length;
    } else {
      targetIdx = manualStepCursor % slots.length;
      manualStepCursor = (manualStepCursor + 1) % slots.length;
    }
    const nextBar = structuredClone(bar);
    nextBar.rests = Array.isArray(nextBar.rests) ? [...nextBar.rests] : [];
    nextBar.velocities = { ...(nextBar.velocities || {}) };
    const mode = tapModeSel.value;
    if (mode === 'rest') {
      if (!nextBar.rests.includes(targetIdx)) nextBar.rests.push(targetIdx);
    } else if (mode === 'hit') {
      nextBar.rests = nextBar.rests.filter((i) => i !== targetIdx);
      nextBar.velocities[targetIdx] = velocityNorm >= 0.85 ? 1.0 : 0.7;
    } else if (mode === 'cycle') {
      nextBar.rests = nextBar.rests.filter((i) => i !== targetIdx);
      const cur = nextBar.velocities[targetIdx] ?? 0.7;
      nextBar.velocities[targetIdx] = cur >= 0.95 ? 0.25 : cur <= 0.35 ? 0.7 : 1.0;
    } else {
      nextBar.rests = nextBar.rests.filter((i) => i !== targetIdx);
      nextBar.velocities[targetIdx] = 1.0;
    }
    const barSettings = track.barSettings.map((b, i) => (i === barIdx ? nextBar : b));
    AppState.updateTrack(trackIdx, { barSettings });
    BarDisplayController.updateBar(trackIdx, barIdx);
    BarControlsController.updateBarControlsForSelectedTrack?.();
    document.dispatchEvent(new CustomEvent('barstructurechanged'));
    broadcastState();
    tapPadBtn.classList.add('is-hit');
    setTimeout(() => tapPadBtn.classList.remove('is-hit'), 110);
    tapStatusEl.textContent = `Punched ${mode} on Track ${trackIdx + 1} · Bar ${barIdx + 1} · Beat ${targetIdx + 1} (Q ${Math.round(quantPct * 100)}%)`;
  }

  tapPadBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    punchQuantizedTap(1.0);
  });

  // === #9: MIDI Clock Out & Live Pad / Keyboard Mapping ===
  const midiConnectBtn = container.querySelector('.pro-midi-connect');
  const midiOutSel = container.querySelector('.pro-midi-out-select');
  const midiClockBtn = container.querySelector('.pro-midi-clock-toggle');
  const padModeSel = container.querySelector('.pro-pad-mode');
  const keyPadsBtn = container.querySelector('.pro-key-pads-toggle');
  const padGrid = container.querySelector('.pro-pad-grid');
  const midiStatusEl = container.querySelector('.pro-midi-status');
  let keyPadsEnabled = false;
  padModeSel.value = padMode;

  const refreshMidiOutputs = () => {
    const outs = MidiController.getOutputs?.() || [];
    const curId = MidiController.getSelectedOutputId?.() || '';
    midiOutSel.innerHTML = outs.length
      ? outs.map((o) => `<option value="${o.id}"${o.id === curId ? ' selected' : ''}>${o.name || 'MIDI Output'}</option>`).join('')
      : '<option value="">No MIDI Output</option>';
  };

  midiConnectBtn.addEventListener('click', async () => {
    await MidiController.init();
    refreshMidiOutputs();
    midiStatusEl.textContent = MidiController.getStatus();
  });

  midiOutSel.addEventListener('change', () => {
    MidiController.selectOutput(midiOutSel.value);
  });

  midiClockBtn.addEventListener('click', async () => {
    if (!MidiController.getOutputs().length) await MidiController.init();
    refreshMidiOutputs();
    const next = !MidiController.isClockOutEnabled();
    MidiController.setClockOutEnabled(next);
    midiClockBtn.setAttribute('aria-pressed', String(next));
    midiClockBtn.classList.toggle('is-active', next);
    midiClockBtn.textContent = next ? '⏱ Clock Out: ON' : '⏱ Clock Out: Off';
    if (next && AppState.isPlaying?.()) {
      MidiController.startClockStream(AppState.getTempo?.() || 120, true);
    }
  });

  padModeSel.addEventListener('change', () => {
    padMode = padModeSel.value;
    try { localStorage.setItem(PAD_MAP_PREF_KEY, padMode); } catch { /* ignore */ }
  });

  keyPadsBtn.addEventListener('click', () => {
    keyPadsEnabled = !keyPadsEnabled;
    keyPadsBtn.setAttribute('aria-pressed', String(keyPadsEnabled));
    keyPadsBtn.classList.toggle('is-active', keyPadsEnabled);
    keyPadsBtn.textContent = keyPadsEnabled ? '⌨ Keys 1-8: ON' : '⌨ Keys 1-8: Off';
  });

  function triggerTrackPad(trackIndex, vel = 0.9) {
    const tracks = AppState.getTracks?.() || [];
    const track = tracks[trackIndex];
    if (!track) return;
    if (padMode === 'mute') {
      AppState.updateTrack(trackIndex, { muted: !track.muted });
      document.dispatchEvent(new CustomEvent('barstructurechanged'));
      broadcastState();
      refreshPadGrid();
    } else if (padMode === 'solo') {
      AppState.toggleSolo?.(trackIndex);
      document.dispatchEvent(new CustomEvent('barstructurechanged'));
      broadcastState();
      refreshPadGrid();
    } else {
      const actx = AppState.getAudioContext?.();
      const sInfo = track.mainBeatSound || { sound: 'Kick', settings: {} };
      if (actx && SoundSynth?.playSound) {
        if (actx.state === 'suspended') void actx.resume();
        try { SoundSynth.playSound(actx, sInfo.sound, actx.currentTime, { ...(sInfo.settings || {}), volume: Math.max(0.25, vel) }); } catch { /* ignore */ }
      }
      document.dispatchEvent(new CustomEvent('metronometrackbeat', { detail: { trackIndex, bar: 0, beat: 0, stopped: false } }));
    }
    const padEl = padGrid.querySelector(`[data-pad-track="${trackIndex}"]`);
    if (padEl) {
      padEl.classList.add('is-hit');
      setTimeout(() => padEl.classList.remove('is-hit'), 120);
    }
  }

  function refreshPadGrid() {
    const tracks = AppState.getTracks?.() || [];
    const count = Math.max(1, Math.min(8, tracks.length));
    padGrid.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const t = tracks[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pro-pad-btn${t?.muted ? ' is-muted' : ''}${t?.solo ? ' is-solo' : ''}`;
      btn.dataset.padTrack = String(i);
      btn.textContent = `${i + 1}: ${t?.name || `Track ${i + 1}`}`;
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); triggerTrackPad(i, 0.95); });
      padGrid.appendChild(btn);
    }
  }
  refreshPadGrid();
  document.addEventListener('barstructurechanged', refreshPadGrid);

  MidiController.subscribePadNote(({ note, velocity }) => {
    if (tapArmed) {
      punchQuantizedTap(velocity);
      return;
    }
    if (note >= 36 && note <= 43) {
      triggerTrackPad(note - 36, velocity);
    }
  });

  document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    if (tapArmed && e.code === 'Space') {
      e.preventDefault();
      punchQuantizedTap(1.0);
      return;
    }
    if (keyPadsEnabled && e.key >= '1' && e.key <= '8' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      triggerTrackPad(Number(e.key) - 1, 0.95);
    }
  });

  // === #10: Export Loop (WAV / MIDI) & Instant Offline QR Code ===
  const qrCanvas = container.querySelector('.pro-qr-canvas');
  const qrCaption = container.querySelector('.pro-qr-caption');
  let lastGrooveUrl = '';
  function refreshQr() {
    lastGrooveUrl = encodeCompactGroove();
    drawQrToCanvas(qrCanvas, lastGrooveUrl, { sizePx: 176, fg: '#111118', bg: '#ffffff', quiet: 3 });
    qrCaption.textContent = `QR ready (${lastGrooveUrl.length} chars) — scan on any phone to load this groove.`;
  }

  container.querySelector('.pro-exp-wav')?.addEventListener('click', () => exportGrooveWav());
  container.querySelector('.pro-exp-mid')?.addEventListener('click', () => exportGrooveMidi());
  container.querySelector('.pro-exp-qr')?.addEventListener('click', () => {
    refreshQr();
    UIController.showTemporaryMessage?.('QR groove code refreshed', 'info');
  });
  container.querySelector('.pro-copy-link')?.addEventListener('click', async () => {
    refreshQr();
    try {
      await navigator.clipboard.writeText(lastGrooveUrl);
      UIController.showTemporaryMessage?.('Groove link copied!', 'info');
    } catch {
      UIController.showTemporaryMessage?.('Link ready in QR code', 'info');
    }
  });
  container.querySelector('.pro-dl-qr')?.addEventListener('click', () => {
    refreshQr();
    const a = document.createElement('a');
    a.href = qrCanvas.toDataURL('image/png');
    a.download = `metronominal-groove-qr.png`;
    a.click();
  });
}

export default { initializeProStudioSuite, tryLoadGrooveFromUrlHash };
