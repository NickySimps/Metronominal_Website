import { WebRTC, sendState, initializeShareControls, initializeWebRTC, disconnect, disconnectAllPeers } from "./js/webrtc.js";
import AppState from "./js/appState.js";
import DOM from "./js/domSelectors.js";
import UIController from "./js/uiController.js";
import ThemeController from "./js/themeController.js";
import TempoController from "./js/tempoController.js";
import PlaybackController from "./js/playbackController.js";
import BarControlsController from "./js/barControlsController.js";
import BarDisplayController from './js/barDisplayController.js'
import TrackController from "./js/tracksController.js";
import PresetController from "./js/presetController.js";
import VolumeController from "./js/volumeController.js";
import MetronomeEngine from "./js/metronomeEngine.js";
import SoundSettingsModal from "./js/soundSettingsModal.js";
import Oscilloscope from "./js/oscilloscope.js"; // 1. IMPORT a new module
import UserInteraction from './js/userInteraction.js';
import AudioController from './js/audioController.js';
import RecordingManager from './js/recordingManager.js';
import StickyControls from './js/stickyControls.js';
import SongController from './js/songController.js';
import SpeedTrainerController from './js/speedTrainerController.js';
import MidiController from './js/midiController.js';
import MonitoringController from './js/monitoringController.js';
import { initializeRehearsalTools } from './js/rehearsalTools.js';
import { initializeBeatPrecisionMount } from './js/beatPrecisionMount.js';
import { initializeWorkflowTools } from './js/workflowTools.js';
import { initializeMelodyReuse } from './js/melodyReuse.js';
import { initializeInteractionMotion, emitInteractionMotion } from './js/interactionMotion.js';
import { initializeUXPolish } from './js/uxPolish.js';

let qrCodeInstance = null;
let appInitialized = false;
let pendingStartupPlay = false;
// The audio files finish loading asynchronously. Capture a Play request made
// during that window instead of silently losing it before the controllers attach.
function queueStartupPlay() {
  pendingStartupPlay = !pendingStartupPlay;
  if (DOM.startStopBtn) {
    DOM.startStopBtn.textContent = pendingStartupPlay ? '…' : '▶';
    DOM.startStopBtn.classList.toggle('pending', pendingStartupPlay);
  }
  if (pendingStartupPlay) AppState.getAudioContext()?.resume().catch(() => {});
}

for (const playButton of [DOM.startStopBtn, document.getElementById('sticky-play-pause-btn')]) {
  playButton?.addEventListener('click', event => {
    if (appInitialized) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    queueStartupPlay();
  }, true);
}

function syncAbLoopOptions() {
  const start = document.getElementById("ab-start-bar");
  const end = document.getElementById("ab-end-bar");
  if (!start || !end) return;
  const barCount = AppState.getAbLoopBarCount ? AppState.getAbLoopBarCount() : 1;
  const loop = AppState.getAbLoop ? AppState.getAbLoop() : { startBar: 0, endBar: 0 };
  for (const select of [start, end]) {
    const currentValue = select.value;
    select.replaceChildren();
    for (let index = 1; index <= barCount; index += 1) {
      const option = new Option(String(index), String(index));
      select.add(option);
    }
    select.value = currentValue && Number(currentValue) <= barCount
      ? currentValue
      : String(select === start ? loop.startBar + 1 : loop.endBar + 1);
  }
}

/**
 * Refreshes all relevant UI components to reflect the current AppState.
 */
function refreshUIFromState(options = {}) {
  const animate = options.animate !== false;
  TempoController.updateTempoDisplay({ animate });
  VolumeController.updateVolumeDisplay({ animate });
  UIController.updateScreenOffToggleBtn();
  if (DOM.countInBarsSelect) DOM.countInBarsSelect.value = String(AppState.getCountInBars());
  if (DOM.audioLatencySlider && DOM.audioLatencyValue) {
    const val = AppState.getLatencyOffset ? AppState.getLatencyOffset() : 0;
    DOM.audioLatencySlider.value = String(val);
    DOM.audioLatencyValue.textContent = `${val > 0 ? '+' : ''}${val} ms`;
  }
  SongController.render();

  syncAbLoopOptions();
  const abLoop = AppState.getAbLoop ? AppState.getAbLoop() : { enabled: false, startBar: 0, endBar: 0 };
  const abStartInput = document.getElementById("ab-start-bar");
  const abEndInput = document.getElementById("ab-end-bar");
  const abBtn = document.getElementById("ab-loop-toggle-btn");
  const abInputs = document.getElementById("ab-loop-inputs");
  if (abStartInput) abStartInput.value = String(abLoop.startBar + 1);
  if (abEndInput) abEndInput.value = String(abLoop.endBar + 1);
  if (abBtn) {
    abBtn.textContent = abLoop.enabled ? "🔂 Loop ON" : "🔂 A/B Loop";
    abBtn.classList.toggle("active", abLoop.enabled);
  }
  if (abInputs) {
    abInputs.classList.toggle("open", abLoop.enabled);
  }

  TrackController.renderTracks();
  BarControlsController.updateBarControlsForSelectedTrack();
  
  // Only the host should send state updates
  if (window.isHost) {
    sendState(AppState.getCurrentStateForPreset(true));
  }

  if (
    AppState.getCurrentTheme() === "3dRoom" &&
    ThemeController.is3DSceneActive()
  ) {
    ThemeController.update3DScenePostStateChange();
  }
}

function syncPlaybackState() {
  const isPlaying = AppState.isPlaying(); 
  if (isPlaying && !MetronomeEngine.isPlaying()) {
    MetronomeEngine.start();
  } else if (!isPlaying && MetronomeEngine.isPlaying()) {
    MetronomeEngine.stop();
  }
}



/**
 * Initializes the entire application.
 */
function hideKeyboardShortcutsOnTouch() {
  const shortcuts = document.querySelector('.keyboard-shortcuts');
  if (!shortcuts) return;

  const hide = () => {
    if (window.matchMedia('(max-width: 767px)').matches) {
      shortcuts.hidden = true;
      shortcuts.setAttribute('aria-hidden', 'true');
    }
  };

  if (navigator.maxTouchPoints > 0 && window.matchMedia('(max-width: 767px)').matches) hide();
  window.addEventListener('pointerdown', (event) => {
    if ((navigator.maxTouchPoints > 0 || event.target === window)
      && (event.pointerType === 'touch' || event.pointerType === 'pen')) hide();
  }, { passive: true });
}

async function initialize() {
  initializeInteractionMotion(document);
  hideKeyboardShortcutsOnTouch();
  // Theme selection is device-local and must not wait for audio/network I/O.
  ThemeController.initializeThemeControls();
  MonitoringController.initialize();
  // 1. Initialize AudioContext and handle its state.
  const audioContext = AppState.initializeAudioContext();

  if (!audioContext) {
    console.warn("AudioContext could not be initialized. Sound will be unavailable.");
  } else {
    await AppState.loadAudioBuffers();
  }

  // 3. Load state from local storage or reset.
  const stateLoaded = await AppState.loadStateFromLocalStorage();
  if (!stateLoaded) {
    AppState.resetState();
  }

  // 4. Initialize all controllers.
  Oscilloscope.init(); // INITIALIZE the oscilloscope
  // Keep Reset's authority, stop and restore work in its existing owner. The
  // shell decorates only the completed outcome, shared by button and shortcut.
  const resetToDefaults = UIController.resetToDefaults;
  UIController.resetToDefaults = async (...args) => {
    const before = JSON.stringify(AppState.getMusicalSnapshot());
    const wasPlaying = AppState.isPlaying();
    const accepted = await resetToDefaults(...args);
    if (accepted === true && !AppState.isPlaying()
      && (wasPlaying || JSON.stringify(AppState.getMusicalSnapshot()) !== before)) {
      const reset = DOM.resetButton;
      const rect = reset?.getBoundingClientRect();
      const anchor = rect && rect.bottom > 0 && rect.top < innerHeight
        ? reset : document.getElementById('sticky-play-pause-btn');
      emitInteractionMotion(anchor, 'reset');
    }
    return accepted;
  };
  UIController.initializeUIControls(refreshUIFromState);
  // Loading saved musical state can restore an older theme. Keep the latest
  // device choice, including a choice made while the audio files were loading.
  ThemeController.applyTheme(localStorage.getItem('selectedTheme') || AppState.getCurrentTheme());
  TempoController.initializeTempoControls();
  // Observe the existing synchronous TAP handler; never calculate or apply a second tempo.
  const tapBefore = new WeakMap();
  DOM.tapTempoBtn?.addEventListener('click', event => {
    tapBefore.set(event, AppState.getTempo());
  }, true);
  DOM.tapTempoBtn?.addEventListener('click', event => {
    if (window.isHost && AppState.getTapCount() >= 2
      && tapBefore.has(event) && AppState.getTempo() !== tapBefore.get(event)) {
      emitInteractionMotion(DOM.tapTempoBtn, 'tempo');
    }
  });
  PlaybackController.initializePlaybackControls();
  BarControlsController.initializeBarControls();
  TrackController.init();
  PresetController.initializePresetControls(refreshUIFromState);
  VolumeController.initializeVolumeControls();
  DOM.countInBarsSelect?.addEventListener('change', () => {
    AppState.setCountInBars(DOM.countInBarsSelect.value);
    if (window.isHost) {
      sendState(AppState.getCurrentStateForPreset(true));
    }
  });
  if (DOM.audioLatencySlider && DOM.audioLatencyValue) {
    DOM.audioLatencySlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10) || 0;
      AppState.setLatencyOffset(val);
      DOM.audioLatencyValue.textContent = `${val > 0 ? '+' : ''}${val} ms`;
    });
  }
  const abStart = document.getElementById("ab-start-bar");
  const abEnd = document.getElementById("ab-end-bar");
  const abBtn = document.getElementById("ab-loop-toggle-btn");
  const abInputs = document.getElementById("ab-loop-inputs");
  if (abStart && abEnd && abBtn && abInputs) {
    const updateAb = (event) => {
      const before = JSON.stringify(AppState.getAbLoop());
      let s = (parseInt(abStart.value, 10) || 1) - 1;
      let e = (parseInt(abEnd.value, 10) || 1) - 1;
      if (s > e) {
        if (event?.target === abStart) e = s;
        else s = e;
      }
      AppState.setAbLoop({ startBar: s, endBar: e });
      refreshUIFromState();
      if (JSON.stringify(AppState.getAbLoop()) !== before) emitInteractionMotion(event?.target, 'adjust');
    };
    abStart.addEventListener("input", updateAb);
    abEnd.addEventListener("input", updateAb);
    abBtn.addEventListener("click", () => {
      const current = AppState.getAbLoop();
      const nextEnabled = !current.enabled;
      AppState.setAbLoop({ enabled: nextEnabled });
      abBtn.textContent = nextEnabled ? "🔂 Loop ON" : "🔂 A/B Loop";
      abBtn.classList.toggle("active", nextEnabled);
      abInputs.classList.toggle("open", nextEnabled);
      const accepted = AppState.getAbLoop();
      if (accepted.enabled !== current.enabled) emitInteractionMotion(abBtn, accepted.enabled ? 'loop' : 'toggle');
    });
  }
  SoundSettingsModal.init();
  RecordingManager.init();
  SpeedTrainerController.init();
  MidiController.init();
  UIController.initializeConnectionModal();
  console.log('DOM.recordingDisplayModal:', DOM.recordingDisplayModal);
  AudioController.initialize();
  initializeMelodyReuse({ onApplied: () => {
    TrackController.renderTracks();
    sendState(AppState.getCurrentStateForPreset(true));
  } });
  StickyControls.init();
  await SongController.initialize(refreshUIFromState);
  
  // Register Sticky Controls listeners
  TempoController.registerTempoChangeListener(() => StickyControls.updateDisplay());
  // TempoController owns tempochange DOM updates and invokes the registered sticky-display callback.
  VolumeController.registerVolumeChangeListener(() => StickyControls.updateDisplay());
  MetronomeEngine.registerPlayStateChangeListener(() => StickyControls.updatePlayButtonState());


  // 5. First UI render and start oscilloscope if audio is already active
  refreshUIFromState();
  initializeUXPolish();
  if(AppState.getAudioContext()?.state === 'running') {
    Oscilloscope.start();
  }

  document.addEventListener('historyapplied', () => refreshUIFromState({ animate: false }));
  await initializeRehearsalTools(document.getElementById('rehearsal-tools'));
  await initializeBeatPrecisionMount(document.getElementById('beat-precision-controls'), document.getElementById('all-tracks-wrapper'));
  await initializeWorkflowTools(document.getElementById('rehearsal-tools'), { refreshUI: () => refreshUIFromState({ animate: false }) });
  
  // Unlock AudioContext on first user interaction (Crucial for Mobile)
  const unlockAudio = async (event) => {
      const anchor = event.target?.closest?.('button, input, select, summary');
      await UserInteraction.handleFirstInteraction(anchor || undefined);
      // Only remove listeners once the context is genuinely running;
      // on iOS the first attempt can fail (interrupted state, mute switch).
      if (UserInteraction.audioContextInitialized) {
          document.removeEventListener('click', unlockAudio);
          document.removeEventListener('keydown', unlockAudio);
          document.removeEventListener('touchend', unlockAudio);
      }
  };
  document.addEventListener('click', unlockAudio);
  document.addEventListener('keydown', unlockAudio);
  // iOS requires the gesture to complete: touchend counts as user activation,
  // touchstart alone may not.
  document.addEventListener('touchend', unlockAudio);

  initializeShareControls();
  await initializeWebRTC();

  appInitialized = true;
  if (pendingStartupPlay) {
    pendingStartupPlay = false;
    if (DOM.startStopBtn) {
      DOM.startStopBtn.textContent = '▶';
      DOM.startStopBtn.classList.remove('pending');
    }
    await MetronomeEngine.togglePlay();
  }

  // Hosts close their room; clients leave it and return to a fresh solo session.
  if (DOM.disconnectBtn) {
    DOM.disconnectBtn.addEventListener('click', () => {
      if (window.isHost) {
        disconnectAllPeers();
      } else {
        disconnect();
        const soloUrl = new URL(window.location.href);
        soloUrl.searchParams.delete('room');
        window.location.replace(soloUrl.href);
      }
    });
  }

  console.log("Metronominal initialized successfully.");
}



/**
 * Handles all UI updates that need to happen when track selection changes.
 */
function handleTrackSelectionChange(event) {
  syncAbLoopOptions();
  BarControlsController.updateBarControlsForSelectedTrack();
  // Only scroll if shouldScroll is not explicitly false
  if (event.detail && event.detail.shouldScroll === false) {
    return;
  }
  TrackController.scrollToSelectedTrack();
}

// --- EVENT LISTENERS ---

// Listen for the custom event from tracksController.js
document.addEventListener('trackselectionchanged', handleTrackSelectionChange);

document.addEventListener('barstructurechanged', () => {
  syncAbLoopOptions();
  const loop = AppState.getAbLoop?.();
  if (loop) AppState.setAbLoop(loop);
});


if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js');
      const banner = document.getElementById('app-update-banner');
      const updateDismissedKey = 'metronominal-update-dismissed';
      const hideUpdate = () => {
        const wasVisible = Boolean(banner && !banner.hidden);
        if (banner) banner.hidden = true;
        return wasVisible;
      };
      const showUpdate = () => {
        if (banner && sessionStorage.getItem(updateDismissedKey) !== '1') banner.hidden = false;
      };
      document.getElementById('app-update-btn')?.addEventListener('click', () => {
        sessionStorage.setItem(updateDismissedKey, '1');
        hideUpdate();
        // Only the navigation request is known here. Never delay native reload
        // or imply that activation/offline upgrade has already completed.
        emitInteractionMotion(DOM.startStopBtn, 'pending');
        window.location.reload();
      });
      document.getElementById('app-update-dismiss')?.addEventListener('click', () => {
        sessionStorage.setItem(updateDismissedKey, '1');
        if (hideUpdate()) emitInteractionMotion(DOM.startStopBtn, 'cancel');
      });
      if (registration.waiting) showUpdate();
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdate();
        });
      });
    } catch (err) {
      console.warn('Service Worker registration failed:', err);
    }
  });
}

// Start the application once the DOM is ready.
document.addEventListener("DOMContentLoaded", initialize);

// Keyboard shortcut handling
document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement || event.target.isContentEditable) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  // Let focused controls perform their native activation, including descendants.
  if ((key === " " || key === "Enter") && event.target.closest?.(
    'button, a[href], summary, [role="button"], [role="link"], audio[controls], video[controls]'
  )) return;
  switch (key) {
    case " ": // Spacebar: Toggle play/pause
      event.preventDefault();
      if (appInitialized) MetronomeEngine.togglePlay();
      else queueStartupPlay();
      break;
    case "t": // 't': Tap tempo
      event.preventDefault();
      DOM.tapTempoBtn.click(); // Simulate click on the tap tempo button
      break;
    case "l":
      event.preventDefault();
      document.getElementById('ab-loop-toggle-btn')?.click();
      break;
    case "s":
      event.preventDefault();
      document.getElementById('song-mode-enabled')?.click();
      break;
    case "r": // 'r': Reset
      event.preventDefault();
      void UIController.resetToDefaults();
      break;
    case "=": // '=' Increase Tempo
    case "+":
      event.preventDefault();
      DOM.increaseTempoBtn.click();
      break;
    case "-": // '-' Decrease Tempo
    case "_":
      event.preventDefault();
      DOM.decreaseTempoBtn.click();
      break;
    case "]": // ']' Increase Bars
      event.preventDefault();
      BarControlsController.increaseBarLength();
      break;
    case "[": // '[' Decrease Bars
      event.preventDefault();
      BarControlsController.decreaseBarLength();
      break;
    case "'": // ''' Increase Beats (Apostrophe)
      event.preventDefault();
      DOM.increaseMeasureLengthBtn.click();
      break;
    case ";": // ';' Decrease Beats (Semicolon)
      event.preventDefault();
      DOM.decreaseMeasureLengthBtn.click();
      break;
    case "d": // 'd': Disconnect all peers (host only)
      event.preventDefault();
      if (window.isHost) {
        disconnectAllPeers();
      }
      break;
    case "ArrowUp":
      event.preventDefault();
      AppState.setVolume(AppState.getVolume() + 0.01);
      VolumeController.updateVolumeDisplay({ animate: true });
      if (window.isHost) {
        sendState(AppState.getCurrentStateForPreset(true));
      }
      break;
    case "ArrowDown":
      event.preventDefault();
      AppState.setVolume(AppState.getVolume() - 0.01);
      VolumeController.updateVolumeDisplay({ animate: true });
      if (window.isHost) {
        sendState(AppState.getCurrentStateForPreset(true));
      }
      break;
  }
});