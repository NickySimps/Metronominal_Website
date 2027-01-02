/**
 * stickyControls.js
 * Manages the collapsed playback controls that appear when the main transport is out of view.
 */

import AppState from "./appState.js";
import MetronomeEngine from "./metronomeEngine.js";
import TempoController from "./tempoController.js";
import VolumeController from "./volumeController.js";
import DOM from "./domSelectors.js";
import { sendState } from "./webrtc.js";
import { emitInteractionMotion } from "./interactionMotion.js";
import { getTotalSlots, getSlotInfo } from "./beatTiming.js";

const StickyControls = {
  elements: {},
  lastPlaying: null,

  init: () => {
    StickyControls.elements = {
      container: document.getElementById("sticky-mobile-controls"),
      tempoDecrease: document.getElementById("sticky-tempo-decrease"),
      tempoIncrease: document.getElementById("sticky-tempo-increase"),
      bpmDisplay: document.getElementById("sticky-bpm-display"),
      playPauseBtn: document.getElementById("sticky-play-pause-btn"),
      volumeDecrease: document.getElementById("sticky-volume-decrease"),
      volumeIncrease: document.getElementById("sticky-volume-increase"),
      volumeValue: document.getElementById("sticky-volume-value"),
    };

    if (!StickyControls.elements.container) return;

    StickyControls.setupEventListeners();
    StickyControls.setupScrollListener();
    StickyControls.setupBeatProgressStrip();
    StickyControls.setupDragScrubReadouts();
    
    // Initial sync
    StickyControls.updateDisplay();
    
    // Hook into global updates (optional, but good for robust sync)
    // For now, we rely on the fact that AppState updates usually trigger UI updates.
    // We can add a listener or poll if needed, but manual calls in event handlers work for local actions.
    // For remote/state updates, we might need to hook into `refreshUIFromState` in script.js.
  },

  setupEventListeners: () => {
    const els = StickyControls.elements;

    // Tempo
    els.tempoDecrease.addEventListener("click", () => {
      const before = AppState.getTempo();
      AppState.decreaseTempo();
      sendState(AppState.getCurrentStateForPreset(true));
      TempoController.updateTempoDisplay(); // Updates main UI
      if (AppState.getTempo() !== before) emitInteractionMotion(els.tempoDecrease, 'tempo');
    });

    els.tempoIncrease.addEventListener("click", () => {
      const before = AppState.getTempo();
      AppState.increaseTempo();
      sendState(AppState.getCurrentStateForPreset(true));
      TempoController.updateTempoDisplay();
      if (AppState.getTempo() !== before) emitInteractionMotion(els.tempoIncrease, 'tempo');
    });

    // Play/Pause
    els.playPauseBtn.addEventListener("click", async () => {
      await MetronomeEngine.togglePlay();
    });

    // Volume
    els.volumeDecrease.addEventListener("click", () => {
      let currentVol = AppState.getVolume();
      let newVol = Math.max(0, currentVol - 0.05); // 5% step
      AppState.setVolume(newVol);
      VolumeController.updateVolumeDisplay();
      if (AppState.getVolume() !== currentVol) emitInteractionMotion(els.volumeDecrease, 'volume');
      if (window.isHost) {
        sendState(AppState.getCurrentStateForPreset(true));
      }
    });

    els.volumeIncrease.addEventListener("click", () => {
      let currentVol = AppState.getVolume();
      let newVol = Math.min(1, currentVol + 0.05); // 5% step
      AppState.setVolume(newVol);
      VolumeController.updateVolumeDisplay();
      if (AppState.getVolume() !== currentVol) emitInteractionMotion(els.volumeIncrease, 'volume');
      if (window.isHost) {
        sendState(AppState.getCurrentStateForPreset(true));
      }
    });
  },

  setupScrollListener: () => {
    const mainContainer = document.querySelector(".main-container");
    let lastFloatingActive = null;
    let floatingRaf = 0;

    const updateFloatingState = () => {
      floatingRaf = 0;
      const startStopBtn = DOM.startStopBtn;
      if (!startStopBtn) return;

      const scrollOffset = Math.max(window.scrollY || 0, mainContainer ? mainContainer.scrollTop : 0);
      const rect = startStopBtn.getBoundingClientRect();
      let explicitlyTranslatedOffscreen = false;
      if (scrollOffset <= 1) {
        const transform = getComputedStyle(startStopBtn).transform;
        explicitlyTranslatedOffscreen = transform !== "none"
          && new DOMMatrixReadOnly(transform).m42 < -1;
      }
      const topSafeEdge = window.innerWidth <= 767 ? 52 : 0;
      const mainTransportIsVisible = scrollOffset <= 1 && !explicitlyTranslatedOffscreen
        ? true
        : rect.bottom > topSafeEdge
          && rect.top < window.innerHeight
          && rect.right > 0
          && rect.left < window.innerWidth;
      const floatingControlsAreActive = !mainTransportIsVisible;
      if (floatingControlsAreActive === lastFloatingActive) return;
      lastFloatingActive = floatingControlsAreActive;
      StickyControls.elements.container.classList.toggle("sticky-active", floatingControlsAreActive);
      StickyControls.elements.container.toggleAttribute("inert", !floatingControlsAreActive);
      StickyControls.elements.container.setAttribute("aria-hidden", String(!floatingControlsAreActive));
      document.body.classList.toggle("sticky-playback-active", floatingControlsAreActive);
    };

    const scheduleFloatingUpdate = () => {
      if (floatingRaf) return;
      floatingRaf = requestAnimationFrame(updateFloatingState);
    };

    window.addEventListener("scroll", scheduleFloatingUpdate, { passive: true });
    if (mainContainer) {
      mainContainer.addEventListener("scroll", scheduleFloatingUpdate, { passive: true });
    }
    window.addEventListener("resize", scheduleFloatingUpdate, { passive: true });
    if ("IntersectionObserver" in window) {
      StickyControls.visibilityObserver = new IntersectionObserver(scheduleFloatingUpdate, { threshold: 0 });
      StickyControls.visibilityObserver.observe(DOM.startStopBtn);
    }
    if ("MutationObserver" in window) {
      StickyControls.layoutObserver = new MutationObserver(scheduleFloatingUpdate);
      StickyControls.layoutObserver.observe(DOM.startStopBtn, { attributes: true, attributeFilter: ["class", "style"] });
    }
    updateFloatingState();
  },

  /** Upgrade #4: Live hairline beat-position progress strip along bottom of sticky mobile transport */
  setupBeatProgressStrip: () => {
    const container = StickyControls.elements.container;
    if (!container || container.querySelector(".sticky-progress-track")) return;

    const strip = document.createElement("div");
    strip.className = "sticky-progress-track";
    strip.setAttribute("aria-hidden", "true");
    strip.hidden = true;
    strip.innerHTML = `<div class="sticky-progress-fill"></div><span class="sticky-progress-label"></span>`;
    container.appendChild(strip);

    const fill = strip.querySelector(".sticky-progress-fill");
    const label = strip.querySelector(".sticky-progress-label");

    document.addEventListener("metronomebeatprogress", (e) => {
      const d = e.detail || {};
      if (d.stopped) {
        strip.hidden = true;
        fill.style.width = "0%";
        label.textContent = "";
        return;
      }
      const track = AppState.getTracks()?.[0];
      const bar = track?.barSettings?.[d.bar];
      if (!bar) return;
      const totalSlots = Math.max(1, getTotalSlots(bar));
      const pct = Math.max(4, Math.min(100, ((d.beat + 1) / totalSlots) * 100));
      const slotInfo = getSlotInfo(bar, d.beat);
      const displayBeat = (slotInfo?.sourceBeat ?? d.beat) + 1;
      const totalBeats = Math.max(1, Number(bar.beats) || 4);
      strip.hidden = false;
      fill.style.width = `${pct.toFixed(1)}%`;
      label.textContent = `Bar ${d.bar + 1} · ${displayBeat}/${totalBeats}`;
    });
  },

  /** Upgrade #10: Horizontal drag-to-scrub BPM & Volume directly on sticky readouts (cooperates with long-press reset) */
  setupDragScrubReadouts: () => {
    const container = StickyControls.elements.container;
    if (!container) return;

    const attachScrub = (el, { getStart, applyDelta, onEnd }) => {
      if (!el || el.dataset.scrubBound === "1") return;
      el.dataset.scrubBound = "1";
      el.style.touchAction = "pan-y";
      let scrub = null;

      el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        scrub = { pointerId: e.pointerId, startX: e.clientX, startVal: getStart(), active: false };
      });

      window.addEventListener("pointermove", (e) => {
        if (!scrub || e.pointerId !== scrub.pointerId) return;
        const dx = e.clientX - scrub.startX;
        if (!scrub.active && Math.abs(dx) >= 10) {
          scrub.active = true;
          el.classList.add("is-scrubbing");
          try { el.setPointerCapture?.(e.pointerId); } catch {}
        }
        if (scrub.active) {
          e.preventDefault();
          applyDelta(scrub.startVal, dx);
        }
      }, { passive: false });

      const finish = (e) => {
        if (!scrub || e.pointerId !== scrub.pointerId) return;
        const wasActive = scrub.active;
        scrub = null;
        el.classList.remove("is-scrubbing");
        if (wasActive) onEnd?.();
      };
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
    };

    const tempoEl = container.querySelector(".sticky-tempo-display");
    attachScrub(tempoEl, {
      getStart: () => AppState.getTempo(),
      applyDelta: (startBpm, dx) => {
        const next = Math.max(20, Math.min(300, Math.round(startBpm + dx * 0.45)));
        if (next !== AppState.getTempo()) {
          AppState.setTempo(next);
          TempoController.updateTempoDisplay();
        }
      },
      onEnd: () => sendState(AppState.getCurrentStateForPreset(true)),
    });

    const volEl = container.querySelector(".sticky-volume-display");
    attachScrub(volEl, {
      getStart: () => AppState.getVolume(),
      applyDelta: (startVol, dx) => {
        const next = Math.max(0, Math.min(1, Math.round((startVol + dx * 0.0055) * 100) / 100));
        if (Math.abs(next - AppState.getVolume()) >= 0.005) {
          AppState.setVolume(next);
          VolumeController.updateVolumeDisplay();
        }
      },
      onEnd: () => {
        if (window.isHost) sendState(AppState.getCurrentStateForPreset(true));
      },
    });
  },

  updateDisplay: () => {
    const els = StickyControls.elements;
    if (els.bpmDisplay) {
      els.bpmDisplay.textContent = AppState.getTempo();
    }
    if (els.volumeValue) {
      els.volumeValue.textContent = Math.round(AppState.getVolume() * 100) + "%";
    }
    StickyControls.updatePlayButtonState();
  },

  updatePlayButtonState: () => {
    const els = StickyControls.elements;
    const isPlaying = AppState.isPlaying();
    const changed = StickyControls.lastPlaying !== null && StickyControls.lastPlaying !== isPlaying;
    StickyControls.lastPlaying = isPlaying;
    if (els.playPauseBtn) {
      els.playPauseBtn.textContent = isPlaying ? "■" : "▶";
      els.playPauseBtn.classList.toggle("active", isPlaying);
      if (changed && els.container?.classList.contains('sticky-active')) {
        emitInteractionMotion(els.playPauseBtn, isPlaying ? 'play' : 'stop');
      }
    }
  }
};

export default StickyControls;
