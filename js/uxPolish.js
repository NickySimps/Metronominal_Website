/**
 * uxPolish.js
 * High-impact UX & UI ergonomics layer for Metronominal:
 *  - Inline click-to-type BPM editor
 *  - Half-time (1/2x) & double-time (2x) quick tempo buttons
 *  - Hold-to-repeat & Shift+Click +/-10 BPM on tempo buttons
 *  - DAW-style double-click reset on track & master sliders
 *  - Live filled progress tracks (--slider-fill-start / --slider-fill-end) on every range slider
 *  - Active edit mode banner (Rest / Accent / Beat Edit / Slice) + Escape to exit
 *  - One-click Clear Mutes/Solos quick pill when any track is muted or soloed
 *  - Mathrock / odd-meter quick time-signature presets (4/4, 3/4, 5/4, 6/8, 7/8, 9/8, 11/8)
 *  - Auto-clearing tap-tempo status feedback
 *  - Active FX micro-badge sync on track Main / Sub sound buttons
 *  - Dynamic transport aria-label, tooltips, and Speed Trainer active badge
 *  - Universal Escape & backdrop dismissal for modals/popovers
 *  - Preset slot occupancy markers & toast confirmations
 *  - Power-user keyboard shortcuts (M Mute, O Solo, V Visualizer, Shift+Arrows/+-)
 */

import AppState from './appState.js';
import DOM from './domSelectors.js';
import BarDisplayController from './barDisplayController.js';
import BarControlsController from './barControlsController.js';
import TrackController from './tracksController.js';
import TempoController from './tempoController.js';
import VolumeController from './volumeController.js';
import UIController from './uiController.js';
import { sendState } from './webrtc.js';
import { initializeMultiTrackUX, syncMultiTrackUI } from './multiTrackUX.js';
import { initializeStudioUpgrades } from './studioUpgrades.js';
import { assignPieceTextureOffsets } from './surfaceController.js';

const METER_PRESETS = [
  { label: '4/4', beats: 4, subdivision: 1 },
  { label: '3/4', beats: 3, subdivision: 1 },
  { label: '5/4', beats: 5, subdivision: 1 },
  { label: '6/8', beats: 6, subdivision: 2 },
  { label: '7/8', beats: 7, subdivision: 2 },
  { label: '9/8', beats: 9, subdivision: 2 },
  { label: '11/8', beats: 11, subdivision: 2 },
];

function isTypingTarget(el) {
  return Boolean(
    el && (
      el instanceof HTMLInputElement
      || el instanceof HTMLTextAreaElement
      || el instanceof HTMLSelectElement
      || el.isContentEditable
    )
  );
}

/** 6. Update live filled progress bar variables on any <input type="range"> */
export function updateRangeFill(slider) {
  if (!slider || slider.type !== 'range') return;
  const min = Number(slider.min === '' ? 0 : slider.min);
  const max = Number(slider.max === '' ? 100 : slider.max);
  const val = Number(slider.value);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min || !Number.isFinite(val)) return;
  const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
  if (min < 0 && max > 0) {
    const zeroPct = ((0 - min) / (max - min)) * 100;
    const start = Math.min(zeroPct, pct);
    const end = Math.max(zeroPct, pct);
    slider.style.setProperty('--slider-fill-start', `${start.toFixed(2)}%`);
    slider.style.setProperty('--slider-fill-end', `${end.toFixed(2)}%`);
  } else {
    slider.style.setProperty('--slider-fill-start', '0%');
    slider.style.setProperty('--slider-fill-end', `${pct.toFixed(2)}%`);
  }
}

export function syncAllRangeFills(root = document) {
  root.querySelectorAll('input[type="range"]').forEach((slider) => {
    if (slider.dataset.originalValue === undefined) {
      slider.dataset.originalValue = slider.defaultValue !== '' ? slider.defaultValue : slider.value;
    }
    updateRangeFill(slider);
  });
}

/** 1. Inline Click-to-Type BPM Editor + 9. Half-Time (1/2x) & Double-Time (2x) buttons */
function initTempoUX() {
  const bpmDisplay = document.querySelector('.bpm-display');
  const tempoSpan = DOM.tempoDisplay;
  if (!bpmDisplay || !tempoSpan) return;

  tempoSpan.setAttribute('role', 'button');
  tempoSpan.setAttribute('tabindex', '0');
  tempoSpan.title = 'Click to type BPM directly (20–300)';
  tempoSpan.classList.add('ux-bpm-editable');

  const commitTempo = (rawVal) => {
    const parsed = Math.round(Number(rawVal));
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(20, Math.min(300, parsed));
    if (clamped !== AppState.getTempo()) {
      AppState.setTempo(clamped);
      TempoController.updateTempoDisplay({ animate: false });
      sendState(AppState.getCurrentStateForPreset(true));
      UIController.showTemporaryMessage(`Tempo set to ${clamped} BPM`, 'info');
    }
  };

  const openInlineBpmInput = () => {
    if (bpmDisplay.querySelector('.ux-bpm-input')) return;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '20';
    input.max = '300';
    input.step = '1';
    input.value = String(AppState.getTempo());
    input.className = 'ux-bpm-input';
    input.setAttribute('aria-label', 'Type BPM value between 20 and 300');

    tempoSpan.hidden = true;
    tempoSpan.after(input);
    input.focus();
    input.select();

    let closed = false;
    const close = (shouldCommit) => {
      if (closed) return;
      closed = true;
      const val = input.value;
      input.remove();
      tempoSpan.hidden = false;
      if (shouldCommit) commitTempo(val);
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        close(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close(false);
        tempoSpan.focus();
      }
    });
    input.addEventListener('blur', () => close(true));
  };

  tempoSpan.addEventListener('click', openInlineBpmInput);
  tempoSpan.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openInlineBpmInput();
    }
  });

  // 9. Half-time (1/2x) & Double-time (2x) quick multiplier buttons
  if (!bpmDisplay.querySelector('.ux-tempo-multipliers')) {
    const multWrap = document.createElement('div');
    multWrap.className = 'ux-tempo-multipliers';
    multWrap.setAttribute('role', 'group');
    multWrap.setAttribute('aria-label', 'Quick tempo multipliers');

    const halfBtn = document.createElement('button');
    halfBtn.type = 'button';
    halfBtn.className = 'ux-mini-pill ux-tempo-half';
    halfBtn.textContent = '½×';
    halfBtn.title = 'Half tempo (÷2)';
    halfBtn.setAttribute('aria-label', 'Half tempo');
    halfBtn.addEventListener('click', () => {
      const next = Math.max(20, Math.round(AppState.getTempo() / 2));
      commitTempo(next);
    });

    const doubleBtn = document.createElement('button');
    doubleBtn.type = 'button';
    doubleBtn.className = 'ux-mini-pill ux-tempo-double';
    doubleBtn.textContent = '2×';
    doubleBtn.title = 'Double tempo (×2)';
    doubleBtn.setAttribute('aria-label', 'Double tempo');
    doubleBtn.addEventListener('click', () => {
      const next = Math.min(300, Math.round(AppState.getTempo() * 2));
      commitTempo(next);
    });

    multWrap.append(halfBtn, doubleBtn);
    bpmDisplay.appendChild(multWrap);
  }

  // 2. Shift+Click (+/-10 BPM) & Hold-to-Repeat on Tempo - / +
  const bindStepButton = (btn, delta) => {
    if (!btn) return;
    btn.title = delta > 0
      ? 'Increase tempo (+1 BPM · Shift+Click +10 · Hold to repeat)'
      : 'Decrease tempo (-1 BPM · Shift+Click -10 · Hold to repeat)';

    // Shift+Click adjusts by +/-10 instead of +/-1 (offsetting the native +/-1 by +/-9)
    btn.addEventListener('click', (e) => {
      if (!e.shiftKey) return;
      const next = Math.max(20, Math.min(300, AppState.getTempo() + delta * 9));
      AppState.setTempo(next);
      TempoController.updateTempoDisplay({ animate: false });
      sendState(AppState.getCurrentStateForPreset(true));
    });

    let holdDelay = null;
    let holdInterval = null;
    const stopRepeat = () => {
      clearTimeout(holdDelay);
      clearInterval(holdInterval);
      holdDelay = null;
      holdInterval = null;
    };
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      stopRepeat();
      holdDelay = setTimeout(() => {
        holdInterval = setInterval(() => {
          const next = Math.max(20, Math.min(300, AppState.getTempo() + delta));
          AppState.setTempo(next);
          TempoController.updateTempoDisplay({ animate: false });
          sendState(AppState.getCurrentStateForPreset(true));
        }, 75);
      }, 360);
    });
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach((ev) => btn.addEventListener(ev, stopRepeat));
  };

  bindStepButton(DOM.decreaseTempoBtn, -1);
  bindStepButton(DOM.increaseTempoBtn, 1);
}

/** 3. Shared slider default resolver + DAW-style double-click & label long-press reset */
function getSliderResetSpec(slider) {
  if (!slider || slider.disabled) return null;
  if (slider.id === 'volume-slider-input') {
    return { value: '1', message: 'Master volume reset to 100%' };
  }
  if (slider.id === 'audio-latency-slider') {
    return { value: '0', message: 'Latency offset reset to 0 ms' };
  }
  if (slider.classList.contains('track-volume-slider')) {
    return { value: '1', message: 'Track volume reset to 100%' };
  }
  if (slider.classList.contains('track-pitch-slider')) {
    return { value: '0', message: 'Track pitch reset to 0st' };
  }
  if (slider.classList.contains('track-swing-slider')) {
    return { value: '0', message: 'Track swing reset to 0%' };
  }
  if (slider.classList.contains('slider') && slider.closest('.tempo-slider')) {
    return { value: '120', message: 'Tempo reset to 120 BPM' };
  }
  const orig = slider.dataset.originalValue ?? (slider.defaultValue !== '' ? slider.defaultValue : null);
  if (orig !== null) {
    const labelEl = slider.closest('.slider-container, .fx-slider-group, .latency-control-group, .track-slider-row')?.querySelector('label, .track-slider-label');
    const cleanName = labelEl ? labelEl.textContent.replace(/:\s*$/, '').trim() : 'Slider';
    return { value: String(orig), message: `${cleanName} reset to default` };
  }
  return null;
}

function resetSliderToDefault(slider) {
  const spec = getSliderResetSpec(slider);
  if (!spec) return false;
  slider.value = spec.value;
  updateRangeFill(slider);
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  slider.dispatchEvent(new Event('change', { bubbles: true }));
  if (slider.id === 'volume-slider-input') {
    AppState.setVolume(Number(spec.value));
    VolumeController.updateVolumeDisplay({ animate: false });
    sendState(AppState.getCurrentStateForPreset(true));
  } else if (slider.classList.contains('slider') && slider.closest('.tempo-slider')) {
    AppState.setTempo(Number(spec.value));
    TempoController.updateTempoDisplay({ animate: false });
    sendState(AppState.getCurrentStateForPreset(true));
  }
  UIController.showTemporaryMessage(spec.message, 'info');
  return true;
}

function findSliderForLabel(target) {
  const labelEl = target?.closest?.(
    '.track-volume-label, .track-slider-label, .volume-controls-container label, .bpm-display .bpm-text, .bpm-display .tempo-text-box, .slider-container label, .fx-slider-group label, .latency-control-group label, .sticky-tempo-display, .sticky-volume-display'
  );
  if (!labelEl) return null;

  if (labelEl.matches('.sticky-tempo-display, .bpm-display .bpm-text, .bpm-display .tempo-text-box')) {
    return { labelEl, slider: DOM.tempoSlider || document.querySelector('.tempo-slider input[type="range"]') };
  }
  if (labelEl.matches('.sticky-volume-display, .volume-controls-container label')) {
    return { labelEl, slider: document.getElementById('volume-slider-input') };
  }
  if (labelEl.matches('.track-volume-label')) {
    return { labelEl, slider: labelEl.closest('.track-volume-controls')?.querySelector('.track-volume-slider') };
  }
  if (labelEl.matches('.track-slider-label')) {
    return { labelEl, slider: labelEl.closest('.track-slider-row')?.querySelector('input[type="range"]') };
  }
  if (labelEl.htmlFor) {
    const byFor = document.getElementById(labelEl.htmlFor);
    if (byFor?.type === 'range') return { labelEl, slider: byFor };
  }
  const siblingSlider = labelEl.closest('.slider-container, .fx-slider-group, .latency-control-group')?.querySelector('input[type="range"]');
  return siblingSlider ? { labelEl, slider: siblingSlider } : null;
}

function initDoubleClickSliderReset() {
  document.addEventListener('dblclick', (e) => {
    const slider = e.target?.closest?.('input[type="range"]');
    if (!slider || slider.disabled) return;
    resetSliderToDefault(slider);
  });

  // Long-press (~420ms) any slider's name/label to reset that slider to its original position
  const LONG_PRESS_MS = 420;
  let holdTimer = null;
  let holdState = null;
  let swallowNextClickUntil = 0;

  const cancelHold = () => {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    if (holdState?.labelEl) {
      holdState.labelEl.classList.remove('ux-label-holding');
    }
    holdState = null;
  };

  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const match = findSliderForLabel(e.target);
    if (!match || !match.slider || match.slider.disabled) return;

    cancelHold();
    const { labelEl, slider } = match;
    labelEl.classList.add('ux-label-holding');
    holdState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      tolerance: e.pointerType === 'touch' ? 20 : 14,
      labelEl,
      slider,
    };

    holdTimer = setTimeout(() => {
      const active = holdState;
      cancelHold();
      if (!active) return;
      if (resetSliderToDefault(active.slider)) {
        swallowNextClickUntil = Date.now() + 550;
        try { navigator.vibrate?.(18); } catch {}
        active.labelEl.classList.remove('ux-label-reset-flash');
        void active.labelEl.offsetWidth;
        active.labelEl.classList.add('ux-label-reset-flash');
        setTimeout(() => active.labelEl.classList.remove('ux-label-reset-flash'), 360);
      }
    }, LONG_PRESS_MS);
  }, true);

  document.addEventListener('pointermove', (e) => {
    if (!holdState || e.pointerId !== holdState.pointerId) return;
    if (Math.hypot(e.clientX - holdState.startX, e.clientY - holdState.startY) > holdState.tolerance) {
      cancelHold();
    }
  }, true);

  ['pointerup', 'pointercancel'].forEach((ev) => {
    document.addEventListener(ev, (e) => {
      if (holdState && e.pointerId === holdState.pointerId) cancelHold();
    }, true);
  });

  document.addEventListener('contextmenu', (e) => {
    if (holdState || Date.now() < swallowNextClickUntil) {
      if (findSliderForLabel(e.target)) e.preventDefault();
    }
  }, true);

  document.addEventListener('click', (e) => {
    if (Date.now() < swallowNextClickUntil && findSliderForLabel(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

/** 8. Mathrock / odd-meter quick time-signature presets */
function initMeterPresets() {
  const timingGroup = document.querySelector('.timing-controls-group');
  if (!timingGroup || timingGroup.querySelector('.ux-meter-presets')) return;

  const strip = document.createElement('div');
  strip.className = 'ux-meter-presets';
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Quick time signature presets');

  const lbl = document.createElement('span');
  lbl.className = 'control-label ux-meter-label';
  lbl.textContent = 'Meter:';
  strip.appendChild(lbl);

  const buttons = [];
  for (const preset of METER_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ux-meter-btn';
    btn.textContent = preset.label;
    btn.dataset.beats = String(preset.beats);
    btn.dataset.subdivision = String(preset.subdivision);
    btn.title = `Set selected bar to ${preset.label} (${preset.beats} beats, ${preset.subdivision === 2 ? '1/8' : '1/4'})`;
    btn.addEventListener('click', () => {
      const trackIdx = AppState.getSelectedTrackIndex();
      const barIdx = AppState.getSelectedBarIndexInContainer();
      const tracks = AppState.getTracks();
      const track = tracks[trackIdx];
      if (!track || !track.barSettings?.[barIdx]) return;
      const barSettings = track.barSettings.map((b, i) => (
        i === barIdx
          ? { ...b, beats: preset.beats, subdivision: preset.subdivision, rests: [], velocities: {} }
          : b
      ));
      AppState.updateTrack(trackIdx, { barSettings });
      if (DOM.beatMultiplierSelect) DOM.beatMultiplierSelect.value = String(preset.subdivision);
      BarDisplayController.updateBar(trackIdx, barIdx);
      BarControlsController.updateBarControlsForSelectedTrack();
      sendState(AppState.getCurrentStateForPreset(true));
      syncMeterButtons();
      UIController.showTemporaryMessage(`Bar ${barIdx + 1} set to ${preset.label}`, 'info');
    });
    strip.appendChild(btn);
    buttons.push(btn);
  }

  timingGroup.appendChild(strip);

  function syncMeterButtons() {
    const trackIdx = AppState.getSelectedTrackIndex();
    const barIdx = AppState.getSelectedBarIndexInContainer();
    const bar = AppState.getTracks()[trackIdx]?.barSettings?.[barIdx];
    for (const btn of buttons) {
      const match = Boolean(bar && Number(bar.beats) === Number(btn.dataset.beats) && Number(bar.subdivision) === Number(btn.dataset.subdivision));
      btn.setAttribute('aria-pressed', String(match));
    }
  }

  document.addEventListener('trackselectionchanged', syncMeterButtons);
  document.addEventListener('barstructurechanged', syncMeterButtons);
  document.addEventListener('barSelected', syncMeterButtons);
  AppState.subscribeMusicalMutations?.(syncMeterButtons);
  syncMeterButtons();
}

/** 5. Active Edit Mode Banner + 7. Clear Mutes/Solos Quick Pill */
function initTrackStatusBar() {
  const barDisplay = document.querySelector('.bar-display');
  if (!barDisplay || document.getElementById('ux-track-status-bar')) return;

  const statusBar = document.createElement('div');
  statusBar.id = 'ux-track-status-bar';
  statusBar.className = 'ux-track-status-bar';
  statusBar.hidden = true;

  const editBadge = document.createElement('div');
  editBadge.className = 'ux-edit-mode-banner';
  editBadge.hidden = true;
  editBadge.innerHTML = '<span class="ux-edit-mode-text"></span><button type="button" class="ux-mini-pill ux-exit-edit-btn" aria-label="Exit beat edit mode">Done (Esc)</button>';

  const mixBadge = document.createElement('div');
  mixBadge.className = 'ux-mix-alert-banner';
  mixBadge.hidden = true;
  mixBadge.innerHTML = '<span class="ux-mix-alert-text"></span><button type="button" class="ux-mini-pill ux-clear-mix-btn">Clear Mutes / Solos</button>';

  statusBar.append(editBadge, mixBadge);
  barDisplay.before(statusBar);

  const exitEditModes = () => {
    const exited = Boolean(TrackController.clearEditModes?.());
    if (exited) syncStatusBar();
    return exited;
  };

  editBadge.querySelector('.ux-exit-edit-btn').addEventListener('click', exitEditModes);

  mixBadge.querySelector('.ux-clear-mix-btn').addEventListener('click', () => {
    const tracks = AppState.getTracks();
    let changed = false;
    tracks.forEach((t, idx) => {
      if (t.muted || t.solo) {
        AppState.updateTrack(idx, { muted: false, solo: false });
        changed = true;
      }
    });
    if (changed) {
      TrackController.renderTracks();
      sendState(AppState.getCurrentStateForPreset(true));
      UIController.showTemporaryMessage('Cleared all mutes & solos', 'info');
      syncStatusBar();
    }
  });

  const syncStatusBar = () => {
    const mode = AppState.isSliceMode?.()
      ? { key: 'slice', label: 'Slice Mode — click or drag across beats to cycle slices' }
      : AppState.isRestMode?.()
        ? { key: 'rest', label: 'Rest Mode — click or drag across beats to toggle rests' }
        : AppState.isAccentMode?.()
          ? { key: 'accent', label: 'Accent Mode — click or drag across beats to cycle accents' }
          : document.body.classList.contains('beat-edit-mode')
            ? { key: 'edit', label: 'Beat Sound Edit — click any beat to customize its sound' }
            : null;

    document.body.dataset.uxEditMode = mode ? mode.key : '';
    if (mode) {
      editBadge.querySelector('.ux-edit-mode-text').textContent = mode.label;
      editBadge.hidden = false;
    } else {
      editBadge.hidden = true;
    }

    const tracks = AppState.getTracks();
    const muted = tracks.filter((t) => t.muted).length;
    const soloed = tracks.filter((t) => t.solo).length;
    if (muted > 0 || soloed > 0) {
      const parts = [];
      if (muted > 0) parts.push(`${muted} muted`);
      if (soloed > 0) parts.push(`${soloed} soloed`);
      mixBadge.querySelector('.ux-mix-alert-text').textContent = `Mix: ${parts.join(' · ')}`;
      mixBadge.hidden = false;
    } else {
      mixBadge.hidden = true;
    }

    statusBar.hidden = editBadge.hidden && mixBadge.hidden;
  };

  // Escape exits active beat edit mode when no modal/subdivision popup is open
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (document.querySelector('.subdivision-options-container.visible')) return;
    const openModal = [...document.querySelectorAll('.modal')].some((m) => !m.hidden && getComputedStyle(m).display !== 'none');
    if (openModal) return;
    if (exitEditModes()) {
      e.preventDefault();
    }
  });

  document.addEventListener('click', () => requestAnimationFrame(syncStatusBar));
  document.addEventListener('editmodechanged', () => requestAnimationFrame(syncStatusBar));
  AppState.subscribeMusicalMutations?.(() => requestAnimationFrame(syncStatusBar));
  syncStatusBar();
}

/** 11. Active FX micro-badge on Track Main / Sub sound buttons */
function syncTrackFxBadges() {
  const hasActiveFx = (soundInfo) => {
    const s = soundInfo?.settings;
    if (!s || s.fxBypass === true) return false;
    return (Number(s.distortion) || 0) > 0 || (Number(s.delayMix) || 0) > 0 || (Number(s.reverbMix) || 0) > 0;
  };
  const tracks = AppState.getTracks();
  document.querySelectorAll('.track[data-container-index]').forEach((trackEl) => {
    const idx = Number(trackEl.dataset.containerIndex);
    const track = tracks[idx];
    if (!track) return;
    const mainActive = hasActiveFx(track.mainBeatSound);
    const subActive = hasActiveFx(track.subdivisionSound);
    const mainLabel = trackEl.querySelector('.edit-main-sound-btn, .main-sound-row .sound-label');
    const subLabel = trackEl.querySelector('.edit-sub-sound-btn, .sub-sound-row .sound-label');
    mainLabel?.toggleAttribute('data-has-fx', mainActive);
    subLabel?.toggleAttribute('data-has-fx', subActive);
  });
}

/** 10. Auto-clear tap-tempo feedback after 3s inactivity */
function initTapFeedbackAutoClear() {
  let timer = null;
  DOM.tapTempoBtn?.addEventListener('click', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (DOM.tapTempoFeedback) DOM.tapTempoFeedback.textContent = '';
    }, 3000);
  });
}

/** 12. Dynamic transport aria-label + 14. Active toolbar badges + 17. Preset slot markers */
function initControlBadgesAndFeedback() {
  const syncPlayBtnA11y = () => {
    const btn = DOM.startStopBtn;
    if (!btn) return;
    const playing = AppState.isPlaying?.() || btn.classList.contains('active');
    btn.setAttribute('aria-label', playing ? 'Stop metronome (Space)' : 'Play metronome (Space)');
    btn.title = playing ? 'Stop metronome (Space)' : 'Play metronome (Space)';
    btn.setAttribute('aria-pressed', String(Boolean(playing)));
  };
  document.addEventListener('playbackstatechange', syncPlayBtnA11y);
  DOM.startStopBtn?.addEventListener('click', () => setTimeout(syncPlayBtnA11y, 50));
  syncPlayBtnA11y();

  // Speed trainer active indicator on #speed-trainer-btn
  const stToggle = document.getElementById('st-enable-toggle');
  const stBtn = document.getElementById('speed-trainer-btn');
  const syncSpeedTrainerBadge = () => {
    if (!stToggle || !stBtn) return;
    const on = Boolean(stToggle.checked);
    stBtn.classList.toggle('active', on);
    stBtn.setAttribute('aria-pressed', String(on));
  };
  stToggle?.addEventListener('change', syncSpeedTrainerBadge);
  syncSpeedTrainerBadge();

  // Preset slot occupancy markers + Save/Clear toast feedback
  const markSavedPresetSlots = () => {
    const select = DOM.presetSlotSelect;
    if (!select) return;
    for (const opt of select.options) {
      const idx = Number(opt.value);
      const raw = localStorage.getItem(`metronomePreset_${idx}`);
      const clean = opt.textContent.replace(/^●\s+/, '');
      opt.textContent = raw ? `● ${clean}` : clean;
    }
  };
  markSavedPresetSlots();
  DOM.savePresetButton?.addEventListener('click', () => {
    setTimeout(() => {
      markSavedPresetSlots();
      const slot = Number(DOM.presetSlotSelect?.value || 0) + 1;
      UIController.showTemporaryMessage(`Saved to Slot ${slot}`, 'success');
    }, 60);
  });
  DOM.clearPresetButton?.addEventListener('click', () => {
    setTimeout(() => {
      markSavedPresetSlots();
      const slot = Number(DOM.presetSlotSelect?.value || 0) + 1;
      UIController.showTemporaryMessage(`Cleared Slot ${slot}`, 'info');
    }, 60);
  });
  document.getElementById('copy-link-btn')?.addEventListener('click', () => {
    UIController.showTemporaryMessage('Room link copied to clipboard', 'success');
  });
}

/** 13. Universal Escape & backdrop dismiss for modals */
function initModalDismissUX() {
  const modalIds = ['speed-trainer-modal', 'share-modal', 'manage-recordings-modal'];
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    for (const id of modalIds) {
      const modal = document.getElementById(id);
      if (modal && !modal.hidden && getComputedStyle(modal).display !== 'none') {
        modal.style.display = 'none';
        e.preventDefault();
        return;
      }
    }
  });
}

/** 18. Power-user keyboard shortcuts (M Mute, O Solo, V Visualizer, Shift+Arrows/+-) */
function initPowerShortcuts() {
  const shortcutsBar = document.querySelector('.keyboard-shortcuts span');
  if (shortcutsBar && !shortcutsBar.textContent.includes('Mute')) {
    shortcutsBar.innerHTML += ' · <kbd>M</kbd> Mute · <kbd>O</kbd> Solo · <kbd>V</kbd> Visualizer · <kbd>Shift</kbd>+<kbd>+</kbd>/<kbd>-</kbd> ±10 BPM';
  }

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    if (isTypingTarget(e.target)) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

    if (e.shiftKey && (key === '+' || key === '=')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const next = Math.min(300, AppState.getTempo() + 10);
      AppState.setTempo(next);
      TempoController.updateTempoDisplay({ animate: false });
      sendState(AppState.getCurrentStateForPreset(true));
      return;
    }
    if (e.shiftKey && (key === '-' || key === '_')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const next = Math.max(20, AppState.getTempo() - 10);
      AppState.setTempo(next);
      TempoController.updateTempoDisplay({ animate: false });
      sendState(AppState.getCurrentStateForPreset(true));
      return;
    }
    if (e.shiftKey && key === 'ArrowUp') {
      e.preventDefault();
      e.stopImmediatePropagation();
      AppState.setVolume(Math.min(1, AppState.getVolume() + 0.1));
      VolumeController.updateVolumeDisplay({ animate: false });
      sendState(AppState.getCurrentStateForPreset(true));
      return;
    }
    if (e.shiftKey && key === 'ArrowDown') {
      e.preventDefault();
      e.stopImmediatePropagation();
      AppState.setVolume(Math.max(0.01, AppState.getVolume() - 0.1));
      VolumeController.updateVolumeDisplay({ animate: false });
      sendState(AppState.getCurrentStateForPreset(true));
      return;
    }
    if (e.shiftKey) return;

    if (key === 'm') {
      e.preventDefault();
      const idx = AppState.getSelectedTrackIndex();
      document.querySelector(`.track[data-container-index="${idx}"] .track-mute-btn`)?.click();
    } else if (key === 'o') {
      e.preventDefault();
      const idx = AppState.getSelectedTrackIndex();
      document.querySelector(`.track[data-container-index="${idx}"] .track-solo-btn`)?.click();
    } else if (key === 'v') {
      e.preventDefault();
      document.getElementById('visualizer-mode-btn')?.click();
    }
  }, true);
}

/** Upgrade #1: Inline Slice-Count Quick-Picker (right-click or long-press a beat in Slice mode) */
function initSliceQuickPicker() {
  if (document.getElementById('ux-slice-picker')) return;
  const SLICE_OPTIONS = [1, 2, 3, 4, 6, 8, 16, 32];
  const popover = document.createElement('div');
  popover.id = 'ux-slice-picker';
  popover.className = 'ux-slice-picker';
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', 'Choose beat slice count');
  popover.hidden = true;

  let activeTarget = null;

  const closePicker = () => {
    popover.hidden = true;
    activeTarget = null;
  };

  SLICE_OPTIONS.forEach((cnt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ux-slice-opt';
    btn.dataset.sliceVal = String(cnt);
    btn.textContent = cnt === 1 ? '1×' : `${cnt}×`;
    btn.title = cnt === 1 ? 'Clear slices (1×)' : `Slice beat into ${cnt} equal hits`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!activeTarget) return;
      const { trackIndex, barIndex, beatIndex } = activeTarget;
      AppState.setBeatSlices(trackIndex, barIndex, beatIndex, cnt, beatIndex);
      AppState.setSelectedTrackIndex(trackIndex);
      AppState.setSelectedBarIndexInContainer(barIndex);
      BarDisplayController.updateBar(trackIndex, barIndex);
      sendState(AppState.getCurrentStateForPreset(true));
      UIController.showTemporaryMessage?.(cnt === 1 ? `Beat ${beatIndex + 1} cleared to 1×` : `Beat ${beatIndex + 1} sliced ${cnt}×`, 'info');
      closePicker();
    });
    popover.appendChild(btn);
  });

  document.body.appendChild(popover);

  const openForBeat = (beatSquare) => {
    if (!beatSquare?.isConnected) return;
    const visual = beatSquare.closest('.bar-visual');
    if (!visual) return;
    const trackIndex = Number(visual.dataset.containerIndex);
    const barIndex = Number(visual.dataset.barIndex);
    const beatIndex = Number(beatSquare.dataset.beatIndex);
    const bar = AppState.getTracks()?.[trackIndex]?.barSettings?.[barIndex];
    if (![trackIndex, barIndex, beatIndex].every((n) => Number.isInteger(n) && n >= 0) || !bar) return;

    activeTarget = { trackIndex, barIndex, beatIndex };
    const current = Number(bar.beatSlices?.[beatIndex]) || 1;
    popover.querySelectorAll('.ux-slice-opt').forEach((b) => {
      const isCur = Number(b.dataset.sliceVal) === current;
      b.classList.toggle('is-active', isCur);
      b.setAttribute('aria-pressed', String(isCur));
    });

    popover.hidden = false;
    const r = beatSquare.getBoundingClientRect();
    const pr = popover.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, r.left + r.width / 2 - pr.width / 2));
    const top = r.top - pr.height - 10 >= 64 ? r.top - pr.height - 10 : Math.min(window.innerHeight - pr.height - 10, r.bottom + 8);
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
  };

  document.addEventListener('slicequickpicker', (e) => {
    if (e.detail?.beatSquare) openForBeat(e.detail.beatSquare);
  });

  document.addEventListener('contextmenu', (e) => {
    if (!AppState.isSliceMode?.()) return;
    const beat = e.target?.closest?.('.beat-square[data-beat-index]');
    if (!beat) return;
    e.preventDefault();
    openForBeat(beat);
  });

  document.addEventListener('pointerdown', (e) => {
    if (!popover.hidden && !popover.contains(e.target)) closePicker();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !popover.hidden) {
      e.stopPropagation();
      closePicker();
    }
  });
}

/** Upgrade #7: Visual Count-In Countdown Overlay (1 · 2 · 3 · 4 pulse badge) */
function initCountInOverlay() {
  if (document.getElementById('ux-countin-overlay')) return;
  const overlay = document.createElement('div');
  overlay.id = 'ux-countin-overlay';
  overlay.className = 'ux-countin-overlay';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'assertive');
  overlay.hidden = true;
  overlay.innerHTML = `
    <span class="ux-countin-tag">COUNT-IN</span>
    <span class="ux-countin-num">1</span>
  `;
  document.body.appendChild(overlay);

  const numEl = overlay.querySelector('.ux-countin-num');

  const hide = () => {
    overlay.hidden = true;
    overlay.classList.remove('is-accent', 'is-pulse');
  };

  document.addEventListener('metronomecountin', (e) => {
    const d = e.detail || {};
    numEl.textContent = String(d.barBeat ?? d.remaining ?? 1);
    overlay.hidden = false;
    overlay.classList.toggle('is-accent', Boolean(d.isAccent));
    overlay.classList.remove('is-pulse');
    void overlay.offsetWidth;
    overlay.classList.add('is-pulse');
  });
  document.addEventListener('metronomecountincancel', hide);
  document.addEventListener('playbackstopped', hide);
}

/** Mobile / Touch Thumb-Only Slider Grab:
 * Prevents accidental slider jumps while scrolling on mobile by requiring
 * touch contacts to land on (or immediately around) the slider thumb. */
function getRangeThumbCenter(slider) {
  const rect = slider.getBoundingClientRect();
  const min = Number(slider.min === '' ? 0 : slider.min);
  const max = Number(slider.max === '' ? 100 : slider.max);
  const val = Number(slider.value);
  const ratio = max > min && Number.isFinite(val)
    ? Math.max(0, Math.min(1, (val - min) / (max - min)))
    : 0.5;
  const cs = getComputedStyle(slider);
  const thumbSize = parseFloat(cs.getPropertyValue('--slider-thumb-size')) || 20;
  const isVertical = cs.writingMode?.startsWith('vertical');
  if (isVertical) {
    const travel = Math.max(0, rect.height - thumbSize);
    const reversed = cs.direction === 'rtl';
    const cy = reversed
      ? rect.bottom - thumbSize / 2 - ratio * travel
      : rect.top + thumbSize / 2 + ratio * travel;
    return { x: rect.left + rect.width / 2, y: cy, isVertical: true, thumbSize };
  }
  const travel = Math.max(0, rect.width - thumbSize);
  const cx = rect.left + thumbSize / 2 + ratio * travel;
  return { x: cx, y: rect.top + rect.height / 2, isVertical: false, thumbSize };
}

function isPointOnRangeThumb(slider, clientX, clientY) {
  const thumb = getRangeThumbCenter(slider);
  const grabRadius = Math.max(26, thumb.thumbSize * 1.25);
  const crossRadius = Math.max(28, thumb.thumbSize * 1.35);
  if (thumb.isVertical) {
    return Math.abs(clientY - thumb.y) <= grabRadius && Math.abs(clientX - thumb.x) <= crossRadius;
  }
  return Math.abs(clientX - thumb.x) <= grabRadius && Math.abs(clientY - thumb.y) <= crossRadius;
}

function initMobileThumbOnlySliders() {
  const isCoarseViewport = () => (
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
    || window.innerWidth <= 767
  );

  const handleTouchContact = (slider, clientX, clientY) => {
    if (!slider || slider.disabled) return;
    if (isPointOnRangeThumb(slider, clientX, clientY)) {
      delete slider.dataset.uxBlockedUntil;
      delete slider.dataset.uxBlockedVal;
      slider.dataset.uxThumbActive = '1';
      slider.classList.add('ux-thumb-grabbed');
    } else {
      delete slider.dataset.uxThumbActive;
      slider.classList.remove('ux-thumb-grabbed');
      slider.dataset.uxBlockedVal = slider.value;
      slider.dataset.uxBlockedUntil = String(Date.now() + 650);
    }
  };

  const clearThumbState = () => {
    document.querySelectorAll('input[type="range"].ux-thumb-grabbed').forEach((s) => {
      s.classList.remove('ux-thumb-grabbed');
      delete s.dataset.uxThumbActive;
    });
  };

  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && !isCoarseViewport()) return;
    // Allow fine mouse clicks on desktop; enforce thumb-grab on touch pointers or coarse mobile devices
    if (e.pointerType === 'mouse' && !(typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)) return;
    const slider = e.target?.closest?.('input[type="range"]');
    if (!slider) return;
    handleTouchContact(slider, e.clientX, e.clientY);
  }, true);

  document.addEventListener('touchstart', (e) => {
    const touch = e.changedTouches?.[0];
    const slider = e.target?.closest?.('input[type="range"]');
    if (!touch || !slider) return;
    handleTouchContact(slider, touch.clientX, touch.clientY);
  }, { capture: true, passive: true });

  // Revert & suppress any stray native input/change emitted by an off-thumb touch tap
  const guardRangeEvent = (e) => {
    const slider = e.target;
    if (!slider || slider.tagName !== 'INPUT' || slider.type !== 'range') return;
    const blockedUntil = Number(slider.dataset.uxBlockedUntil || 0);
    if (blockedUntil && Date.now() < blockedUntil && slider.dataset.uxThumbActive !== '1') {
      const saved = slider.dataset.uxBlockedVal;
      if (saved !== undefined && slider.value !== saved) {
        slider.value = saved;
        updateRangeFill(slider);
      }
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  };
  document.addEventListener('input', guardRangeEvent, true);
  document.addEventListener('change', guardRangeEvent, true);

  ['pointerup', 'pointercancel', 'touchend', 'touchcancel'].forEach((ev) => {
    document.addEventListener(ev, clearThumbState, true);
  });
}

let initialized = false;
export function initializeUXPolish() {
  if (initialized) return;
  initialized = true;

  initTempoUX();
  initMobileThumbOnlySliders();
  initDoubleClickSliderReset();
  initMeterPresets();
  initTrackStatusBar();
  initTapFeedbackAutoClear();
  initControlBadgesAndFeedback();
  initModalDismissUX();
  initPowerShortcuts();
  initSliceQuickPicker();
  initCountInOverlay();
  initializeMultiTrackUX();
  initializeStudioUpgrades();

  // Keep all slider fills & FX badges live across inputs and dynamic re-renders
  const onRangeEvent = (e) => {
    if (e.target?.type === 'range') updateRangeFill(e.target);
  };
  document.addEventListener('input', onRangeEvent, true);
  document.addEventListener('change', onRangeEvent, true);
  document.addEventListener('tempochange', () => updateRangeFill(DOM.tempoSlider));
  document.addEventListener('themeapplied', () => syncAllRangeFills());

  const syncTrackCount = () => {
    const count = AppState.getTracks?.().length ?? document.querySelectorAll('#all-tracks-wrapper .track').length;
    document.body.dataset.trackCount = String(count);
  };

  let syncQueued = false;
  const scheduleSync = () => {
    syncTrackCount();
    syncAllRangeFills();
    if (syncQueued) return;
    syncQueued = true;
    requestAnimationFrame(() => {
      syncQueued = false;
      syncTrackCount();
      syncAllRangeFills();
      syncTrackFxBadges();
      syncMultiTrackUI();
      assignPieceTextureOffsets(document);
    });
  };
  const observer = new MutationObserver(scheduleSync);
  const tracksRoot = document.getElementById('all-tracks-wrapper');
  if (tracksRoot) observer.observe(tracksRoot, { childList: true, subtree: true });
  const modalsRoot = document.getElementById('sound-settings-modal');
  if (modalsRoot) observer.observe(modalsRoot, { childList: true, subtree: false });
  const fxModal = document.getElementById('sound-effects-modal');
  if (fxModal) observer.observe(fxModal, { childList: true, subtree: false });

  AppState.subscribeMusicalMutations?.(scheduleSync);

  syncTrackCount();
  syncAllRangeFills();
  syncTrackFxBadges();
  assignPieceTextureOffsets(document);
}
