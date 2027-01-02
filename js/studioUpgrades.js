/**
 * studioUpgrades.js
 * High-impact UI & UX upgrade suite (#2, #5, #7, #8, #9, #10, #14, #15, #16, #17, #18, #19, #20):
 *  - #2  Beat Pattern Copy / Paste / Rotate (◀ / ▶)
 *  - #5  Per-Bar Custom Tempo / Metric Modulation Marker (♩ = ♩., custom BPM)
 *  - #7  Quick Tap-to-Set Bar Accent Pattern ("Human Tap Entry")
 *  - #8  Velocity / Accent Micro-Bar sync on beat squares
 *  - #9  Multi-Bar Horizontal Timeline Minimap inside each track (4+ bars)
 *  - #10 Drag-to-Reorder Bars within a track (Alt+drag duplicates)
 *  - #14 Sound Picker SVG Waveform Thumbnails, Hover Audition toggle & Arrow-Key audition
 *  - #15 Inline Mini FX Pill Popover directly on ✎ Main / ✎ Sub (right-click or long-press)
 *  - #16 A/B Groove Snapshot Compare (Snap A / Snap B)
 *  - #17 Export Groove as WAV Loop (OfflineAudioContext) or Standard MIDI (.mid)
 *  - #18 One-Handed Bottom Transport Drawer option on mobile (in ☰ Map)
 *  - #19 Haptic Beat Pulse & Optional Screen-Edge Flash
 *  - #20 Interactive 3-Step Onboarding Coachmarks (dismissible & replayable)
 */

import AppState from './appState.js';
import TrackController from './tracksController.js';
import BarDisplayController from './barDisplayController.js';
import BarControlsController from './barControlsController.js';
import UIController from './uiController.js';
import TempoController from './tempoController.js';
import SoundSynth from './soundSynth.js';
import { sendState } from './webrtc.js';
import { getVisualBeatSlots, getBeatSlots } from './beatTiming.js';

function broadcastState() {
  void Promise.resolve(AppState.getCurrentStateForPreset(true)).then((s) => sendState(s));
}

const PREF_BOTTOM_DOCK = 'metronominalMobileBottomDock';
const PREF_EDGE_FLASH = 'metronominalEdgeFlash';
const PREF_HAPTIC = 'metronominalHapticPulse';
const PREF_TOUR_DONE = 'metronominalTourDone';
const PREF_HOVER_AUDITION = 'metronominalHoverAudition';

let copiedBarPattern = null;
let tapAccentArmed = false;
let livePlayState = { bar: 0, beat: 0, playing: false };
let snapA = null;
let snapB = null;
let activeSnap = null;
let edgeFlashEnabled = false;
let hapticEnabled = false;
let bottomDockEnabled = false;
let hoverAuditionEnabled = false;
let initialized = false;

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getSelectedTrackAndBar() {
  const trackIdx = AppState.getSelectedTrackIndex();
  const barIdx = Math.max(0, AppState.getSelectedBarIndexInContainer());
  const tracks = AppState.getTracks();
  const track = tracks[trackIdx];
  const bar = track?.barSettings?.[barIdx];
  return { trackIdx, barIdx, track, bar };
}

function updateSelectedBar(mutator, toastMsg) {
  const { trackIdx, barIdx, track, bar } = getSelectedTrackAndBar();
  if (!track || !bar) return false;
  const nextBar = mutator(structuredClone(bar));
  if (!nextBar) return false;
  const barSettings = track.barSettings.map((b, i) => (i === barIdx ? nextBar : b));
  AppState.updateTrack(trackIdx, { barSettings });
  BarDisplayController.updateBar(trackIdx, barIdx);
  BarControlsController.updateBarControlsForSelectedTrack?.();
  broadcastState();
  syncBarOverlays();
  if (toastMsg) UIController.showTemporaryMessage?.(toastMsg, 'info');
  return true;
}

/** #2: Copy / Paste / Rotate Beat Pattern */
function copyCurrentBarPattern() {
  const { barIdx, bar } = getSelectedTrackAndBar();
  if (!bar) return;
  copiedBarPattern = {
    beats: bar.beats,
    subdivision: bar.subdivision,
    rests: [...(bar.rests || [])],
    velocities: structuredClone(bar.velocities || {}),
    beatSlices: structuredClone(bar.beatSlices || {}),
    beatSounds: structuredClone(bar.beatSounds || {}),
    tempoOverride: bar.tempoOverride || null,
    metricMod: bar.metricMod ? { ...bar.metricMod } : null,
  };
  document.querySelectorAll('.su-paste-bar-btn').forEach((b) => { b.disabled = false; });
  UIController.showTemporaryMessage?.(`Copied Bar ${barIdx + 1} pattern`, 'success');
}

function pasteBarPattern() {
  if (!copiedBarPattern) {
    UIController.showTemporaryMessage?.('Copy a bar first', 'info');
    return;
  }
  const { barIdx } = getSelectedTrackAndBar();
  updateSelectedBar((bar) => ({
    ...bar,
    beats: copiedBarPattern.beats,
    subdivision: copiedBarPattern.subdivision,
    rests: [...copiedBarPattern.rests],
    velocities: structuredClone(copiedBarPattern.velocities),
    beatSlices: structuredClone(copiedBarPattern.beatSlices),
    beatSounds: structuredClone(copiedBarPattern.beatSounds),
    tempoOverride: copiedBarPattern.tempoOverride,
    metricMod: copiedBarPattern.metricMod ? { ...copiedBarPattern.metricMod } : null,
  }), `Pasted pattern to Bar ${barIdx + 1}`);
}

function rotateCurrentBarPattern(dir) {
  updateSelectedBar((bar) => {
    const slots = getVisualBeatSlots(bar);
    const len = slots.length;
    if (len < 2) return null;
    const shift = (idx) => ((idx + dir) % len + len) % len;
    const nextRests = (bar.rests || [])
      .filter((i) => i >= 0 && i < len)
      .map(shift);
    const nextVel = {};
    for (const [k, v] of Object.entries(bar.velocities || {})) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && idx < len) nextVel[shift(idx)] = v;
    }
    const nextSlices = {};
    for (const [k, v] of Object.entries(bar.beatSlices || {})) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && idx < len) nextSlices[shift(idx)] = v;
    }
    const nextSounds = {};
    for (const [k, v] of Object.entries(bar.beatSounds || {})) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && idx < len) nextSounds[shift(idx)] = v;
    }
    return { ...bar, rests: nextRests, velocities: nextVel, beatSlices: nextSlices, beatSounds: nextSounds };
  }, dir < 0 ? 'Rotated bar pattern left' : 'Rotated bar pattern right');
}

/** #5: Per-Bar Custom Tempo / Metric Modulation Popover */
let barTempoPopover = null;
function openBarTempoPopover(anchorEl) {
  if (!barTempoPopover) {
    barTempoPopover = document.createElement('div');
    barTempoPopover.id = 'su-bar-tempo-popover';
    barTempoPopover.className = 'su-popover su-bar-tempo-popover';
    barTempoPopover.setAttribute('role', 'dialog');
    barTempoPopover.setAttribute('aria-label', 'Per-bar tempo and metric modulation');
    barTempoPopover.hidden = true;
    barTempoPopover.innerHTML = `
      <div class="su-pop-header">
        <strong>Bar Tempo / Modulation</strong>
        <button type="button" class="su-pop-close" aria-label="Close">✕</button>
      </div>
      <div class="su-mod-presets">
        <button type="button" data-mod-ratio="1.5" data-mod-label="♩=♩.">♩ = ♩. (×1.5)</button>
        <button type="button" data-mod-ratio="0.6667" data-mod-label="♩.=♩">♩. = ♩ (÷1.5)</button>
        <button type="button" data-mod-ratio="1.3333" data-mod-label="3:4">3:4 (×1.33)</button>
        <button type="button" data-mod-ratio="0.75" data-mod-label="4:3">4:3 (×0.75)</button>
      </div>
      <div class="su-tempo-custom-row">
        <label>BPM: <input type="number" class="su-bar-bpm-input" min="20" max="300" step="1" placeholder="Default" /></label>
        <button type="button" class="su-bar-bpm-apply">Apply</button>
        <button type="button" class="su-bar-bpm-clear">Clear</button>
      </div>
    `;
    document.body.appendChild(barTempoPopover);

    barTempoPopover.querySelector('.su-pop-close').addEventListener('click', () => { barTempoPopover.hidden = true; });
    barTempoPopover.querySelectorAll('[data-mod-ratio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ratio = Number(btn.dataset.modRatio);
        const label = btn.dataset.modLabel;
        updateSelectedBar((bar) => ({ ...bar, tempoOverride: null, metricMod: { ratio, label } }), `Bar modulation: ${label}`);
        barTempoPopover.hidden = true;
      });
    });
    barTempoPopover.querySelector('.su-bar-bpm-apply').addEventListener('click', () => {
      const val = Math.round(Number(barTempoPopover.querySelector('.su-bar-bpm-input').value));
      if (!Number.isFinite(val) || val < 20 || val > 300) return;
      updateSelectedBar((bar) => ({ ...bar, tempoOverride: val, metricMod: null }), `Bar tempo set to ${val} BPM`);
      barTempoPopover.hidden = true;
    });
    barTempoPopover.querySelector('.su-bar-bpm-clear').addEventListener('click', () => {
      updateSelectedBar((bar) => {
        const next = { ...bar };
        delete next.tempoOverride;
        delete next.metricMod;
        return next;
      }, 'Cleared bar tempo override');
      barTempoPopover.hidden = true;
    });
    document.addEventListener('pointerdown', (e) => {
      if (!barTempoPopover.hidden && !barTempoPopover.contains(e.target) && !e.target.closest('.su-bar-tempo-btn')) {
        barTempoPopover.hidden = true;
      }
    }, true);
  }

  const { bar } = getSelectedTrackAndBar();
  const input = barTempoPopover.querySelector('.su-bar-bpm-input');
  input.value = bar?.tempoOverride ? String(bar.tempoOverride) : '';
  barTempoPopover.hidden = false;
  positionPopover(barTempoPopover, anchorEl);
}

/** #7: Quick Tap-to-Set Bar Accent Pattern ("Human Tap Entry") */
function stampLiveAccent() {
  const { trackIdx, barIdx, track, bar } = getSelectedTrackAndBar();
  if (!track || !bar) return;
  const targetBarIdx = livePlayState.playing ? (livePlayState.bar % track.barSettings.length) : barIdx;
  const targetBar = track.barSettings[targetBarIdx];
  if (!targetBar) return;
  const slots = getVisualBeatSlots(targetBar);
  const beatSlot = livePlayState.playing ? (livePlayState.beat % Math.max(1, slots.length)) : 0;
  const velocities = { ...(targetBar.velocities || {}) };
  const rests = (targetBar.rests || []).filter((r) => r !== beatSlot);
  const cur = velocities[beatSlot] ?? (beatSlot === 0 ? 1 : 0.7);
  velocities[beatSlot] = cur >= 1 ? 0.7 : 1;
  const barSettings = track.barSettings.map((b, i) => (i === targetBarIdx ? { ...b, rests, velocities } : b));
  AppState.updateTrack(trackIdx, { barSettings });
  BarDisplayController.updateBar(trackIdx, targetBarIdx);
  broadcastState();
  const sq = document.querySelector(`.bar-visual[data-container-index="${trackIdx}"][data-bar-index="${targetBarIdx}"] .beat-square[data-beat-index="${beatSlot}"]`);
  if (sq) {
    sq.classList.remove('su-tap-stamp');
    void sq.offsetWidth;
    sq.classList.add('su-tap-stamp');
  }
}

function positionPopover(pop, anchor) {
  if (!pop || !anchor) return;
  const r = anchor.getBoundingClientRect();
  const pr = pop.getBoundingClientRect();
  const left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, r.left + r.width / 2 - pr.width / 2));
  const top = r.top - pr.height - 10 >= 64 ? r.top - pr.height - 10 : Math.min(window.innerHeight - pr.height - 10, r.bottom + 8);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

/** #2, #5, #7, #9: Inject Bar Tools, Bar Tempo Badges, and 4+ Bar Timeline Minimap */
function syncBarOverlays() {
  const tracks = AppState.getTracks();
  document.querySelectorAll('#all-tracks-wrapper > .track').forEach((card) => {
    const trackIdx = Number(card.dataset.containerIndex);
    const track = tracks[trackIdx];
    if (!track) return;

    // #2, #5, #7: Compact Bar Tools row inside .measures-container
    const mc = card.querySelector('.measures-container');
    if (mc && !mc.querySelector('.su-bar-tools')) {
      const strip = document.createElement('div');
      strip.className = 'su-bar-tools';
      strip.setAttribute('role', 'group');
      strip.setAttribute('aria-label', 'Bar pattern and tempo tools');
      strip.innerHTML = `
        <button type="button" class="su-bar-btn su-copy-bar-btn" title="Copy selected bar pattern">⧉ Copy</button>
        <button type="button" class="su-bar-btn su-paste-bar-btn" title="Paste copied pattern to selected bar" ${copiedBarPattern ? '' : 'disabled'}>📋 Paste</button>
        <button type="button" class="su-bar-btn su-rot-left-btn" title="Rotate beats left">◀</button>
        <button type="button" class="su-bar-btn su-rot-right-btn" title="Rotate beats right">▶</button>
        <button type="button" class="su-bar-btn su-bar-tempo-btn" title="Set per-bar tempo or metric modulation">♩ BPM</button>
        <button type="button" class="su-bar-btn su-tap-pattern-btn" aria-pressed="${tapAccentArmed}" title="Tap while playing (or press K) to stamp beat accents">🖐 Tap</button>
      `;
      strip.querySelector('.su-copy-bar-btn').addEventListener('click', (e) => { e.stopPropagation(); AppState.setSelectedTrackIndex(trackIdx); copyCurrentBarPattern(); });
      strip.querySelector('.su-paste-bar-btn').addEventListener('click', (e) => { e.stopPropagation(); AppState.setSelectedTrackIndex(trackIdx); pasteBarPattern(); });
      strip.querySelector('.su-rot-left-btn').addEventListener('click', (e) => { e.stopPropagation(); AppState.setSelectedTrackIndex(trackIdx); rotateCurrentBarPattern(-1); });
      strip.querySelector('.su-rot-right-btn').addEventListener('click', (e) => { e.stopPropagation(); AppState.setSelectedTrackIndex(trackIdx); rotateCurrentBarPattern(1); });
      strip.querySelector('.su-bar-tempo-btn').addEventListener('click', (e) => { e.stopPropagation(); AppState.setSelectedTrackIndex(trackIdx); openBarTempoPopover(e.currentTarget); });
      strip.querySelector('.su-tap-pattern-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        AppState.setSelectedTrackIndex(trackIdx);
        if (livePlayState.playing) {
          stampLiveAccent();
          tapAccentArmed = true;
        } else {
          tapAccentArmed = !tapAccentArmed;
        }
        document.querySelectorAll('.su-tap-pattern-btn').forEach((b) => {
          b.classList.toggle('is-active', tapAccentArmed);
          b.setAttribute('aria-pressed', String(tapAccentArmed));
        });
        if (!livePlayState.playing) {
          UIController.showTemporaryMessage?.(tapAccentArmed ? 'Tap Entry armed — press Play & tap 🖐 or K on beats' : 'Tap Entry off', 'info');
        }
      });
      mc.appendChild(strip);
    }

    // #5: Per-Bar Tempo / Metric Modulation Badge on each .bar-visual
    const bdc = card.querySelector('.bar-display-container');
    if (!bdc) return;
    track.barSettings.forEach((barData, bIdx) => {
      const barDiv = bdc.querySelector(`.bar-visual[data-bar-index="${bIdx}"]`);
      if (!barDiv) return;
      let badge = barDiv.querySelector('.su-bar-tempo-badge');
      const label = barData.tempoOverride ? `${barData.tempoOverride} BPM` : (barData.metricMod?.label || '');
      if (label) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'su-bar-tempo-badge';
          barDiv.appendChild(badge);
        }
        if (badge.textContent !== label) badge.textContent = label;
      } else if (badge) {
        badge.remove();
      }
      // Mark .bar-beat-indicator as draggable handle for #10
      const ind = barDiv.querySelector('.bar-beat-indicator');
      if (ind && !ind.title.includes('Drag')) {
        ind.title = 'Drag to reorder bar (Alt+Drag to duplicate)';
      }
    });

    // #9: Multi-Bar Horizontal Timeline Minimap inside .bar-display-container (4+ bars)
    let timeline = bdc.querySelector('.su-bar-timeline');
    if (track.barSettings.length >= 4) {
      if (!timeline) {
        timeline = document.createElement('div');
        timeline.className = 'su-bar-timeline';
        timeline.setAttribute('role', 'tablist');
        timeline.setAttribute('aria-label', 'Track bar timeline');
        bdc.prepend(timeline);
      }
      const selTrack = AppState.getSelectedTrackIndex();
      const selBar = AppState.getSelectedBarIndexInContainer();
      const sig = `${track.barSettings.length}:${selTrack === trackIdx ? selBar : -1}:${track.barSettings.map((b) => b.tempoOverride || b.metricMod?.label || '').join(',')}`;
      if (timeline.dataset.sig !== sig) {
        timeline.dataset.sig = sig;
        timeline.innerHTML = track.barSettings.map((b, i) => {
          const isSel = selTrack === trackIdx && selBar === i;
          const hasMod = Boolean(b.tempoOverride || b.metricMod);
          return `<button type="button" role="tab" class="su-tl-bar${isSel ? ' is-selected' : ''}${hasMod ? ' has-mod' : ''}" data-track-idx="${trackIdx}" data-bar-idx="${i}" aria-selected="${isSel}" title="Jump to Bar ${i + 1} (${b.beats}/${b.subdivision === 2 ? 8 : 4})">B${i + 1}</button>`;
        }).join('');
      }
    } else if (timeline) {
      timeline.remove();
    }
  });
}

/** #10: Drag-to-Reorder Bars Within a Track (Alt+Drag duplicates!) */
function initBarDragReorder() {
  let drag = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const ind = e.target?.closest?.('.bar-beat-indicator');
    if (!ind) return;
    const barDiv = ind.closest('.bar-visual');
    const bdc = barDiv?.closest('.bar-display-container');
    if (!barDiv || !bdc) return;
    const trackIdx = Number(barDiv.dataset.containerIndex);
    const fromIdx = Number(barDiv.dataset.barIndex);
    const track = AppState.getTracks()?.[trackIdx];
    if (!track || track.barSettings.length < 2) return;
    drag = {
      pointerId: e.pointerId,
      trackIdx,
      fromIdx,
      targetIdx: fromIdx,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
      alt: e.altKey,
      bdc,
      barDiv,
    };
  }, true);

  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 12) return;
      drag.active = true;
      drag.barDiv.classList.add('su-bar-dragging');
      document.body.classList.add('mt-reordering');
    }
    const bars = [...drag.bdc.querySelectorAll('.bar-visual')];
    bars.forEach((b) => b.classList.remove('su-bar-drop-before', 'su-bar-drop-after'));
    let best = null, bestD = Infinity, after = false;
    for (const b of bars) {
      const r = b.getBoundingClientRect();
      const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      if (d < bestD) { bestD = d; best = b; after = e.clientY > r.top + r.height / 2; }
    }
    if (best) {
      const idx = Number(best.dataset.barIndex);
      if (idx !== drag.fromIdx || drag.alt) {
        best.classList.add(after ? 'su-bar-drop-after' : 'su-bar-drop-before');
      }
      let target = idx;
      if (after && idx < drag.fromIdx) target = idx + 1;
      else if (!after && idx > drag.fromIdx) target = idx - 1;
      drag.targetIdx = Math.max(0, Math.min(bars.length - 1, target));
    }
  });

  const finish = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    drag = null;
    d.barDiv.classList.remove('su-bar-dragging');
    d.bdc.querySelectorAll('.bar-visual').forEach((b) => b.classList.remove('su-bar-drop-before', 'su-bar-drop-after'));
    document.body.classList.remove('mt-reordering');
    if (!d.active) return;
    const track = AppState.getTracks()?.[d.trackIdx];
    if (!track) return;
    const nextBars = track.barSettings.map((b) => structuredClone(b));
    if (d.alt) {
      const copy = structuredClone(nextBars[d.fromIdx]);
      nextBars.splice(d.targetIdx + 1, 0, copy);
      AppState.updateTrack(d.trackIdx, { barSettings: nextBars });
      TrackController.renderTracks();
      broadcastState();
      UIController.showTemporaryMessage?.(`Duplicated Bar ${d.fromIdx + 1} → Bar ${d.targetIdx + 2}`, 'info');
    } else if (d.fromIdx !== d.targetIdx) {
      const [moved] = nextBars.splice(d.fromIdx, 1);
      nextBars.splice(d.targetIdx, 0, moved);
      AppState.updateTrack(d.trackIdx, { barSettings: nextBars });
      AppState.setSelectedTrackIndex(d.trackIdx);
      AppState.setSelectedBarIndexInContainer(d.targetIdx);
      TrackController.renderTracks();
      broadcastState();
      UIController.showTemporaryMessage?.(`Moved Bar ${d.fromIdx + 1} → Bar ${d.targetIdx + 1}`, 'info');
    }
  };
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
}

/** #14: Sound Picker SVG Waveform Thumbnails, Hover Audition & Arrow-Key Audition */
function buildWaveformSvg(soundName) {
  const name = String(soundName || '').toLowerCase();
  let pts = '';
  const buf = AppState.getSoundBuffer?.(soundName);
  if (buf && buf.numberOfChannels > 0) {
    const ch = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(ch.length / 28));
    const coords = [];
    for (let i = 0; i < 28; i++) {
      let peak = 0;
      for (let j = 0; j < step; j++) peak = Math.max(peak, Math.abs(ch[i * step + j] || 0));
      const x = (i / 27) * 56;
      const h = Math.max(1.5, Math.min(11, peak * 11));
      coords.push(`M${x.toFixed(1)},${(12 - h).toFixed(1)} L${x.toFixed(1)},${(12 + h).toFixed(1)}`);
    }
    return `<svg class="su-sound-wave" viewBox="0 0 56 24" aria-hidden="true"><path d="${coords.join(' ')}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  }
  const coords = [];
  for (let i = 0; i < 28; i++) {
    const t = i / 27;
    let y = 0;
    if (name.includes('kick') || name.includes('tom')) y = Math.sin(t * Math.PI * 5 * (1 - t * 0.5)) * Math.exp(-t * 3.2);
    else if (name.includes('snare') || name.includes('clap') || name.includes('noise') || name.includes('shaker') || name.includes('maraca')) y = Math.sin(i * 19.7) * Math.cos(i * 7.3) * Math.exp(-t * 2.4);
    else if (name.includes('hat') || name.includes('cymbal')) y = Math.sin(i * 29.1) * Math.exp(-t * (name.includes('open') ? 1.5 : 4.2));
    else if (name.includes('square')) y = (Math.sin(t * Math.PI * 6) >= 0 ? 0.8 : -0.8) * Math.exp(-t * 1.1);
    else if (name.includes('saw')) y = (((t * 4) % 1) * 1.6 - 0.8) * Math.exp(-t * 1.2);
    else y = Math.sin(t * Math.PI * 6) * Math.exp(-t * 1.8);
    coords.push(`${(t * 56).toFixed(1)},${(12 - y * 9.5).toFixed(1)}`);
  }
  pts = coords.join(' ');
  return `<svg class="su-sound-wave" viewBox="0 0 56 24" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function initSoundPickerEnhancements() {
  try { hoverAuditionEnabled = localStorage.getItem(PREF_HOVER_AUDITION) === '1'; } catch {}
  const modal = document.getElementById('sound-picker-modal');
  const options = document.getElementById('sound-picker-options');
  if (!modal || !options) return;

  const heading = modal.querySelector('.sound-picker-heading');
  if (heading && !heading.querySelector('.su-hover-audition-toggle')) {
    const label = document.createElement('label');
    label.className = 'su-hover-audition-toggle';
    label.innerHTML = `<input type="checkbox" id="su-hover-audition-cb" ${hoverAuditionEnabled ? 'checked' : ''} /> 🔊 Hover audition`;
    label.querySelector('input').addEventListener('change', (e) => {
      hoverAuditionEnabled = e.target.checked;
      try { localStorage.setItem(PREF_HOVER_AUDITION, hoverAuditionEnabled ? '1' : '0'); } catch {}
    });
    heading.appendChild(label);
  }

  const decorateCards = () => {
    options.querySelectorAll('.sound-picker-card').forEach((card) => {
      if (card.dataset.waveDecorated === '1') return;
      card.dataset.waveDecorated = '1';
      const selectBtn = card.querySelector('.sound-picker-select');
      if (selectBtn) {
        selectBtn.insertAdjacentHTML('beforeend', buildWaveformSvg(card.dataset.sound));
      }
    });
  };
  const mo = new MutationObserver(decorateCards);
  mo.observe(options, { childList: true, subtree: true });

  let lastHoverSound = '';
  options.addEventListener('pointerenter', (e) => {
    if (!hoverAuditionEnabled || e.pointerType !== 'mouse') return;
    const card = e.target?.closest?.('.sound-picker-card');
    if (!card || card.dataset.sound === lastHoverSound) return;
    lastHoverSound = card.dataset.sound;
    card.querySelector('.sound-picker-preview')?.click();
  }, true);

  modal.addEventListener('keydown', (e) => {
    if (modal.hidden || modal.style.display === 'none') return;
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const cards = [...options.querySelectorAll('.sound-picker-card')];
    const activeCard = document.activeElement?.closest?.('.sound-picker-card');
    const idx = cards.indexOf(activeCard);
    if (idx < 0) return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 3 : -3;
    const next = cards[Math.max(0, Math.min(cards.length - 1, idx + delta))];
    if (next && next !== activeCard) {
      next.querySelector('.sound-picker-select')?.focus();
      next.querySelector('.sound-picker-preview')?.click();
    }
  });
}

/** #15: Inline Mini FX Pill Popover directly on ✎ Main / ✎ Sub (right-click or long-press) */
function initInlineMiniFxPopover() {
  if (document.getElementById('su-mini-fx-popover')) return;
  const pop = document.createElement('div');
  pop.id = 'su-mini-fx-popover';
  pop.className = 'su-popover su-mini-fx-popover';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Quick sound FX');
  pop.hidden = true;
  pop.innerHTML = `
    <div class="su-pop-header">
      <strong class="su-fx-title">Quick FX</strong>
      <button type="button" class="su-pop-close" aria-label="Close">✕</button>
    </div>
    <div class="su-fx-sliders">
      <label><span>Pitch</span><input type="range" data-fx-key="pitchShift" min="-12" max="12" step="1" value="0" /><output>0st</output></label>
      <label><span>Distort</span><input type="range" data-fx-key="distortion" min="0" max="1" step="0.02" value="0" /><output>0%</output></label>
      <label><span>Delay</span><input type="range" data-fx-key="delayMix" min="0" max="1" step="0.02" value="0" /><output>0%</output></label>
      <label><span>Reverb</span><input type="range" data-fx-key="reverbMix" min="0" max="1" step="0.02" value="0" /><output>0%</output></label>
    </div>
    <div class="su-fx-actions">
      <label class="su-fx-bypass-lbl"><input type="checkbox" class="su-fx-bypass" /> Bypass FX</label>
      <button type="button" class="su-fx-reset">Reset FX</button>
    </div>
  `;
  document.body.appendChild(pop);

  let target = null;
  const close = () => { pop.hidden = true; target = null; };
  pop.querySelector('.su-pop-close').addEventListener('click', close);

  const fmt = (key, val) => key === 'pitchShift' ? `${val > 0 ? '+' : ''}${val}st` : `${Math.round(val * 100)}%`;

  const syncFromTrack = () => {
    if (!target) return;
    const track = AppState.getTracks()?.[target.trackIndex];
    const s = track?.[target.soundType]?.settings || {};
    pop.querySelector('.su-fx-title').textContent = `${track?.name || `Track ${target.trackIndex + 1}`} · ${target.soundType === 'mainBeatSound' ? 'Main FX' : 'Sub FX'}`;
    pop.querySelectorAll('input[data-fx-key]').forEach((inp) => {
      const k = inp.dataset.fxKey;
      const v = Number(s[k] ?? 0);
      inp.value = String(v);
      inp.nextElementSibling.textContent = fmt(k, v);
    });
    pop.querySelector('.su-fx-bypass').checked = Boolean(s.fxBypass);
  };

  const applyFxPatch = (patch) => {
    if (!target) return;
    const track = AppState.getTracks()?.[target.trackIndex];
    if (!track) return;
    const soundObj = track[target.soundType];
    const nextSound = { ...soundObj, settings: { ...(soundObj?.settings || {}), ...patch } };
    AppState.updateTrack(target.trackIndex, { [target.soundType]: nextSound });
    broadcastState();
  };

  pop.querySelectorAll('input[data-fx-key]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const k = inp.dataset.fxKey;
      const v = Number(inp.value);
      inp.nextElementSibling.textContent = fmt(k, v);
      applyFxPatch({ [k]: v });
    });
  });
  pop.querySelector('.su-fx-bypass').addEventListener('change', (e) => {
    applyFxPatch({ fxBypass: e.target.checked });
  });
  pop.querySelector('.su-fx-reset').addEventListener('click', () => {
    applyFxPatch({ pitchShift: 0, distortion: 0, delayMix: 0, reverbMix: 0, fxBypass: false });
    syncFromTrack();
    UIController.showTemporaryMessage?.('FX reset', 'info');
  });

  const openForLabel = (labelEl) => {
    const trackEl = labelEl?.closest?.('.track');
    if (!trackEl) return;
    const trackIndex = Number(trackEl.dataset.containerIndex);
    const soundType = labelEl.classList.contains('sub-sound-label') ? 'subdivisionSound' : 'mainBeatSound';
    target = { trackIndex, soundType };
    syncFromTrack();
    pop.hidden = false;
    positionPopover(pop, labelEl);
  };

  document.addEventListener('contextmenu', (e) => {
    const lbl = e.target?.closest?.('.main-sound-label, .sub-sound-label');
    if (!lbl) return;
    e.preventDefault();
    openForLabel(lbl);
  });

  let holdTimer = null;
  let holdState = null;
  let suppressLabelClickUntil = 0;
  const TOUCH_HOLD_SLOP_PX = 20;
  const cancelHold = () => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    holdState = null;
  };
  document.addEventListener('click', (e) => {
    if (Date.now() < suppressLabelClickUntil && e.target?.closest?.('.main-sound-label, .sub-sound-label')) {
      suppressLabelClickUntil = 0;
      window.__suSuppressSoundModalUntil = 0;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !pop.contains(e.target)) close();
    const lbl = e.target?.closest?.('.main-sound-label, .sub-sound-label');
    if (!lbl || (e.button > 0 && e.pointerType === 'mouse')) return;
    cancelHold();
    holdState = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, lbl };
    holdTimer = setTimeout(() => {
      const active = holdState;
      cancelHold();
      if (!active?.lbl?.isConnected) return;
      const until = Date.now() + 700;
      suppressLabelClickUntil = until;
      window.__suSuppressSoundModalUntil = until;
      try { navigator.vibrate?.(16); } catch {}
      openForLabel(active.lbl);
    }, 420);
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!holdState || e.pointerId !== holdState.pointerId) return;
    if (Math.hypot(e.clientX - holdState.startX, e.clientY - holdState.startY) > TOUCH_HOLD_SLOP_PX) {
      cancelHold();
    }
  }, true);
  ['pointerup', 'pointercancel'].forEach((ev) => {
    document.addEventListener(ev, (e) => {
      if (holdState && e.pointerId === holdState.pointerId) cancelHold();
    }, true);
  });
}

/** #17: Offline WAV Loop & Standard MIDI (.mid) Export */
function encodeWavBlob(audioBuffer) {
  const numCh = audioBuffer.numberOfChannels;
  const len = audioBuffer.length;
  const sr = audioBuffer.sampleRate;
  const byteLen = len * numCh * 2;
  const buf = new ArrayBuffer(44 + byteLen);
  const view = new DataView(buf);
  const str = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); view.setUint32(4, 36 + byteLen, true); str(8, 'WAVE');
  str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true); view.setUint32(24, sr, true);
  view.setUint32(28, sr * numCh * 2, true); view.setUint16(32, numCh * 2, true); view.setUint16(34, 16, true);
  str(36, 'data'); view.setUint32(40, byteLen, true);

  let peak = 0.001;
  const channels = [];
  for (let c = 0; c < numCh; c++) {
    const data = audioBuffer.getChannelData(c);
    channels.push(data);
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(data[i]));
  }
  const gain = peak > 0.98 ? 0.95 / peak : 1;
  let offset = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i] * gain));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buf], { type: 'audio/wav' });
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function exportGrooveWav() {
  const tracks = AppState.getTracks();
  if (!tracks.length || typeof OfflineAudioContext === 'undefined') {
    UIController.showTemporaryMessage?.('Offline audio export unavailable', 'error');
    return;
  }
  const sr = 44100;
  const baseTempo = AppState.getTempo();
  const anySolo = tracks.some((t) => t.solo);
  const calcTrackDur = (t) => t.barSettings.reduce((sum, b, bi) => {
    const bpm = AppState.getPlaybackTempo ? AppState.getPlaybackTempo(bi) : baseTempo;
    return sum + (Number(b.beats) || 4) * (60 / bpm);
  }, 0);
  const loopDur = Math.max(0.5, ...tracks.map(calcTrackDur));
  const totalDur = Math.min(30, loopDur * 2 + 0.35);
  const ctx = new OfflineAudioContext(2, Math.ceil(totalDur * sr), sr);

  for (const track of tracks) {
    if (track.muted || (anySolo && !track.solo)) continue;
    const tGain = ctx.createGain();
    tGain.gain.value = (track.volume ?? 1) * (AppState.getVolume?.() ?? 0.8);
    tGain.connect(ctx.destination);
    for (let cycle = 0; cycle < 2; cycle++) {
      let curT = cycle * loopDur + 0.02;
      for (let bi = 0; bi < track.barSettings.length; bi++) {
        const bar = track.barSettings[bi];
        const bpm = AppState.getPlaybackTempo ? AppState.getPlaybackTempo(bi) : baseTempo;
        const barDur = (Number(bar.beats) || 4) * (60 / bpm);
        const expanded = getBeatSlots(bar);
        const unitDur = barDur / Math.max(1, expanded.length);
        for (let si = 0; si < expanded.length; si++) {
          const slot = expanded[si];
          const logical = slot.baseIndex ?? si;
          if ((bar.rests || []).includes(logical)) continue;
          const vel = bar.velocities?.[logical] ?? (logical === 0 ? 1 : 0.7);
          const soundInfo = slot.mainBeat ? track.mainBeatSound : track.subdivisionSound;
          const sName = soundInfo?.sound || 'Synth Kick';
          const playAt = curT + si * unitDur;
          if (sName.startsWith('Synth')) {
            const fnName = `play${sName.replace('Synth ', '').replace(/ /g, '')}`;
            if (typeof SoundSynth[fnName] === 'function') {
              SoundSynth[fnName](ctx, playAt, { ...(soundInfo?.settings || {}), volume: vel }, tGain);
            }
          } else {
            const buf = AppState.getSoundBuffer?.(sName);
            if (buf) {
              const src = ctx.createBufferSource();
              src.buffer = buf;
              const g = ctx.createGain();
              g.gain.value = vel;
              src.connect(g); g.connect(tGain);
              src.start(playAt);
            }
          }
        }
        curT += barDur;
      }
    }
  }
  const rendered = await ctx.startRendering();
  triggerDownload(encodeWavBlob(rendered), `metronominal-groove-${baseTempo}bpm.wav`);
  UIController.showTemporaryMessage?.(`Exported WAV (${baseTempo} BPM)`, 'success');
}

function writeVarLen(val) {
  let v = Math.max(0, Math.round(val));
  const out = [v & 0x7f];
  while ((v >>= 7) > 0) out.unshift((v & 0x7f) | 0x80);
  return out;
}

function gmDrumNote(soundName = '') {
  const n = soundName.toLowerCase();
  if (n.includes('kick')) return 36;
  if (n.includes('snare')) return 38;
  if (n.includes('clap')) return 39;
  if (n.includes('open hihat')) return 46;
  if (n.includes('hihat')) return 42;
  if (n.includes('hi tom')) return 48;
  if (n.includes('mid tom')) return 45;
  if (n.includes('low tom')) return 41;
  if (n.includes('cymbal')) return 49;
  if (n.includes('cowbell')) return 56;
  if (n.includes('woodblock') || n.includes('click')) return 76;
  if (n.includes('clave')) return 75;
  if (n.includes('shaker') || n.includes('maraca')) return 70;
  if (n.includes('triangle')) return 81;
  return 60;
}

function buildGrooveMidiBlob() {
  const tracks = AppState.getTracks();
  if (!tracks.length) return null;
  const ppq = 480;
  const bpm = AppState.getTempo();
  const mpq = Math.round(60000000 / bpm);
  const chunks = [];

  const makeTrackChunk = (bytes) => {
    const out = new Uint8Array(8 + bytes.length);
    out.set([0x4d, 0x54, 0x72, 0x6b], 0);
    const dv = new DataView(out.buffer);
    dv.setUint32(4, bytes.length, false);
    out.set(bytes, 8);
    return out;
  };

  // Tempo conductor track
  const tempoBytes = [
    0x00, 0xff, 0x51, 0x03, (mpq >> 16) & 0xff, (mpq >> 8) & 0xff, mpq & 0xff,
    0x00, 0xff, 0x2f, 0x00,
  ];
  chunks.push(makeTrackChunk(tempoBytes));

  tracks.forEach((track) => {
    const events = [];
    let tick = 0;
    for (const bar of track.barSettings) {
      const barTicks = Math.round((Number(bar.beats) || 4) * ppq);
      const expanded = getBeatSlots(bar);
      const stepTicks = Math.max(1, Math.round(barTicks / Math.max(1, expanded.length)));
      for (let si = 0; si < expanded.length; si++) {
        const slot = expanded[si];
        const logical = slot.baseIndex ?? si;
        if ((bar.rests || []).includes(logical)) continue;
        const vel = Math.max(20, Math.min(127, Math.round((bar.velocities?.[logical] ?? (logical === 0 ? 1 : 0.7)) * 127)));
        const note = gmDrumNote(slot.mainBeat ? track.mainBeatSound?.sound : track.subdivisionSound?.sound);
        const start = tick + si * stepTicks;
        events.push({ tick: start, data: [0x99, note, vel] });
        events.push({ tick: start + Math.max(15, Math.floor(stepTicks * 0.6)), data: [0x89, note, 0] });
      }
      tick += barTicks;
    }
    events.sort((a, b) => a.tick - b.tick);
    const bytes = [];
    let prev = 0;
    for (const ev of events) {
      bytes.push(...writeVarLen(ev.tick - prev), ...ev.data);
      prev = ev.tick;
    }
    bytes.push(0x00, 0xff, 0x2f, 0x00);
    chunks.push(makeTrackChunk(bytes));
  });

  const header = new Uint8Array(14);
  header.set([0x4d, 0x54, 0x68, 0x64], 0);
  const hdv = new DataView(header.buffer);
  hdv.setUint32(4, 6, false);
  hdv.setUint16(8, 1, false);
  hdv.setUint16(10, chunks.length, false);
  hdv.setUint16(12, ppq, false);

  return new Blob([header, ...chunks], { type: 'audio/midi' });
}

export function exportGrooveMidi() {
  const blob = buildGrooveMidiBlob();
  if (!blob) return;
  const bpm = AppState.getTempo();
  triggerDownload(blob, `metronominal-groove-${bpm}bpm.mid`);
  UIController.showTemporaryMessage?.(`Exported MIDI (${bpm} BPM)`, 'success');
}

/** #16 A/B Snapshot Compare + #17 Export + #19 Flash/Haptic + #20 Tour in Tools Drawer */
function mountDrawerStudioControls() {
  const drawer = document.querySelector('#sticky-edit-filter-bar .mt-tools-drawer');
  if (!drawer || drawer.querySelector('.su-drawer-extras')) return;

  const extras = document.createElement('div');
  extras.className = 'su-drawer-extras';
  extras.innerHTML = `
    <div class="su-ab-group" role="group" aria-label="A/B groove snapshot compare">
      <span class="mt-drawer-label">Snap:</span>
      <button type="button" class="su-extra-btn su-snap-a" title="Click to save/recall Snapshot A (Shift+Click to overwrite)">A</button>
      <button type="button" class="su-extra-btn su-snap-b" title="Click to save/recall Snapshot B (Shift+Click to overwrite)">B</button>
    </div>
    <div class="su-export-group" role="group" aria-label="Export groove">
      <button type="button" class="su-extra-btn su-export-wav" title="Export 2-loop WAV audio file">⬇ WAV</button>
      <button type="button" class="su-extra-btn su-export-mid" title="Export Standard MIDI (.mid) file">⬇ MIDI</button>
    </div>
    <div class="su-cue-group" role="group" aria-label="Beat flash and haptics">
      <button type="button" class="su-extra-btn su-flash-btn" aria-pressed="false" title="Toggle subtle screen-edge beat flash">⚡ Flash</button>
      <button type="button" class="su-extra-btn su-haptic-btn" aria-pressed="false" title="Toggle downbeat haptic vibration">📳 Haptic</button>
      <button type="button" class="su-extra-btn su-tour-btn" title="Replay 3-step quick feature tour">🎓 Tour</button>
    </div>
  `;
  drawer.appendChild(extras);

  const btnA = extras.querySelector('.su-snap-a');
  const btnB = extras.querySelector('.su-snap-b');
  const syncAbBtns = () => {
    btnA.classList.toggle('is-saved', Boolean(snapA));
    btnA.classList.toggle('is-active', activeSnap === 'A');
    btnA.textContent = snapA ? 'A●' : 'A';
    btnB.classList.toggle('is-saved', Boolean(snapB));
    btnB.classList.toggle('is-active', activeSnap === 'B');
    btnB.textContent = snapB ? 'B●' : 'B';
  };
  const handleSnap = async (slot, forceSave = false) => {
    const cur = slot === 'A' ? snapA : snapB;
    if (!cur || forceSave) {
      const snap = structuredClone(await AppState.getCurrentStateForPreset(true));
      if (slot === 'A') snapA = snap; else snapB = snap;
      activeSnap = slot;
      syncAbBtns();
      UIController.showTemporaryMessage?.(`Saved Groove Snapshot ${slot}`, 'success');
    } else {
      await AppState.loadPresetData?.(structuredClone(cur), { history: 'local' });
      TempoController.updateTempoDisplay?.({ animate: false });
      TrackController.renderTracks();
      BarControlsController.updateBeatControlsDisplay?.();
      broadcastState();
      syncBarOverlays();
      activeSnap = slot;
      syncAbBtns();
      UIController.showTemporaryMessage?.(`Recalled Groove Snapshot ${slot}`, 'info');
    }
  };
  btnA.addEventListener('click', (e) => { void handleSnap('A', e.shiftKey); });
  btnB.addEventListener('click', (e) => { void handleSnap('B', e.shiftKey); });
  btnA.addEventListener('contextmenu', (e) => { e.preventDefault(); void handleSnap('A', true); });
  btnB.addEventListener('contextmenu', (e) => { e.preventDefault(); void handleSnap('B', true); });

  extras.querySelector('.su-export-wav').addEventListener('click', () => { void exportGrooveWav(); });
  extras.querySelector('.su-export-mid').addEventListener('click', () => { exportGrooveMidi(); });

  const flashBtn = extras.querySelector('.su-flash-btn');
  const hapticBtn = extras.querySelector('.su-haptic-btn');
  try {
    edgeFlashEnabled = localStorage.getItem(PREF_EDGE_FLASH) === '1';
    hapticEnabled = localStorage.getItem(PREF_HAPTIC) === '1';
  } catch {}
  const syncCueBtns = () => {
    flashBtn.classList.toggle('is-active', edgeFlashEnabled);
    flashBtn.setAttribute('aria-pressed', String(edgeFlashEnabled));
    hapticBtn.classList.toggle('is-active', hapticEnabled);
    hapticBtn.setAttribute('aria-pressed', String(hapticEnabled));
  };
  syncCueBtns();
  flashBtn.addEventListener('click', () => {
    edgeFlashEnabled = !edgeFlashEnabled;
    try { localStorage.setItem(PREF_EDGE_FLASH, edgeFlashEnabled ? '1' : '0'); } catch {}
    syncCueBtns();
    UIController.showTemporaryMessage?.(edgeFlashEnabled ? 'Screen-edge beat flash ON' : 'Screen-edge beat flash OFF', 'info');
  });
  hapticBtn.addEventListener('click', () => {
    hapticEnabled = !hapticEnabled;
    try { localStorage.setItem(PREF_HAPTIC, hapticEnabled ? '1' : '0'); } catch {}
    syncCueBtns();
    if (hapticEnabled) { try { navigator.vibrate?.(16); } catch {} }
    UIController.showTemporaryMessage?.(hapticEnabled ? 'Haptic downbeat pulse ON' : 'Haptic pulse OFF', 'info');
  });
  extras.querySelector('.su-tour-btn').addEventListener('click', () => startCoachmarkTour(0));
}

/** #18: One-Handed Bottom Transport Drawer Option on Mobile (in ☰ Map) */
function mountMobileBottomDockToggle() {
  const row = document.querySelector('#mt-minimap-drawer .mt-mm-utility-row');
  if (!row || row.querySelector('.su-mm-dock-btn')) return;
  try { bottomDockEnabled = localStorage.getItem(PREF_BOTTOM_DOCK) === '1'; } catch {}
  document.body.classList.toggle('su-mobile-bottom-dock', bottomDockEnabled);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'su-mm-dock-btn';
  btn.textContent = bottomDockEnabled ? '⬆ Top' : '⬇ Bottom';
  btn.title = 'Dock mobile playback & edit bars to bottom thumb zone';
  btn.setAttribute('aria-pressed', String(bottomDockEnabled));
  btn.classList.toggle('is-active', bottomDockEnabled);
  btn.addEventListener('click', () => {
    bottomDockEnabled = !bottomDockEnabled;
    document.body.classList.toggle('su-mobile-bottom-dock', bottomDockEnabled);
    try { localStorage.setItem(PREF_BOTTOM_DOCK, bottomDockEnabled ? '1' : '0'); } catch {}
    btn.classList.toggle('is-active', bottomDockEnabled);
    btn.setAttribute('aria-pressed', String(bottomDockEnabled));
    btn.textContent = bottomDockEnabled ? '⬆ Top' : '⬇ Bottom';
    UIController.showTemporaryMessage?.(bottomDockEnabled ? 'One-handed bottom transport ON' : 'Top sticky transport ON', 'info');
  });
  row.appendChild(btn);
}

/** #19: Screen-Edge Flash & Haptic Downbeat Cue */
function initBeatCues() {
  let vignette = document.getElementById('su-edge-flash');
  if (!vignette) {
    vignette = document.createElement('div');
    vignette.id = 'su-edge-flash';
    vignette.className = 'su-edge-flash';
    vignette.setAttribute('aria-hidden', 'true');
    document.body.appendChild(vignette);
  }
  document.addEventListener('metronomebeatprogress', (e) => {
    const d = e.detail || {};
    if (d.stopped) {
      livePlayState = { bar: 0, beat: 0, playing: false };
      document.querySelectorAll('.su-tl-bar.is-playing').forEach((el) => el.classList.remove('is-playing'));
      return;
    }
    livePlayState = { bar: d.bar || 0, beat: d.beat || 0, playing: true };

    // Highlight active bar in #9 timeline minimaps
    document.querySelectorAll('.su-bar-timeline').forEach((tl) => {
      tl.querySelectorAll('.su-tl-bar').forEach((b) => {
        b.classList.toggle('is-playing', Number(b.dataset.barIdx) === (d.bar || 0));
      });
    });

    const isDownbeat = d.beat === 0;
    if (edgeFlashEnabled && !prefersReducedMotion()) {
      vignette.classList.remove('is-pulse', 'is-downbeat');
      void vignette.offsetWidth;
      vignette.classList.add('is-pulse');
      if (isDownbeat) vignette.classList.add('is-downbeat');
    }
    if (hapticEnabled && isDownbeat) {
      try { navigator.vibrate?.(14); } catch {}
    }
  });
}

/** #20: Interactive 3-Step Onboarding Coachmarks (dismissible & replayable) */
const TOUR_STEPS = [
  {
    selector: '#sticky-edit-filter-bar',
    title: '1/3 · Global Edit, Filter & Undo Bar',
    body: 'Switch Rest, Accent, Beat Edit, or Slice modes, open Filter/Exports, Undo/Redo, or add tracks from anywhere on the page.',
  },
  {
    selector: '.bar-visual',
    title: '2/3 · Long-Press Bars & Drag 4|1 Badges',
    body: 'Long-press any measure bar to change subdivisions, drag the 4|1 badge to reorder bars (Alt+drag duplicates), or tap tiny beats for confidence zoom.',
  },
  {
    selector: '.track-pitch-group .track-slider-label, .track-volume-label',
    title: '3/3 · Long-Press Labels to Reset & Quick FX',
    body: 'Long-press any slider label (Vol, Pitch, Swing) to reset it, and right-click or hold ✎ Main / ✎ Sub for inline Quick FX.',
  },
];

let tourCard = null;
let tourIdx = -1;
let tourHighlight = null;

function clearTourHighlight() {
  if (tourHighlight) {
    tourHighlight.classList.remove('su-tour-spotlight');
    tourHighlight = null;
  }
}

export function startCoachmarkTour(stepIndex = 0) {
  if (!tourCard) {
    tourCard = document.createElement('aside');
    tourCard.id = 'su-coachmark';
    tourCard.className = 'su-coachmark';
    tourCard.setAttribute('role', 'dialog');
    tourCard.setAttribute('aria-label', 'Metronominal quick tour');
    tourCard.innerHTML = `
      <div class="su-tour-title"></div>
      <p class="su-tour-body"></p>
      <div class="su-tour-actions">
        <button type="button" class="su-tour-skip">Skip</button>
        <button type="button" class="su-tour-next">Next →</button>
      </div>
    `;
    document.body.appendChild(tourCard);
    tourCard.querySelector('.su-tour-skip').addEventListener('click', closeCoachmarkTour);
    tourCard.querySelector('.su-tour-next').addEventListener('click', () => {
      if (tourIdx + 1 < TOUR_STEPS.length) startCoachmarkTour(tourIdx + 1);
      else closeCoachmarkTour();
    });
  }
  clearTourHighlight();
  tourIdx = stepIndex;
  const step = TOUR_STEPS[tourIdx];
  if (!step) { closeCoachmarkTour(); return; }
  tourCard.querySelector('.su-tour-title').textContent = step.title;
  tourCard.querySelector('.su-tour-body').textContent = step.body;
  tourCard.querySelector('.su-tour-next').textContent = tourIdx === TOUR_STEPS.length - 1 ? 'Done ✓' : 'Next →';
  tourCard.hidden = false;
  const target = document.querySelector(step.selector);
  if (target) {
    tourHighlight = target;
    target.classList.add('su-tour-spotlight');
  }
}

function closeCoachmarkTour() {
  clearTourHighlight();
  if (tourCard) tourCard.hidden = true;
  tourIdx = -1;
  try { localStorage.setItem(PREF_TOUR_DONE, '1'); } catch {}
}

/** Synthwave Option 3: Holographic Chromatic Warp-Portal Iris Burst & Beat-Reactive Rim */
let swPortalDecayTimer = null;
function triggerSynthwaveIrisBurst(el) {
  if (!el || !document.body.classList.contains('synthwave-theme') || prefersReducedMotion()) return;
  const r = el.getBoundingClientRect();
  if (r.width < 20 || r.height < 20 || r.bottom < 0 || r.top > window.innerHeight) return;
  const burst = document.createElement('div');
  burst.className = 'sw-portal-iris-burst';
  burst.setAttribute('aria-hidden', 'true');
  const padX = Math.min(28, Math.round(r.width * 0.08));
  const padY = Math.min(22, Math.round(r.height * 0.1));
  burst.style.left = `${Math.round(r.left - padX)}px`;
  burst.style.top = `${Math.round(r.top - padY)}px`;
  burst.style.width = `${Math.round(r.width + padX * 2)}px`;
  burst.style.height = `${Math.round(r.height + padY * 2)}px`;
  document.body.appendChild(burst);
  if (typeof burst.animate === 'function') {
    const anim = burst.animate(
      [
        { transform: 'scale(0.62)', opacity: 0.92 },
        { transform: 'scale(1.06)', opacity: 0.65, offset: 0.55 },
        { transform: 'scale(1.16)', opacity: 0 },
      ],
      { duration: 340, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
    );
    anim.finished.then(() => burst.remove()).catch(() => burst.remove());
  } else {
    setTimeout(() => burst.remove(), 340);
  }
}

function initSynthwaveWarpPortals() {
  const portalSelectors = [
    '#theme-menu',
    '#visualizer-mode-menu',
    '#mt-minimap-drawer',
    '#su-mini-fx-popover',
    '#su-bar-tempo-popover',
    '#ux-slice-picker',
    '#su-coachmark',
    '#song-mode-panel',
  ];
  const watchHiddenOpen = (el) => {
    if (!el || el.dataset.swPortalWatched === '1') return;
    el.dataset.swPortalWatched = '1';
    let wasHidden = el.hidden || getComputedStyle(el).display === 'none';
    const mo = new MutationObserver(() => {
      const nowHidden = el.hidden || getComputedStyle(el).display === 'none';
      if (wasHidden && !nowHidden) {
        requestAnimationFrame(() => triggerSynthwaveIrisBurst(el));
      }
      wasHidden = nowHidden;
    });
    mo.observe(el, { attributes: true, attributeFilter: ['hidden', 'style', 'class'] });
  };
  const attachPortalWatchers = () => {
    portalSelectors.forEach((sel) => watchHiddenOpen(document.querySelector(sel)));
    document.querySelectorAll('#sticky-edit-filter-bar .mt-tools-drawer').forEach((d) => watchHiddenOpen(d));
  };
  attachPortalWatchers();
  setTimeout(attachPortalWatchers, 600);

  // Fire iris burst when <details> disclosures expand in Synthwave
  document.addEventListener('toggle', (e) => {
    const det = e.target;
    if (det instanceof HTMLDetailsElement && det.open) {
      requestAnimationFrame(() => triggerSynthwaveIrisBurst(det));
    }
  }, true);

  // Watch dynamically appended floating menus (.subdivision-options-container)
  new MutationObserver((records) => {
    if (!document.body.classList.contains('synthwave-theme')) return;
    for (const rec of records) {
      for (const node of rec.addedNodes) {
        if (node instanceof HTMLElement && node.classList.contains('subdivision-options-container')) {
          requestAnimationFrame(() => requestAnimationFrame(() => triggerSynthwaveIrisBurst(node)));
        }
      }
    }
  }).observe(document.body, { childList: true });

  // Beat-reactive chromatic rim pulse ONLY while playing in Synthwave (0 DOM writes in all other themes!)
  let swPortalActive = false;
  const setSwPortalBeat = (val) => {
    const portals = document.querySelectorAll('#theme-menu:not([hidden]), #visualizer-mode-menu:not([hidden]), #mt-minimap-drawer:not([hidden]), #song-mode-panel:not([hidden]), #personal-monitoring[open], #rehearsal-tools-panel[open], #sticky-edit-filter-bar.drawer-open, .subdivision-options-container.visible');
    for (let i = 0; i < portals.length; i++) {
      portals[i].style.setProperty('--sw-portal-beat', val);
    }
  };
  document.addEventListener('metronomebeatprogress', (e) => {
    const d = e.detail || {};
    const isSynth = document.body.classList.contains('synthwave-theme');
    if (d.stopped || !isSynth || prefersReducedMotion()) {
      if (swPortalActive) {
        swPortalActive = false;
        clearTimeout(swPortalDecayTimer);
        setSwPortalBeat('0');
      }
      return;
    }
    const low = Number(window.__metroVisualBus?.audio?.low ?? 0);
    const pulse = d.beat === 0 ? Math.max(0.75, Math.min(1, low + 0.55)) : Math.max(0.32, Math.min(0.7, low + 0.28));
    swPortalActive = true;
    setSwPortalBeat(pulse.toFixed(2));
    clearTimeout(swPortalDecayTimer);
    swPortalDecayTimer = setTimeout(() => {
      swPortalActive = false;
      setSwPortalBeat('0');
    }, 150);
  });
}

export function initializeStudioUpgrades() {
  if (initialized) return;
  initialized = true;

  window.startMetronominalTour = () => startCoachmarkTour(0);
  window.__metronominalStudio = { buildGrooveMidiBlob };

  initBarDragReorder();
  initSoundPickerEnhancements();
  initInlineMiniFxPopover();
  mountDrawerStudioControls();
  mountMobileBottomDockToggle();
  initBeatCues();
  initSynthwaveWarpPortals();

  // #9 Timeline bar jump delegation
  document.addEventListener('click', (e) => {
    const tlBtn = e.target?.closest?.('.su-tl-bar');
    if (!tlBtn) return;
    const tIdx = Number(tlBtn.dataset.trackIdx);
    const bIdx = Number(tlBtn.dataset.barIdx);
    AppState.setSelectedTrackIndex(tIdx);
    AppState.setSelectedBarIndexInContainer(bIdx);
    BarDisplayController.updateSelectionVisuals();
    BarControlsController.updateBeatControlsDisplay();
    document.querySelector(`.bar-visual[data-container-index="${tIdx}"][data-bar-index="${bIdx}"]`)
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
    syncBarOverlays();
  });

  // #7 Keyboard shortcut K for live Tap Accent Entry when armed
  document.addEventListener('keydown', (e) => {
    if (!tapAccentArmed || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    if (e.key.toLowerCase() === 'k') {
      e.preventDefault();
      stampLiveAccent();
    }
  });

  const scheduleSync = () => requestAnimationFrame(() => {
    syncBarOverlays();
    mountDrawerStudioControls();
    mountMobileBottomDockToggle();
  });
  const tracksRoot = document.getElementById('all-tracks-wrapper');
  if (tracksRoot) new MutationObserver(scheduleSync).observe(tracksRoot, { childList: true, subtree: true });
  document.addEventListener('trackselectionchanged', scheduleSync);
  document.addEventListener('barstructurechanged', scheduleSync);
  AppState.subscribeMusicalMutations?.(scheduleSync);
  scheduleSync();

  // #20 Auto-show non-blocking first-visit coachmark on real browsers (skip headless automation)
  try {
    if (!navigator.webdriver && !localStorage.getItem(PREF_TOUR_DONE)) {
      setTimeout(() => startCoachmarkTour(0), 1200);
    }
  } catch {}
}
