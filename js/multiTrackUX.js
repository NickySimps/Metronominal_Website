/**
 * multiTrackUX.js
 * Complete Multi-Track Workspace & Navigation Suite for Metronominal (activates at 2+ tracks):
 *  Batch 1:
 *   - #2  Active-Track Accordion ("Focus" view) + per-track manual collapse toggle
 *   - #7  Sticky Transport + Track Jump Pills rail (auto-docks on scroll or header fold)
 *   - #14 Live Drag-and-Drop Track Reordering (pointer-based + Alt+Shift+Arrow keyboard)
 *   - #15 1-Click Channel Mixer Strip View (vertical faders, M/S/Rec, Pitch/Swing, live pulse)
 *   - #20 Collapsible Top Header Drawer (▲ Header / H shortcut)
 *  Batch 2:
 *   - #5  Polyrhythm Alignment View ("Align" single-row proportional 0%-100% lanes + guides)
 *   - #9  Pin-to-Top Sticky Reference Track (📌 per track)
 *   - #10 Direct Track Jump Shortcuts (Alt+1..Alt+9 alongside Alt+↑/↓)
 *   - #11 Quick Filter & Search Drawer (All / Audible / Muted / Solo / FX + text search, / shortcut)
 *   - #16 Multi-Track Compare Mode (Ctrl/Cmd+Click jump pills or Compare pick mode)
 *   - #18 Color-Coded Left Spine & Live Hit Pulse (pure CSS :has(.beat-square.highlighted))
 *   - #19 Smart Auto-Fold Muted Tracks toggle
 *  Batch 3:
 *   - #4  Adaptive Column Count Selector (Auto / 1 / 2 / 3 columns in Cards view, FLIP-animated)
 *   - #8  Floating Collapsible Track Minimap Drawer (☰ Map at 3+ tracks with jump, M/S, ↑/↓ reorder)
 *   - #12 Paged "Banks" Mode (4 tracks per zero-scroll bank with auto-follow & FLIP glide)
 *   - #13 Track Groups (Drums / Perc / Poly / Lead tags + Group Filter + 1-click Group Mute/Solo)
 *   - #17 Shared Global Edit-Mode Quick Strip (○ Rest / ▲ Accent / ✎ Beat / ⫽ Slice) in sticky bar
 *  Animations:
 *   - Track-reference-keyed GPU FLIP layout engine + prefers-reduced-motion guard
 */

import AppState from './appState.js';
import DOM from './domSelectors.js';
import TrackController from './tracksController.js';
import BarDisplayController from './barDisplayController.js';
import BarControlsController from './barControlsController.js';
import TempoController from './tempoController.js';
import UIController from './uiController.js';
import { sendState } from './webrtc.js';
import { triggerUndo, triggerRedo, getHistoryState } from './editHistory.js';

const VIEWS = ['cards', 'focus', 'align', 'mixer'];
const FILTERS = ['all', 'audible', 'muted', 'solo', 'fx'];
const COLUMNS = ['auto', '1', '2', '3'];
const GROUPS = ['', 'Drums', 'Perc', 'Poly', 'Lead'];
const BANK_SIZE = 4;

const state = {
  view: 'cards',
  columns: 'auto',
  headerCollapsed: false,
  transportOffscreen: false,
  toolsOpen: false,
  minimapOpen: false,
  filterMode: 'all',
  groupFilter: 'all',
  searchQuery: '',
  autoFoldMuted: false,
  banksEnabled: false,
  activeBank: 0,
  comparePickMode: false,
  pinnedTrack: null,
  compareTracks: new Set(),
  collapsedTracks: new Set(),
};

let barEl = null;
let editFilterBarEl = null;
let pillsEl = null;
let playBtnEl = null;
let bpmReadoutEl = null;
let headerBtnEl = null;
let toolsBtnEl = null;
let toolsDrawerEl = null;
let searchInputEl = null;
let filterStatusEl = null;
let autoFoldBtnEl = null;
let banksBtnEl = null;
let banksTabsEl = null;
let groupSelectEl = null;
let groupMuteBtnEl = null;
let groupSoloBtnEl = null;
let compareBtnEl = null;
let compareClearBtnEl = null;
let minimapShellEl = null;
let minimapToggleEl = null;
let minimapDrawerEl = null;
let minimapListEl = null;
let stickyUndoBtnEl = null;
let stickyRedoBtnEl = null;
let stickyAddTrackBtnEl = null;
let minimapCompactBtnEl = null;
let minimapSlotsEl = null;
let mobileCompactCards = false;
let viewButtons = [];
let filterButtons = [];
let colButtons = [];
let editModeButtons = [];
let lastPillsHtml = '';
let lastMinimapHtml = '';
let lastBanksHtml = '';
let lastTrackRefs = new WeakSet();
let lastWasMulti = false;
let initialized = false;
const activeFlipAnims = new WeakMap();

const FLIP_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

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

function getTracks() {
  return AppState.getTracks?.() || [];
}

function animateLayoutFLIP(mutate, { duration = 260, animateBar = false } = {}) {
  if (prefersReducedMotion()) {
    mutate();
    return;
  }

  const tracksBefore = getTracks();
  const rectByTrack = new Map();
  document.querySelectorAll('#all-tracks-wrapper > .track').forEach((card) => {
    const idx = Number(card.dataset.containerIndex);
    const track = tracksBefore[idx];
    if (!track || card.classList.contains('mt-filtered-out')) return;
    const prev = activeFlipAnims.get(card);
    if (prev) {
      try { prev.cancel(); } catch {}
      activeFlipAnims.delete(card);
    }
    const r = card.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) rectByTrack.set(track, r);
  });

  const barRectBefore = animateBar && barEl && !barEl.hidden ? barEl.getBoundingClientRect() : null;

  mutate();

  if (barRectBefore && barEl && !barEl.hidden) {
    const barRectAfter = barEl.getBoundingClientRect();
    const barDy = barRectBefore.top - barRectAfter.top;
    if (Math.abs(barDy) > 2 && Math.abs(barDy) < 900 && typeof barEl.animate === 'function') {
      barEl.animate(
        [{ transform: `translateY(${barDy}px)` }, { transform: 'none' }],
        { duration, easing: FLIP_EASING }
      );
    }
  }

  const tracksAfter = getTracks();
  document.querySelectorAll('#all-tracks-wrapper > .track').forEach((card) => {
    if (card.classList.contains('mt-filtered-out') || typeof card.animate !== 'function') return;
    const idx = Number(card.dataset.containerIndex);
    const track = tracksAfter[idx];
    const after = card.getBoundingClientRect();
    if (after.width <= 0 || after.height <= 0) return;

    const before = track ? rectByTrack.get(track) : null;
    if (before) {
      const dx = before.left - after.left;
      const dy = before.top - after.top;
      const resized = Math.abs(before.height - after.height) > 12 || Math.abs(before.width - after.width) > 24;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || resized) {
        const clampedDx = Math.max(-900, Math.min(900, dx));
        const clampedDy = Math.max(-900, Math.min(900, dy));
        const fromScale = resized ? 0.985 : 1;
        const anim = card.animate(
          [
            { transform: `translate(${clampedDx}px, ${clampedDy}px) scale(${fromScale})`, opacity: resized ? 0.88 : 1 },
            { transform: 'none', opacity: 1 },
          ],
          { duration, easing: FLIP_EASING }
        );
        activeFlipAnims.set(card, anim);
        anim.onfinish = () => activeFlipAnims.delete(card);
        anim.oncancel = () => activeFlipAnims.delete(card);
      }
    } else {
      const anim = card.animate(
        [
          { opacity: 0, transform: 'translateY(12px) scale(0.97)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: Math.min(duration, 220), easing: FLIP_EASING }
      );
      activeFlipAnims.set(card, anim);
      anim.onfinish = () => activeFlipAnims.delete(card);
      anim.oncancel = () => activeFlipAnims.delete(card);
    }
  });
}

function pulseReadout(el) {
  if (!el || prefersReducedMotion() || typeof el.animate !== 'function') return;
  el.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
    { duration: 180, easing: FLIP_EASING }
  );
}

function trackHasActiveFx(track) {
  const checkSound = (soundInfo) => {
    const s = soundInfo?.settings;
    if (!s || s.fxBypass === true) return false;
    return (Number(s.distortion) || 0) > 0 || (Number(s.delayMix) || 0) > 0 || (Number(s.reverbMix) || 0) > 0;
  };
  if (!track) return false;
  if (checkSound(track.mainBeatSound) || checkSound(track.subdivisionSound)) return true;
  if (track.beatSounds && typeof track.beatSounds === 'object') {
    return Object.values(track.beatSounds).some((b) => checkSound(b));
  }
  return false;
}

function isTrackEffectivelyMuted(track, anySolo) {
  if (!track) return false;
  return Boolean(track.muted) || (anySolo && !track.solo);
}

function doesTrackMatchFilters(track, index, anySolo) {
  if (!track) return false;

  if (state.compareTracks.size > 0 && !state.compareTracks.has(track)) {
    return false;
  }

  if (state.groupFilter !== 'all' && (track.group || '') !== state.groupFilter) {
    return false;
  }

  const effMuted = isTrackEffectivelyMuted(track, anySolo);
  if (state.filterMode === 'audible' && effMuted) return false;
  if (state.filterMode === 'muted' && !track.muted) return false;
  if (state.filterMode === 'solo' && !track.solo) return false;
  if (state.filterMode === 'fx' && !trackHasActiveFx(track)) return false;

  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    const haystack = [
      track.name || `Track ${index + 1}`,
      track.group || '',
      track.mainBeatSound?.name || '',
      track.subdivisionSound?.name || '',
    ].join(' ').toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  // #12 Paged Banks filter (4 tracks per bank, bypassed when pinned so reference track stays visible)
  if (state.banksEnabled && state.pinnedTrack !== track) {
    const start = state.activeBank * BANK_SIZE;
    const end = start + BANK_SIZE;
    if (index < start || index >= end) return false;
  }

  return true;
}

function pruneStaleTrackRefs(tracks) {
  const trackSet = new Set(tracks);
  if (state.pinnedTrack && !trackSet.has(state.pinnedTrack)) {
    state.pinnedTrack = null;
  }
  for (const t of [...state.compareTracks]) {
    if (!trackSet.has(t)) state.compareTracks.delete(t);
  }
  for (const t of [...state.collapsedTracks]) {
    if (!trackSet.has(t)) state.collapsedTracks.delete(t);
  }
  const maxBank = Math.max(0, Math.ceil(tracks.length / BANK_SIZE) - 1);
  if (state.activeBank > maxBank) state.activeBank = maxBank;
}

function selectAndRevealTrack(index, { scroll = true } = {}) {
  const tracks = getTracks();
  if (index < 0 || index >= tracks.length) return;
  const targetBank = Math.floor(index / BANK_SIZE);
  const bankChanged = state.banksEnabled && targetBank !== state.activeBank;
  const shouldFlip = bankChanged || state.view === 'focus' || state.collapsedTracks.has(tracks[index]);
  const apply = () => {
    if (bankChanged) state.activeBank = targetBank;
    AppState.setSelectedTrackIndex(index);
    const track = tracks[index];
    if (track && AppState.getSelectedBarIndexInContainer() >= track.barSettings.length) {
      AppState.setSelectedBarIndexInContainer(Math.max(0, track.barSettings.length - 1));
    }
    if (state.view === 'cards' && track) {
      state.collapsedTracks.delete(track);
    }
    BarDisplayController.updateSelectionVisuals();
    BarControlsController.updateBeatControlsDisplay();
    document.dispatchEvent(new CustomEvent('trackselectionchanged', { detail: { shouldScroll: false } }));
    syncMultiTrackUI();
  };
  if (shouldFlip) {
    animateLayoutFLIP(apply, { duration: 250 });
  } else {
    apply();
  }

  if (scroll) {
    const card = document.querySelector(`#all-tracks-wrapper .track[data-container-index="${index}"]`);
    if (card && !card.classList.contains('mt-filtered-out')) {
      card.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }
}

export function setMultiTrackView(nextView) {
  if (!VIEWS.includes(nextView) || state.view === nextView) return;
  animateLayoutFLIP(() => {
    state.view = nextView;
    syncMultiTrackUI();
    if (nextView === 'mixer' || nextView === 'focus' || nextView === 'align') {
      const mc = document.querySelector('.main-container');
      if (mc && state.headerCollapsed) mc.scrollTop = 0;
    }
  }, { duration: 280 });
  const labels = {
    cards: 'Cards view',
    focus: 'Focus accordion view',
    align: 'Polyrhythm Align view',
    mixer: 'Channel Mixer view',
  };
  UIController.showTemporaryMessage?.(labels[nextView] || nextView, 'info');
}

export function setColumnCount(nextCols) {
  if (!COLUMNS.includes(nextCols) || state.columns === nextCols) return;
  animateLayoutFLIP(() => {
    state.columns = nextCols;
    if (state.view !== 'cards') state.view = 'cards';
    syncMultiTrackUI();
  }, { duration: 260 });
  UIController.showTemporaryMessage?.(
    nextCols === 'auto' ? 'Columns: Auto' : `Columns: ${nextCols}-Col`,
    'info'
  );
}

export function setHeaderCollapsed(collapsed) {
  const tracks = getTracks();
  const next = tracks.length >= 2 ? Boolean(collapsed) : false;
  if (next === state.headerCollapsed) return;
  animateLayoutFLIP(() => {
    state.headerCollapsed = next;
    syncMultiTrackUI();
    if (state.headerCollapsed) {
      const mc = document.querySelector('.main-container');
      if (mc) mc.scrollTop = 0;
    }
  }, { duration: 260, animateBar: true });
}

export function setToolsDrawerOpen(open, { focusSearch = false } = {}) {
  const next = Boolean(open);
  if (next === state.toolsOpen) {
    if (next && focusSearch && searchInputEl) {
      searchInputEl.focus();
      searchInputEl.select();
    }
    return;
  }
  if (next) {
    document.dispatchEvent(new CustomEvent('floatingmenuopen', { detail: { source: 'filter' } }));
  }
  animateLayoutFLIP(() => {
    state.toolsOpen = next;
    syncMultiTrackUI();
  }, { duration: 220 });
  if (state.toolsOpen && editFilterBarEl && window.innerWidth < 768 && !document.body.classList.contains('su-mobile-bottom-dock')) {
    requestAnimationFrame(() => {
      const r = toolsDrawerEl?.getBoundingClientRect();
      if (r && r.bottom > window.innerHeight - 12) {
        editFilterBarEl.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
      }
    });
  }
  if (state.toolsOpen && focusSearch && searchInputEl) {
    searchInputEl.focus();
    searchInputEl.select();
  }
}

function togglePinTrack(index) {
  const tracks = getTracks();
  const track = tracks[index];
  if (!track) return;
  animateLayoutFLIP(() => {
    if (state.pinnedTrack === track) {
      state.pinnedTrack = null;
      UIController.showTemporaryMessage?.(`Unpinned ${track.name || `Track ${index + 1}`}`, 'info');
    } else {
      state.pinnedTrack = track;
      UIController.showTemporaryMessage?.(`Pinned ${track.name || `Track ${index + 1}`} to top`, 'info');
    }
    syncMultiTrackUI();
  }, { duration: 220 });
}

function cycleTrackGroup(index) {
  const tracks = getTracks();
  const track = tracks[index];
  if (!track) return;
  const curIdx = GROUPS.indexOf(track.group || '');
  const nextGroup = GROUPS[(curIdx + 1) % GROUPS.length];
  track.group = nextGroup;
  AppState.updateTrack?.(index, { group: nextGroup });
  sendState(AppState.getCurrentStateForPreset(true));
  animateLayoutFLIP(() => syncMultiTrackUI(), { duration: 200 });
  UIController.showTemporaryMessage?.(
    nextGroup ? `${track.name || `Track ${index + 1}`} → ${nextGroup}` : `Cleared group on ${track.name || `Track ${index + 1}`}`,
    'info'
  );
}

function applyGroupBatchAction(action) {
  const grp = state.groupFilter;
  if (grp === 'all') {
    UIController.showTemporaryMessage?.('Pick a group (Drums / Perc / Poly / Lead) first', 'info');
    return;
  }
  const tracks = getTracks();
  const matchingIndices = tracks
    .map((t, i) => ((t.group || '') === grp ? i : -1))
    .filter((i) => i >= 0);
  if (!matchingIndices.length) {
    UIController.showTemporaryMessage?.(`No tracks tagged "${grp}"`, 'info');
    return;
  }

  if (action === 'mute') {
    const allMuted = matchingIndices.every((i) => Boolean(tracks[i].muted));
    const nextMuted = !allMuted;
    matchingIndices.forEach((i) => {
      tracks[i].muted = nextMuted;
      AppState.updateTrack?.(i, { muted: nextMuted });
    });
    UIController.showTemporaryMessage?.(`${nextMuted ? 'Muted' : 'Unmuted'} ${grp} (${matchingIndices.length})`, 'info');
  } else if (action === 'solo') {
    const allSolo = matchingIndices.every((i) => Boolean(tracks[i].solo));
    const nextSolo = !allSolo;
    tracks.forEach((t, i) => {
      const target = nextSolo ? matchingIndices.includes(i) : false;
      t.solo = target;
      AppState.updateTrack?.(i, { solo: target });
    });
    UIController.showTemporaryMessage?.(`${nextSolo ? 'Soloed' : 'Unsoloed'} ${grp} (${matchingIndices.length})`, 'info');
  }

  TrackController.renderTracks();
  BarDisplayController.updateSelectionVisuals();
  sendState(AppState.getCurrentStateForPreset(true));
  animateLayoutFLIP(() => syncMultiTrackUI(), { duration: 220 });
}

function toggleCompareTrack(index) {
  const tracks = getTracks();
  const track = tracks[index];
  if (!track) return;
  animateLayoutFLIP(() => {
    if (state.compareTracks.has(track)) {
      state.compareTracks.delete(track);
    } else {
      state.compareTracks.add(track);
    }
    syncMultiTrackUI();
  }, { duration: 250 });
  if (state.compareTracks.size > 0) {
    UIController.showTemporaryMessage?.(`Comparing ${state.compareTracks.size} track${state.compareTracks.size === 1 ? '' : 's'}`, 'info');
  } else {
    UIController.showTemporaryMessage?.('Exited Compare mode', 'info');
  }
}

function clearAllFiltersAndCompare() {
  animateLayoutFLIP(() => {
    state.filterMode = 'all';
    state.groupFilter = 'all';
    state.searchQuery = '';
    state.banksEnabled = false;
    state.activeBank = 0;
    state.compareTracks.clear();
    state.comparePickMode = false;
    if (searchInputEl) searchInputEl.value = '';
    if (groupSelectEl) groupSelectEl.value = 'all';
    syncMultiTrackUI();
  }, { duration: 240 });
}

function performReorder(fromIndex, toIndex) {
  const tracks = getTracks();
  const sourceName = tracks[fromIndex]?.name || `Track ${fromIndex + 1}`;
  let reordered = false;
  animateLayoutFLIP(() => {
    if (!AppState.reorderTrack?.(fromIndex, toIndex)) return;
    reordered = true;
    TrackController.renderTracks();
    BarDisplayController.updateSelectionVisuals();
    BarControlsController.updateBeatControlsDisplay();
    sendState(AppState.getCurrentStateForPreset(true));
    syncMultiTrackUI();
  }, { duration: 280 });
  if (!reordered) return false;
  UIController.showTemporaryMessage?.(`Moved ${sourceName} → Position ${toIndex + 1}`, 'info');
  return true;
}

function triggerGlobalEditMode(modeKey, sourceEl = null) {
  TrackController.toggleEditMode?.(modeKey, sourceEl);
  syncEditModeStrip();
}

function syncEditModeStrip() {
  if (!editModeButtons.length) return;
  const activeMap = {
    rest: Boolean(AppState.isRestMode?.()),
    accent: Boolean(AppState.isAccentMode?.()),
    beat: Boolean(TrackController.isBeatEditMode?.() || document.body.classList.contains('beat-edit-mode')),
    slice: Boolean(AppState.isSliceMode?.()),
  };
  editModeButtons.forEach((btn) => {
    const active = Boolean(activeMap[btn.dataset.mtEdit]);
    btn.classList.toggle('is-active', active);
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function syncEditFilterBarMetrics() {
  if (!editFilterBarEl) return;
  const primary = editFilterBarEl.querySelector('.sticky-ef-primary');
  const h = Math.round((primary || editFilterBarEl).getBoundingClientRect().height);
  if (h > 0) {
    document.documentElement.style.setProperty('--sticky-edit-bar-h', `${h + 10}px`);
  }
}

function buildEditFilterBar() {
  if (editFilterBarEl) return editFilterBarEl;
  const anchor = document.querySelector('.volume-controls-container')
    || document.getElementById('beat-precision-controls')
    || document.querySelector('.bar-display');
  if (!anchor) return null;

  const efBar = document.createElement('div');
  efBar.id = 'sticky-edit-filter-bar';
  efBar.className = 'sticky-edit-filter-bar';
  efBar.setAttribute('role', 'region');
  efBar.setAttribute('aria-label', 'Beat edit modes and track filter');

  efBar.innerHTML = `
    <div class="sticky-ef-primary">
      <div class="sticky-edit-modes mt-edit-modes" role="group" aria-label="Beat edit modes">
        <button type="button" class="sticky-edit-btn mt-edit-btn rest-button" data-mt-edit="rest" aria-pressed="false" aria-label="Toggle rest mode" title="Toggle Rest Mode"><span class="control-icon" aria-hidden="true">○</span><span class="mode-label">Rest</span></button>
        <button type="button" class="sticky-edit-btn mt-edit-btn accent-button" data-mt-edit="accent" aria-pressed="false" aria-label="Toggle accent mode" title="Toggle Accent & Ghost Note Mode"><span class="control-icon" aria-hidden="true">▲</span><span class="mode-label">Accent</span></button>
        <button type="button" class="sticky-edit-btn mt-edit-btn beat-edit-btn" data-mt-edit="beat" aria-pressed="false" aria-label="Toggle Beat Edit mode" title="Click a beat to edit its sound"><span class="control-icon" aria-hidden="true">✎</span><span class="mode-label">Beat</span></button>
        <button type="button" class="sticky-edit-btn mt-edit-btn slice-btn" data-mt-edit="slice" aria-pressed="false" aria-label="Toggle Slice mode" title="Slice a beat into glitch stutters"><span class="control-icon" aria-hidden="true">⫽</span><span class="mode-label">Slice</span></button>
      </div>
      <button type="button" class="mt-tools-toggle" aria-expanded="false" aria-label="Filter tracks" title="Filter, Columns, Groups, Banks & Compare (/)"><span class="control-icon" aria-hidden="true">⚙</span><span class="mode-label">Filter</span><span class="mt-filter-count" hidden></span></button>
      <div class="sticky-history-group" role="group" aria-label="Undo and Redo">
        <button type="button" id="sticky-undo-btn" class="sticky-util-btn sticky-undo-btn" aria-label="Undo last edit" title="Undo (Ctrl+Z)" disabled><span class="control-icon" aria-hidden="true">↶</span></button>
        <button type="button" id="sticky-redo-btn" class="sticky-util-btn sticky-redo-btn" aria-label="Redo edit" title="Redo (Ctrl+Y)" disabled><span class="control-icon" aria-hidden="true">↷</span></button>
      </div>
      <button type="button" id="sticky-add-track-btn" class="sticky-util-btn sticky-add-track-btn" aria-label="Add track" title="Add new track"><span class="control-icon" aria-hidden="true">＋</span><span class="mode-label">Track</span></button>
    </div>
    <div class="mt-tools-drawer" hidden>
      <input type="search" class="mt-search-input" placeholder="Search tracks, groups, sounds…" aria-label="Filter tracks by name, group, or sound" />
      <div class="mt-filter-pills" role="group" aria-label="Filter tracks by state">
        <button type="button" class="mt-filter-btn is-active" data-mt-filter="all" aria-pressed="true">All</button>
        <button type="button" class="mt-filter-btn" data-mt-filter="audible" aria-pressed="false">Audible</button>
        <button type="button" class="mt-filter-btn" data-mt-filter="muted" aria-pressed="false">Muted</button>
        <button type="button" class="mt-filter-btn" data-mt-filter="solo" aria-pressed="false">Solo</button>
        <button type="button" class="mt-filter-btn" data-mt-filter="fx" aria-pressed="false">FX</button>
      </div>
      <div class="mt-col-switcher" role="group" aria-label="Cards grid column count">
        <span class="mt-drawer-label">Cols:</span>
        <button type="button" class="mt-col-btn is-active" data-mt-col="auto" aria-pressed="true">Auto</button>
        <button type="button" class="mt-col-btn" data-mt-col="1" aria-pressed="false">1</button>
        <button type="button" class="mt-col-btn" data-mt-col="2" aria-pressed="false">2</button>
        <button type="button" class="mt-col-btn" data-mt-col="3" aria-pressed="false">3</button>
      </div>
      <div class="mt-group-controls" role="group" aria-label="Track group filter and batch actions">
        <select class="mt-group-select" aria-label="Filter by track group">
          <option value="all">All Groups</option>
          <option value="Drums">Drums</option>
          <option value="Perc">Perc</option>
          <option value="Poly">Poly</option>
          <option value="Lead">Lead</option>
        </select>
        <button type="button" class="mt-group-action-btn mt-group-mute-btn" title="Mute or unmute all tracks in selected group">M Grp</button>
        <button type="button" class="mt-group-action-btn mt-group-solo-btn" title="Solo or unsolo all tracks in selected group">S Grp</button>
      </div>
      <button type="button" class="mt-banks-btn" aria-pressed="false" title="Page tracks in banks of 4 for zero-scroll editing">Banks</button>
      <div class="mt-banks-tabs" role="tablist" aria-label="Track banks" hidden></div>
      <button type="button" class="mt-autofold-btn" aria-pressed="false" title="Automatically collapse muted tracks into 1-row strips">Auto-fold Muted</button>
      <button type="button" class="mt-compare-btn" aria-pressed="false" title="Click track jump pills (or Ctrl+Click anytime) to isolate tracks side-by-side">⚖ Compare</button>
      <button type="button" class="mt-compare-clear-btn" hidden>Clear Filter</button>
      <span class="mt-filter-status" aria-live="polite"></span>
    </div>
  `;

  if (anchor.classList.contains('volume-controls-container')) {
    anchor.after(efBar);
  } else {
    anchor.before(efBar);
  }

  editFilterBarEl = efBar;
  toolsBtnEl = efBar.querySelector('.mt-tools-toggle');
  stickyUndoBtnEl = efBar.querySelector('#sticky-undo-btn');
  stickyRedoBtnEl = efBar.querySelector('#sticky-redo-btn');
  stickyAddTrackBtnEl = efBar.querySelector('#sticky-add-track-btn');
  toolsDrawerEl = efBar.querySelector('.mt-tools-drawer');
  searchInputEl = efBar.querySelector('.mt-search-input');
  filterStatusEl = efBar.querySelector('.mt-filter-status');
  autoFoldBtnEl = efBar.querySelector('.mt-autofold-btn');
  banksBtnEl = efBar.querySelector('.mt-banks-btn');
  banksTabsEl = efBar.querySelector('.mt-banks-tabs');
  groupSelectEl = efBar.querySelector('.mt-group-select');
  groupMuteBtnEl = efBar.querySelector('.mt-group-mute-btn');
  groupSoloBtnEl = efBar.querySelector('.mt-group-solo-btn');
  compareBtnEl = efBar.querySelector('.mt-compare-btn');
  compareClearBtnEl = efBar.querySelector('.mt-compare-clear-btn');
  filterButtons = [...efBar.querySelectorAll('.mt-filter-btn')];
  colButtons = [...efBar.querySelectorAll('.mt-col-btn')];
  editModeButtons = [...efBar.querySelectorAll('.mt-edit-btn')];

  editModeButtons.forEach((btn) => {
    btn.addEventListener('click', () => triggerGlobalEditMode(btn.dataset.mtEdit, btn));
  });

  colButtons.forEach((btn) => {
    btn.addEventListener('click', () => setColumnCount(btn.dataset.mtCol));
  });

  toolsBtnEl.addEventListener('click', () => setToolsDrawerOpen(!state.toolsOpen));

  stickyUndoBtnEl.addEventListener('click', () => { triggerUndo(); });
  stickyRedoBtnEl.addEventListener('click', () => { triggerRedo(); });
  stickyAddTrackBtnEl.addEventListener('click', () => {
    document.getElementById('add-track-btn')?.click();
  });

  const syncStickyHistory = (st) => {
    if (!st) return;
    if (stickyUndoBtnEl) {
      stickyUndoBtnEl.disabled = !st.canUndo;
      stickyUndoBtnEl.title = st.undoCount ? `Undo (${st.undoCount} available · Ctrl+Z)` : 'Undo (Ctrl+Z)';
    }
    if (stickyRedoBtnEl) {
      stickyRedoBtnEl.disabled = !st.canRedo;
      stickyRedoBtnEl.title = st.redoCount ? `Redo (${st.redoCount} available · Ctrl+Y)` : 'Redo (Ctrl+Y)';
    }
  };
  document.addEventListener('edithistorystate', (e) => syncStickyHistory(e.detail));
  syncStickyHistory(getHistoryState());

  searchInputEl.addEventListener('input', () => {
    animateLayoutFLIP(() => {
      state.searchQuery = searchInputEl.value;
      syncMultiTrackUI();
    }, { duration: 200 });
  });

  searchInputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.searchQuery) {
        animateLayoutFLIP(() => {
          state.searchQuery = '';
          searchInputEl.value = '';
          syncMultiTrackUI();
        }, { duration: 200 });
      } else {
        setToolsDrawerOpen(false);
      }
      searchInputEl.blur();
    }
  });

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.mtFilter;
      if (FILTERS.includes(next) && next !== state.filterMode) {
        animateLayoutFLIP(() => {
          state.filterMode = next;
          syncMultiTrackUI();
        }, { duration: 240 });
      }
    });
  });

  groupSelectEl.addEventListener('change', () => {
    animateLayoutFLIP(() => {
      state.groupFilter = groupSelectEl.value || 'all';
      syncMultiTrackUI();
    }, { duration: 240 });
  });

  groupMuteBtnEl.addEventListener('click', () => applyGroupBatchAction('mute'));
  groupSoloBtnEl.addEventListener('click', () => applyGroupBatchAction('solo'));

  banksBtnEl.addEventListener('click', () => {
    animateLayoutFLIP(() => {
      state.banksEnabled = !state.banksEnabled;
      if (state.banksEnabled) {
        state.activeBank = Math.floor(AppState.getSelectedTrackIndex() / BANK_SIZE);
      }
      syncMultiTrackUI();
    }, { duration: 250 });
    UIController.showTemporaryMessage?.(
      state.banksEnabled ? `Banks mode ON (${BANK_SIZE} tracks/bank)` : 'Banks mode OFF',
      'info'
    );
  });

  banksTabsEl.addEventListener('click', (e) => {
    const tab = e.target.closest('.mt-bank-tab');
    if (!tab) return;
    const bankIdx = Number(tab.dataset.bankIndex);
    if (Number.isInteger(bankIdx) && bankIdx !== state.activeBank) {
      animateLayoutFLIP(() => {
        state.activeBank = bankIdx;
        syncMultiTrackUI();
      }, { duration: 250 });
    }
  });

  autoFoldBtnEl.addEventListener('click', () => {
    animateLayoutFLIP(() => {
      state.autoFoldMuted = !state.autoFoldMuted;
      syncMultiTrackUI();
    }, { duration: 240 });
    UIController.showTemporaryMessage?.(
      state.autoFoldMuted ? 'Auto-fold Muted ON' : 'Auto-fold Muted OFF',
      'info'
    );
  });

  compareBtnEl.addEventListener('click', () => {
    state.comparePickMode = !state.comparePickMode;
    syncMultiTrackUI();
    if (state.comparePickMode) {
      UIController.showTemporaryMessage?.('Click track pills to compare (or Ctrl+Click anytime)', 'info');
    }
  });

  compareClearBtnEl.addEventListener('click', () => {
    clearAllFiltersAndCompare();
    UIController.showTemporaryMessage?.('Cleared track filters', 'info');
  });

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => syncEditFilterBarMetrics());
    ro.observe(efBar);
  }
  requestAnimationFrame(syncEditFilterBarMetrics);

  return efBar;
}

function buildWorkspaceBar() {
  if (barEl) return barEl;
  const barDisplay = document.querySelector('.bar-display');
  if (!barDisplay) return null;

  const bar = document.createElement('div');
  bar.id = 'mt-workspace-bar';
  bar.className = 'mt-workspace-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Multi-track navigation and layout controls');
  bar.hidden = true;

  bar.innerHTML = `
    <div class="mt-bar-primary">
      <div class="mt-mini-transport" aria-label="Sticky playback transport">
        <button type="button" class="mt-play-btn" aria-label="Play or stop metronome" title="Play / Stop (Space)">▶</button>
        <div class="mt-bpm-group">
          <button type="button" class="mt-bpm-step mt-bpm-down" aria-label="Decrease tempo" title="Decrease BPM (-1, Shift -10)">−</button>
          <span class="mt-bpm-readout" aria-live="off">120 BPM</span>
          <button type="button" class="mt-bpm-step mt-bpm-up" aria-label="Increase tempo" title="Increase BPM (+1, Shift +10)">+</button>
        </div>
      </div>
      <div class="mt-jump-pills" role="list" aria-label="Jump to track (Ctrl+Click to compare)"></div>
      <div class="mt-bar-actions">
        <div class="mt-view-switcher" role="tablist" aria-label="Multi-track layout mode">
          <button type="button" role="tab" class="mt-view-btn" data-mt-view="cards" aria-selected="true" title="Full track cards">Cards</button>
          <button type="button" role="tab" class="mt-view-btn" data-mt-view="focus" aria-selected="false" title="Expand active track, fold inactive tracks">Focus</button>
          <button type="button" role="tab" class="mt-view-btn" data-mt-view="align" aria-selected="false" title="Equal-width polyrhythm alignment lanes">Align</button>
          <button type="button" role="tab" class="mt-view-btn" data-mt-view="mixer" aria-selected="false" title="Side-by-side channel mixer console">Mixer</button>
        </div>
        <button type="button" class="mt-header-toggle" aria-pressed="false" title="Fold or show top controls (H)">▲ Header</button>
      </div>
    </div>
  `;

  barDisplay.before(bar);

  barEl = bar;
  pillsEl = bar.querySelector('.mt-jump-pills');
  playBtnEl = bar.querySelector('.mt-play-btn');
  bpmReadoutEl = bar.querySelector('.mt-bpm-readout');
  headerBtnEl = bar.querySelector('.mt-header-toggle');
  viewButtons = [...bar.querySelectorAll('.mt-view-btn')];

  playBtnEl.addEventListener('click', () => DOM.startStopBtn?.click());

  const stepTempo = (delta, e) => {
    const step = e.shiftKey ? delta * 10 : delta;
    const next = Math.max(20, Math.min(300, AppState.getTempo() + step));
    if (next !== AppState.getTempo()) {
      AppState.setTempo(next);
      TempoController.updateTempoDisplay({ animate: false });
      sendState(AppState.getCurrentStateForPreset(true));
      syncTransportStrip();
    }
  };
  bar.querySelector('.mt-bpm-down').addEventListener('click', (e) => stepTempo(-1, e));
  bar.querySelector('.mt-bpm-up').addEventListener('click', (e) => stepTempo(1, e));

  viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => setMultiTrackView(btn.dataset.mtView));
  });

  headerBtnEl.addEventListener('click', () => setHeaderCollapsed(!state.headerCollapsed));

  pillsEl.addEventListener('click', (e) => {
    const pill = e.target.closest('.mt-jump-pill');
    if (!pill) return;
    const idx = Number(pill.dataset.trackIndex);
    if (!Number.isInteger(idx)) return;
    if (e.ctrlKey || e.metaKey || state.comparePickMode) {
      toggleCompareTrack(idx);
    } else {
      selectAndRevealTrack(idx, { scroll: true });
    }
  });

  return bar;
}

function buildMinimap() {
  if (minimapShellEl) return minimapShellEl;
  const shell = document.createElement('aside');
  shell.id = 'mt-minimap-shell';
  shell.className = 'mt-minimap-shell';
  shell.setAttribute('aria-label', 'Floating track minimap');
  shell.hidden = true;

  shell.innerHTML = `
    <button type="button" id="mt-minimap-toggle" class="mt-minimap-toggle" aria-expanded="false" title="Toggle Track Map, Views & Quick Controls">☰ Map</button>
    <div id="mt-minimap-drawer" class="mt-minimap-drawer" hidden>
      <div class="mt-minimap-header">
        <span class="mt-minimap-title">Map</span>
        <div class="mt-minimap-header-actions">
          <button type="button" class="mt-minimap-close" aria-label="Close minimap">✕</button>
        </div>
      </div>
      <div class="mt-mm-views" role="tablist" aria-label="Layout view mode">
        <button type="button" role="tab" class="mt-view-btn mt-mm-view-btn" data-mt-view="cards" aria-selected="true" title="Full track cards">Cards</button>
        <button type="button" role="tab" class="mt-view-btn mt-mm-view-btn" data-mt-view="focus" aria-selected="false" title="Expand active track only">Focus</button>
        <button type="button" role="tab" class="mt-view-btn mt-mm-view-btn" data-mt-view="align" aria-selected="false" title="Proportional polyrhythm lanes">Align</button>
        <button type="button" role="tab" class="mt-view-btn mt-mm-view-btn" data-mt-view="mixer" aria-selected="false" title="Horizontal channel mixer">Mixer</button>
      </div>
      <div class="mt-mm-utility-row">
        <div class="mt-mm-slots" role="group" aria-label="Quick preset slots">
          <button type="button" class="mt-mm-slot-btn" data-slot="0" title="Load Slot 1">S1</button>
          <button type="button" class="mt-mm-slot-btn" data-slot="1" title="Load Slot 2">S2</button>
          <button type="button" class="mt-mm-slot-btn" data-slot="2" title="Load Slot 3">S3</button>
          <button type="button" class="mt-mm-slot-btn" data-slot="3" title="Load Slot 4">S4</button>
        </div>
        <button type="button" class="mt-mm-compact-btn" aria-pressed="false" title="Toggle compact mobile track cards">Compact</button>
      </div>
      <div class="mt-minimap-list" role="list"></div>
    </div>
  `;

  document.body.appendChild(shell);
  minimapShellEl = shell;
  minimapToggleEl = shell.querySelector('#mt-minimap-toggle');
  minimapDrawerEl = shell.querySelector('#mt-minimap-drawer');
  minimapListEl = shell.querySelector('.mt-minimap-list');
  minimapCompactBtnEl = shell.querySelector('.mt-mm-compact-btn');
  minimapSlotsEl = shell.querySelector('.mt-mm-slots');

  shell.querySelectorAll('.mt-mm-view-btn').forEach((btn) => {
    viewButtons.push(btn);
    btn.addEventListener('click', () => setMultiTrackView(btn.dataset.mtView));
  });

  minimapCompactBtnEl.addEventListener('click', () => {
    mobileCompactCards = !mobileCompactCards;
    document.body.classList.toggle('mt-mobile-compact', mobileCompactCards);
    minimapCompactBtnEl.classList.toggle('is-active', mobileCompactCards);
    minimapCompactBtnEl.setAttribute('aria-pressed', String(mobileCompactCards));
    minimapCompactBtnEl.textContent = mobileCompactCards ? 'Full' : 'Compact';
    UIController.showTemporaryMessage?.(mobileCompactCards ? 'Compact track cards ON' : 'Full track cards ON', 'info');
  });

  minimapSlotsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.mt-mm-slot-btn');
    if (!btn || !DOM.presetSlotSelect) return;
    const slotVal = btn.dataset.slot;
    DOM.presetSlotSelect.value = slotVal;
    DOM.presetSlotSelect.dispatchEvent(new Event('change', { bubbles: true }));
    syncMinimapSlots();
  });

  minimapToggleEl.addEventListener('click', () => {
    state.minimapOpen = !state.minimapOpen;
    if (state.minimapOpen) {
      document.dispatchEvent(new CustomEvent('floatingmenuopen', { detail: { source: 'minimap' } }));
    }
    syncMinimap();
  });

  document.addEventListener('floatingmenuopen', (e) => {
    const src = e.detail?.source;
    if (src !== 'minimap' && state.minimapOpen) {
      state.minimapOpen = false;
      syncMinimap();
    }
    if (src !== 'filter' && state.toolsOpen) {
      setToolsDrawerOpen(false);
    }
  });

  shell.querySelector('.mt-minimap-close').addEventListener('click', () => {
    state.minimapOpen = false;
    syncMinimap();
  });

  minimapListEl.addEventListener('click', (e) => {
    const row = e.target.closest('.mt-minimap-row');
    if (!row) return;
    const idx = Number(row.dataset.trackIndex);
    if (!Number.isInteger(idx)) return;

    if (e.target.closest('.mt-mm-mute')) {
      e.stopPropagation();
      document.querySelector(`#all-tracks-wrapper > .track[data-container-index="${idx}"] .track-mute-btn`)?.click();
      return;
    }
    if (e.target.closest('.mt-mm-solo')) {
      e.stopPropagation();
      document.querySelector(`#all-tracks-wrapper > .track[data-container-index="${idx}"] .track-solo-btn`)?.click();
      return;
    }
    if (e.target.closest('.mt-mm-up')) {
      e.stopPropagation();
      if (idx > 0) performReorder(idx, idx - 1);
      return;
    }
    if (e.target.closest('.mt-mm-down')) {
      e.stopPropagation();
      if (idx < getTracks().length - 1) performReorder(idx, idx + 1);
      return;
    }
    selectAndRevealTrack(idx, { scroll: true });
  });

  return shell;
}

function syncMinimapSlots() {
  if (!minimapSlotsEl) return;
  const activeVal = String(DOM.presetSlotSelect?.value ?? '0');
  minimapSlotsEl.querySelectorAll('.mt-mm-slot-btn').forEach((btn) => {
    const slot = btn.dataset.slot;
    let saved = false;
    try { saved = Boolean(localStorage.getItem(`metronomePreset_slot_${slot}`)); } catch {}
    const isCur = slot === activeVal;
    btn.classList.toggle('is-active', isCur);
    btn.classList.toggle('is-saved', saved);
    const label = `S${Number(slot) + 1}${saved ? '•' : ''}`;
    if (btn.textContent !== label) btn.textContent = label;
  });
}

function syncMinimap() {
  if (!minimapShellEl) return;
  const tracks = getTracks();
  const showShell = tracks.length >= 2;
  minimapShellEl.hidden = !showShell;
  if (!showShell) {
    state.minimapOpen = false;
    if (minimapDrawerEl) minimapDrawerEl.hidden = true;
    return;
  }

  minimapShellEl.classList.toggle('is-open', state.minimapOpen);
  minimapToggleEl.setAttribute('aria-expanded', String(state.minimapOpen));
  minimapToggleEl.classList.toggle('is-active', state.minimapOpen);
  minimapDrawerEl.hidden = !state.minimapOpen;
  if (!state.minimapOpen) return;
  syncMinimapSlots();

  const selected = AppState.getSelectedTrackIndex();
  const anySolo = tracks.some((t) => t.solo);
  const html = tracks.map((track, i) => {
    const name = track.name || `Track ${i + 1}`;
    const isSelected = i === selected;
    const effMuted = isTrackEffectivelyMuted(track, anySolo);
    const grp = track.group ? `<span class="mt-mm-group">${track.group}</span>` : '';
    return `
      <div role="listitem" class="mt-minimap-row track-color-${i % 6}${isSelected ? ' is-selected' : ''}${effMuted ? ' is-muted' : ''}" data-track-index="${i}">
        <span class="mt-pill-dot" aria-hidden="true"></span>
        <span class="mt-mm-name" title="${name.replace(/"/g, '&quot;')}">${name}</span>
        ${grp}
        <button type="button" class="mt-mm-btn mt-mm-mute${track.muted ? ' is-active' : ''}" title="Mute / Unmute" aria-label="Mute ${name.replace(/"/g, '&quot;')}">M</button>
        <button type="button" class="mt-mm-btn mt-mm-solo${track.solo ? ' is-active' : ''}" title="Solo / Unsolo" aria-label="Solo ${name.replace(/"/g, '&quot;')}">S</button>
        <button type="button" class="mt-mm-btn mt-mm-up" ${i === 0 ? 'disabled' : ''} title="Move up" aria-label="Move ${name.replace(/"/g, '&quot;')} up">↑</button>
        <button type="button" class="mt-mm-btn mt-mm-down" ${i === tracks.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move ${name.replace(/"/g, '&quot;')} down">↓</button>
      </div>
    `;
  }).join('');

  if (html !== lastMinimapHtml) {
    lastMinimapHtml = html;
    minimapListEl.innerHTML = html;
  }
}

function syncTransportStrip() {
  if (!barEl) return;
  const playing = AppState.isPlaying?.() || Boolean(DOM.startStopBtn?.classList.contains('active'));
  if (playBtnEl) {
    const icon = playing ? '■' : '▶';
    if (playBtnEl.textContent !== icon) playBtnEl.textContent = icon;
    playBtnEl.classList.toggle('is-playing', playing);
    playBtnEl.setAttribute('aria-pressed', String(playing));
  }
  if (bpmReadoutEl) {
    const nextBpm = `${AppState.getTempo()} BPM`;
    if (bpmReadoutEl.textContent !== nextBpm) {
      bpmReadoutEl.textContent = nextBpm;
      pulseReadout(bpmReadoutEl);
    }
  }
  barEl.dataset.transportDocked = (state.transportOffscreen || state.headerCollapsed) ? 'true' : 'false';
}

function syncJumpPills() {
  if (!pillsEl) return;
  const tracks = getTracks();
  const selected = AppState.getSelectedTrackIndex();
  const anySolo = tracks.some((t) => t.solo);

  const html = tracks.map((track, i) => {
    const fullName = track.name || `Track ${i + 1}`;
    const shortName = fullName.length > 10 ? `${fullName.slice(0, 9)}…` : fullName;
    const isSelected = i === selected;
    const isMuted = isTrackEffectivelyMuted(track, anySolo);
    const isPinned = state.pinnedTrack === track;
    const isComparing = state.compareTracks.has(track);
    const pinIcon = isPinned ? '<span class="mt-pill-pin" aria-hidden="true">📌</span>' : '';
    const badge = track.solo
      ? '<span class="mt-pill-badge is-solo">S</span>'
      : (track.muted ? '<span class="mt-pill-badge is-muted">M</span>' : '');
    const shortcutHint = i < 9 ? `Alt+${i + 1}` : 'Alt+↑/↓';
    return `
      <button type="button" role="listitem"
        class="mt-jump-pill track-color-${i % 6}${isSelected ? ' is-selected' : ''}${isMuted ? ' is-muted' : ''}${track.solo ? ' is-solo' : ''}${isPinned ? ' is-pinned' : ''}${isComparing ? ' is-comparing' : ''}"
        data-track-index="${i}"
        aria-current="${isSelected ? 'true' : 'false'}"
        title="Jump to ${fullName.replace(/"/g, '&quot;')} (${shortcutHint} · Ctrl+Click to compare)">
        <span class="mt-pill-dot" aria-hidden="true"></span>
        ${pinIcon}
        <span class="mt-pill-label">${shortName}</span>
        ${badge}
      </button>
    `;
  }).join('');

  if (html !== lastPillsHtml) {
    lastPillsHtml = html;
    pillsEl.innerHTML = html;
  }
}

function syncBankTabs(tracks) {
  if (!banksTabsEl) return;
  const totalBanks = Math.max(1, Math.ceil(tracks.length / BANK_SIZE));
  banksTabsEl.hidden = !state.banksEnabled;
  if (!state.banksEnabled) return;

  const html = Array.from({ length: totalBanks }, (_, b) => {
    const start = b * BANK_SIZE + 1;
    const end = Math.min(tracks.length, (b + 1) * BANK_SIZE);
    const active = b === state.activeBank;
    return `<button type="button" role="tab" class="mt-bank-tab${active ? ' is-active' : ''}" data-bank-index="${b}" aria-selected="${active}">B${b + 1} (${start}–${end})</button>`;
  }).join('');

  if (html !== lastBanksHtml) {
    lastBanksHtml = html;
    banksTabsEl.innerHTML = html;
  }
}

function attachCardTools() {
  const tracks = getTracks();
  const multi = tracks.length >= 2;
  const selected = AppState.getSelectedTrackIndex();
  const anySolo = tracks.some((t) => t.solo);
  const cards = document.querySelectorAll('#all-tracks-wrapper > .track');

  let visibleCount = 0;

  cards.forEach((card) => {
    const idx = Number(card.dataset.containerIndex);
    const track = tracks[idx];
    const controls = card.querySelector('.track-controls');
    if (!controls) return;

    let tools = controls.querySelector('.mt-track-header-tools');
    if (!tools) {
      tools = document.createElement('div');
      tools.className = 'mt-track-header-tools';
      tools.innerHTML = `
        <button type="button" class="mt-group-btn" aria-label="Assign track group" title="Cycle track group (Drums / Perc / Poly / Lead)">🏷</button>
        <button type="button" class="mt-pin-btn" aria-pressed="false" aria-label="Pin track to top" title="Pin track to top while scrolling">📌</button>
        <button type="button" class="mt-drag-handle" aria-label="Drag to reorder track" title="Drag to reorder track (or Alt+Shift+↑/↓)">⠿</button>
        <button type="button" class="mt-collapse-btn" aria-label="Fold or expand track" title="Fold / expand track">▾</button>
      `;
      controls.appendChild(tools);
    }

    const isPinned = multi && Boolean(track && state.pinnedTrack === track);
    const matches = doesTrackMatchFilters(track, idx, anySolo);
    if (matches) visibleCount += 1;

    const effMuted = isTrackEffectivelyMuted(track, anySolo);
    const autoFold = multi && state.autoFoldMuted && effMuted && state.view !== 'mixer' && state.view !== 'align';
    const isFolded = multi && state.view !== 'mixer' && state.view !== 'align' && (
      autoFold
      || (state.view === 'focus' && idx !== selected)
      || (state.view === 'cards' && track && state.collapsedTracks.has(track))
    );

    card.classList.toggle('mt-folded', Boolean(isFolded));
    card.classList.toggle('mt-pinned', isPinned);
    card.classList.toggle('mt-filtered-out', !matches);

    const groupBtn = tools.querySelector('.mt-group-btn');
    if (groupBtn) {
      const grp = track?.group || '';
      const nextLabel = grp || '🏷';
      const nextTitle = grp ? `Group: ${grp} (click to cycle)` : 'Assign track group (Drums / Perc / Poly / Lead)';
      groupBtn.classList.toggle('has-group', Boolean(grp));
      if (groupBtn.textContent !== nextLabel) groupBtn.textContent = nextLabel;
      if (groupBtn.title !== nextTitle) groupBtn.title = nextTitle;
    }

    const pinBtn = tools.querySelector('.mt-pin-btn');
    if (pinBtn) {
      const nextPressed = String(isPinned);
      const nextTitle = isPinned ? 'Unpin track from top' : 'Pin track to top while scrolling';
      pinBtn.classList.toggle('is-pinned', isPinned);
      if (pinBtn.getAttribute('aria-pressed') !== nextPressed) pinBtn.setAttribute('aria-pressed', nextPressed);
      if (pinBtn.title !== nextTitle) pinBtn.title = nextTitle;
    }

    const collapseBtn = tools.querySelector('.mt-collapse-btn');
    if (collapseBtn) {
      const nextExpanded = String(!isFolded);
      const nextTitle = isFolded ? 'Expand track controls' : 'Fold track into compact strip';
      if (collapseBtn.getAttribute('aria-expanded') !== nextExpanded) collapseBtn.setAttribute('aria-expanded', nextExpanded);
      if (collapseBtn.title !== nextTitle) collapseBtn.title = nextTitle;
    }

    // Upgrade #6: Persistent Meter / Bar / Slice metadata badge on collapsed Focus / folded Cards / Align tracks
    let metaBadge = controls.querySelector('.mt-track-meta-badge');
    if (!metaBadge) {
      metaBadge = document.createElement('span');
      metaBadge.className = 'mt-track-meta-badge';
      const nameEl = controls.querySelector('.track-name');
      if (nameEl) nameEl.insertAdjacentElement('afterend', metaBadge);
      else controls.appendChild(metaBadge);
    }
    if (track && Array.isArray(track.barSettings) && track.barSettings.length) {
      const b0 = track.barSettings[0];
      const beats = Number(b0?.beats) || 4;
      const denom = Number(b0?.subdivision) === 2 ? 8 : Number(b0?.subdivision) === 4 ? 16 : 4;
      const barsCount = track.barSettings.length;
      let maxSlice = 1;
      for (const bar of track.barSettings) {
        if (bar?.beatSlices) {
          for (const v of Object.values(bar.beatSlices)) {
            const n = Number(v);
            if (n > maxSlice) maxSlice = n;
          }
        }
      }
      const nextMeta = `${beats}/${denom} · ${barsCount}b${maxSlice > 1 ? ` · ${maxSlice}×` : ''}`;
      if (metaBadge.textContent !== nextMeta) metaBadge.textContent = nextMeta;
    }

    if (track && !lastTrackRefs.has(track)) {
      lastTrackRefs.add(track);
      if (multi && !prefersReducedMotion() && typeof card.animate === 'function') {
        card.animate(
          [
            { opacity: 0, transform: 'translateY(14px) scale(0.97)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 260, easing: FLIP_EASING }
        );
      }
    }
  });

  const hasFilter = state.filterMode !== 'all'
    || state.groupFilter !== 'all'
    || state.searchQuery.trim().length > 0
    || state.banksEnabled
    || state.compareTracks.size > 0;
  const anyToolActive = hasFilter || state.autoFoldMuted || state.comparePickMode || state.columns !== 'auto';

  if (toolsBtnEl) {
    toolsBtnEl.classList.toggle('is-active', anyToolActive);
    toolsBtnEl.setAttribute('aria-expanded', String(state.toolsOpen));
    const countEl = toolsBtnEl.querySelector('.mt-filter-count');
    if (countEl) {
      const nextCount = hasFilter ? `${visibleCount}/${tracks.length}` : '';
      countEl.hidden = !hasFilter;
      if (countEl.textContent !== nextCount) countEl.textContent = nextCount;
    } else {
      const nextLabel = hasFilter ? `⚙ Filter (${visibleCount}/${tracks.length})` : '⚙ Filter';
      if (toolsBtnEl.textContent !== nextLabel) toolsBtnEl.textContent = nextLabel;
    }
  }

  if (toolsDrawerEl) {
    toolsDrawerEl.hidden = !state.toolsOpen;
  }
  if (editFilterBarEl) {
    editFilterBarEl.classList.toggle('drawer-open', Boolean(state.toolsOpen));
  }
  document.body.classList.toggle('mt-filter-drawer-open', Boolean(state.toolsOpen));

  filterButtons.forEach((btn) => {
    const active = btn.dataset.mtFilter === state.filterMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  colButtons.forEach((btn) => {
    const active = btn.dataset.mtCol === state.columns;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  if (banksBtnEl) {
    banksBtnEl.classList.toggle('is-active', state.banksEnabled);
    banksBtnEl.setAttribute('aria-pressed', String(state.banksEnabled));
  }
  syncBankTabs(tracks);

  if (autoFoldBtnEl) {
    autoFoldBtnEl.classList.toggle('is-active', state.autoFoldMuted);
    autoFoldBtnEl.setAttribute('aria-pressed', String(state.autoFoldMuted));
  }

  if (compareBtnEl) {
    const active = state.comparePickMode || state.compareTracks.size > 0;
    compareBtnEl.classList.toggle('is-active', active);
    compareBtnEl.setAttribute('aria-pressed', String(state.comparePickMode));
    const label = state.compareTracks.size > 0
      ? `⚖ Comparing (${state.compareTracks.size})`
      : (state.comparePickMode ? '⚖ Pick Pills…' : '⚖ Compare');
    if (compareBtnEl.textContent !== label) compareBtnEl.textContent = label;
  }

  if (compareClearBtnEl) {
    compareClearBtnEl.hidden = !hasFilter;
  }

  if (filterStatusEl) {
    const nextText = hasFilter
      ? (visibleCount === 0 ? 'No matching tracks' : `Showing ${visibleCount} of ${tracks.length}`)
      : '';
    if (filterStatusEl.textContent !== nextText) filterStatusEl.textContent = nextText;
  }
}

function initTrackCardInteractions() {
  const wrapper = document.getElementById('all-tracks-wrapper');
  if (!wrapper) return;

  wrapper.addEventListener('click', (e) => {
    const tracks = getTracks();
    if (tracks.length < 2) return;
    const card = e.target.closest('.track');
    if (!card) return;
    const idx = Number(card.dataset.containerIndex);
    if (!Number.isInteger(idx)) return;

    const groupBtn = e.target.closest('.mt-group-btn');
    if (groupBtn) {
      e.preventDefault();
      e.stopPropagation();
      cycleTrackGroup(idx);
      return;
    }

    const pinBtn = e.target.closest('.mt-pin-btn');
    if (pinBtn) {
      e.preventDefault();
      e.stopPropagation();
      togglePinTrack(idx);
      return;
    }

    const nameEl = e.target.closest('.track-name');
    if (nameEl && (card.classList.contains('mt-folded') || state.view === 'mixer' || state.view === 'align')) {
      e.preventDefault();
      e.stopPropagation();
      selectAndRevealTrack(idx, { scroll: false });
      return;
    }

    if (
      state.view === 'focus'
      && idx !== AppState.getSelectedTrackIndex()
      && !e.target.closest('.mt-group-btn, .mt-pin-btn, .mt-drag-handle, .mt-collapse-btn, .track-mute-btn, .track-solo-btn, .track-volume-slider, .beat-square')
    ) {
      selectAndRevealTrack(idx, { scroll: false });
    }
  }, true);

  wrapper.addEventListener('click', (e) => {
    const tracks = getTracks();
    if (tracks.length < 2) return;

    const collapseBtn = e.target.closest('.mt-collapse-btn');
    if (collapseBtn) {
      e.stopPropagation();
      const card = collapseBtn.closest('.track');
      const idx = Number(card?.dataset.containerIndex);
      const track = tracks[idx];
      if (!track) return;

      if (state.view === 'focus') {
        if (idx === AppState.getSelectedTrackIndex()) {
          animateLayoutFLIP(() => {
            state.view = 'cards';
            state.collapsedTracks.add(track);
            syncMultiTrackUI();
          }, { duration: 250 });
        } else {
          selectAndRevealTrack(idx, { scroll: false });
        }
      } else {
        animateLayoutFLIP(() => {
          if (state.collapsedTracks.has(track)) {
            state.collapsedTracks.delete(track);
          } else {
            state.collapsedTracks.add(track);
          }
          syncMultiTrackUI();
        }, { duration: 240 });
      }
    }
  });

  // Pointer-based Drag-and-Drop reordering on .mt-drag-handle
  let dragState = null;

  const clearDropMarkers = () => {
    wrapper.querySelectorAll('.track.mt-dragging, .track.mt-drop-before, .track.mt-drop-after').forEach((el) => {
      el.classList.remove('mt-dragging', 'mt-drop-before', 'mt-drop-after');
    });
  };

  wrapper.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.mt-drag-handle');
    if (!handle || e.button !== 0) return;
    const card = handle.closest('.track');
    const fromIndex = Number(card?.dataset.containerIndex);
    if (!Number.isInteger(fromIndex) || getTracks().length < 2) return;

    e.preventDefault();
    e.stopPropagation();
    const runningAnim = activeFlipAnims.get(card);
    if (runningAnim) {
      try { runningAnim.cancel(); } catch {}
      activeFlipAnims.delete(card);
    }
    dragState = {
      pointerId: e.pointerId,
      fromIndex,
      targetIndex: fromIndex,
      sourceCard: card,
    };
    card.classList.add('mt-dragging');
    document.body.classList.add('mt-reordering');
    try { handle.setPointerCapture(e.pointerId); } catch {}
  });

  const findTargetAtPoint = (clientX, clientY) => {
    const cards = [...wrapper.querySelectorAll(':scope > .track:not(.mt-filtered-out)')];
    if (!cards.length) return null;
    const isHorizontal = state.view === 'mixer';

    let bestCard = null;
    let bestDist = Infinity;
    let insertAfter = false;

    for (const c of cards) {
      const r = c.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dist = isHorizontal ? Math.abs(clientX - cx) : Math.hypot(clientX - cx, clientY - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestCard = c;
        insertAfter = isHorizontal ? clientX > cx : clientY > cy;
      }
    }
    if (!bestCard) return null;
    return {
      card: bestCard,
      index: Number(bestCard.dataset.containerIndex),
      insertAfter,
    };
  };

  window.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const hit = findTargetAtPoint(e.clientX, e.clientY);
    clearDropMarkers();
    dragState.sourceCard.classList.add('mt-dragging');
    if (!hit) return;

    if (hit.index !== dragState.fromIndex) {
      hit.card.classList.add(hit.insertAfter ? 'mt-drop-after' : 'mt-drop-before');
    }

    let computedTarget = hit.index;
    if (hit.insertAfter && hit.index < dragState.fromIndex) computedTarget = hit.index + 1;
    else if (!hit.insertAfter && hit.index > dragState.fromIndex) computedTarget = hit.index - 1;
    dragState.targetIndex = Math.max(0, Math.min(getTracks().length - 1, computedTarget));
  });

  const finishDrag = (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const { fromIndex, targetIndex } = dragState;
    dragState = null;
    clearDropMarkers();
    document.body.classList.remove('mt-reordering');
    if (fromIndex !== targetIndex) {
      performReorder(fromIndex, targetIndex);
    }
  };

  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);
}

function initScrollDockObserver() {
  const mainContainer = document.querySelector('.main-container');
  const playBtn = DOM.startStopBtn || document.getElementById('start-stop-btn');
  if (!mainContainer || !playBtn || typeof IntersectionObserver === 'undefined') return;

  const io = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      state.transportOffscreen = Boolean(entry && !entry.isIntersecting);
      syncTransportStrip();
    },
    { root: mainContainer, threshold: 0.05 }
  );
  io.observe(playBtn);
}

function initMultiTrackShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target)) return;
    const tracks = getTracks();
    const key = e.key;

    if (!e.ctrlKey && !e.metaKey && !e.altKey && key === '/') {
      e.preventDefault();
      setToolsDrawerOpen(true, { focusSearch: true });
      return;
    }

    if (tracks.length < 2) return;

    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && key.toLowerCase() === 'h') {
      e.preventDefault();
      setHeaderCollapsed(!state.headerCollapsed);
      return;
    }

    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^[1-9]$/.test(key)) {
      const idx = Number(key) - 1;
      if (idx < tracks.length) {
        e.preventDefault();
        selectAndRevealTrack(idx, { scroll: true });
      }
      return;
    }

    if (e.altKey && e.shiftKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      e.preventDefault();
      const idx = AppState.getSelectedTrackIndex();
      const next = key === 'ArrowUp' ? Math.max(0, idx - 1) : Math.min(tracks.length - 1, idx + 1);
      if (next !== idx) performReorder(idx, next);
      return;
    }

    if (e.altKey && !e.shiftKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      e.preventDefault();
      const idx = AppState.getSelectedTrackIndex();
      const next = key === 'ArrowUp'
        ? (idx - 1 + tracks.length) % tracks.length
        : (idx + 1) % tracks.length;
      selectAndRevealTrack(next, { scroll: true });
    }
  });
}

export function syncMultiTrackUI() {
  const tracks = getTracks();
  const multi = tracks.length >= 2;
  pruneStaleTrackRefs(tracks);

  if (!multi) {
    state.headerCollapsed = false;
    state.minimapOpen = false;
    state.columns = 'auto';
    state.banksEnabled = false;
    state.activeBank = 0;
    state.comparePickMode = false;
    state.pinnedTrack = null;
    state.compareTracks.clear();
    state.collapsedTracks.clear();
    if (lastWasMulti) {
      state.toolsOpen = false;
      state.filterMode = 'all';
      state.groupFilter = 'all';
      state.searchQuery = '';
      if (searchInputEl && searchInputEl.value) searchInputEl.value = '';
      if (groupSelectEl) groupSelectEl.value = 'all';
    }
  }
  lastWasMulti = multi;

  document.body.dataset.mtView = multi ? state.view : 'single';
  document.body.dataset.mtCols = multi ? state.columns : 'auto';
  document.body.classList.toggle('mt-header-collapsed', multi && state.headerCollapsed);

  if (barEl) {
    barEl.hidden = !multi;
  }

  viewButtons.forEach((btn) => {
    const active = btn.dataset.mtView === state.view;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  if (headerBtnEl) {
    headerBtnEl.setAttribute('aria-pressed', String(state.headerCollapsed));
    headerBtnEl.classList.toggle('is-active', state.headerCollapsed);
    const nextText = state.headerCollapsed ? '▼ Header' : '▲ Header';
    if (headerBtnEl.textContent !== nextText) headerBtnEl.textContent = nextText;
  }

  syncEditModeStrip();
  if (multi) {
    syncTransportStrip();
    syncJumpPills();
  }
  attachCardTools();
  syncMinimap();
  syncEditFilterBarMetrics();
}

export function initializeMultiTrackUX() {
  if (initialized) return;
  initialized = true;

  buildEditFilterBar();
  buildWorkspaceBar();
  buildMinimap();
  initTrackCardInteractions();
  initScrollDockObserver();
  initMultiTrackShortcuts();

  document.addEventListener('trackselectionchanged', () => syncMultiTrackUI());
  document.addEventListener('tempochange', () => syncTransportStrip());
  document.addEventListener('playbackstarted', () => syncTransportStrip());
  document.addEventListener('playbackstopped', () => syncTransportStrip());
  document.addEventListener('editmodechanged', () => syncEditModeStrip());
  document.addEventListener('click', (e) => {
    if (e.target.closest('.rest-button, .accent-button, .beat-edit-btn, .slice-btn')) {
      requestAnimationFrame(syncEditModeStrip);
    }
  });

  if (DOM.startStopBtn) {
    const playObserver = new MutationObserver(() => syncTransportStrip());
    playObserver.observe(DOM.startStopBtn, { attributes: true, attributeFilter: ['class'] });
  }

  syncMultiTrackUI();
}
