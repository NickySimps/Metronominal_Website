// js/oscilloscope.js

import AppState from "./appState.js";
import { emitInteractionMotion, beginInteractionHold } from './interactionMotion.js';
import visualBus from './visualBus.js';

const VISUALIZER_LABELS = {
  waveform: "🌊 Waveform Scope", spectrum: "📊 Frequency RTA", lissajous: "🔮 Lissajous Matrix",
  radial: "💫 Radial Pulse", spiral: "🌀 Spiral Bloom", orbit: "🪐 Orbit Bands", grid: "▦ Grid Pulse",
  mirror: "🪞 Mirror Spectrum", stars: "✨ Starfield", ringbar: "🎡 Ring Bars", pulse: "🔆 Pulse Field",
  ripple: "💧 Water Ripples", shore: "🏖️ Shorebreak", prism: "🌈 Pastel Prism", aurora: "🌌 Aurora Flow", reactor: "⚛️ Reactor Core",
};

const THEME_VISUALIZER_PALETTES = {
  default:    { colors: ["#008f26", "#2e7ab8", "#d97706"], isDark: false },
  dark:       { colors: ["#88cfff", "#fde047", "#7c8cff"], isDark: true },
  hiVis:      { colors: ["#eeff00", "#00ff44", "#00ffff"], isDark: true },
  synthwave:  { colors: ["#ff00ff", "#00ffff", "#ff69b4"], isDark: true },
  gundam:     { colors: ["#0050a0", "#cc0000", "#d49b00"], isDark: false },
  helloKitty: { colors: ["#ff3366", "#38a8f5", "#ff6699"], isDark: false },
  beach:      { colors: ["#0077be", "#17a29b", "#ff7f50"], isDark: false },
  iceCream:   { colors: ["#e03e88", "#d2691e", "#20a89a"], isDark: false },
  tuxedo:     { colors: ["#1a1a1a", "#b22222", "#a87e24"], isDark: false },
  pastel:     { colors: ["#7c3aed", "#db2777", "#0284c7"], isDark: false },
  colorblind: { colors: ["#0072B2", "#D55E00", "#009E73"], isDark: false },
  comicBook:  { colors: ["#d91e36", "#125cd8", "#141418"], isDark: false },
  manga:        { colors: ["#141418", "#d41335", "#4b4b57"], isDark: false },
  arizonaTea:   { colors: ["#126e68", "#b82d62", "#9c6e11"], isDark: false },
  nierAutomata: { colors: ["#454138", "#b84a39", "#78725e"], isDark: false },
  evangelion01: { colors: ["#ff8c1a", "#7dff3b", "#b266ff"], isDark: true },
  spiderMan:    { colors: ["#c41624", "#123c8a", "#e8f2ff"], isDark: false },
};

function colorWithAlpha(color, alpha) {
  const s = String(color || "#00b430").trim();
  const hex3 = s.match(/^#([0-9a-f]{3})$/i);
  const full = hex3 ? "#" + hex3[1].split("").map((c) => c + c).join("") : s;
  const hex6 = full.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const v = Number.parseInt(hex6[1], 16);
    return `rgba(${v >> 16}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
  }
  const rgb = full.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) return `rgba(${rgb[1].split(",").slice(0, 3).join(",")}, ${alpha})`;
  return full;
}

const Oscilloscope = {
  canvas: null,
  canvasCtx: null,
  isDrawing: false,
  mode: "waveform",
  bandEnergy: { low: 0, mid: 0, high: 0 },
  smoothFreqPool: [],
  smoothTimePool: [],
  rawFreqBuf: null,
  rawTimeBuf: null,
  needsResize: true,
  audioPhase: 0,
  lastPhaseMs: 0,
  lastSilentPollMs: 0,
  settledSilent: false,
  beatPulse: 0,
  prevAudioPeak: 0,
  frameHistory: [],
  frameCanvas: null,
  effectCanvas: null,
  pixelCanvas: null,
  longPressTimer: null,
  longPressStart: null,
  longPressActive: false,
  suppressNextClick: false,
  modes: ["waveform", "spectrum", "lissajous", "radial", "spiral", "orbit", "grid", "mirror", "stars", "ringbar", "pulse", "ripple", "shore", "prism", "aurora", "reactor"],
  themeModes: {
    default: "waveform",
    dark: "spectrum",
    hiVis: "grid",
    synthwave: "radial",
    gundam: "orbit",
    helloKitty: "ringbar",
    beach: "shore",
    iceCream: "spiral",
    tuxedo: "mirror",
    pastel: "prism",
    colorblind: "stars",
    comicBook: "pulse",
    manga: "lissajous",
    arizonaTea: "ripple",
    nierAutomata: "mirror",
    evangelion01: "reactor",
    spiderMan: "orbit",
  },

  init() {
    const canvas = document.getElementById("background-oscilloscope");
    if (this.canvas === canvas && this.canvasCtx) return;
    this.canvas = document.getElementById("background-oscilloscope");
    if (!this.canvas) {
      console.error("Background oscilloscope canvas not found!");
      return;
    }
    this.canvasCtx = this.canvas.getContext("2d");
    this.canvas.style.cursor = "default";
    this.canvas.removeAttribute("title");
    if (!this._visibilityBound) {
      this._visibilityBound = true;
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this.cancelFrame();
        else if (this.isDrawing) this.scheduleFrame();
      });
      window.addEventListener("resize", () => {
        this.needsResize = true;
        this.settledSilent = false;
        if (!this.isDrawing) this.renderOnce();
      }, { passive: true });
    }

    const btn = document.getElementById("visualizer-mode-btn");
    let modeMenu = document.getElementById("visualizer-mode-menu");
    if (btn && !modeMenu) {
      modeMenu = document.createElement("div");
      modeMenu.id = "visualizer-mode-menu";
      modeMenu.className = "visualizer-mode-menu";
      modeMenu.setAttribute("role", "menu");
      modeMenu.setAttribute("aria-label", "Visualizer modes");
      modeMenu.hidden = true;
      document.body.appendChild(modeMenu);
    }
    if (btn && modeMenu) {
      let modePressTimer = null;
      let modeHoldFeedback = null;
      let modePressStart = null;
      let longPressOpened = false;
      let suppressModeClick = false;
      let modeDragOption = null;

      const setModeDragOption = (option) => {
        if (option && !modeMenu.contains(option)) option = null;
        modeDragOption = option;
        modeMenu.querySelectorAll("[data-mode]").forEach((item) => item.removeAttribute("data-drag-hover"));
        option?.setAttribute("data-drag-hover", "true");
      };

      this.modes.forEach((mode) => {
        const option = document.createElement("button");
        option.type = "button";
        option.dataset.mode = mode;
        option.setAttribute("role", "menuitem");
        option.textContent = VISUALIZER_LABELS[mode];
        option.addEventListener("pointerenter", () => {
          setModeDragOption(option);
        });
        option.addEventListener("click", () => {
          if (modeMenu.hidden) return;
          const before = this.mode;
          this.setMode(mode);
          modeMenu.hidden = true;
          modeDragOption = null;
          btn.setAttribute("aria-expanded", "false");
          btn.focus();
          emitInteractionMotion(btn, before === this.mode ? 'close' : 'select');
        });
        modeMenu.appendChild(option);
      });


      const updateMenuSelection = () => modeMenu.querySelectorAll("[data-mode]").forEach((option) => {
        option.setAttribute("aria-current", option.dataset.mode === this.mode ? "true" : "false");
      });
      const openModeMenu = () => {
        const wasHidden = modeMenu.hidden;
        modeHoldFeedback?.finish();
        modeHoldFeedback = null;
        longPressOpened = true;
        suppressModeClick = true;
        this.suppressNextClick = true;
        updateMenuSelection();
        modeMenu.hidden = false;
        modeMenu.style.position = "fixed";
        modeMenu.style.left = "0px";
        modeMenu.style.right = "auto";
        modeMenu.style.top = "0px";
        btn.setAttribute("aria-expanded", "true");
        if (wasHidden) emitInteractionMotion(btn, 'open');
        requestAnimationFrame(() => {
          const buttonRect = btn.getBoundingClientRect();
          const menuRect = modeMenu.getBoundingClientRect();
          const margin = 8;
          const maxLeft = Math.max(margin, innerWidth - menuRect.width - margin);
          const left = Math.min(Math.max(margin, buttonRect.right - menuRect.width), maxLeft);
          const belowTop = buttonRect.bottom + 6;
          const top = belowTop + menuRect.height <= innerHeight - margin
            ? belowTop
            : Math.max(margin, buttonRect.top - menuRect.height - 6);
          modeMenu.style.left = `${left}px`;
          modeMenu.style.top = `${top}px`;
          modeMenu.querySelector(`[data-mode="${this.mode}"]`)?.focus({ preventScroll: true });
        });
      };
      const clearModePress = () => {
        clearTimeout(modePressTimer);
        modePressTimer = null;
        modePressStart = null;
        modeHoldFeedback?.cancel();
        modeHoldFeedback = null;
      };

      btn.addEventListener("click", () => {
        if (suppressModeClick || longPressOpened) {
          suppressModeClick = false;
          longPressOpened = false;
          return;
        }
        this.cycleMode();
      });
      btn.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 && event.pointerType === "mouse") return;
        clearModePress();
        modePressStart = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
        modeHoldFeedback = beginInteractionHold(btn, { duration: 500 });
        modePressTimer = setTimeout(openModeMenu, 500);
      });
      btn.addEventListener("pointermove", (event) => {
        if (!modePressStart || event.pointerId !== modePressStart.pointerId) return;
        if (Math.hypot(event.clientX - modePressStart.x, event.clientY - modePressStart.y) > 20) clearModePress();
      });
      btn.addEventListener("pointerup", clearModePress);
      btn.addEventListener("pointercancel", clearModePress);
      btn.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        openModeMenu();
      });
      document.addEventListener("pointerup", (event) => {
        if (modeMenu.hidden) return;
        const releaseOption = modeDragOption;
        longPressOpened = false;
        if (!releaseOption) return;
        event.preventDefault();
        const before = this.mode;
        this.setMode(releaseOption.dataset.mode);
        modeMenu.hidden = true;
        modeDragOption = null;
        btn.setAttribute("aria-expanded", "false");
        btn.focus();
        emitInteractionMotion(btn, before === this.mode ? 'close' : 'select');
      });
      document.addEventListener("pointermove", (event) => {
        if (modeMenu.hidden) return;
        if (event.pointerType === "touch" && longPressOpened) event.preventDefault();
        let hoveredOption = null;
        const opts = [...modeMenu.querySelectorAll("[data-mode]")];
        for (let i = 0; i < opts.length; i++) {
          const rect = opts[i].getBoundingClientRect();
          if (event.clientX >= rect.left && event.clientX <= rect.right
            && event.clientY >= rect.top && event.clientY <= rect.bottom) {
            hoveredOption = opts[i];
          }
        }
        setModeDragOption(hoveredOption);
      });
      document.addEventListener("pointerdown", (event) => {
        if (!modeMenu.hidden && !modeMenu.contains(event.target) && event.target !== btn) {
          longPressOpened = false;
          modeMenu.hidden = true;
          modeDragOption = null;
          btn.setAttribute("aria-expanded", "false");
          emitInteractionMotion(btn, 'close');
        }
      });
      document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || modeMenu.hidden) return;
        event.preventDefault();
        clearModePress();
        modeMenu.hidden = true;
        modeDragOption = null;
        btn.setAttribute('aria-expanded', 'false');
        btn.focus();
        emitInteractionMotion(btn, 'close');
      });
    } else if (btn) {
      btn.addEventListener("click", () => this.cycleMode());
    }

    document.addEventListener("themeapplied", (event) => {
      this._cachedCustomPalette = null;
      this.settledSilent = false;
      this.setModeForTheme(event.detail?.themeName);
      this.renderOnce();
    });

    document.addEventListener("playbackstarted", () => {
      this.settledSilent = false;
      if (this.silentPollTimer !== null) {
        clearTimeout(this.silentPollTimer);
        this.silentPollTimer = null;
      }
      if (this.isDrawing) this.scheduleFrame();
    });

    document.addEventListener("theme3dchange", () => {
      this.needsResize = true;
      this.renderOnce();
    });

    const initialTheme = AppState.getCurrentTheme?.() || document.body?.dataset?.plate || "default";
    this.setModeForTheme(initialTheme);
    this.renderOnce();
  },

  _onceRaf: null,
  renderOnce() {
    if (!this.canvas || !this.canvasCtx || !this.renderingPolicy.fps || this._onceRaf !== null) return;
    this._onceRaf = requestAnimationFrame(() => {
      this._onceRaf = null;
      this.settledSilent = false;
      this.renderFrame();
    });
  },

  setMode(mode) {
    if (!this.modes.includes(mode)) return;
    this.mode = mode;
    this.settledSilent = false;
    const labels = VISUALIZER_LABELS;
    const btn = document.getElementById("visualizer-mode-btn");
    if (btn) btn.textContent = labels[this.mode];
    if (this.canvas) this.canvas.title = `Visualizer: ${labels[this.mode]}. Click to cycle.`;
    document.querySelectorAll("#visualizer-mode-menu [data-mode]").forEach((option) => {
      option.setAttribute("aria-current", option.dataset.mode === this.mode ? "true" : "false");
      option.removeAttribute("data-drag-hover");
    });
    this.renderOnce();
  },

  setModeForTheme(themeName) {
    const mode = this.themeModes[themeName];
    if (mode) this.setMode(mode);
    else if (themeName === "random") this.setMode(this.modes[Math.floor(Math.random() * this.modes.length)]);
  },

  cycleMode() {
    const idx = this.modes.indexOf(this.mode);
    this.setMode(this.modes[(idx + 1) % this.modes.length]);
    if (this.mode !== this.modes[idx]) emitInteractionMotion(document.getElementById('visualizer-mode-btn'), 'select');
  },

  resizeCanvasToDisplaySize() {
    if (!this.canvas || !this.needsResize) return;
    this.needsResize = false;
    // Cap 2D equalizer DPR at 1.0x when 3D mode is active (saves 56% full-screen 2D canvas bandwidth!)
    const maxDpr = document.body?.classList?.contains("theme-3d-active") ? 1.0 : 1.5;
    const dpr = Math.min(maxDpr, Math.max(1, window.devicePixelRatio || 1));
    const width = Math.max(1, Math.round(window.innerWidth * dpr));
    const height = Math.max(1, Math.round(window.innerHeight * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.frameHistory = [];
    }
  },

  animationFrame: null,
  silentPollTimer: null,
  _cachedCustomPalette: null,
  _cachedCustomPalettePlate: null,
  lastFrameTime: null,
  lastDrawTime: null,
  renderingPolicy: { fps: 60, effects: true, onFrame: null },

  setRenderingPolicy(policy = {}) {
    this.renderingPolicy = { ...this.renderingPolicy, ...policy };
    const fps = Number(this.renderingPolicy.fps);
    this.renderingPolicy.fps = Number.isFinite(fps) ? Math.max(0, Math.min(60, fps)) : 60;
    if (!this.renderingPolicy.fps) {
      this.cancelFrame();
      this.frameHistory = [];
      this.canvasCtx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
    } else if (this.isDrawing) {
      this.scheduleFrame();
    }
  },

  cancelFrame() {
    if (this.animationFrame !== null) cancelAnimationFrame(this.animationFrame);
    this.animationFrame = null;
    if (this.silentPollTimer !== null) clearTimeout(this.silentPollTimer);
    this.silentPollTimer = null;
    this.lastFrameTime = null;
    this.lastDrawTime = null;
  },

  scheduleFrame() {
    if (!this.isDrawing || !this.renderingPolicy.fps || this.animationFrame !== null) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    this.animationFrame = requestAnimationFrame(timestamp => {
      this.animationFrame = null;
      if (typeof document !== 'undefined' && document.hidden) return;
      this.draw(timestamp);
    });
  },

  start() {
    if (this.isDrawing) return;
    this.isDrawing = true;
    this.scheduleFrame();
  },

  stop() {
    this.isDrawing = false;
    this.cancelFrame();
  },

  hasLiveAudio(analyserNodes) {
    for (let k = 0; k < analyserNodes.length; k += 1) {
      const node = analyserNodes[k];
      if (!node) continue;
      const n = Math.min(256, node.frequencyBinCount);
      if (!this.rawFreqBuf || this.rawFreqBuf.length !== n) this.rawFreqBuf = new Uint8Array(n);
      if (!this.rawTimeBuf || this.rawTimeBuf.length !== n) this.rawTimeBuf = new Uint8Array(n);
      node.getByteFrequencyData(this.rawFreqBuf);
      node.getByteTimeDomainData(this.rawTimeBuf);
      for (let i = 0; i < n; i += 1) {
        if (this.rawFreqBuf[i] >= 2 || Math.abs(this.rawTimeBuf[i] - 128) >= 2) return true;
      }
    }
    return false;
  },

  getSignalData(analyserNode, trackIndex = 0, size = 128) {
    const n = analyserNode ? Math.min(256, analyserNode.frequencyBinCount) : size;
    if (!this.smoothFreqPool[trackIndex] || this.smoothFreqPool[trackIndex].length !== n) {
      this.smoothFreqPool[trackIndex] = new Float32Array(n);
    }
    if (!this.smoothTimePool[trackIndex] || this.smoothTimePool[trackIndex].length !== n) {
      this.smoothTimePool[trackIndex] = new Float32Array(n);
      this.smoothTimePool[trackIndex].fill(128);
    }
    const smoothFreq = this.smoothFreqPool[trackIndex];
    const smoothTime = this.smoothTimePool[trackIndex];
    if (!this.rawFreqBuf || this.rawFreqBuf.length !== n) this.rawFreqBuf = new Uint8Array(n);
    if (!this.rawTimeBuf || this.rawTimeBuf.length !== n) this.rawTimeBuf = new Uint8Array(n);

    const rawFreq = this.rawFreqBuf;
    const rawTime = this.rawTimeBuf;
    if (analyserNode) {
      analyserNode.getByteFrequencyData(rawFreq);
      analyserNode.getByteTimeDomainData(rawTime);
    } else {
      rawFreq.fill(0);
      rawTime.fill(128);
    }

    let livePeak = 0;
    let timePeak = 0;
    for (let i = 0; i < n; i += 1) {
      if (rawFreq[i] > livePeak) livePeak = rawFreq[i];
      const dev = Math.abs(rawTime[i] - 128);
      if (dev > timePeak) timePeak = dev;
    }

    const hasSignal = livePeak >= 2 || timePeak >= 2;
    let smoothPeak = 0;
    let smoothTimePeak = 0;

    for (let i = 0; i < n; i += 1) {
      const targetFreq = hasSignal ? rawFreq[i] : 0;
      if (targetFreq >= smoothFreq[i]) {
        smoothFreq[i] = targetFreq;
      } else {
        smoothFreq[i] = smoothFreq[i] * 0.84 + targetFreq * 0.16;
        if (smoothFreq[i] < 0.6) smoothFreq[i] = 0;
      }
      if (smoothFreq[i] > smoothPeak) smoothPeak = smoothFreq[i];

      const targetTime = hasSignal ? rawTime[i] : 128;
      if (hasSignal) {
        smoothTime[i] = smoothTime[i] * 0.25 + targetTime * 0.75;
      } else {
        const diff = (smoothTime[i] - 128) * 0.78;
        smoothTime[i] = Math.abs(diff) < 0.4 ? 128 : 128 + diff;
      }
      const sdev = Math.abs(smoothTime[i] - 128);
      if (sdev > smoothTimePeak) smoothTimePeak = sdev;
    }

    const energy = Math.min(1, Math.max(smoothPeak / 255, smoothTimePeak / 128));
    return {
      freq: smoothFreq,
      time: smoothTime,
      length: n,
      energy,
      isActive: hasSignal || energy > 0.004,
    };
  },

  drawWaveform(canvasCtx, signal, strokeStyle) {
    const canvas = canvasCtx.canvas;
    const { time, length, energy } = signal;
    const active = energy > 0.005;

    canvasCtx.lineWidth = Math.max(1.5, canvas.width / 540);
    canvasCtx.strokeStyle = strokeStyle;
    canvasCtx.globalAlpha = active ? Math.min(0.95, 0.35 + energy * 0.8) : 0.22;
    canvasCtx.beginPath();

    const sliceWidth = (canvas.width * 1.0) / length;
    let x = 0;
    for (let i = 0; i < length; i++) {
      const v = time[i] / 128.0 - 1.0;
      const y = (v * canvas.height) / 2 + canvas.height / 2;
      if (i === 0) canvasCtx.moveTo(x, y);
      else canvasCtx.lineTo(x, y);
      x += sliceWidth;
    }

    canvasCtx.lineTo(canvas.width, canvas.height / 2);
    canvasCtx.stroke();
    canvasCtx.globalAlpha = 1;
  },

  drawSpectrum(canvasCtx, signal, fillStyle) {
    const canvas = canvasCtx.canvas;
    const { freq, length, energy } = signal;
    const bars = Math.min(64, Math.max(24, Math.floor(length * 0.65)));
    const barWidth = canvas.width / bars;

    canvasCtx.fillStyle = fillStyle;
    for (let i = 0; i < bars; i++) {
      const val = freq[Math.floor((i / bars) * length)] / 255;
      const barHeight = val > 0.005 ? Math.max(3, val * canvas.height * 0.72) : 2;
      canvasCtx.globalAlpha = val > 0.005 ? Math.min(0.9, 0.45 + val * 0.5) : 0.2;
      canvasCtx.fillRect(i * barWidth + 1, canvas.height - barHeight, Math.max(2, barWidth - 3), barHeight);
    }
    canvasCtx.globalAlpha = energy > 0 ? 1 : 1;
  },

  drawLissajous(canvasCtx, signal, strokeStyle) {
    const canvas = canvasCtx.canvas;
    const { time, length, energy } = signal;
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const radius = Math.min(canvas.width, canvas.height) * 0.34;

    canvasCtx.strokeStyle = strokeStyle;
    canvasCtx.lineWidth = Math.max(1.5, canvas.width / 500);

    if (energy <= 0.005) {
      canvasCtx.globalAlpha = 0.22;
      canvasCtx.beginPath();
      canvasCtx.arc(centerX, centerY, Math.max(6, radius * 0.04), 0, Math.PI * 2);
      canvasCtx.stroke();
      canvasCtx.globalAlpha = 1;
      return;
    }

    canvasCtx.globalAlpha = Math.min(0.92, 0.35 + energy * 0.75);
    canvasCtx.beginPath();
    for (let i = 0; i < length; i++) {
      const sig1 = (time[i] / 128.0 - 1.0) * 1.6;
      const sig2 = (time[(i + Math.floor(length / 4)) % length] / 128.0 - 1.0) * 1.6;
      const x = centerX + sig1 * radius;
      const y = centerY + sig2 * radius;
      if (i === 0) canvasCtx.moveTo(x, y);
      else canvasCtx.lineTo(x, y);
    }
    canvasCtx.closePath();
    canvasCtx.stroke();
    canvasCtx.globalAlpha = 1;
  },

  drawRadial(canvasCtx, signal, strokeStyle, accentStyle) {
    const canvas = canvasCtx.canvas;
    const { freq, length, energy } = signal;
    let sum = 0;
    for (let i = 0; i < length; i++) sum += freq[i];
    const avg = sum / length;

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const maxR = Math.min(canvas.width, canvas.height) * 0.39;
    const pulseRadius = (avg / 255) * maxR + maxR * 0.22;

    canvasCtx.lineWidth = Math.max(2, canvas.width / 460);
    canvasCtx.strokeStyle = strokeStyle;
    canvasCtx.globalAlpha = energy > 0.005 ? Math.min(0.92, 0.35 + energy * 0.7) : 0.22;
    canvasCtx.beginPath();
    canvasCtx.arc(cx, cy, pulseRadius, 0, 2 * Math.PI);
    canvasCtx.stroke();
    if (energy > 0.01) {
      canvasCtx.strokeStyle = accentStyle || strokeStyle;
      canvasCtx.globalAlpha = Math.min(0.6, energy * 0.7);
      canvasCtx.beginPath();
      canvasCtx.arc(cx, cy, pulseRadius * 0.65, 0, 2 * Math.PI);
      canvasCtx.stroke();
    }
    canvasCtx.globalAlpha = 1;
  },

  drawSpiral(canvasCtx, signal, strokeStyle) {
    const { time, length, energy } = signal;
    const { width, height } = canvasCtx.canvas;
    const cx = width / 2;
    const cy = height / 2;
    const maxRadius = Math.min(width, height) * 0.42;
    const spin = this.audioPhase * 0.6;
    canvasCtx.strokeStyle = strokeStyle;
    canvasCtx.lineWidth = Math.max(1.5, width / 540);
    canvasCtx.globalAlpha = energy > 0.005 ? Math.min(0.9, 0.32 + energy * 0.7) : 0.18;
    canvasCtx.beginPath();
    for (let i = 0; i < length; i += 1) {
      const angle = (i / length) * Math.PI * 10 + spin;
      const dev = (time[i] / 128.0 - 1.0) * 0.55;
      const radius = (i / length) * maxRadius * Math.max(0.08, 0.42 + dev);
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      if (i === 0) canvasCtx.moveTo(x, y); else canvasCtx.lineTo(x, y);
    }
    canvasCtx.stroke();
    canvasCtx.globalAlpha = 1;
  },

  drawOrbit(canvasCtx, signal, strokeStyle, accentStyle) {
    const { freq, length, energy } = signal;
    const { width, height } = canvasCtx.canvas;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.21;
    const rot = this.audioPhase * 0.35;
    canvasCtx.lineWidth = Math.max(1.8, width / 480);
    const spokes = 48;
    for (let i = 0; i < spokes; i += 1) {
      const angle = (i / spokes) * Math.PI * 2 + rot;
      const val = freq[Math.floor((i / spokes) * length)] / 255;
      const len = val > 0.005 ? Math.max(5, val * radius * 1.25) : 3;
      canvasCtx.strokeStyle = val > 0.55 && accentStyle ? accentStyle : strokeStyle;
      canvasCtx.globalAlpha = val > 0.005 ? Math.min(0.92, 0.4 + val * 0.6) : 0.2;
      canvasCtx.beginPath();
      canvasCtx.moveTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
      canvasCtx.lineTo(cx + Math.cos(angle) * (radius + len), cy + Math.sin(angle) * (radius + len));
      canvasCtx.stroke();
    }
    canvasCtx.strokeStyle = strokeStyle;
    canvasCtx.globalAlpha = energy > 0.005 ? 0.6 : 0.22;
    canvasCtx.beginPath();
    canvasCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    canvasCtx.stroke();
    canvasCtx.globalAlpha = 1;
  },

  drawGrid(canvasCtx, signal, strokeStyle, accentStyle) {
    const { freq, length } = signal;
    const { width, height } = canvasCtx.canvas;
    const columns = 40;
    const cellWidth = width / columns;
    const cellH = Math.max(10, Math.floor(height / 36));
    for (let i = 0; i < columns; i += 1) {
      const val = freq[Math.floor((i / columns) * length)] / 255;
      if (val <= 0.01) {
        canvasCtx.fillStyle = strokeStyle;
        canvasCtx.globalAlpha = 0.16;
        canvasCtx.fillRect(i * cellWidth + 2, height - 4, Math.max(2, cellWidth - 4), 2);
        continue;
      }
      const rows = Math.max(1, Math.round(val * 16));
      for (let row = 0; row < rows; row += 1) {
        canvasCtx.fillStyle = row >= 11 && accentStyle ? accentStyle : strokeStyle;
        canvasCtx.globalAlpha = Math.min(0.9, 0.42 + val * 0.5);
        canvasCtx.fillRect(i * cellWidth + 2, height - (row + 1) * (cellH + 3), Math.max(2, cellWidth - 4), cellH);
      }
    }
    canvasCtx.globalAlpha = 1;
  },

  drawMirror(canvasCtx, signal, strokeStyle) {
    const { freq, length } = signal;
    const { width, height } = canvasCtx.canvas;
    const half = width / 2;
    const bars = 48;
    const stepW = half / bars;
    canvasCtx.fillStyle = strokeStyle;
    for (let i = 0; i < bars; i += 1) {
      const val = freq[Math.floor((i / bars) * length)] / 255;
      const bar = val > 0.005 ? Math.max(3, val * height * 0.42) : 1;
      canvasCtx.globalAlpha = val > 0.005 ? Math.min(0.9, 0.42 + val * 0.5) : 0.2;
      const x = i * stepW;
      canvasCtx.fillRect(half - x - stepW + 1, height / 2 - bar, Math.max(2, stepW - 2), bar * 2);
      canvasCtx.fillRect(half + x + 1, height / 2 - bar, Math.max(2, stepW - 2), bar * 2);
    }
    canvasCtx.globalAlpha = 1;
  },

  drawStars(canvasCtx, signal, strokeStyle, accentStyle) {
    const { freq, length } = signal;
    const { width, height } = canvasCtx.canvas;
    const drift = this.audioPhase * 0.8;
    for (let i = 0; i < length; i += 2) {
      const brightness = freq[i] / 255;
      const x = ((i * 73 + Math.sin(drift + i) * 10 * brightness) % width + width) % width;
      const y = ((i * 131 + Math.cos(drift * 0.7 + i) * 8 * brightness) % height + height) % height;
      const r = 1.6 + brightness * 5.8;
      canvasCtx.fillStyle = brightness > 0.55 && accentStyle ? accentStyle : strokeStyle;
      canvasCtx.globalAlpha = brightness > 0.01 ? Math.min(0.95, 0.24 + brightness * 0.72) : 0.16;
      canvasCtx.beginPath();
      canvasCtx.arc(x, y, r, 0, Math.PI * 2);
      canvasCtx.fill();
    }
    canvasCtx.globalAlpha = 1;
  },

  drawRingBars(canvasCtx, signal, strokeStyle, accentStyle) {
    const { freq, length } = signal;
    const { width, height } = canvasCtx.canvas;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.18;
    const bars = 48;
    canvasCtx.lineWidth = Math.max(2.5, width / 380);
    for (let i = 0; i < bars; i += 1) {
      const angle = (i / bars) * Math.PI * 2;
      const val = freq[Math.floor((i / bars) * length)] / 255;
      const outer = radius + (val > 0.005 ? Math.max(6, val * radius * 1.25) : 3);
      canvasCtx.strokeStyle = val > 0.55 && accentStyle ? accentStyle : strokeStyle;
      canvasCtx.globalAlpha = val > 0.005 ? Math.min(0.92, 0.42 + val * 0.55) : 0.22;
      canvasCtx.beginPath();
      canvasCtx.moveTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
      canvasCtx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      canvasCtx.stroke();
    }
    canvasCtx.globalAlpha = 1;
  },

  drawPulse(canvasCtx, signal, strokeStyle, accentStyle) {
    const { freq, length, energy } = signal;
    let total = 0;
    for (let i = 0; i < length; i += 1) total += freq[i];
    const average = total / length;
    const { width, height } = canvasCtx.canvas;
    const cx = width / 2;
    const cy = height / 2;
    const maxR = Math.min(width, height) * 0.46;
    canvasCtx.lineWidth = Math.max(2, width / 440);
    const rings = energy > 0.005 ? 5 : 2;
    for (let ring = 1; ring <= rings; ring += 1) {
      canvasCtx.strokeStyle = ring % 2 === 0 && accentStyle ? accentStyle : strokeStyle;
      canvasCtx.globalAlpha = energy > 0.005
        ? (1 - ring / 6) * Math.min(0.9, 0.35 + energy * 0.65)
        : 0.16;
      canvasCtx.beginPath();
      canvasCtx.arc(cx, cy, maxR * (ring / 6) * (0.68 + (average / 255) * 0.45), 0, Math.PI * 2);
      canvasCtx.stroke();
    }
    canvasCtx.globalAlpha = 1;
  },

  drawRipple(canvasCtx, signal, strokeStyle) {
    const { freq, length, energy } = signal;
    const { width, height } = canvasCtx.canvas;
    const cx = width / 2;
    const cy = height / 2;
    let total = 0;
    for (let i = 0; i < length; i += 1) total += freq[i];
    const average = total / length;
    const maxRadius = Math.min(width, height) * 0.5;
    canvasCtx.strokeStyle = strokeStyle;
    canvasCtx.lineWidth = Math.max(1.5, Math.min(3, width / 320));

    if (energy <= 0.005) {
      canvasCtx.globalAlpha = 0.2;
      canvasCtx.beginPath();
      canvasCtx.arc(cx, cy, maxRadius * 0.16, 0, Math.PI * 2);
      canvasCtx.stroke();
      canvasCtx.globalAlpha = 1;
      return;
    }

    const phaseBase = this.audioPhase * 0.35;
    for (let ring = 0; ring < 7; ring += 1) {
      const phase = (phaseBase + ring / 7) % 1;
      const radius = phase * maxRadius;
      const alpha = (1 - phase) * Math.min(0.92, 0.2 + (average / 255) * 0.78);
      canvasCtx.globalAlpha = alpha;
      canvasCtx.beginPath();
      canvasCtx.arc(cx, cy, radius, 0, Math.PI * 2);
      canvasCtx.stroke();
    }
    canvasCtx.globalAlpha = 1;
  },

  drawShore(canvasCtx, signal, strokeStyle) {
    const { width, height } = canvasCtx.canvas;
    const { energy: sigEnergy } = signal;
    const phase = this.audioPhase;
    const shoreY = height * 0.76;
    const waveEnergy = Math.min(1, this.bandEnergy.low * 1.35 + sigEnergy * 0.4);
    const foamEnergy = Math.min(1, this.bandEnergy.high * 1.4 + this.bandEnergy.mid * 0.6);
    const palette = this.getThemePalette();
    const themeMain = palette.colors[0] || strokeStyle;
    const themeHighlight = palette.colors[1] || "#20b2aa";
    const themeAccent = palette.colors[2] || "#ff7f50";

    canvasCtx.globalCompositeOperation = "source-over";
    const sand = canvasCtx.createLinearGradient(0, shoreY, 0, height);
    sand.addColorStop(0, colorWithAlpha(themeAccent, waveEnergy > 0.01 ? 0.34 : 0.18));
    sand.addColorStop(1, colorWithAlpha(themeMain, waveEnergy > 0.01 ? 0.42 : 0.22));
    canvasCtx.fillStyle = sand;
    canvasCtx.fillRect(0, shoreY, width, height - shoreY);

    for (let layer = 0; layer < 4; layer += 1) {
      const baseline = shoreY - layer * height * 0.11;
      canvasCtx.beginPath();
      if (waveEnergy <= 0.008) {
        canvasCtx.moveTo(0, baseline);
        canvasCtx.lineTo(width, baseline);
      } else {
        for (let x = 0; x <= width; x += 6) {
          const wave = Math.sin(x / (42 + layer * 16) - phase * (1.8 + waveEnergy) + layer) * height * 0.032 * waveEnergy;
          const swell = Math.sin(x / 150 + phase * 0.9) * height * 0.02 * waveEnergy;
          const y = baseline + wave + swell;
          if (x === 0) canvasCtx.moveTo(x, y); else canvasCtx.lineTo(x, y);
        }
      }
      canvasCtx.lineTo(width, height * (0.85 + layer * 0.02));
      canvasCtx.lineTo(0, height * (0.85 + layer * 0.02));
      canvasCtx.closePath();
      const baseAlpha = waveEnergy > 0.008 ? 1 : 0.45;
      canvasCtx.fillStyle = layer === 0
        ? colorWithAlpha(themeMain, 0.38 * baseAlpha)
        : colorWithAlpha(layer % 2 ? themeHighlight : themeAccent, (0.14 + (1 - layer / 3) * 0.14) * baseAlpha);
      canvasCtx.fill();
    }

    canvasCtx.strokeStyle = colorWithAlpha(themeHighlight, waveEnergy > 0.008 ? 0.8 : 0.25);
    canvasCtx.lineWidth = Math.max(1.5, width / 280);
    for (let foam = 0; foam < 3; foam += 1) {
      const baseline = shoreY + foam * height * 0.032;
      canvasCtx.globalAlpha = (waveEnergy > 0.008 ? 0.68 : 0.25) - foam * 0.08;
      canvasCtx.beginPath();
      if (foamEnergy <= 0.008) {
        canvasCtx.moveTo(0, baseline);
        canvasCtx.lineTo(width, baseline);
      } else {
        for (let x = 0; x <= width; x += 6) {
          const y = baseline + Math.sin(x / 28 - phase * (2.4 + this.bandEnergy.mid)) * height * 0.016 * foamEnergy;
          if (x === 0) canvasCtx.moveTo(x, y); else canvasCtx.lineTo(x, y);
        }
      }
      canvasCtx.stroke();
    }
    canvasCtx.globalAlpha = 1;
  },

  drawPrism(canvasCtx, signal, strokeStyle) {
    const { freq, length, energy } = signal;
    const { width, height } = canvasCtx.canvas;
    const cx = width / 2;
    const cy = height / 2;
    let total = 0;
    for (let i = 0; i < length; i += 1) total += freq[i];
    const average = total / length;
    const phase = this.audioPhase;
    const palette = this.getThemePalette();
    const colors = [
      palette.colors[0],
      palette.colors[1],
      palette.colors[2],
      colorWithAlpha(palette.colors[0], 0.72),
      colorWithAlpha(palette.colors[1], 0.72),
    ];
    canvasCtx.lineWidth = Math.max(1.8, width / 280);
    const active = energy > 0.005;
    const ribbonCount = active ? colors.length : 3;
    for (let ribbon = 0; ribbon < ribbonCount; ribbon += 1) {
      const angle = phase * (0.45 + ribbon * 0.06) + (ribbon * Math.PI * 2) / ribbonCount;
      const radius = Math.min(width, height) * (0.16 + this.bandEnergy.low * 0.24);
      canvasCtx.strokeStyle = colors[ribbon] || strokeStyle;
      canvasCtx.globalAlpha = active ? Math.min(0.88, 0.36 + average / 320) : 0.18;
      canvasCtx.beginPath();
      for (let point = 0; point <= 80; point += 1) {
        const t = (point / 80) * Math.PI * 2;
        const deform = active ? Math.sin(t * 3 + phase * 2.2 + ribbon) * height * 0.09 * (average / 255 + 0.15) : 0;
        const orbit = radius + deform;
        const x = cx + Math.cos(t + angle) * orbit;
        const y = cy + Math.sin(t + angle) * orbit * 0.58;
        if (point === 0) canvasCtx.moveTo(x, y); else canvasCtx.lineTo(x, y);
      }
      canvasCtx.stroke();
    }
    canvasCtx.globalAlpha = 1;
  },

  drawAurora(canvasCtx, signal, color) {
    const { freq, length, energy: sigEnergy } = signal;
    const { width, height } = canvasCtx.canvas;
    const energy = this.bandEnergy.low + this.bandEnergy.mid + this.bandEnergy.high;
    canvasCtx.beginPath();
    canvasCtx.moveTo(0, height);
    const step = Math.max(1, Math.floor(length / 72));
    const active = sigEnergy > 0.005;
    for (let i = 0; i < length; i += step) {
      const x = (i / (length - step || 1)) * width;
      const wave = active ? Math.sin(i * 0.14 + this.audioPhase * 1.4) * height * 0.055 * sigEnergy : 0;
      const baseLine = active ? height * 0.78 : height * 0.88;
      const y = baseLine - (freq[i] / 255) * height * (0.44 + energy * 0.1) + wave;
      canvasCtx.lineTo(x, y);
    }
    canvasCtx.lineTo(width, height);
    canvasCtx.closePath();
    const gradient = canvasCtx.createLinearGradient(0, active ? height * 0.2 : height * 0.82, 0, height);
    gradient.addColorStop(0, colorWithAlpha(color, active ? 0.58 : 0.22));
    gradient.addColorStop(1, colorWithAlpha(color, 0.0));
    canvasCtx.fillStyle = gradient;
    canvasCtx.fill();
  },

  drawReactor(canvasCtx, signal, color, accentStyle) {
    const { freq, length, energy } = signal;
    const { width, height } = canvasCtx.canvas;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * (0.16 + this.bandEnergy.low * 0.24);
    const active = energy > 0.005;
    canvasCtx.beginPath();
    for (let i = 0; i < 48; i += 1) {
      const value = freq[Math.floor((i / 48) * length)] / 255;
      const angle = (i / 48) * Math.PI * 2;
      const r = radius + value * 0.28 * Math.min(width, height);
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (i === 0) canvasCtx.moveTo(x, y); else canvasCtx.lineTo(x, y);
    }
    canvasCtx.closePath();
    canvasCtx.strokeStyle = this.bandEnergy.high > 0.45 && accentStyle ? accentStyle : color;
    canvasCtx.globalAlpha = active ? Math.min(0.92, 0.4 + energy * 0.6) : 0.22;
    canvasCtx.lineWidth = 1.8 + this.bandEnergy.high * 3;
    canvasCtx.stroke();
    canvasCtx.fillStyle = colorWithAlpha(color, active ? 0.16 : 0.05);
    canvasCtx.fill();
    canvasCtx.globalAlpha = 1;
  },

  getThemePalette() {
    const plate = document.body?.dataset?.plate || AppState.getCurrentTheme?.() || "default";
    if (THEME_VISUALIZER_PALETTES[plate]) return THEME_VISUALIZER_PALETTES[plate];
    const cacheKey = `${plate}:${document.body?.dataset?.randomFx || ""}`;
    if (this._cachedCustomPalette && this._cachedCustomPalettePlate === cacheKey) {
      return this._cachedCustomPalette;
    }
    const rootStyle = getComputedStyle(document.documentElement);
    const getVar = (k, fb) => rootStyle.getPropertyValue(k).trim() || fb;
    const onBg = getVar("--ReadableOnBackground", "#000000");
    const isDark = onBg.toLowerCase() === "#ffffff";
    this._cachedCustomPalettePlate = cacheKey;
    this._cachedCustomPalette = {
      colors: [
        getVar("--Main", "#00b430"),
        getVar("--Alt1", "#4682b4"),
        getVar("--Alt2", "#dc143c"),
      ],
      isDark,
    };
    return this._cachedCustomPalette;
  },

  getVisualizerEffects() {
    const effects = { delay: 0, delayFeedback: 0.25, distortion: 0, reverb: 0, reverbFeedback: 0.25 };
    const collect = (soundInfo) => {
      const settings = soundInfo?.settings;
      if (!settings || settings.fxBypass === true) return;
      const dMix = Math.max(0, Math.min(1, Number(settings.delayMix) || 0));
      const dFb = Math.max(0, Math.min(0.85, Number(settings.delayFeedback) || 0.25));
      const dist = Math.max(0, Math.min(1, Number(settings.distortion) || 0));
      const rMix = Math.max(0, Math.min(1, Number(settings.reverbMix) || 0));
      const rFb = Math.max(0, Math.min(1, Number(settings.reverbFeedback) || 0.25));
      if (dMix > effects.delay) {
        effects.delay = dMix;
        effects.delayFeedback = dFb;
      }
      effects.distortion = Math.max(effects.distortion, dist);
      if (rMix > effects.reverb) {
        effects.reverb = rMix;
        effects.reverbFeedback = rFb;
      }
    };
    AppState.getTracks().forEach((track) => {
      collect(track.mainBeatSound);
      collect(track.subdivisionSound);
      (track.barSettings || []).forEach((bar) => {
        if (!bar?.beatSounds || typeof bar.beatSounds !== "object") return;
        Object.values(bar.beatSounds).forEach((override) => {
          collect(override?.mainBeatSound);
          collect(override?.subdivisionSound);
        });
      });
    });
    return effects;
  },

  framePool: [],
  framePoolIndex: 0,
  ensureEffectCanvases(width, height) {
    const createCanvas = (canvas, canvasWidth = width, canvasHeight = height) => {
      if (!canvas) canvas = document.createElement("canvas");
      if (canvas.width !== canvasWidth) canvas.width = canvasWidth;
      if (canvas.height !== canvasHeight) canvas.height = canvasHeight;
      return canvas;
    };
    this.frameCanvas = createCanvas(this.frameCanvas);
    this.effectCanvas = createCanvas(this.effectCanvas);
    this.pixelCanvas = createCanvas(this.pixelCanvas, Math.max(1, Math.floor(width / 4)), Math.max(1, Math.floor(height / 4)));
    for (let i = 0; i < 6; i += 1) {
      this.framePool[i] = createCanvas(this.framePool[i], width, height);
    }
  },

  applyVisualizerEffects(effects) {
    const { width, height } = this.canvas;
    const effectCtx = this.effectCanvas.getContext("2d");
    const pixelCtx = this.pixelCanvas.getContext("2d");
    effectCtx.clearRect(0, 0, width, height);
    effectCtx.drawImage(this.canvas, 0, 0);

    this.canvasCtx.globalCompositeOperation = "source-over";
    this.canvasCtx.clearRect(0, 0, width, height);
    if (effects.reverb > 0) {
      this.canvasCtx.save();
      const reverbScale = 0.7 + (effects.reverbFeedback || 0.25) * 0.6;
      this.canvasCtx.globalAlpha = Math.min(0.85, (0.22 + effects.reverb * 0.48) * reverbScale);
      const spread = Math.max(2, Math.round(effects.reverb * 18 * reverbScale));
      if ('filter' in this.canvasCtx) {
        this.canvasCtx.filter = `blur(${spread}px)`;
        this.canvasCtx.drawImage(this.effectCanvas, 0, 0);
      } else {
        this.canvasCtx.globalAlpha /= 4;
        for (let step = 0; step < 8; step += 1) {
          const angle = step * Math.PI / 4;
          this.canvasCtx.drawImage(this.effectCanvas,
            Math.round(Math.cos(angle) * spread), Math.round(Math.sin(angle) * spread));
        }
      }
      this.canvasCtx.restore();
    }

    if (effects.distortion > 0) {
      const pixelSize = Math.max(2, Math.round(2 + effects.distortion * 8));
      this.pixelCanvas.width = Math.max(1, Math.floor(width / pixelSize));
      this.pixelCanvas.height = Math.max(1, Math.floor(height / pixelSize));
      pixelCtx.imageSmoothingEnabled = false;
      pixelCtx.clearRect(0, 0, this.pixelCanvas.width, this.pixelCanvas.height);
      pixelCtx.drawImage(this.effectCanvas, 0, 0, this.pixelCanvas.width, this.pixelCanvas.height);
      this.canvasCtx.save();
      this.canvasCtx.globalAlpha = 0.48 + effects.distortion * 0.44;
      this.canvasCtx.imageSmoothingEnabled = false;
      const chaos = Math.max(2, effects.distortion * 6);
      this.canvasCtx.drawImage(this.pixelCanvas, -chaos, 0, width, height);
      this.canvasCtx.drawImage(this.pixelCanvas, chaos, effects.distortion * 3, width, height);
      this.canvasCtx.restore();
    } else {
      this.canvasCtx.drawImage(this.effectCanvas, 0, 0);
    }

    if (effects.delay > 0 && this.framePool.length > 0) {
      const slot = this.framePool[this.framePoolIndex % this.framePool.length];
      this.framePoolIndex = (this.framePoolIndex + 1) % this.framePool.length;
      const slotCtx = slot.getContext("2d");
      slotCtx.clearRect(0, 0, width, height);
      slotCtx.drawImage(this.canvas, 0, 0);
      this.frameHistory.push(slot);
      if (this.frameHistory.length > 6) this.frameHistory.shift();
    } else {
      this.frameHistory = [];
    }
    this.canvasCtx.globalCompositeOperation = "source-over";
  },

  draw(timestamp) {
    if (!this.isDrawing || !this.renderingPolicy.fps) return;
    // Keep the existing explicit paint API; only RAF-driven calls are budgeted.
    if (timestamp === undefined) {
      this.settledSilent = false;
      this.renderFrame();
      this.scheduleFrame();
      return;
    }
    const interval = this.lastFrameTime === null ? 0 : timestamp - this.lastFrameTime;
    this.lastFrameTime = timestamp;

    const playing = Boolean(AppState.isPlaying?.());
    if (!playing && this.settledSilent) {
      if (this.hasLiveAudio(AppState.getAnalyserNodes())) {
        this.settledSilent = false;
      } else {
        this.renderingPolicy.onFrame?.({ timestamp, interval, cost: 0 });
        // Sleep the 60Hz rAF completely while silent; wake immediately on playbackstarted or 600ms poll!
        if (this.silentPollTimer === null) {
          this.silentPollTimer = setTimeout(() => {
            this.silentPollTimer = null;
            if (this.isDrawing && !document.hidden) this.scheduleFrame();
          }, 600);
        }
        return;
      }
    }

    const is3D = Boolean(document.body?.classList?.contains("theme-3d-active"));
    const baseFps = is3D ? Math.min(this.renderingPolicy.fps, 30) : this.renderingPolicy.fps;
    const effectiveFps = playing ? baseFps : Math.min(baseFps, 24);
    const budget = 1000 / Math.max(1, effectiveFps);
    let cost = 0;
    if (this.lastDrawTime === null || timestamp - this.lastDrawTime >= budget - .1) {
      // Keep fractional remainder so 60Hz clocks can accurately deliver a 20fps cap.
      this.lastDrawTime = this.lastDrawTime === null ? timestamp
        : this.lastDrawTime + Math.floor((timestamp - this.lastDrawTime + .1) / budget) * budget;
      const started = performance.now();
      this.renderFrame();
      cost = performance.now() - started;
    }
    // Observe delivered browser frames, not capped canvas updates, so recovery is possible.
    this.renderingPolicy.onFrame?.({ timestamp, interval, cost });
    this.scheduleFrame();
  },

  optPtrNx: 0.5,
  optPtrNy: 0.5,
  optPtrActive: 0,
  _opticPatterns: null,

  getOpticPatterns(ctx) {
    if (this._opticPatterns) return this._opticPatterns;
    const makePattern = (w, h, paint) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const pctx = c.getContext("2d");
      if (pctx) paint(pctx, w, h);
      return ctx.createPattern(c, "repeat");
    };
    this._opticPatterns = {
      // 45-degree Ben-Day halftone dot screen (Comic Book)
      benDay: makePattern(12, 12, (p) => {
        p.fillStyle = "rgba(255, 212, 40, 0.85)";
        p.beginPath();
        p.arc(3, 3, 2.2, 0, Math.PI * 2);
        p.arc(9, 9, 2.2, 0, Math.PI * 2);
        p.fill();
      }),
      // Dry-brush fude kasure horizontal bristle tooth (Manga)
      kasure: makePattern(16, 8, (p) => {
        p.fillStyle = "rgba(212, 19, 53, 0.92)";
        p.fillRect(0, 0, 16, 3);
        p.fillRect(0, 5, 11, 2);
      }),
      // Crisp horizontal CRT scanline mask (Synthwave)
      scanline: makePattern(4, 6, (p) => {
        p.fillStyle = "rgba(0, 255, 255, 0.92)";
        p.fillRect(0, 0, 4, 2);
        p.fillStyle = "rgba(255, 0, 255, 0.55)";
        p.fillRect(0, 3, 4, 1);
      }),
    };
    return this._opticPatterns;
  },

  /**
   * 15 theme-specific, 100% signal-honest cursor <-> equalizer optics.
   * Uses `source-atop` so cursor lighting/specular/material passes ONLY touch
   * pixels that real Web Audio already rendered — never fabricating amplitude
   * or animating during silence.
   */
  applyThemeCursorOptics(ctx, palette, maxEnergy) {
    const fxSetting = document.body?.dataset?.interactionFx || "full";
    if (fxSetting === "off") return;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    visualBus.stepPointerDecay();
    const p = visualBus.pointer;
    this.optPtrNx += (p.nx - this.optPtrNx) * 0.22;
    this.optPtrNy += (p.ny - this.optPtrNy) * 0.22;
    this.optPtrActive += (p.active - this.optPtrActive) * 0.22;
    if (this.optPtrActive < 0.02) return;

    const { width, height } = ctx.canvas;
    const px = this.optPtrNx * width;
    const py = this.optPtrNy * height;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const strength = (fxSetting === "subtle" ? 0.55 : 1.0) * this.optPtrActive;
    const energyGain = Math.min(1, 0.35 + maxEnergy * 0.95);
    const alpha = strength * energyGain;
    const plate = document.body?.dataset?.plate || AppState.getCurrentTheme?.() || "default";
    const radius = Math.min(width, height) * 0.26;
    const col0 = palette.colors[0] || "#00b430";
    const col1 = palette.colors[1] || col0;
    const col2 = palette.colors[2] || col1;

    // --- Pass A: Pixel-locked `source-atop` optical mask (cannot create fake signal!) ---
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";

    if (plate === "default") {
      // Komorebi dappled canopy sunlight beam warming the existing trace
      const g = ctx.createRadialGradient(px, py, 0, px, py, radius * 1.15);
      g.addColorStop(0, `rgba(255, 224, 120, ${(0.82 * alpha).toFixed(3)})`);
      g.addColorStop(0.55, colorWithAlpha(col2, 0.45 * alpha));
      g.addColorStop(1, "rgba(255, 224, 120, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(px - radius * 1.2, py - radius * 1.2, radius * 2.4, radius * 2.4);
    } else if (plate === "dark") {
      // Starlight-to-gold specular pass strictly across existing active RTA bars
      const bandW = Math.max(84, width * 0.14);
      const g = ctx.createLinearGradient(px - bandW, 0, px + bandW, 0);
      g.addColorStop(0, "rgba(253, 224, 71, 0)");
      g.addColorStop(0.5, `rgba(253, 224, 71, ${(0.88 * alpha).toFixed(3)})`);
      g.addColorStop(1, "rgba(253, 224, 71, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(px - bandW, 0, bandW * 2, height);
    } else if (plate === "hiVis") {
      // Zero-blur crisp tactical inspection column highlighting already-lit cells
      const colW = Math.max(26, width / 20);
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.85 * alpha).toFixed(3)})`;
      ctx.fillRect(px - colW * 0.5, 0, colW, height);
    } else if (plate === "synthwave") {
      // CRT phosphor cyan/magenta scanline glint strictly along real rings/bars
      const pats = this.getOpticPatterns(ctx);
      ctx.save();
      ctx.globalAlpha = 0.78 * alpha;
      ctx.beginPath();
      ctx.arc(px, py, radius * 1.05, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = pats.scanline || col1;
      ctx.fillRect(px - radius * 1.1, py - radius * 1.1, radius * 2.2, radius * 2.2);
      ctx.restore();
    } else if (plate === "gundam") {
      // UC panoramic angular azimuth cone recoloring real spokes toward cursor bearing
      const bearing = Math.atan2(py - cy, px - cx);
      const cone = 0.34;
      ctx.fillStyle = colorWithAlpha(col1, 0.88 * alpha);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, Math.hypot(width, height), bearing - cone, bearing + cone);
      ctx.closePath();
      ctx.fill();
    } else if (plate === "helloKitty") {
      // Pearlescent blush-white ribbon sheen sweeping across real ring bars
      const g = ctx.createRadialGradient(px, py, 0, px, py, radius);
      g.addColorStop(0, `rgba(255, 250, 255, ${(0.9 * alpha).toFixed(3)})`);
      g.addColorStop(0.55, colorWithAlpha(col1, 0.55 * alpha));
      g.addColorStop(1, "rgba(255, 250, 255, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    } else if (plate === "beach") {
      // Sun-caustic shimmer band illuminating only waves raised by real audio
      const bandW = Math.max(95, width * 0.16);
      const g = ctx.createLinearGradient(px - bandW, 0, px + bandW, 0);
      g.addColorStop(0, "rgba(255, 245, 190, 0)");
      g.addColorStop(0.5, `rgba(255, 245, 190, ${(0.82 * alpha).toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 245, 190, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(px - bandW, 0, bandW * 2, height);
    } else if (plate === "iceCream") {
      // Glossy 3-flavor candy-shop glaze shifting tint across the active spiral
      const flavor = this.optPtrNx < 0.33 ? col0 : this.optPtrNx < 0.66 ? col1 : col2;
      const g = ctx.createRadialGradient(px, py, 0, px, py, radius * 1.1);
      g.addColorStop(0, `rgba(255, 255, 255, ${(0.72 * alpha).toFixed(3)})`);
      g.addColorStop(0.45, colorWithAlpha(flavor, 0.72 * alpha));
      g.addColorStop(1, colorWithAlpha(flavor, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - radius * 1.15, py - radius * 1.15, radius * 2.3, radius * 2.3);
    } else if (plate === "tuxedo") {
      // Diagonal tailored champagne-gold silk specular band across mirrored spectrum
      const g = ctx.createLinearGradient(px - radius, py - radius * 0.5, px + radius, py + radius * 0.5);
      g.addColorStop(0, "rgba(218, 185, 108, 0)");
      g.addColorStop(0.5, `rgba(218, 185, 108, ${(0.9 * alpha).toFixed(3)})`);
      g.addColorStop(1, "rgba(218, 185, 108, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    } else if (plate === "pastel") {
      // Translucent watercolor glaze wash blending over active prism ribbons
      const g = ctx.createRadialGradient(px, py, 0, px, py, radius * 1.25);
      g.addColorStop(0, colorWithAlpha(col1, 0.75 * alpha));
      g.addColorStop(0.6, colorWithAlpha(col2, 0.48 * alpha));
      g.addColorStop(1, colorWithAlpha(col2, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - radius * 1.3, py - radius * 1.3, radius * 2.6, radius * 2.6);
    } else if (plate === "colorblind") {
      // Okabe-Ito high-contrast spotlight band inside the inspection contour
      ctx.fillStyle = colorWithAlpha(col1, 0.85 * alpha);
      ctx.beginPath();
      ctx.arc(px, py, radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
    } else if (plate === "comicBook") {
      // World-locked 45-degree Ben-Day halftone dot ink screen strictly over active rings
      const pats = this.getOpticPatterns(ctx);
      ctx.save();
      ctx.globalAlpha = 0.88 * alpha;
      ctx.beginPath();
      ctx.arc(px, py, radius * 1.05, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = pats.benDay || col1;
      ctx.fillRect(px - radius * 1.1, py - radius * 1.1, radius * 2.2, radius * 2.2);
      ctx.restore();
    } else if (plate === "manga") {
      // Vermilion hanko seal & dry-brush kasure bristle texture along active curves
      const pats = this.getOpticPatterns(ctx);
      ctx.save();
      ctx.globalAlpha = 0.92 * alpha;
      ctx.beginPath();
      ctx.arc(px, py, radius * 0.95, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = pats.kasure || col1;
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
      ctx.restore();
    } else if (plate === "arizonaTea") {
      // Brushed-aluminum cylindrical vertical reflection band gleaming over real ripples
      const sheenW = Math.max(70, width * 0.12);
      const g = ctx.createLinearGradient(px - sheenW, 0, px + sheenW, 0);
      g.addColorStop(0, "rgba(235, 198, 92, 0)");
      g.addColorStop(0.5, `rgba(235, 198, 92, ${(0.88 * alpha).toFixed(3)})`);
      g.addColorStop(1, "rgba(235, 198, 92, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(px - sheenW, 0, sheenW * 2, height);
    } else if (plate === "nierAutomata") {
      // YoRHa tactical horizontal telemetry scan band sweeping vermilion-gold over active pixels
      const bandH = Math.max(54, height * 0.12);
      const g = ctx.createLinearGradient(0, py - bandH, 0, py + bandH);
      g.addColorStop(0, "rgba(184, 74, 57, 0)");
      g.addColorStop(0.5, `rgba(184, 74, 57, ${(0.86 * alpha).toFixed(3)})`);
      g.addColorStop(1, "rgba(184, 74, 57, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, py - bandH, width, bandH * 2);
    } else if (plate === "evangelion01") {
      // NERV Unit-01 octagonal amber & acid-green AT-Field harmonic flash on active reactor pixels
      const g = ctx.createRadialGradient(px, py, 0, px, py, radius * 1.05);
      g.addColorStop(0, `rgba(255, 180, 64, ${(0.92 * alpha).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(125, 255, 59, ${(0.62 * alpha).toFixed(3)})`);
      g.addColorStop(1, "rgba(125, 255, 59, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const ox = px + Math.cos(a) * radius * 0.96;
        const oy = py + Math.sin(a) * radius * 0.96;
        if (i === 0) ctx.moveTo(ox, oy);
        else ctx.lineTo(ox, oy);
      }
      ctx.closePath();
      ctx.fill();
    } else if (plate === "spiderMan") {
      // Skyscraper silk-silver specular glint & crimson spider-sense highlight on active orbital bands
      const g = ctx.createRadialGradient(px, py, 0, px, py, radius * 0.95);
      g.addColorStop(0, `rgba(245, 250, 255, ${(0.9 * alpha).toFixed(3)})`);
      g.addColorStop(0.45, colorWithAlpha(col0, 0.72 * alpha));
      g.addColorStop(1, colorWithAlpha(col1, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    } else {
      // Random / Bauhaus sharp diamond geometric color-swap lens
      ctx.fillStyle = colorWithAlpha(col1, 0.84 * alpha);
      ctx.beginPath();
      ctx.moveTo(px, py - radius * 0.85);
      ctx.lineTo(px + radius * 0.85, py);
      ctx.lineTo(px, py + radius * 0.85);
      ctx.lineTo(px - radius * 0.85, py);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // --- Pass B: Subtle hairline read-only instrument reticles (ONLY during active audio) ---
    if (maxEnergy > 0.04) {
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.lineWidth = 1;
      if (plate === "dark" || plate === "hiVis") {
        ctx.strokeStyle = colorWithAlpha(col1, 0.24 * alpha);
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
        ctx.stroke();
      } else if (plate === "gundam") {
        ctx.strokeStyle = colorWithAlpha(col1, 0.26 * alpha);
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(px, py);
        ctx.stroke();
      } else if (plate === "colorblind") {
        ctx.strokeStyle = colorWithAlpha(col1, 0.34 * alpha);
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(px, py, radius * 0.72, 0, Math.PI * 2);
        ctx.stroke();
      } else if (plate === "tuxedo") {
        ctx.strokeStyle = `rgba(218, 185, 108, ${(0.24 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(width, cy);
        ctx.stroke();
      } else if (plate === "nierAutomata") {
        ctx.strokeStyle = `rgba(184, 74, 57, ${(0.28 * alpha).toFixed(3)})`;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
        ctx.moveTo(px, py - 18);
        ctx.lineTo(px, py + 18);
        ctx.stroke();
      } else if (plate === "evangelion01") {
        ctx.strokeStyle = `rgba(255, 140, 26, ${(0.34 * alpha).toFixed(3)})`;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
          const ox = px + Math.cos(a) * radius * 0.62;
          const oy = py + Math.sin(a) * radius * 0.62;
          if (i === 0) ctx.moveTo(ox, oy);
          else ctx.lineTo(ox, oy);
        }
        ctx.closePath();
        ctx.stroke();
      } else if (plate === "spiderMan") {
        ctx.strokeStyle = `rgba(232, 242, 255, ${(0.3 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(px, py);
        ctx.stroke();
      } else if (plate === "random") {
        ctx.strokeStyle = colorWithAlpha(col2, 0.2 * alpha);
        ctx.beginPath();
        ctx.moveTo(px, py - radius * 0.85);
        ctx.lineTo(px + radius * 0.85, py);
        ctx.lineTo(px, py + radius * 0.85);
        ctx.lineTo(px - radius * 0.85, py);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }
  },

  renderFrame() {
    const analyserNodes = AppState.getAnalyserNodes();

    this.resizeCanvasToDisplaySize();
    const effectsEnabled = this.renderingPolicy.effects;
    const effects = effectsEnabled ? this.getVisualizerEffects() : { delay: 0, distortion: 0, reverb: 0 };
    const hasPostEffects = effectsEnabled && (effects.reverb > 0 || effects.distortion > 0 || effects.delay > 0);
    if (hasPostEffects) this.ensureEffectCanvases(this.canvas.width, this.canvas.height);

    this.canvasCtx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (effects.delay > 0 && this.frameHistory.length > 0) {
      const fbBoost = 0.75 + (effects.delayFeedback || 0.25) * 0.55;
      this.canvasCtx.save();
      this.canvasCtx.globalCompositeOperation = "source-over";
      this.frameHistory.slice(-5).forEach((frame, index) => {
        this.canvasCtx.globalAlpha = Math.min(0.75, effects.delay * (0.14 + index * 0.08) * fbBoost);
        this.canvasCtx.drawImage(frame, 0, 0);
      });
      this.canvasCtx.restore();
    } else if (effects.delay <= 0) {
      this.frameHistory = [];
    }

    const activeNodes = analyserNodes.length > 0 ? analyserNodes : [null];
    const palette = this.getThemePalette();
    const baseColors = palette.colors;
    const accentColor = baseColors[1] || baseColors[0];
    const colors = activeNodes.map((_, index) => baseColors[index % baseColors.length]);

    const signals = activeNodes.map((analyser, index) => this.getSignalData(analyser, index));
    let anyActive = false;
    let maxEnergy = 0;
    for (let i = 0; i < signals.length; i += 1) {
      if (signals[i].isActive) anyActive = true;
      if (signals[i].energy > maxEnergy) maxEnergy = signals[i].energy;
    }

    const nowMs = performance.now();
    const dtSec = this.lastPhaseMs ? Math.min(0.05, (nowMs - this.lastPhaseMs) * 0.001) : 0;
    this.lastPhaseMs = nowMs;
    // Advance visual phase strictly proportional to genuine audio energy (0 motion when silent)
    if (maxEnergy > 0.005) {
      this.audioPhase += dtSec * (0.6 + maxEnergy * 2.4);
    }

    this.canvasCtx.globalCompositeOperation = palette.isDark ? "lighter" : "source-over";

    let maxLow = 0, maxMid = 0, maxHigh = 0;

    signals.forEach((signal, index) => {
      const { freq, length } = signal;
      const third = Math.max(1, Math.floor(length / 3));
      const averageBand = (start, end) => {
        let total = 0;
        for (let i = start; i < end; i += 1) total += freq[i];
        return total / Math.max(1, end - start) / 255;
      };
      this.bandEnergy = {
        low: averageBand(0, third),
        mid: averageBand(third, third * 2),
        high: averageBand(third * 2, length),
      };
      if (this.bandEnergy.low > maxLow) maxLow = this.bandEnergy.low;
      if (this.bandEnergy.mid > maxMid) maxMid = this.bandEnergy.mid;
      if (this.bandEnergy.high > maxHigh) maxHigh = this.bandEnergy.high;

      const color = colors[index];
      const accent = index === 0 ? accentColor : baseColors[(index + 1) % baseColors.length];
      if (this.mode === "spectrum") {
        this.drawSpectrum(this.canvasCtx, signal, color);
      } else if (this.mode === "lissajous") {
        this.drawLissajous(this.canvasCtx, signal, color);
      } else if (this.mode === "radial") {
        this.drawRadial(this.canvasCtx, signal, color, accent);
      } else if (this.mode === "spiral") {
        this.drawSpiral(this.canvasCtx, signal, color);
      } else if (this.mode === "orbit") {
        this.drawOrbit(this.canvasCtx, signal, color, accent);
      } else if (this.mode === "grid") {
        this.drawGrid(this.canvasCtx, signal, color, accent);
      } else if (this.mode === "mirror") {
        this.drawMirror(this.canvasCtx, signal, color);
      } else if (this.mode === "stars") {
        this.drawStars(this.canvasCtx, signal, color, accent);
      } else if (this.mode === "ringbar") {
        this.drawRingBars(this.canvasCtx, signal, color, accent);
      } else if (this.mode === "pulse") {
        this.drawPulse(this.canvasCtx, signal, color, accent);
      } else if (this.mode === "ripple") {
        this.drawRipple(this.canvasCtx, signal, color);
      } else if (this.mode === "shore") {
        this.drawShore(this.canvasCtx, signal, color);
      } else if (this.mode === "prism") {
        this.drawPrism(this.canvasCtx, signal, color);
      } else if (this.mode === "aurora") {
        this.drawAurora(this.canvasCtx, signal, color);
      } else if (this.mode === "reactor") {
        this.drawReactor(this.canvasCtx, signal, color, accent);
      } else {
        this.drawWaveform(this.canvasCtx, signal, color);
      }
    });

    const isPlaying = Boolean(AppState.isPlaying?.());
    const peak = maxLow * 0.65 + maxMid * 0.35;
    if (anyActive && peak > this.prevAudioPeak + 0.08 && peak > 0.14) {
      this.beatPulse = Math.min(1, peak * 1.45);
    } else {
      this.beatPulse *= 0.84;
      if (this.beatPulse < 0.01) this.beatPulse = 0;
    }
    this.prevAudioPeak = peak;
    visualBus.publishAudioFrame(
      maxLow,
      maxMid,
      maxHigh,
      anyActive ? this.beatPulse : 0,
      isPlaying && anyActive,
      AppState.getTempo?.() || 120
    );

    if (!anyActive && this.frameHistory.length > 0) {
      this.frameHistory.shift();
    }
    this.settledSilent = !anyActive && !isPlaying && this.frameHistory.length === 0;

    this.canvasCtx.globalCompositeOperation = "source-over";
    if (anyActive && maxEnergy > 0.01) {
      this.applyThemeCursorOptics(this.canvasCtx, palette, maxEnergy);
    }
    if (hasPostEffects && anyActive) {
      this.applyVisualizerEffects(effects);
    }
  },
};

export default Oscilloscope;
