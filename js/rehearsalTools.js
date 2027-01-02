import { initializeRehearsalRoomControls } from './rehearsalRoomController.js';
import { initializeHistoryControls } from './editHistory.js';
import { initializeRehearsalLibrary } from './rehearsalLibrary.js';
import { initializeAdaptiveVisualization } from './adaptiveVisualization.js';
import { initializeProStudioSuite } from './proStudioSuite.js';
import { emitInteractionMotion } from './interactionMotion.js';

const initialized = new WeakSet();
export async function initializeRehearsalTools(root) {
  // Old cached HTML can lack the mount; do not interfere with the metronome.
  if (!root || initialized.has(root)) return;
  initialized.add(root);
  const document = root.ownerDocument;
  const status = document.getElementById('rehearsal-tools-status');
  const failed = [];
  const features = [
    ['room', 'Room readiness and control', initializeRehearsalRoomControls],
    ['history', 'Undo and redo', initializeHistoryControls],
    ['library', 'Cues and setlists', initializeRehearsalLibrary],
    ['visual', 'Adaptive visualization', initializeAdaptiveVisualization],
  ];
  if (typeof initializeProStudioSuite === 'function') {
    features.push(['pro-studio', 'Pro studio performance suite', initializeProStudioSuite]);
  }
  for (const [id, label, initialize] of features) {
    const section = document.createElement('div');
    section.id = `rehearsal-${id}-root`;
    section.className = 'rehearsal-feature';
    root.append(section);
    try { await initialize(section); }
    catch {
      failed.push(label);
      section.textContent = `${label} is unavailable. Reload to retry; the metronome remains usable.`;
      console.warn(`Rehearsal feature unavailable: ${id}`);
    }
  }
  if (status) status.textContent = failed.length
    ? `Unavailable: ${failed.join(', ')}. Other rehearsal controls are ready.`
    : 'Room actions respect host authority. Personal listening and visualization preferences stay on this device.';
  if(root.isConnected && status?.isConnected)emitInteractionMotion(status,failed.length?'refuse':'ready');

  // Compact Studio Rack Tile-Accordion (runs only in real DOM browsers, never in minimal VM unit test mocks)
  if (typeof root.querySelectorAll === 'function' && typeof MutationObserver === 'function') {
    const LABELS = {
      'rehearsal-pro-studio-root': '🎛️ Pro Studio',
      'rehearsal-room-root': '👥 Room & Host',
      'rehearsal-history-root': '↶ History',
      'rehearsal-library-root': '📋 Cues & Sets',
      'rehearsal-visual-root': '🌊 Visuals',
      'rehearsal-range-root': '✂️ Range Edit',
      'rehearsal-timeline-root': '🗂️ Timeline',
      'rehearsal-practice-root': '⏱️ Practice',
      'rehearsal-performance-root': '▣ Perform View',
    };
    let activeId = '';

    const applyAccordionState = () => {
      const items = [...root.querySelectorAll(':scope > .rehearsal-feature')];
      for (const el of items) {
        const isOpen = el.id === activeId;
        el.classList.toggle('is-collapsed', !isOpen);
        el.classList.toggle('is-expanded', isOpen);
        const btn = el.querySelector(':scope > .rehearsal-acc-btn');
        if (btn) btn.setAttribute('aria-expanded', String(isOpen));
      }
    };

    const decorateSection = (el) => {
      if (!el || !el.classList?.contains('rehearsal-feature')) return;
      if (el.querySelector(':scope > .rehearsal-acc-btn')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rehearsal-acc-btn';
      btn.dataset.rehearsalAcc = el.id;
      const title = LABELS[el.id] || el.id.replace(/^rehearsal-|-root$/g, '');
      btn.innerHTML = `<span class="rehearsal-acc-title">${title}</span><span class="rehearsal-acc-chevron" aria-hidden="true">▾</span>`;
      btn.addEventListener('click', () => {
        activeId = activeId === el.id ? '' : el.id;
        applyAccordionState();
        if (activeId) {
          el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
        }
      });
      el.prepend(btn);
    };

    const decorateAll = () => {
      root.querySelectorAll(':scope > .rehearsal-feature').forEach(decorateSection);
      applyAccordionState();
    };
    decorateAll();
    const mo = new MutationObserver(() => decorateAll());
    mo.observe(root, { childList: true, subtree: false });
  }
}
