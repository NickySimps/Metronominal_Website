/**
 * uiController.js
 * This module handles general UI updates and interactions not covered by
 * more specific controllers (like BarDisplayController or BarControlsController).
 * This includes tempo display, volume display, and the main reset functionality.
 */

import AppState from './appState.js';
import { emitInteractionMotion } from './interactionMotion.js';
import DOM from './domSelectors.js';
import BarDisplayController from './barDisplayController.js';
import BarControlsController from './barControlsController.js';
import ThemeController from './themeController.js'; // For applying theme on reset
import MetronomeEngine from './metronomeEngine.js'; // For stopping engine on reset
import TempoController from './tempoController.js'; // For updating tempo display on reset
import VolumeController from './volumeController.js';
import UserInteraction from './userInteraction.js';
import { enablePlayback, sendState, getDesiredHostPlaybackState, isSynchronizationJoined } from './webrtc.js';

function isIOS() {
    return [
        'iPad Simulator',
        'iPhone Simulator',
        'iPod Simulator',
        'iPad',
        'iPhone',
        'iPod'
    ].includes(navigator.platform)
    // iPad on iOS 13 detection
    || (navigator.userAgent.includes("Mac") && "ontouchend" in document)
} // For updating volume display on reset

const UIController = {
    // updateVolumeDisplay method removed (handled by VolumeController)
    // updateTempoDisplay method removed (handled by TempoController)

    updateCurrentPresetDisplay: (songName = '') => {
        if (DOM.currentPresetDisplayHeading) {
            if (songName && songName.trim() !== '') {
                // Display the song name. CSS will handle ellipsis if too long.
                DOM.currentPresetDisplayHeading.textContent = songName;
            } else {
                DOM.currentPresetDisplayHeading.textContent = "Metronominal";
            }
        } else {
            // console.warn("currentPresetDisplayHeading element not found in DOM.");
        }
    },


    resetToDefaults: async () => { // Make resetToDefaults async
        // This API is also called by keyboard/preset controls, not just the disabled button.
        // Block connected non-host room guests, but ALWAYS allow solo, offline, or stale-room users to reset locally!
        if (!window.isHost && isSynchronizationJoined()) return false;
        // 1. Stop Metronome if playing
        const previousTheme = AppState.getCurrentTheme();

        if (getDesiredHostPlaybackState() || AppState.isPlaying()) {
            await MetronomeEngine.togglePlay(); // This will stop the metronome and update its UI
        }

        // 2. Reset core application state
        AppState.resetState();

        // 3. Move controls back to default position BEFORE updating UI
        const measuresContainer = DOM.measuresContainer;
        const metronomeContainer = DOM.metronomeContainer;
        const startStopBtn = DOM.startStopBtn;
        if (measuresContainer && metronomeContainer && startStopBtn && measuresContainer.parentNode !== metronomeContainer) {
             metronomeContainer.insertBefore(measuresContainer, startStopBtn);
        }

        // 4. Update UI elements based on reset state
        TempoController.updateTempoDisplay({ animate: true });
        if (DOM.beatMultiplierSelect) {
            DOM.beatMultiplierSelect.value = AppState.getSubdivisionForSelectedBar().toString();
        }
        VolumeController.updateVolumeDisplay({ animate: true });

        // Re-apply the theme that was active before the reset.
        ThemeController.applyTheme(previousTheme);

        // Reset Bar Structure UI
        if (DOM.barsLengthDisplay) {
            DOM.barsLengthDisplay.textContent = AppState.getBarSettings(AppState.getSelectedTrackIndex()).length.toString();
        }
        BarControlsController.syncBarSettings(); // This handles the rest of the bar/beat UI updates

        // Ensure all highlights and active beat-edit mode classes are cleared
        BarDisplayController.clearAllHighlights();
        document.body.classList.remove('beat-edit-mode', 'rest-mode-active', 'accent-mode-active', 'slice-mode-active');
        document.dispatchEvent(new CustomEvent('editmodechanged'));

        if (window.isHost) {
            sendState(AppState.getCurrentStateForPreset());
        }

        UIController.updateCurrentPresetDisplay();
        UIController.refreshUIFromState?.();
        document.dispatchEvent(new CustomEvent('trackselectionchanged', { detail: { shouldScroll: false } }));
        UIController.showTemporaryMessage('Reset to defaults', 'info');
        console.log("Metronome reset to defaults.");
        return true;
    },


    
    initializeConnectionModal: () => {
        const connectionModal = document.getElementById("connection-modal");
        const dismissBtn = document.getElementById("dismiss-connection-modal-btn");

        if (dismissBtn) {
            dismissBtn.addEventListener("click", async () => {
                const wasOpen = connectionModal && getComputedStyle(connectionModal).display !== 'none';
                connectionModal.style.display = "none";
                if (wasOpen) emitInteractionMotion(DOM.startStopBtn, 'close');
                await UserInteraction.handleFirstInteraction();
                enablePlayback();
            });
        }
    },

    initializeUIControls: (refreshUIFromState) => {
        UIController.refreshUIFromState = refreshUIFromState;
        // Tempo controls - REMOVED (handled by TempoController)
        // Start/Stop button - REMOVED (handled by PlaybackController)

        // Reset button
        if (DOM.resetButton) {
            DOM.resetButton.addEventListener('click', UIController.resetToDefaults);
        }

        if (DOM.screenOffToggleBtn) {
            DOM.screenOffToggleBtn.addEventListener('click', () => {
                const isEnabled = !AppState.isWakeLockEnabled();
                AppState.setWakeLockEnabled(isEnabled);
                UIController.updateScreenOffToggleBtn();
                if (AppState.isWakeLockEnabled() === isEnabled) emitInteractionMotion(DOM.screenOffToggleBtn, 'select');
            });
        }

        // Volume slider - REMOVED (handled by VolumeController)
    },

    updateScreenOffToggleBtn: () => {
        if (DOM.screenOffToggleBtn) {
            const isEnabled = AppState.isWakeLockEnabled();
            DOM.screenOffToggleBtn.textContent = isEnabled ? 'Screen ◼' : 'Screen ◻';
            DOM.screenOffToggleBtn.title = isEnabled ? 'Screen stays awake' : 'Screen may sleep';
            DOM.screenOffToggleBtn.classList.toggle('active', isEnabled);
        }
    },

    showTemporaryMessage: (message, type = 'info') => {
        if (!message || typeof document === 'undefined' || !document.body) return;
        let toast = document.getElementById('ux-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'ux-toast';
            toast.className = 'ux-toast';
            toast.setAttribute('role', 'status');
            toast.setAttribute('aria-live', 'polite');
            toast.setAttribute('aria-atomic', 'true');
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.dataset.type = type;
        toast.classList.add('visible');
        clearTimeout(UIController._toastTimer);
        UIController._toastTimer = setTimeout(() => {
            toast.classList.remove('visible');
        }, 2400);
    }
};

export default UIController;