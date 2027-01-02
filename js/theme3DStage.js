/**
 * theme3DStage.js
 * Zero-Lag Full-WebGL2 3D World + Per-Bar Child-Canvas Instanced 3D Beat Engine (v271):
 *  - Layer 1 (1 draw call, raw WebGL2): Full-screen procedural 3D World Backdrop
 *    (#theme-3d-stage-canvas at z-index: 1) with 18 bespoke theme worlds (Pistachio forest,
 *    Ice Cream rolling waffle hills, Hello Kitty 3D puffy quilt, Beach sand+water, vivid
 *    royal-purple Robot GeoFront, Synthwave Outrun mountains, Spider Manhattan skyline, etc.).
 *  - Layer 2 (Full WebGL2 3D Shaded Beats — ZERO Scroll/Tilt Lag!):
 *    ONE single shared off-screen WebGL2 context renders real 3D Blinn-Phong + Fresnel shaded
 *    instanced beat sculptures (box monoliths, hex pistons, candy cushions, 3-layer ice-cream
 *    sandwiches, neon rims, cel-inked blocks, sliced multi-blades, 3D playhead laser scanners,
 *    and additive theme flair bursts) directly into each .bar-visual's OWN child
 *    <canvas class="d3-bar-gl-canvas"> using pure local offsetLeft/offsetTop coordinates!
 *    Because each canvas lives INSIDE .bar-visual (NOT position: fixed), the browser GPU
 *    compositor moves the WebGL2 3D beats as one rigid body with .bar-visual at 120Hz:
 *      • 0ms scroll lag (even 0% CPU when scrolling while paused!)
 *      • 0px 3D tilt drift (inherits .track's exact perspective matrix!)
 *      • Automatic clipping/z-ordering under sticky bars, Theme Menu, and modals (zero voids!)
 *      • Only 1 shared offscreen WebGL2 beat context regardless of track/bar count!
 */

import AppState from './appState.js';
import visualBus from './visualBus.js';
import { getVisualBeatSlots } from './beatTiming.js';
import { hasBeatSoundOverride } from './barDisplayController.js';
import { getViewportGL } from './viewportGL.js';

const STORAGE_KEY = 'metronominal3DDepth';
const LOCK_STORAGE_KEY = 'metronominal3DLockTilt';
const QUALITY_STORAGE_KEY = 'metronominal3DQuality';
const MASHUP_STORAGE_KEY = 'metronominal3DMashup';
const QUALITY_TIERS = ['eco', 'std', 'ultra'];
const QUALITY_LABELS = { eco: '⚡ Eco', std: '✦ Std', ultra: '★ Ultra' };
const MAX_INSTANCES = 256;
const MAX_FLAIRS = 32;
const MAX_CARD_SHADOWS = 24;
const PAD_X = 12;
const PAD_Y = 26;

const MASHUP_THEME_OPTIONS = [
  { id: '', label: 'Follow Active Theme' },
  { id: 'default', label: 'Pistachio' },
  { id: 'synthwave', label: 'Synthwave' },
  { id: 'evangelion01', label: 'Robot' },
  { id: 'spiderMan', label: 'Spider' },
  { id: 'nierAutomata', label: 'Automata' },
  { id: 'iceCream', label: 'Ice Cream' },
  { id: 'helloKitty', label: 'Hello Kitty' },
  { id: 'beach', label: 'Beach' },
  { id: 'dark', label: 'Dark' },
  { id: 'gundam', label: 'Gundam' },
  { id: 'hiVis', label: 'Hi-Vis' },
  { id: 'tuxedo', label: 'Tuxedo' },
  { id: 'pastel', label: 'Pastel' },
  { id: 'colorblind', label: 'Colorblind' },
  { id: 'comicBook', label: 'Comic Book' },
  { id: 'manga', label: 'Manga' },
  { id: 'arizonaTea', label: 'Arizona' },
];

const MASHUP_PRESETS = [
  { label: '🌌 Ocean in Space', world: 'dark', beat: 'beach' },
  { label: '💎 Crystal Synth', world: 'synthwave', beat: 'tuxedo' },
  { label: '🎀 Plush Arcade', world: 'hiVis', beat: 'helloKitty' },
  { label: '🧇 Wood & Waffle', world: 'iceCream', beat: 'default' },
];

const PRESETS = [
  { val: 0, label: 'Off' },
  { val: 35, label: 'Subtle' },
  { val: 70, label: 'Studio' },
  { val: 100, label: 'Full 3D' },
];

// Theme IDs mapped directly to GPU shader uniforms + 3D beat shape/lighting/flair profiles
const THEME_PROFILES = {
  default:      { id: 0,  shape: 0, style: 0, flair: 0, key: [1.00, 0.95, 0.84], fill: [0.22, 0.68, 0.32], rim: [0.68, 0.48, 0.24], skyTop: [0.94, 0.84, 0.68], skyBot: [0.98, 0.91, 0.76], floor: [0.64, 0.48, 0.30], grid: [0.16, 0.56, 0.24], spec: 0.22, rough: 24 },
  synthwave:    { id: 1,  shape: 0, style: 1, flair: 1, key: [1.00, 0.38, 0.90], fill: [0.00, 0.96, 1.00], rim: [1.00, 0.16, 0.83], skyTop: [0.04, 0.01, 0.12], skyBot: [0.18, 0.03, 0.32], floor: [0.05, 0.01, 0.14], grid: [0.00, 0.96, 1.00], spec: 0.78, rough: 58 },
  evangelion01: { id: 2,  shape: 1, style: 1, flair: 2, key: [1.00, 0.64, 0.20], fill: [0.55, 1.00, 0.18], rim: [1.00, 0.48, 0.04], skyTop: [0.20, 0.06, 0.42], skyBot: [0.38, 0.13, 0.64], floor: [0.24, 0.08, 0.48], grid: [1.00, 0.54, 0.12], spec: 0.72, rough: 46 },
  spiderMan:    { id: 3,  shape: 0, style: 4, flair: 3, key: [1.00, 0.92, 0.78], fill: [0.16, 0.48, 1.00], rim: [0.82, 0.12, 0.18], skyTop: [0.03, 0.08, 0.20], skyBot: [0.09, 0.20, 0.42], floor: [0.04, 0.10, 0.22], grid: [0.40, 0.72, 1.00], spec: 0.36, rough: 42 },
  nierAutomata: { id: 4,  shape: 0, style: 0, flair: 0, key: [1.00, 0.97, 0.90], fill: [0.78, 0.72, 0.54], rim: [0.76, 0.28, 0.20], skyTop: [0.79, 0.76, 0.68], skyBot: [0.88, 0.86, 0.78], floor: [0.72, 0.69, 0.60], grid: [0.34, 0.32, 0.27], spec: 0.18, rough: 22 },
  iceCream:     { id: 5,  shape: 0, style: 2, flair: 4, key: [1.00, 0.97, 0.92], fill: [0.96, 0.54, 0.74], rim: [0.42, 0.80, 0.82], skyTop: [0.98, 0.89, 0.80], skyBot: [0.96, 0.85, 0.74], floor: [0.88, 0.72, 0.50], grid: [0.68, 0.44, 0.20], spec: 0.82, rough: 72 },
  helloKitty:   { id: 6,  shape: 0, style: 4, flair: 4, key: [1.00, 0.95, 0.98], fill: [0.96, 0.42, 0.66], rim: [0.92, 0.34, 0.58], skyTop: [1.00, 0.86, 0.93], skyBot: [1.00, 0.93, 0.97], floor: [1.00, 0.82, 0.90], grid: [1.00, 0.42, 0.66], spec: 0.12, rough: 12 },
  beach:        { id: 7,  shape: 0, style: 0, flair: 0, key: [1.00, 0.92, 0.74], fill: [0.06, 0.72, 0.82], rim: [0.92, 0.52, 0.30], skyTop: [0.56, 0.85, 0.98], skyBot: [0.99, 0.88, 0.66], floor: [0.05, 0.58, 0.74], grid: [0.45, 0.92, 0.98], spec: 0.84, rough: 72 },
  dark:         { id: 8,  shape: 0, style: 1, flair: 4, key: [0.86, 0.94, 1.00], fill: [0.36, 0.66, 1.00], rim: [0.99, 0.88, 0.28], skyTop: [0.02, 0.04, 0.09], skyBot: [0.05, 0.09, 0.20], floor: [0.03, 0.05, 0.11], grid: [0.48, 0.76, 1.00], spec: 0.76, rough: 64 },
  gundam:       { id: 9,  shape: 0, style: 0, flair: 1, key: [1.00, 0.99, 0.98], fill: [0.00, 0.40, 0.82], rim: [0.84, 0.12, 0.16], skyTop: [0.82, 0.86, 0.91], skyBot: [0.92, 0.94, 0.97], floor: [0.76, 0.80, 0.85], grid: [0.00, 0.36, 0.72], spec: 0.34, rough: 38 },
  hiVis:        { id: 10, shape: 0, style: 1, flair: 2, key: [0.98, 1.00, 0.42], fill: [0.00, 1.00, 0.40], rim: [0.00, 1.00, 1.00], skyTop: [0.04, 0.05, 0.04], skyBot: [0.09, 0.11, 0.06], floor: [0.05, 0.06, 0.05], grid: [0.94, 1.00, 0.00], spec: 0.78, rough: 52 },
  tuxedo:       { id: 11, shape: 3, style: 4, flair: 4, key: [1.00, 0.95, 0.84], fill: [0.86, 0.76, 0.42], rim: [0.94, 0.96, 1.00], skyTop: [0.88, 0.86, 0.82], skyBot: [0.95, 0.94, 0.90], floor: [0.14, 0.14, 0.17], grid: [0.83, 0.69, 0.22], spec: 1.10, rough: 96 },
  pastel:       { id: 12, shape: 0, style: 0, flair: 0, key: [1.00, 0.97, 0.96], fill: [0.74, 0.56, 0.92], rim: [0.58, 0.44, 0.82], skyTop: [0.94, 0.90, 1.00], skyBot: [0.99, 0.94, 0.98], floor: [0.92, 0.88, 0.98], grid: [0.72, 0.52, 0.94], spec: 0.06, rough: 10 },
  colorblind:   { id: 13, shape: 1, style: 0, flair: 0, key: [1.00, 1.00, 1.00], fill: [0.00, 0.45, 0.70], rim: [0.84, 0.37, 0.00], skyTop: [0.92, 0.95, 0.98], skyBot: [0.97, 0.98, 0.99], floor: [0.86, 0.90, 0.94], grid: [0.00, 0.45, 0.70], spec: 0.14, rough: 18 },
  comicBook:    { id: 14, shape: 0, style: 3, flair: 1, key: [1.00, 1.00, 0.94], fill: [0.88, 0.12, 0.28], rim: [0.14, 0.38, 0.92], skyTop: [1.00, 0.95, 0.80], skyBot: [1.00, 0.98, 0.90], floor: [0.98, 0.91, 0.68], grid: [0.08, 0.08, 0.10], spec: 0.10, rough: 12 },
  manga:        { id: 15, shape: 0, style: 3, flair: 1, key: [1.00, 1.00, 1.00], fill: [0.35, 0.35, 0.40], rim: [0.86, 0.08, 0.24], skyTop: [0.92, 0.92, 0.93], skyBot: [0.98, 0.98, 0.98], floor: [0.88, 0.88, 0.90], grid: [0.08, 0.08, 0.10], spec: 0.12, rough: 14 },
  arizonaTea:   { id: 16, shape: 0, style: 4, flair: 4, key: [1.00, 0.96, 0.88], fill: [0.08, 0.68, 0.62], rim: [0.88, 0.42, 0.66], skyTop: [0.78, 0.94, 0.92], skyBot: [0.92, 0.98, 0.96], floor: [0.66, 0.88, 0.85], grid: [0.08, 0.56, 0.52], spec: 0.62, rough: 56 },
  random:       { id: 17, shape: 0, style: 0, flair: 0, key: [1.00, 0.98, 0.96], fill: [0.22, 0.74, 0.97], rim: [0.96, 0.25, 0.37], skyTop: [0.10, 0.10, 0.16], skyBot: [0.18, 0.16, 0.26], floor: [0.12, 0.12, 0.18], grid: [0.40, 0.80, 0.96], spec: 0.18, rough: 20 },
};

/* ============================================================================
 * GLSL SHADERS — Draw Call #1: Full-Screen 18-Theme Procedural 3D World Backdrop
 * ========================================================================== */
const WORLD_VS = `#version 300 es
precision highp float;
const vec2 POS[4] = vec2[4](vec2(-1.0,-1.0), vec2(1.0,-1.0), vec2(-1.0,1.0), vec2(1.0,1.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const WORLD_FS = `#version 300 es
#ifndef THEME_ID
#define THEME_ID 0
#endif
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uDepth;
uniform float uAudio;
uniform float uLow;
uniform vec2 uLight;
uniform vec3 uSkyTop;
uniform vec3 uSkyBot;
uniform vec3 uFloorCol;
uniform vec3 uGridCol;
uniform vec3 uRimCol;
uniform vec3 uFillCol;
uniform sampler2D uNoiseTex;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// 1-instruction hardware bilinear GPU noise lookup (replaces ~25 ALU ops per pixel!)
float vnoise(vec2 p) {
  return texture(uNoiseTex, (p + 0.5) * 0.00390625).r;
}

#if THEME_ID == 0
// Multi-tier conifer pine silhouette height for 5-layer parallax Pistachio forest
float pineLayer(float x, float freq, float seed, float hMin, float hAmp) {
  float id = floor(x * freq);
  float fx = fract(x * freq) - 0.5;
  float h = hMin + hash21(vec2(id, seed)) * hAmp;
  float off = (hash21(vec2(id + 17.0, seed)) - 0.5) * 0.28;
  float dx = abs(fx - off);
  float bough = fract(dx * 5.5) * 0.022;
  return max(0.0, h - dx * (h * 1.95) - bough);
}
#endif

#if THEME_ID == 10
// Deep embossed riveted diamond-plate metal helper for Hi-Vis wall & floor
vec3 rivetedMetal(vec2 uv, float depthScale, float audioBoost) {
  vec2 plate = fract(uv * 0.5);
  vec2 plateId = floor(uv * 0.5);
  vec2 edge = min(plate, 1.0 - plate);
  float seam = smoothstep(0.025, 0.0, min(edge.x, edge.y));
  vec2 dCell = fract(uv * 4.0) - 0.5;
  float dFlip = mod(floor(uv.x * 4.0) + floor(uv.y * 4.0), 2.0);
  vec2 dp = dFlip < 0.5 ? vec2(dCell.x + dCell.y, dCell.x - dCell.y) : vec2(dCell.x - dCell.y, dCell.x + dCell.y);
  float tread = smoothstep(0.14, 0.03, length(vec2(dp.x * 0.55, dp.y * 1.9)));
  float treadHi = smoothstep(0.14, 0.03, length(vec2((dp.x - 0.04) * 0.55, (dp.y - 0.04) * 1.9)));
  vec2 rCorner = min(abs(plate - 0.08), abs(plate - 0.92));
  float rDist = length(rCorner);
  float rivetRecess = smoothstep(0.052, 0.028, rDist) * (1.0 - smoothstep(0.026, 0.015, rDist));
  float rivetDome = smoothstep(0.030, 0.010, rDist);
  float rivetSpec = smoothstep(0.014, 0.002, length(rCorner - vec2(-0.006, 0.006)));
  float sheen = 0.05 * hash21(plateId);
  vec3 base = vec3(0.075, 0.085, 0.075) + sheen;
  base += vec3(0.11, 0.13, 0.10) * tread * depthScale;
  base += vec3(0.18, 0.22, 0.12) * max(0.0, tread - treadHi) * depthScale;
  base *= (1.0 - seam * 0.65 - rivetRecess * 0.72 * depthScale);
  base += vec3(0.24, 0.28, 0.22) * rivetDome * depthScale + vec3(0.92, 1.0, 0.18) * rivetSpec * (0.55 + audioBoost * 0.45) * depthScale;
  return base;
}
#endif

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / max(1.0, uRes.y);
  vec2 camShift = (uLight - 0.5) * vec2(0.36, 0.20) * uDepth;
  float horizon = 0.06 - camShift.y * 0.52;
#if THEME_ID == 1
  horizon = 0.11 - camShift.y * 0.35;
#endif

  float skyT = clamp((p.y - horizon) * 1.85 + 0.25, 0.0, 1.0);
  vec3 col = mix(uSkyBot, uSkyTop, skyT);

  vec2 lightP = (uLight - 0.5) * vec2(uRes.x / max(1.0, uRes.y), 1.0);
  float spot = exp(-length(p - vec2(lightP.x * 0.6, horizon + 0.26)) * 2.4);
  col += uRimCol * spot * (0.18 + uAudio * 0.24) * uDepth;

  // ========================================================================
  // SPECIALIZED PER-THEME 3D WORLD (0 DEAD BRANCHES, MINIMAL GPU REGISTERS!)
  // ========================================================================
#if THEME_ID == 0
    // PISTACHIO: True 5-Layer GPU Parallax Forest + Sunlit God-Rays + Swaying Boughs!
    vec2 sunPos = vec2(0.22 - camShift.x * 0.18, 0.34 - camShift.y * 0.15);
    float sr = length(p - sunPos);
    col = mix(vec3(0.98, 0.90, 0.75), vec3(0.86, 0.74, 0.54), clamp(p.y + 0.45, 0.0, 1.0));
    col += vec3(1.0, 0.97, 0.72) * (smoothstep(0.13, 0.07, sr) * 0.90 + exp(-sr * 3.4) * 0.50);
    float rayA = (p.x - sunPos.x) * 7.5 - (p.y - sunPos.y) * 3.6;
    float godRays = pow(0.5 + 0.5 * sin(rayA * 2.2 + sin(rayA * 0.85)), 3.0) * smoothstep(1.25, 0.0, sr);
    col += vec3(1.0, 0.96, 0.70) * godRays * (0.22 + uAudio * 0.16);

    float sway = sin(uTime * 0.75) * 0.012 * uDepth;
    // Layer 1 (Farthest): Misty mountain pine ridge (0.14x parallax)
    float l1x = p.x + camShift.x * 0.14;
    float l1h = 0.14 - camShift.y * 0.12 + 0.06 * sin(l1x * 2.8 + 0.6) + pineLayer(l1x, 18.0, 1.0, 0.03, 0.07);
    if (p.y < l1h) col = mix(col, vec3(0.52, 0.74, 0.58), 0.72);

    // Layer 2 (Mid-Far): Soft sage cedar forest (0.34x parallax)
    float l2x = p.x + camShift.x * 0.34 + sway * 0.3;
    float l2h = 0.04 - camShift.y * 0.24 + 0.04 * cos(l2x * 3.5) + pineLayer(l2x, 12.0, 4.0, 0.05, 0.14);
    if (p.y < l2h) {
      float mist = smoothstep(l2h - 0.18, l2h, p.y);
      col = mix(vec3(0.28, 0.56, 0.34), vec3(0.46, 0.74, 0.46), mist * 0.55);
      col += vec3(1.0, 0.96, 0.70) * godRays * 0.12;
    }

    // Layer 3 (Mid): Rich emerald pine forest + sunlit tree trunks (0.62x parallax)
    float l3x = p.x + camShift.x * 0.62 + sway * 0.65;
    float l3h = -0.07 - camShift.y * 0.38 + pineLayer(l3x, 8.2, 8.0, 0.08, 0.20);
    if (p.y < l3h) {
      float trunk = smoothstep(0.06, 0.01, abs(fract(l3x * 8.2) - 0.5)) * step(p.y, l3h - 0.08);
      vec3 foliage = mix(vec3(0.14, 0.42, 0.20), vec3(0.26, 0.58, 0.28), smoothstep(l3h - 0.14, l3h, p.y));
      col = mix(foliage, vec3(0.26, 0.18, 0.10), trunk * 0.65);
    }

    // Layer 4 (Mid-Near): Deep woodland grove + warm dappled moss clearings (0.98x parallax)
    float l4x = p.x + camShift.x * 0.98 + sway;
    float l4h = -0.20 - camShift.y * 0.54 + pineLayer(l4x, 5.2, 14.0, 0.10, 0.24);
    if (p.y < l4h) {
      float dapple = smoothstep(0.55, 0.85, vnoise(vec2(l4x * 7.5, p.y * 7.5)));
      col = mix(vec3(0.08, 0.28, 0.13), vec3(0.18, 0.44, 0.20), smoothstep(l4h - 0.12, l4h, p.y))
          + vec3(0.75, 0.88, 0.42) * dapple * 0.16;
    }

    // Layer 5 (Foreground): Dark silhouette pines & swaying ferns framing bottom & sides (1.45x parallax!)
    float l5x = p.x + camShift.x * 1.45 + sway * 1.5;
    float sideFrame = smoothstep(0.32, 0.72, abs(p.x));
    float l5h = -0.36 - camShift.y * 0.72 + sideFrame * 0.24 + pineLayer(l5x, 3.6, 23.0, 0.08, 0.20);
    if (p.y < l5h) {
      col = mix(col, vec3(0.04, 0.15, 0.07), 0.92);
    }

    vec2 fuv = (p + vec2(camShift.x * 0.85, -uTime * 0.05)) * 16.0;
    float frnd = hash21(floor(fuv));
    if (frnd > 0.89) {
      float glow = smoothstep(0.20, 0.0, length(fract(fuv) - 0.5)) * (0.6 + 0.4 * sin(uTime * 3.0 + frnd * 30.0));
      col += vec3(1.0, 0.96, 0.58) * glow * 0.65;
    }
    fragColor = vec4(col, clamp(0.36 + uDepth * 0.64, 0.0, 1.0));
    return;
#elif THEME_ID == 7
    // BEACH: Multi-Layer Parallax Rolling Sand Dunes in the Distance + Breaking Turquoise Waves at Bottom!
    vec2 sunPos = vec2(0.28 - camShift.x * 0.22, 0.26 - camShift.y * 0.18);
    float sr = length(p - sunPos);
    col = mix(vec3(0.99, 0.86, 0.64), vec3(0.46, 0.80, 0.98), clamp((p.y + 0.1) * 1.4, 0.0, 1.0));
    col += vec3(1.0, 0.86, 0.46) * (smoothstep(0.14, 0.10, sr) * 0.95 + exp(-sr * 3.6) * 0.55);
    float cl = vnoise((p + vec2(camShift.x * 0.14, 0.0)) * vec2(3.5, 6.8));
    col = mix(col, vec3(1.0, 0.95, 0.86), smoothstep(0.52, 0.80, cl) * step(0.08, p.y) * 0.50);

    // Parallax Layer 1: Distant sunlit rolling sand dune wave (0.18x parallax)
    float d1x = p.x + camShift.x * 0.18;
    float d1h = 0.09 - camShift.y * 0.16 + 0.065 * sin(d1x * 2.4 + 0.5) + 0.025 * cos(d1x * 5.2);
    if (p.y < d1h) {
      float crest = smoothstep(d1h - 0.05, d1h, p.y);
      col = mix(vec3(0.88, 0.72, 0.50), vec3(0.99, 0.88, 0.66), crest);
    }

    // Parallax Layer 2: Mid-distance wind-rippled golden dune wave (0.42x parallax)
    float d2x = p.x + camShift.x * 0.42;
    float d2h = -0.01 - camShift.y * 0.28 + 0.055 * sin(d2x * 3.1 - 1.3) + 0.02 * sin(d2x * 7.0);
    if (p.y < d2h) {
      float rip = sin(d2x * 28.0 + p.y * 42.0) * 0.5 + 0.5;
      float slope = smoothstep(d2h - 0.10, d2h, p.y);
      col = mix(vec3(0.82, 0.65, 0.42), vec3(0.98, 0.85, 0.58), slope * 0.75 + rip * 0.22);
    }

    // Parallax Layer 3: Foreground sloping warm beach berm & wet reflective shoreline (0.72x parallax)
    float d3x = p.x + camShift.x * 0.72;
    float d3h = -0.11 - camShift.y * 0.40 + 0.038 * sin(d3x * 2.2 + 2.4);
    if (p.y < d3h) {
      float grain = vnoise(vec2(d3x * 32.0, p.y * 32.0));
      float wetBlend = smoothstep(-0.16, -0.32, p.y);
      vec3 dryS = mix(vec3(0.90, 0.76, 0.52), vec3(0.97, 0.86, 0.64), grain);
      vec3 wetS = vec3(0.68, 0.56, 0.39) + vec3(0.20, 0.22, 0.18) * exp(-abs(p.x - sunPos.x) * 3.2);
      col = mix(dryS, wetS, wetBlend);
    }

    // Breaking Turquoise Ocean Waves & Lacy Surging White Foam near the BOTTOM of the screen!
    float wx = p.x + camShift.x * 1.05;
    float surge1 = sin(uTime * 1.35) * 0.042 + sin(wx * 4.2 + uTime * 1.1) * 0.018;
    float wave1Y = -0.27 - camShift.y * 0.48 + surge1;
    if (p.y < wave1Y) {
      float depthT = clamp((wave1Y - p.y) * 4.5, 0.0, 1.0);
      float wTex = sin(wx * 14.0 + uTime * 2.2) * cos(p.y * 28.0 - uTime * 1.8) * 0.5 + 0.5;
      vec3 sea = mix(vec3(0.14, 0.84, 0.88), vec3(0.02, 0.42, 0.64), depthT);
      sea += vec3(0.10, 0.24, 0.28) * wTex * (0.6 + uLow * 0.5);
      float glitter = pow(wTex, 4.0) * exp(-abs(p.x - sunPos.x) * 3.6);
      sea += vec3(1.0, 0.94, 0.68) * glitter * 1.25;
      col = mix(col, sea, smoothstep(wave1Y, wave1Y - 0.025, p.y));
      float foam1 = exp(-pow((p.y - (wave1Y - 0.012)) * 42.0, 2.0));
      float lace1 = smoothstep(0.28, 0.72, vnoise(vec2(wx * 18.0, p.y * 24.0 - uTime * 1.4)));
      col = mix(col, vec3(0.98, 0.99, 1.0), foam1 * (0.6 + 0.4 * lace1));
    }
    float wave2Y = -0.39 - camShift.y * 0.58 + sin(uTime * 1.35 - 1.5) * 0.036 + sin(wx * 5.8 - uTime * 1.4) * 0.015;
    float foam2 = exp(-pow((p.y - wave2Y) * 38.0, 2.0));
    float lace2 = smoothstep(0.26, 0.74, vnoise(vec2(wx * 22.0 + 3.1, p.y * 26.0 - uTime * 1.8)));
    col = mix(col, vec3(0.99, 1.0, 1.0), foam2 * (0.65 + 0.35 * lace2));

    fragColor = vec4(col, clamp(0.36 + uDepth * 0.64, 0.0, 1.0));
    return;
#elif THEME_ID == 8
    // DARK: True 3D Volumetric Orbiting Starfield + Tilted 3D Spiral Galaxy (NO floor grid!)
    col = vec3(0.012, 0.018, 0.045);
    vec2 gc = p - vec2(-camShift.x * 0.32, 0.02 - camShift.y * 0.25);
    float gRot = uTime * 0.06;
    float cg = cos(gRot), sg = sin(gRot);
    vec2 disc = vec2(gc.x * 0.92 + gc.y * 0.38, (-gc.x * 0.38 + gc.y * 0.92) * 2.35);
    vec2 rDisc = vec2(disc.x * cg - disc.y * sg, disc.x * sg + disc.y * cg);
    float gr = length(rDisc);
    float ga = atan(rDisc.y, rDisc.x);
    float spiral = 0.5 + 0.5 * cos(ga * 2.0 - log(max(0.02, gr)) * 5.2);
    float armDensity = pow(spiral, 2.2) * exp(-gr * 2.35);
    float nebNoise = vnoise(rDisc * 6.5 + vec2(2.1, -1.4)) * 0.65 + vnoise(rDisc * 14.0) * 0.35;
    float dustLane = 1.0 - smoothstep(0.45, 0.78, vnoise(rDisc * 11.0 + ga)) * 0.52;
    vec3 armCol = mix(vec3(0.18, 0.42, 0.92), vec3(0.68, 0.28, 0.88), nebNoise);
    armCol = mix(armCol, vec3(0.98, 0.62, 0.72), smoothstep(0.58, 0.88, nebNoise * spiral));
    col += armCol * armDensity * nebNoise * dustLane * (1.25 + uAudio * 0.45);
    col += vec3(1.0, 0.92, 0.74) * exp(-gr * 6.8) * (0.92 + uLow * 0.32);
    col += vec3(0.45, 0.72, 1.0) * exp(-gr * 2.6) * 0.24;

    // 4 Concentric 3D Depth Shells of Slowly Orbiting Parallax Stars!
    for (float layer = 0.0; layer < 4.0; layer += 1.0) {
      float depthZ = 1.0 + layer * 0.75;
      float orbAng = uTime * (0.048 / depthZ) + layer * 1.1;
      float co = cos(orbAng), so = sin(orbAng);
      vec2 sp = p + camShift * (1.15 / depthZ);
      vec2 rotP = vec2(sp.x * co - sp.y * so, sp.x * so + sp.y * co);
      float scale = 14.0 + layer * 11.0;
      vec2 cell = floor(rotP * scale);
      vec2 f = fract(rotP * scale) - 0.5;
      float rnd = hash21(cell + layer * 37.0);
      if (rnd > (0.86 - layer * 0.015)) {
        vec2 jitter = (vec2(hash21(cell + 11.0), hash21(cell + 29.0)) - 0.5) * 0.55;
        vec2 dp = f - jitter;
        float dist = length(dp);
        float tw = 0.68 + 0.32 * sin(uTime * (2.2 + rnd * 3.0) + rnd * 50.0);
        float sz = (0.14 / (0.65 + layer * 0.35)) * (0.7 + fract(rnd * 13.0) * 0.7);
        float core = smoothstep(sz, 0.0, dist);
        float spike = layer < 1.5 ? (exp(-abs(dp.x) * 34.0) * exp(-abs(dp.y) * 9.0) + exp(-abs(dp.y) * 34.0) * exp(-abs(dp.x) * 9.0)) * 0.65 : 0.0;
        vec3 sCol = mix(vec3(0.62, 0.85, 1.0), vec3(1.0, 0.90, 0.58), fract(rnd * 19.3));
        col += sCol * (core + spike) * tw * (1.05 - layer * 0.16);
      }
    }
    fragColor = vec4(col, clamp(0.45 + uDepth * 0.55, 0.0, 1.0));
    return;
#elif THEME_ID == 9
    // GUNDAM: 360-Degree Universal Century Pilot Cockpit Interior & Multi-Depth HUD Overlays!
    col = vec3(0.03, 0.06, 0.12);
    vec2 sp = p + camShift * 0.25;
    float sRnd = hash21(floor(sp * 36.0));
    if (sRnd > 0.88) col += vec3(0.85, 0.92, 1.0) * smoothstep(0.16, 0.0, length(fract(sp * 36.0) - 0.5)) * 0.85;
    float earthR = length(p - vec2(-camShift.x * 0.2, -1.32 - camShift.y * 0.25));
    float earthAtmo = exp(-abs(earthR - 1.24) * 26.0);
    if (earthR < 1.24) col = mix(vec3(0.04, 0.24, 0.54), vec3(0.45, 0.78, 0.98), earthAtmo);
    col += vec3(0.28, 0.76, 1.0) * earthAtmo * 0.9;

    // Layer 1 (Linear-Seat Panoramic Monitor Hexagonal Panel Seams — 0.45x parallax)
    vec2 hp = (p + camShift * 0.45) * 4.5;
    vec2 hq = vec2(hp.x * 1.1547, hp.y + mod(floor(hp.x * 1.1547), 2.0) * 0.5);
    vec2 hf = abs(fract(hq) - 0.5);
    float hexSeam = smoothstep(0.46, 0.495, max(hf.x, hf.y));
    col = mix(col, vec3(0.12, 0.68, 0.95), hexSeam * 0.26);

    // Layer 2 (Mid-Depth Holographic Targeting HUD: Pitch Ladder, Azimuth Rings & Lock Reticle — 0.82x parallax)
    vec2 hud = p + camShift * 0.82;
    float hr = length(hud);
    float hudRing1 = smoothstep(0.005, 0.0, abs(hr - 0.34));
    float hudRing2 = smoothstep(0.004, 0.0, abs(hr - 0.48)) * step(0.18, abs(hud.x));
    float ladderBand = step(0.14, abs(hud.x)) * step(abs(hud.x), 0.24) * smoothstep(0.004, 0.0, abs(fract(hud.y * 12.0) - 0.5));
    float crossX = smoothstep(0.004, 0.0, abs(hud.y)) * step(0.05, abs(hud.x)) * step(abs(hud.x), 0.11);
    float crossY = smoothstep(0.004, 0.0, abs(hud.x)) * step(0.05, abs(hud.y)) * step(abs(hud.y), 0.11);
    vec3 hudCyan = vec3(0.18, 0.92, 1.0);
    vec3 hudAmber = vec3(1.0, 0.72, 0.14);
    col += hudCyan * (hudRing1 * 0.55 + hudRing2 * 0.38 + ladderBand * 0.45) * (0.85 + uAudio * 0.45);
    col += hudAmber * (crossX + crossY) * (0.85 + uLow * 0.55);

    // Layer 3 (Foreground Cockpit Armored Structural Canopy Struts & Status Beacons — 1.35x parallax!)
    vec2 strut = p + camShift * 1.35;
    float diagStrut = abs(abs(strut.x) - (0.58 + strut.y * 0.28));
    float inStrut = smoothstep(0.055, 0.032, diagStrut) + smoothstep(0.66, 0.74, abs(strut.x));
    float topBar = smoothstep(0.42, 0.48, strut.y);
    float frameMask = clamp(inStrut + topBar, 0.0, 1.0);
    vec3 strutMetal = vec3(0.16, 0.20, 0.26) + vec3(0.08) * smoothstep(0.045, 0.032, diagStrut);
    float statusLed = step(0.62, abs(strut.x)) * smoothstep(0.008, 0.0, abs(fract(strut.y * 14.0) - 0.5) - 0.04);
    strutMetal += mix(vec3(0.0, 0.55, 1.0), vec3(1.0, 0.18, 0.22), step(0.0, strut.x)) * statusLed * (0.75 + uAudio * 0.5);
    col = mix(col, strutMetal, frameMask * 0.92);

    fragColor = vec4(col, clamp(0.42 + uDepth * 0.58, 0.0, 1.0));
    return;
#elif THEME_ID == 10
    // HI-VIS: Deep Embossed Riveted Diamond-Plate Metal Bulkhead Wall Extending seamlessly onto the 3D Floor!
    float wallY = horizon + 0.02;
    if (p.y >= wallY) {
      vec2 wUv = (p + camShift * 0.55) * 3.8;
      col = rivetedMetal(wUv, 0.75 + uDepth * 0.45, uAudio);
      float strip = step(wallY, p.y) * step(p.y, wallY + 0.075);
      float chev = step(0.5, fract((p.x + camShift.x * 0.45) * 9.0 + (p.y - wallY) * 14.0));
      col = mix(col, mix(vec3(0.04, 0.04, 0.04), vec3(0.95, 1.0, 0.0), chev), strip * 0.88);
      float sweepAng = sin(uTime * 0.85) * 0.65;
      vec2 sp = p - vec2(-camShift.x * 0.3, wallY);
      col += vec3(0.88, 1.0, 0.12) * exp(-abs(sp.x * cos(sweepAng) - sp.y * sin(sweepAng)) * 16.0) * 0.22;
    } else {
      float dy = max(0.014, wallY - p.y);
      float z = 0.85 / dy;
      float x = (p.x + camShift.x * 1.15) * z;
      float fog = exp(-z * 0.085);
      vec3 fl = rivetedMetal(vec2(x * 0.85, z * 0.85), 0.85 + uDepth * 0.4, uAudio);
      float lane = smoothstep(0.08, 0.02, abs(abs(x) - 1.45));
      fl = mix(fl, vec3(0.96, 1.0, 0.0), lane * (0.78 + uLow * 0.35));
      float floorSpot = exp(-length(vec2(x * 0.14 - (uLight.x - 0.5) * 1.4, (z - 3.8) * 0.18)) * 1.4);
      fl += vec3(0.75, 1.0, 0.15) * floorSpot * (0.20 + uAudio * 0.28);
      col = mix(vec3(0.04, 0.05, 0.04), fl, fog);
    }
    fragColor = vec4(col, clamp(0.42 + uDepth * 0.58, 0.0, 1.0));
    return;
#else
  // ========================================================================
  // HORIZON-BASED SPECIALIZED 3D SKY + PERSPECTIVE FLOOR WORLDS
  // ========================================================================
  float localHorizon = horizon;
#if THEME_ID == 5
  {
    float hx = p.x + camShift.x * 0.65;
    localHorizon = horizon + 0.045 * sin(hx * 3.8 + 0.4) + 0.025 * cos(hx * 7.2 - 0.7);
  }
#endif

#if THEME_ID == 1
    // SYNTHWAVE: Deep Vanishing-Point Stretch into a Blazing Far-Off Outrun Sunrise!
    vec2 sunPos = vec2(-camShift.x * 0.28, horizon + 0.06);
    float sr = length(p - sunPos);
    float hBand = exp(-abs(p.y - horizon) * 6.5);
    col = mix(vec3(0.03, 0.01, 0.10), vec3(0.24, 0.04, 0.36), clamp(1.0 - (p.y - horizon) * 1.6, 0.0, 1.0));
    col += vec3(1.0, 0.34, 0.52) * hBand * 0.65;
    col += vec3(1.0, 0.72, 0.22) * exp(-sr * 3.2) * (0.72 + uLow * 0.38);
    if (sr < 0.22 && p.y >= horizon - 0.01) {
      float relY = (p.y - (horizon - 0.01)) / 0.23;
      float slices = step(0.16 + (1.0 - relY) * 0.25, fract(relY * 11.0 - uTime * 0.18));
      float cut = relY > 0.55 ? 1.0 : slices;
      vec3 sunCol = mix(vec3(1.0, 0.16, 0.58), vec3(1.0, 0.94, 0.36), clamp(relY * 1.15, 0.0, 1.0));
      col = mix(col, sunCol, cut * 0.96);
    }
    float mx = p.x + camShift.x * 0.32;
    float canyon = smoothstep(0.08, 0.42, abs(mx));
    float mH = horizon + canyon * (0.14 + 0.11 * abs(sin(mx * 5.2)) + 0.05 * sin(mx * 13.5));
    if (p.y < mH && p.y > horizon - 0.02) {
      vec3 mCol = vec3(0.06, 0.015, 0.16);
      float ridgeLine = smoothstep(0.011, 0.0, abs(p.y - mH));
      float wire = smoothstep(0.022, 0.0, abs(fract(mx * 14.0 + p.y * 10.0) - 0.5));
      col = mCol + mix(uFillCol, vec3(1.0, 0.45, 0.85), 0.35) * (ridgeLine * 0.95 + wire * 0.24);
    }

#elif THEME_ID == 2
    // ROBOT (EVA-01): Vivid Royal-Purple GeoFront Entry-Plug Cavern + Rotating AT-Field!
    col += vec3(0.45, 0.12, 0.76) * exp(-length(p - vec2(0.0, horizon + 0.15)) * 1.55) * 0.44;
    vec2 rp = p - vec2(-camShift.x * 0.42, horizon + 0.14);
    float a = atan(rp.y, rp.x) + uTime * 0.22;
    float oct = cos(floor(0.5 + a / 0.785398) * 0.785398 - a) * length(rp);
    float rings = smoothstep(0.014, 0.0, abs(fract(oct * 7.2 - uLow * 0.25) - 0.5) - 0.02);
    float mask = smoothstep(0.64, 0.08, oct);
    col += vec3(1.0, 0.56, 0.10) * rings * mask * (0.76 + uLow * 0.58);
    float pxAbs = abs(p.x + camShift.x * 0.32);
    if (pxAbs > 0.50) {
      float pylon = smoothstep(0.50, 0.56, pxAbs);
      vec3 armor = vec3(0.30, 0.10, 0.56);
      float vent = smoothstep(0.012, 0.0, abs(fract(p.y * 11.0) - 0.5) - 0.04) * step(0.56, pxAbs) * step(pxAbs, 0.64);
      float trim = smoothstep(0.015, 0.0, abs(pxAbs - 0.52));
      col = mix(col, armor + vec3(0.55, 1.0, 0.18) * vent * 0.90 + vec3(1.0, 0.54, 0.10) * trim * 0.92, pylon * 0.90);
    }

#elif THEME_ID == 3
    // SPIDER: 4-Layer Parallax Manhattan Twilight Skyline + Shimmering Silk Web Cables!
    float bxFar = floor((p.x + camShift.x * 0.22) * 15.0);
    float bhFar = horizon + 0.07 + hash21(vec2(bxFar, 3.0)) * 0.26;
    if (p.y < bhFar && p.y > horizon - 0.04) col = vec3(0.04, 0.09, 0.22);
    float bxMid = floor((p.x + camShift.x * 0.44) * 10.5);
    float bhMid = horizon + 0.09 + hash21(vec2(bxMid, 11.0)) * 0.32;
    if (p.y < bhMid && p.y > horizon - 0.04 && abs(p.x) > 0.18) {
      vec3 bCol = vec3(0.05, 0.12, 0.26);
      vec2 wuv = fract(vec2((p.x + camShift.x * 0.44) * 44.0, p.y * 34.0));
      float winOn = step(0.54, hash21(vec2(floor((p.x + camShift.x * 0.44) * 44.0), floor(p.y * 34.0))));
      float winBox = step(0.22, wuv.x) * step(wuv.x, 0.78) * step(0.25, wuv.y) * step(wuv.y, 0.75);
      col = bCol + vec3(1.0, 0.86, 0.55) * winOn * winBox * 0.62;
    }
    float bxNear = floor((p.x + camShift.x * 0.75) * 6.5);
    float bhNear = horizon + 0.12 + hash21(vec2(bxNear, 7.0)) * 0.38;
    if (p.y < bhNear && p.y > horizon - 0.04 && abs(p.x) > 0.44) {
      vec3 bCol = vec3(0.04, 0.10, 0.22);
      vec2 wuv = fract(vec2((p.x + camShift.x * 0.75) * 32.0, p.y * 28.0));
      float winOn = step(0.50, hash21(vec2(floor((p.x + camShift.x * 0.75) * 32.0), floor(p.y * 28.0))));
      float winBox = step(0.20, wuv.x) * step(wuv.x, 0.80) * step(0.24, wuv.y) * step(wuv.y, 0.76);
      col = bCol + vec3(1.0, 0.88, 0.58) * winOn * winBox * 0.74;
    }
    float cat1 = abs(p.y - (horizon + 0.28 - 0.18 * (1.0 - p.x * p.x)));
    float cat2 = abs(p.y - (horizon + 0.18 - 0.12 * (1.0 - (p.x + 0.14) * (p.x + 0.14))));
    col += vec3(0.92, 0.96, 1.0) * (smoothstep(0.0045, 0.0, cat1) * 0.56 + smoothstep(0.0035, 0.0, cat2) * 0.36);

#elif THEME_ID == 4
    // AUTOMATA (YoRHa): 3-Layer Parallax Ruined Concrete Megacity + Tactical Hex Reticle!
    for (float rl = 0.0; rl < 2.0; rl += 1.0) {
      float rx = p.x + camShift.x * (0.24 + rl * 0.32);
      float freq = 13.0 - rl * 4.5;
      float rid = floor(rx * freq);
      float rh = horizon + 0.05 + hash21(vec2(rid, 19.0 + rl * 7.0)) * (0.22 + rl * 0.08) * step(0.20 + rl * 0.18, abs(rx));
      if (p.y < rh && p.y > horizon - 0.04) {
        float cut = step(0.16, fract(rx * freq)) * step(fract(rx * freq), 0.88);
        if (cut > 0.5) col = mix(col, mix(vec3(0.62, 0.59, 0.51), vec3(0.46, 0.44, 0.37), rl), 0.76);
      }
    }
    vec2 ap = p - vec2(-camShift.x * 0.35, horizon + 0.16);
    float aa = atan(ap.y, ap.x);
    float hex = cos(floor(0.5 + aa / 1.0472) * 1.0472 - aa) * length(ap);
    float hRing = smoothstep(0.012, 0.0, abs(hex - 0.26)) + smoothstep(0.008, 0.0, abs(hex - 0.40)) * 0.72;
    float crossHair = (smoothstep(0.0045, 0.0, abs(ap.y)) + smoothstep(0.0045, 0.0, abs(ap.x))) * smoothstep(0.58, 0.05, length(ap));
    col = mix(col, vec3(0.72, 0.29, 0.22), clamp((hRing * 0.82 + crossHair * 0.36) * (0.85 + uAudio * 0.5), 0.0, 0.85));

#elif THEME_ID == 5
    // ICE CREAM: Multi-Layer Parallax Rolling Golden Waffle-Cone Hills + Giant Pastel Scoops!
    float cl = vnoise((p + vec2(camShift.x * 0.15, 0.0)) * vec2(4.5, 6.5));
    col = mix(col, vec3(1.0, 0.97, 0.98), smoothstep(0.52, 0.78, cl) * step(horizon + 0.10, p.y) * 0.55);
    vec2 sc1 = vec2(-0.42 - camShift.x * 0.28, horizon + 0.24);
    vec2 sc2 = vec2( 0.46 - camShift.x * 0.28, horizon + 0.22);
    if (length(p - sc1) < 0.14 && p.y > horizon + 0.11) {
      float sh = clamp(dot(normalize(vec3(p - sc1, 0.12)), normalize(vec3(-0.4, 0.6, 0.7))), 0.0, 1.0);
      col = mix(vec3(0.96, 0.48, 0.68), vec3(1.0, 0.82, 0.90), sh);
    }
    if (length(p - sc2) < 0.12 && p.y > horizon + 0.10) {
      float sh = clamp(dot(normalize(vec3(p - sc2, 0.12)), normalize(vec3(-0.4, 0.6, 0.7))), 0.0, 1.0);
      col = mix(vec3(0.42, 0.86, 0.74), vec3(0.84, 1.0, 0.94), sh);
    }
    for (float hl = 0.0; hl < 2.0; hl += 1.0) {
      float hx = p.x + camShift.x * (0.26 + hl * 0.28);
      float hh = horizon + (0.16 - hl * 0.06) + 0.065 * sin(hx * (3.0 + hl * 1.4) + 1.2 + hl * 2.1) + 0.025 * cos(hx * 6.4);
      if (p.y < hh && p.y > localHorizon - 0.02) {
        vec2 wRot = vec2(hx + p.y, hx - p.y) * (16.0 + hl * 4.0);
        vec2 wg = abs(fract(wRot) - 0.5);
        float wLine = smoothstep(0.11, 0.03, min(wg.x, wg.y));
        vec3 coneBase = mix(vec3(0.82, 0.60, 0.34), vec3(0.95, 0.78, 0.50), clamp((p.y - localHorizon) * 4.5, 0.0, 1.0));
        col = mix(coneBase, vec3(0.60, 0.36, 0.15), wLine * (0.48 + hl * 0.12));
      }
    }

#elif THEME_ID == 6
    // HELLO KITTY: Dreamy Kawaii Sky + Floating Pastel Clouds & Twinkling Sparkles!
    float cl = vnoise((p + vec2(camShift.x * 0.2, 0.0)) * vec2(4.2, 6.0));
    col = mix(col, vec3(1.0, 0.98, 1.0), smoothstep(0.48, 0.76, cl) * step(horizon, p.y) * 0.65);
    for (float i = 0.0; i < 6.0; i += 1.0) {
      float sx = (mod(i, 2.0) < 0.5 ? -1.0 : 1.0) * (0.42 + 0.10 * i * 0.5);
      float sy = horizon + 0.10 + sin(uTime * 0.7 + i * 1.9) * 0.05 + mod(i, 3.0) * 0.08;
      vec2 dp = p - vec2(sx - camShift.x * 0.45, sy);
      float star = max(exp(-abs(dp.x) * 48.0) * exp(-abs(dp.y) * 14.0), exp(-abs(dp.y) * 48.0) * exp(-abs(dp.x) * 14.0));
      vec3 sCol = mod(i, 2.0) < 0.5 ? vec3(1.0, 0.32, 0.62) : vec3(0.42, 0.80, 1.0);
      col = mix(col, sCol, clamp(star * 0.88, 0.0, 0.88));
    }

#elif THEME_ID == 11
    // TUXEDO: Grand Art-Deco Champagne-Gold Sunburst Fan Arches & Fluted Columns!
    vec2 tp = p - vec2(-camShift.x * 0.35, horizon);
    float tr = length(tp);
    float tang = atan(max(0.0, tp.y), tp.x);
    float rays = smoothstep(0.16, 0.0, abs(fract(tang * 5.093) - 0.5)) * smoothstep(0.64, 0.06, tr) * step(horizon, p.y);
    float arch = (smoothstep(0.009, 0.0, abs(tr - 0.26)) + smoothstep(0.007, 0.0, abs(tr - 0.42)) * 0.75) * step(horizon, p.y);
    col += vec3(0.88, 0.72, 0.30) * (rays * 0.34 + arch * 0.52);

#elif THEME_ID == 12
    // PASTEL: Translucent Watercolor Rainbow Arc + 3-Layer Parallax Cotton-Candy Cloud Isles!
    vec2 rp = p - vec2(-camShift.x * 0.22, horizon - 0.05);
    float rr = length(rp);
    if (p.y > horizon && rr > 0.25 && rr < 0.45) {
      float rt = (rr - 0.25) / 0.20;
      vec3 rb = mix(mix(vec3(0.64, 0.88, 1.0), vec3(0.84, 0.72, 1.0), smoothstep(0.0, 0.5, rt)),
                    vec3(1.0, 0.76, 0.88), smoothstep(0.5, 1.0, rt));
      col = mix(col, rb, sin(rt * 3.14159) * 0.52);
    }
    for (float clLayer = 0.0; clLayer < 2.0; clLayer += 1.0) {
      float cl = vnoise((p + vec2(camShift.x * (0.2 + clLayer * 0.3), 0.0)) * vec2(3.8 + clLayer * 2.0, 5.5));
      col = mix(col, clLayer < 0.5 ? vec3(1.0, 0.96, 1.0) : vec3(0.95, 0.90, 1.0), smoothstep(0.46, 0.74, cl) * step(horizon - 0.02, p.y) * 0.52);
    }

#elif THEME_ID == 13
    // COLORBLIND: Multi-Layer Okabe-Ito Architectural Blueprint Mesas & Precision Compass Arcs!
    float bx1 = p.x + camShift.x * 0.25;
    float s1 = horizon + 0.06 + 0.07 * floor(fract(sin(floor(bx1 * 5.0) * 12.9) * 43758.5) * 3.0);
    if (p.y < s1 && p.y > horizon - 0.02) col = mix(col, vec3(0.00, 0.45, 0.70), 0.24);
    float bx2 = p.x + camShift.x * 0.52;
    float s2 = horizon + 0.02 + 0.05 * floor(fract(sin(floor(bx2 * 8.0) * 19.3) * 43758.5) * 3.0);
    if (p.y < s2 && p.y > horizon - 0.02) col = mix(col, vec3(0.84, 0.37, 0.00), 0.22);
    float cr = length(p - vec2(-camShift.x * 0.3, horizon + 0.12));
    col = mix(col, vec3(0.84, 0.37, 0.00), smoothstep(0.007, 0.0, abs(cr - 0.32)) * 0.52);

#elif THEME_ID == 14
    // COMIC BOOK: Increasingly Bold Cel-Shaded Pop-Art Sky with Dense Ben-Day Dots & Ink Cross-Hatching!
    float inkIntensity = 0.45 + 0.55 * uDepth;
    vec2 rDot = vec2(p.x + p.y, p.x - p.y) * (24.0 + 8.0 * uDepth);
    float dotR = mix(0.14, 0.36, clamp((p.y - horizon) * 1.4, 0.0, 1.0)) * inkIntensity;
    float benDay = smoothstep(dotR + 0.04, dotR - 0.04, length(fract(rDot) - 0.5));
    col = mix(col, vec3(0.95, 0.72, 0.10), benDay * 0.52);
    vec2 mp = p - vec2(-camShift.x * 0.4, horizon + 0.14);
    float mang = atan(mp.y, mp.x);
    float spokes = smoothstep(0.07, 0.0, abs(fract(mang * 8.5 + sin(floor(mang * 12.0)) * 0.12) - 0.5));
    col = mix(col, vec3(0.88, 0.12, 0.24), spokes * smoothstep(0.20, 0.58, length(mp)) * (0.34 + uDepth * 0.28 + uAudio * 0.22));
    float cx = p.x + camShift.x * 0.38;
    float ch = horizon + 0.07 + hash21(vec2(floor(cx * 9.5), 4.0)) * 0.20;
    if (p.y < ch && p.y > horizon - 0.02) {
      float hatch1 = smoothstep(0.18, 0.06, abs(fract((cx + p.y) * 42.0) - 0.5));
      float hatch2 = smoothstep(0.18, 0.06, abs(fract((cx - p.y) * 42.0) - 0.5));
      float inkEdge = smoothstep(0.014, 0.0, abs(p.y - ch)) + smoothstep(0.04, 0.0, abs(fract(cx * 9.5) - 0.5) - 0.46);
      vec3 bldg = mix(vec3(0.14, 0.38, 0.90), vec3(0.08, 0.18, 0.48), (hatch1 * 0.5 + hatch2 * 0.4) * inkIntensity);
      col = mix(bldg, vec3(0.05, 0.05, 0.07), clamp(inkEdge, 0.0, 1.0));
    }

#elif THEME_ID == 15
    // MANGA: Increasingly Bold Sumi-e Cel-Shaded Peaks, Dense Cross-Hatching, Screentone Dots & Crimson Moon!
    float inkIntensity = 0.45 + 0.55 * uDepth;
    vec2 sDot = vec2(p.x + p.y, p.x - p.y) * 34.0;
    float sRad = mix(0.08, 0.30, clamp((p.y - horizon) * 1.5, 0.0, 1.0)) * inkIntensity;
    float tone = smoothstep(sRad + 0.04, sRad - 0.04, length(fract(sDot) - 0.5));
    col = mix(col, vec3(0.16, 0.16, 0.19), tone * 0.34);
    vec2 moonP = p - vec2(0.28 - camShift.x * 0.3, horizon + 0.24);
    col = mix(col, vec3(0.84, 0.09, 0.24), smoothstep(0.145, 0.138, length(moonP)) * 0.92);
    vec2 mp = p - vec2(-camShift.x * 0.4, horizon + 0.14);
    float mang = atan(mp.y, mp.x);
    float spokes = smoothstep(0.06, 0.0, abs(fract(mang * 9.0 + sin(floor(mang * 11.0)) * 0.14) - 0.5));
    col = mix(col, vec3(0.06, 0.06, 0.08), spokes * smoothstep(0.22, 0.60, length(mp)) * (0.32 + uDepth * 0.28 + uAudio * 0.22));
    float mx = p.x + camShift.x * 0.34;
    float mh = horizon + 0.06 + 0.12 * abs(sin(mx * 3.8)) + 0.04 * sin(mx * 11.5);
    if (p.y < mh && p.y > horizon - 0.02) {
      float h1 = smoothstep(0.18, 0.05, abs(fract((mx + p.y) * 48.0) - 0.5));
      float h2 = smoothstep(0.18, 0.05, abs(fract((mx - p.y) * 48.0) - 0.5));
      float ridge = smoothstep(0.015, 0.0, abs(p.y - mh));
      col = mix(vec3(0.84, 0.84, 0.86), vec3(0.08, 0.08, 0.10), clamp((h1 * 0.55 + h2 * 0.45) * inkIntensity + ridge, 0.0, 1.0));
    }

#elif THEME_ID == 16
    // ARIZONA: Sakura Rising Sun, 2-Layer Misty Pagoda Hills & Overhanging Cherry-Blossom Branches!
    float ar = length(p - vec2(-camShift.x * 0.30, horizon + 0.20));
    col = mix(col, vec3(0.98, 0.62, 0.76), smoothstep(0.18, 0.14, ar) * 0.72);
    col += vec3(0.92, 0.76, 0.28) * exp(-ar * 4.6) * 0.30;
    float th1 = horizon + 0.07 + 0.05 * sin((p.x + camShift.x * 0.22) * 3.6);
    if (p.y < th1 && p.y > horizon - 0.02) col = mix(col, vec3(0.18, 0.62, 0.58), 0.52);
    float th2 = horizon + 0.03 + 0.045 * sin((p.x + camShift.x * 0.48) * 5.2 + 1.8);
    if (p.y < th2 && p.y > horizon - 0.02) col = mix(col, vec3(0.09, 0.46, 0.44), 0.68);
    for (float s = -1.0; s <= 1.0; s += 2.0) {
      vec2 bp = p - vec2(s * 0.64 - camShift.x * 0.45, horizon + 0.28);
      col = mix(col, vec3(1.0, 0.64, 0.80), smoothstep(0.24, 0.05, length(bp)) * (0.48 + 0.38 * vnoise(bp * 24.0)));
    }

#else
    vec2 rp = p - vec2(-camShift.x * 0.35, horizon + 0.14);
    col = mix(col, uRimCol, smoothstep(0.01, 0.0, abs(length(rp) - 0.26)) * 0.68);
#endif

  // ========================================================================
  // PERSPECTIVE FLOORS FOR HORIZON-BASED THEMES
  // ========================================================================
  if (p.y < localHorizon) {
    float dy = max(0.010, localHorizon - p.y);
    float z = 0.85 / dy;
    float x = (p.x + camShift.x * 1.15) * z;
#if THEME_ID == 1
    float fog = exp(-z * 0.065);
#else
    float fog = exp(-z * 0.095);
#endif

    vec3 fl = uFloorCol;

#if THEME_ID == 1
      float zStretch = z * 1.35 - uTime * (0.55 + uAudio * 1.35);
      vec2 g = abs(fract(vec2(x * 1.15, zStretch * 0.9)) - 0.5);
      float lw = 0.028 + 0.004 * z;
      float gridX = smoothstep(lw, 0.0, g.x);
      float gridZ = smoothstep(lw, 0.0, g.y);
      float centerGlow = exp(-abs(x) * 0.65) * exp(-z * 0.04);
      fl = vec3(0.04, 0.01, 0.12) + vec3(1.0, 0.26, 0.62) * centerGlow * 0.45;
      fl = mix(fl, uFillCol, gridX * (0.95 + uLow * 0.5));
      fl = mix(fl, uRimCol, gridZ * (0.85 + uAudio * 0.4));
      float sunReflect = exp(-abs(p.x + camShift.x * 0.28) * 4.5) * exp(-dy * 4.2);
      fl += vec3(1.0, 0.62, 0.32) * sunReflect * 0.95;

#elif THEME_ID == 5
      float hillWave = sin(x * 0.65 + 0.5) * cos(z * 0.55) + 0.45 * sin(x * 1.25 - z * 0.9);
      float zDisplaced = z + hillWave * 0.28;
      vec2 wRot = vec2(x + zDisplaced, x - zDisplaced) * 1.15;
      vec2 wg = abs(fract(wRot) - 0.5);
      float rib = smoothstep(0.12, 0.03, min(wg.x, wg.y));
      float slopeShade = clamp(hillWave * 0.38 + 0.58, 0.25, 1.0);
      vec3 bakedGold = mix(vec3(0.78, 0.54, 0.28), vec3(0.97, 0.81, 0.54), slopeShade);
      fl = mix(bakedGold, vec3(0.58, 0.34, 0.14), rib * 0.65);
      float valleyPool = smoothstep(-0.55, -0.95, hillWave);
      fl = mix(fl, vec3(1.0, 0.72, 0.84), valleyPool * 0.36);

#elif THEME_ID == 6
      vec2 qRot = vec2(x + z, x - z) * 0.72;
      vec2 qf = fract(qRot);
      float puff = pow(max(0.0, sin(qf.x * 3.14159) * sin(qf.y * 3.14159)), 0.65);
      float nx = cos(qf.x * 3.14159) * sin(qf.y * 3.14159);
      float ny = sin(qf.x * 3.14159) * cos(qf.y * 3.14159);
      float domeLit = clamp(0.65 + (nx * -0.45 + ny * 0.55) * 0.42 + puff * 0.24, 0.0, 1.15);
      float chk = mod(floor(qRot.x) + floor(qRot.y), 2.0);
      vec3 plushCol = mix(vec3(1.0, 0.78, 0.88), vec3(1.0, 0.90, 0.95), chk);
      fl = plushCol * domeLit;
      vec2 seam = abs(qf - 0.5);
      fl = mix(fl, vec3(0.92, 0.34, 0.60), smoothstep(0.45, 0.495, max(seam.x, seam.y)) * 0.62);
      vec2 corner = min(qf, 1.0 - qf);
      fl = mix(fl, vec3(1.0, 0.98, 1.0), smoothstep(0.11, 0.05, length(corner)) * 0.88);

#elif THEME_ID == 2
      vec2 g = abs(fract(vec2(x, z) * 0.95) - 0.5);
      float line = smoothstep(0.045 + 0.004 * z, 0.0, min(g.x, g.y));
      fl = mix(vec3(0.22, 0.07, 0.46), vec3(0.34, 0.12, 0.62), step(0.5, fract(z * 0.45)));
      fl = mix(fl, uGridCol, line * (0.85 + uLow * 0.5));
      float rail = smoothstep(0.12, 0.02, abs(abs(x) - 1.35));
      fl += vec3(0.55, 1.0, 0.18) * rail * (0.68 + uAudio * 0.45);

#elif THEME_ID == 11
      float chk = mod(floor(x * 0.75) + floor(z * 0.75), 2.0);
      fl = mix(vec3(0.07, 0.07, 0.10), vec3(0.38, 0.36, 0.34), chk);
      vec2 g = abs(fract(vec2(x, z) * 0.75) - 0.5);
      fl = mix(fl, uGridCol, smoothstep(0.04, 0.0, min(g.x, g.y)) * 0.78);

#elif THEME_ID == 12
      float m1 = vnoise(vec2(x * 0.65, z * 0.65 - uTime * 0.18));
      float m2 = sin(x * 1.4 + z * 1.1 + uTime * 0.6) * 0.5 + 0.5;
      fl = mix(vec3(0.92, 0.86, 1.0), vec3(1.0, 0.88, 0.96), m1);
      fl = mix(fl, vec3(0.82, 0.94, 1.0), m2 * 0.35);

#elif THEME_ID == 14 || THEME_ID == 15
      float inkStrength = 0.45 + 0.55 * uDepth;
      vec2 g = abs(fract(vec2(x, z) * 0.90) - 0.5);
      float line = smoothstep(0.045 + 0.004 * z, 0.0, min(g.x, g.y));
      float h1 = smoothstep(0.20, 0.06, abs(fract((x + z) * 3.8) - 0.5));
      float h2 = smoothstep(0.20, 0.06, abs(fract((x - z) * 3.8) - 0.5));
      float dotPat = smoothstep(0.28, 0.18, length(fract(vec2(x, z) * 3.5) - 0.5));
      fl = mix(fl, vec3(0.06, 0.06, 0.08), clamp(line * 0.85 + (h1 * 0.18 + h2 * 0.14 + dotPat * 0.16) * inkStrength, 0.0, 0.92));

#elif THEME_ID == 16
      float rip = sin(length(vec2(x * 0.8, z - 4.0)) * 3.8 - uTime * 1.6) * 0.5 + 0.5;
      fl = mix(vec3(0.56, 0.84, 0.80), vec3(0.78, 0.95, 0.92), rip * 0.6);
      fl = mix(fl, vec3(0.94, 0.78, 0.30), smoothstep(0.90, 0.98, rip) * 0.48);

#else
      vec2 g = abs(fract(vec2(x, z) * 0.95) - 0.5);
      float lw = 0.035 + 0.004 * z;
      float line = smoothstep(lw, 0.0, min(g.x, g.y));
      fl = mix(fl, uGridCol, line * 0.52);
#endif

    float floorSpot = exp(-length(vec2(x * 0.14 - (uLight.x - 0.5) * 1.4, (z - 4.0) * 0.18)) * 1.4);
    fl += mix(uFillCol, uRimCol, 0.5) * floorSpot * (0.22 + uAudio * 0.30);

#if THEME_ID == 1
    col = mix(vec3(0.95, 0.40, 0.58), fl, fog);
#else
    col = mix(uSkyBot, fl, fog);
#endif
  }

  fragColor = vec4(col, clamp(0.36 + uDepth * 0.64, 0.0, 1.0));
#endif
}`;

/* ============================================================================
 * GLSL SHADERS — Shared Offscreen WebGL2 Per-Bar Instanced 3D Beat Sculptures
 * ========================================================================== */
const BEAT_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;
layout(location = 6) in vec2 aCorner;  // unit corner radial dir for exact pixel-locked CSS border-radius!

// Per-instance attributes (12 floats = 3 vec4s per beat, local to .bar-visual!)
layout(location = 3) in vec4 iRect;    // cx (local px), cy (local px), w (px), h (px)
layout(location = 4) in vec4 iMotion;  // depthZ (px), popZ (px), pulse (0..1), flags (rest/accent/ghost/edited)
layout(location = 5) in vec4 iColor;   // r, g, b, emissiveBoost

uniform vec2 uRes;      // bar canvas local width, height (CSS px)
uniform float uDepth;
uniform vec2 uCamTilt;  // Z-only parallax shear so z=0 base stays 100% locked!
uniform vec2 uDeckRot;  // local 3D beat rotation (rx, ry) in radians
uniform float uCornerRad;  // live 2D CSS border-radius in px!
uniform float uUseRounded; // 1.0 for parametric rounded-rect prism, 0.0 for hex/crystal

out vec3 vNorm;
out vec3 vWorldPos;
out vec3 vLocalPos;
out vec2 vUv;
out vec2 vSizePx;
out vec3 vBaseCol;
out float vEmissive;
out float vRest;
out float vAccent;
out float vGhost;
out float vEdited;
out float vPulse;

mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1,0,0, 0,c,-s, 0,s,c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c,0,s, 0,1,0, -s,0,c); }

void main() {
  float cx = iRect.x;
  float cy = iRect.y;
  float w  = iRect.z;
  float h  = iRect.w;
  float dz = iMotion.x;
  float pz = iMotion.y;
  float pulse = iMotion.z;
  float flags = iMotion.w;

  float isRest = step(0.5, mod(floor(flags), 2.0));
  float isAccent = step(1.5, mod(floor(flags), 4.0));
  float isGhost = step(3.5, mod(floor(flags), 8.0));
  float isEdited = step(7.5, mod(floor(flags), 16.0));

  // Local 3D beat geometry anchored at z=0, extruding toward +Z with pixel-exact 2D CSS border-radius!
  vec2 scaledXY;
  vec2 outUv = aUv;
  if (uUseRounded > 0.5) {
    float r = min(uCornerRad, min(w, h) * 0.495);
    vec2 innerHalf = max(vec2(0.0), vec2(w, h) * 0.5 - vec2(r));
    scaledXY = (aPos.xy * 2.0) * innerHalf + aCorner * r;
    if (abs(aNorm.z) > 0.5) {
      outUv = scaledXY / max(vec2(1.0), vec2(w, h)) + 0.5;
    }
  } else {
    scaledXY = vec2(aPos.x * w, aPos.y * h);
  }
  vec3 scaled = vec3(scaledXY, (aPos.z + 0.5) * dz);
  mat3 R = rotY(uDeckRot.y + pulse * 0.22 * uDepth) * rotX(uDeckRot.x - pulse * 0.30 * uDepth);
  vec3 rotP = R * scaled;

  // Straight-on pixel-locked perspective camera aligned to bar canvas center!
  float fovRad = 0.5585; // 32 deg -> crisp architectural perspective without edge distortion
  float t = 1.0 / tan(fovRad * 0.5);
  float camDist = max(420.0, (uRes.y * 0.5) * t);

  // Subtle parallax shear strictly on extruded front face (z > 0) so base stays 100% glued!
  float zExt = max(0.0, rotP.z + pz);
  vec2 zShear = uCamTilt * (zExt / max(220.0, camDist)) * 0.36;
  vec3 worldP = vec3(cx + rotP.x + zShear.x, cy + rotP.y + zShear.y, pz + rotP.z);

  vNorm = normalize(R * aNorm);
  vWorldPos = worldP;
  vLocalPos = vec3(scaledXY / max(vec2(1.0), vec2(w, h)), aPos.z);
  vUv = outUv;
  vSizePx = vec2(w, h);
  vBaseCol = iColor.rgb;
  vEmissive = iColor.a + pulse * 1.05;
  vRest = isRest;
  vAccent = isAccent;
  vGhost = isGhost;
  vEdited = isEdited;
  vPulse = pulse;

  // Exact pixel-to-NDC mapping at z = 0 with true 3D perspective foreshortening for z > 0!
  float persp = camDist / max(40.0, camDist - worldP.z);
  float ndcX = (worldP.x * persp) / max(1.0, uRes.x * 0.5);
  float ndcY = (worldP.y * persp) / max(1.0, uRes.y * 0.5);
  float ndcZ = clamp(-worldP.z / 300.0, -0.98, 0.98);
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
}`;

const BEAT_FS = `#version 300 es
#ifndef THEME_ID
#define THEME_ID 0
#endif
precision highp float;

in vec3 vNorm;
in vec3 vWorldPos;
in vec3 vLocalPos;
in vec2 vUv;
in vec2 vSizePx;
in vec3 vBaseCol;
in float vEmissive;
in float vRest;
in float vAccent;
in float vGhost;
in float vEdited;
in float vPulse;

uniform vec3 uKeyCol;
uniform vec3 uFillCol;
uniform vec3 uRimCol;
uniform vec3 uLightPos;
uniform vec2 uCamTilt;
uniform float uStyle;
uniform float uDepth;
uniform float uTime;
uniform float uSpecStr;
uniform float uRough;
uniform float uAudio;
uniform float uCornerRad;
uniform vec3 uMainCol;
uniform vec3 uAccentCol;
uniform vec3 uAlt1Col;
uniform vec3 uAlt2Col;
uniform vec3 uHighlightCol;
uniform sampler2D uNoiseTex;

out vec4 fragColor;

float bHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

// 1-instruction hardware bilinear GPU noise lookup
float bNoise(vec2 p) {
  return texture(uNoiseTex, (p + 0.5) * 0.00390625).r;
}

// Pixel-exact rounded-rectangle signed distance (negative inside, 0 on outer contour) matching 2D CSS border-radius!
float sdRoundedPx(vec2 uv, vec2 sizePx, float radPx) {
  float r = min(radPx, min(sizePx.x, sizePx.y) * 0.495);
  vec2 p = (uv - 0.5) * sizePx;
  vec2 q = abs(p) - max(vec2(0.0), sizePx * 0.5 - vec2(r));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// 4-color diagonal custom-sound stripe matching 2D .beat-square.beat-edited!
vec3 editedStripeColor(vec2 uv, vec2 sizePx) {
  float diag = (uv.x * sizePx.x + (1.0 - uv.y) * sizePx.y) / 14.0;
  float band = mod(floor(diag), 4.0);
  if (band < 0.5) return uMainCol;
  if (band < 1.5) return uAccentCol;
  if (band < 2.5) return uAlt1Col;
  return uAlt2Col;
}

#if THEME_ID == 7
// GPU animated liquid water surface heightfield for Beach water cubes
float waterHeight(vec2 uv, float t, float pulse) {
  float w1 = sin(uv.x * 13.0 + uv.y * 5.0 + t * 2.9) * 0.36;
  float w2 = sin(uv.x * -8.5 + uv.y * 14.0 - t * 2.4) * 0.28;
  float w3 = cos((uv.x + uv.y) * 19.0 - t * 3.5) * 0.16;
  float rDist = length(uv - 0.5);
  float splash = sin(rDist * 28.0 - t * 7.5) * exp(-rDist * 3.2) * pulse * 0.55;
  return w1 + w2 + w3 + splash;
}

// Dual-layer animated underwater caustic web for Beach liquid water cubes
float causticWeb(vec2 uv, float t) {
  vec2 p1 = uv * 4.4 + vec2(t * 0.42, -t * 0.28);
  vec2 p2 = uv * 6.2 - vec2(t * 0.34, t * 0.46);
  float c1 = abs(sin(p1.x + sin(p1.y * 1.4)) + cos(p1.y + cos(p1.x * 1.3)));
  float c2 = abs(sin(p2.x - cos(p2.y * 1.2)) + cos(p2.y + sin(p2.x * 1.5)));
  return pow(clamp(1.0 - min(c1, c2) * 0.58, 0.0, 1.0), 3.2);
}
#endif

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(vec3(0.0, 0.0, 720.0) - vWorldPos);
  vec3 L1 = normalize(uLightPos - vWorldPos);
  vec3 L2 = normalize(vec3(-520.0, 220.0, 480.0) - vWorldPos);
  vec3 L3 = normalize(vec3(480.0, -240.0, 420.0) - vWorldPos);

  // ========================================================================
  // SPECIALIZED PER-THEME BEAT MATERIAL SHADER (0 DEAD BRANCHES!)
  // ========================================================================
#if THEME_ID == 7
    // BEACH: Partially-filled Clear Glass Tanks with REAL Per-Beat Coupled Container-Shake Fluid Physics!
    // vBaseCol carries live CPU spring-damper physics per tank: x=sloshAng (-0.85..0.85), y=splashLift (-0.35..0.55), z=churn (0..1)
    float sloshAng = vBaseCol.x;
    float splashLift = vBaseCol.y;
    float churn = clamp(vBaseCol.z, 0.0, 1.0);

    float yFill = clamp(vLocalPos.y + 0.5, 0.0, 1.0);
    float xOff = vLocalPos.x;
    float baseFill = vRest > 0.5 ? 0.17 : (vGhost > 0.5 ? 0.40 : (vAccent > 0.5 ? 0.72 : 0.56));

    // Wall-climbing run-up when water slams sideways + macro slosh tilt dominates over subtle turbulent chop (glass-flat at rest!)
    float wallClimb = pow(abs(xOff) * 2.0, 2.0) * abs(sloshAng) * 0.24;
    float waveChop = (sin(xOff * 9.5 + uTime * 7.2 + sloshAng * 5.0) * 0.58
                    + cos(xOff * 17.0 - uTime * 9.8 + vLocalPos.z * 6.0) * 0.42) * (0.004 + churn * 0.062);
    float surfY = clamp(baseFill + xOff * sloshAng * 1.48 + splashLift * 0.72 + wallClimb + waveChop, 0.05, 0.95);

    float waterMask = smoothstep(surfY + 0.022, surfY - 0.014, yFill);
    float meniscus = exp(-pow((yFill - surfY) / 0.024, 2.0));
    float foamThick = 0.014 + churn * 0.028;
    float foamLine = exp(-pow((yFill - surfY) / foamThick, 2.0))
                   * (0.34 + churn * 0.65 + 0.24 * sin(xOff * 24.0 + uTime * 6.5));
    float glassBase = smoothstep(0.085, 0.0, yFill);

    // Organic jittered ballistic splash droplets & spray flung into the hollow upper air space when popped/shaken!
    float airSpray = 0.0;
    if (yFill > surfY - 0.02 && (churn > 0.06 || splashLift > 0.04)) {
      float aboveH = clamp((yFill - surfY) / max(0.08, 1.0 - surfY), 0.0, 1.0);
      float reach = clamp(churn * 1.18 + max(0.0, splashLift) * 1.45, 0.0, 1.0);
      // Layer 1: larger organic splash beads with per-cell 2D jitter + velocity streak
      vec2 spUv1 = vec2(vUv.x * 11.0 - sloshAng * 3.8, vUv.y * 7.5 - uTime * (2.2 + churn * 2.0));
      vec2 c1 = floor(spUv1);
      vec2 f1 = fract(spUv1) - 0.5;
      float r1 = bHash(c1);
      vec2 j1 = (vec2(bHash(c1 + 19.7), bHash(c1 + 43.1)) - 0.5) * 0.62;
      vec2 d1 = (f1 - j1) * vec2(1.15, 0.82);
      float rad1 = 0.09 + 0.10 * bHash(c1 + 7.3) * (0.6 + churn * 0.6);
      float drop1 = step(0.80 - reach * 0.36, r1) * smoothstep(rad1, rad1 * 0.28, length(d1));
      // Layer 2: finer mist droplets clustered closer to the wave crest
      vec2 spUv2 = vec2(vUv.x * 21.0 - sloshAng * 5.2 + 3.7, vUv.y * 13.0 - uTime * (3.1 + churn * 2.6));
      vec2 c2 = floor(spUv2);
      vec2 f2 = fract(spUv2) - 0.5;
      float r2 = bHash(c2 + 11.1);
      vec2 j2 = (vec2(bHash(c2 + 29.3), bHash(c2 + 61.9)) - 0.5) * 0.68;
      float rad2 = 0.07 + 0.07 * bHash(c2 + 5.1);
      float drop2 = step(0.84 - reach * 0.32, r2) * smoothstep(rad2, rad2 * 0.25, length(f2 - j2));
      float hGate = smoothstep(reach + 0.12, max(0.0, reach - 0.28), aboveH);
      float crestCluster = smoothstep(0.65, 0.0, aboveH);
      airSpray = clamp((drop1 * hGate + drop2 * (hGate * 0.55 + crestCluster * 0.45)), 0.0, 1.0);
    }

    float edgePx = sdRoundedPx(vUv, vSizePx, uCornerRad);
    float edgeMask = smoothstep(-5.5, -0.4, edgePx);
    float bevelRim = 1.0 - smoothstep(0.84, 0.98, abs(N.z));

    // Perturbed water normal scales with real slosh/churn energy (glass-smooth at rest, choppy when shaken!)
    float eps = 0.018;
    float h0 = waterHeight(vUv, uTime, churn);
    float hx = waterHeight(vUv + vec2(eps, 0.0), uTime, churn);
    float hy = waterHeight(vUv + vec2(0.0, eps), uTime, churn);
    float chopScale = 0.34 + churn * 1.15;
    vec3 wN = normalize(N + vec3((h0 - hx) * chopScale, (h0 - hy) * chopScale, 0.0) * waterMask);

    float ndv = max(dot(N, V), 0.0);
    float glassFresnel = 0.08 + 0.92 * pow(1.0 - ndv, 2.8);

    // Underwater volume: rich translucent turquoise-to-deep-cerulean depth + animated caustics + restrained aerated foam
    vec3 refr = refract(-V, wN, 0.75);
    vec2 refrUv = vUv + refr.xy * (0.22 + churn * 0.16);
    float caust = causticWeb(refrUv, uTime);
    float depthT = clamp((surfY - yFill) / max(0.15, surfY), 0.0, 1.0);
    vec3 shallowAqua = vec3(0.18, 0.84, 0.92);
    vec3 deepCerulean = vAccent > 0.5 ? vec3(0.01, 0.40, 0.72) : vec3(0.03, 0.52, 0.76);
    vec3 waterBody = mix(shallowAqua, deepCerulean, depthT * 0.86);
    waterBody += vec3(0.45, 0.90, 0.98) * caust * (0.34 + churn * 0.28);
    float aerate = smoothstep(0.42, 0.88, bNoise(vUv * 22.0 + vec2(sloshAng * 5.0, -uTime * 3.5))) * churn * 0.20;
    waterBody = mix(waterBody, vec3(0.84, 0.96, 1.0), aerate);

    // Rising sparkling micro-bubbles (sparse when calm, active surge when shaken/popped!)
    vec2 bubUv = vec2(vUv.x * 12.0 - sloshAng * 2.0, vUv.y * 9.0 - uTime * (0.65 + churn * 1.8));
    vec2 bCell = floor(bubUv);
    vec2 bJit = (vec2(bHash(bCell + 13.1), bHash(bCell + 37.7)) - 0.5) * 0.55;
    float bRnd = bHash(bCell);
    float bubble = step(0.90 - churn * 0.22, bRnd) * smoothstep(0.18, 0.05, length(fract(bubUv) - 0.5 - bJit)) * waterMask;
    waterBody += vec3(0.90, 0.98, 1.0) * bubble * (0.45 + churn * 0.30);

    // Hollow clear glass air space above waterline + subtle diagonal glass window glint (capped to prevent whiteout!)
    float diagGlint = exp(-pow(((vUv.x * 0.75 - vUv.y * 0.55) + 0.16) / 0.08, 2.0)) * 0.26
                    + exp(-pow(((vUv.x * 0.75 - vUv.y * 0.55) - 0.04) / 0.032, 2.0)) * 0.18;
    vec3 skyRefl = mix(vec3(0.62, 0.86, 0.96), vec3(0.96, 0.92, 0.82), clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    float glassSpec = min(0.45, pow(max(dot(N, H1), 0.0), 110.0) * 0.65 + pow(max(dot(N, H2), 0.0), 64.0) * 0.28);
    float waterSpec = min(0.42, pow(max(dot(wN, H1), 0.0), 80.0) * 0.58) * waterMask;

    vec3 glassShell = mix(vec3(0.66, 0.86, 0.92), skyRefl, 0.44) * (glassFresnel * 0.54 + edgeMask * 0.46 + bevelRim * 0.38 + glassBase * 0.34)
                    + vec3(0.96, 0.97, 0.94) * (glassSpec + diagGlint * (0.30 + 0.22 * (1.0 - waterMask)));

    // Strictly NON-EMISSIVE glass & water + airborne splash droplets + crisp dark glass frame for dense-bar legibility!
    vec3 sprayCol = mix(shallowAqua, vec3(0.92, 0.98, 1.0), 0.48);
    vec3 lit = mix(glassShell * 0.42, waterBody * 0.92, waterMask)
             + glassShell * 0.36
             + sprayCol * airSpray * 0.78
             + vec3(0.76, 0.96, 1.0) * meniscus * 0.30
             + vec3(0.92, 0.98, 1.0) * clamp(foamLine, 0.0, 1.0) * 0.38
             + vec3(0.98, 0.97, 0.90) * waterSpec;
    lit = lit / (1.0 + max(vec3(0.0), lit - 0.86) * 0.70);
    if (vEdited > 0.5) {
      vec3 edCol = editedStripeColor(vUv, vSizePx);
      float edBand = smoothstep(0.18, 0.0, abs(vUv.x - 0.5 + (vUv.y - 0.5) * 0.45)) * 0.65 + smoothstep(-4.2, -1.0, edgePx) * 0.78;
      lit = mix(lit, edCol, clamp(edBand, 0.0, 0.86));
    }
    if (vAccent > 0.5 && vRest < 0.5) {
      float accEdge = smoothstep(-4.0, -1.4, edgePx) * (1.0 - smoothstep(-1.4, 0.0, edgePx));
      lit = mix(lit, uAccentCol, accEdge * 0.82);
    }
    if (vPulse > 0.02) {
      lit = mix(lit, mix(lit, uHighlightCol, 0.45), vPulse * 0.55);
    }
    lit = mix(lit, vec3(0.04, 0.22, 0.32), smoothstep(-2.4, 0.0, edgePx) * 0.68);
    // Smooth 2D -> 3D transition at low depth so 0% -> 100% morphs organically from exact 2D beat color into glass water tank!
    float beachMorph = smoothstep(0.0, 0.35, uDepth);
    vec3 flat2D = vRest > 0.5 ? uAlt2Col * 0.55 : uAlt1Col;
    // Note: Beach vBaseCol carries physics (slosh, splash, churn), so use uMainCol/uAccentCol for the 2D morph!
    flat2D = vRest > 0.5 ? uAlt2Col * 0.55 : (vAccent > 0.5 ? mix(uMainCol, vec3(0.85), 0.45) : uAccentCol);
    lit = mix(flat2D, lit, beachMorph);

    // Upper air chamber stays genuinely transparent glass (~0.16-0.28) except where splash droplets fly through it!
    float airAlpha = clamp(0.16 + airSpray * 0.66 + glassFresnel * 0.34 + edgeMask * 0.44 + bevelRim * 0.34 + diagGlint * 0.18 + glassSpec * 0.22 + (vEdited > 0.5 ? 0.35 : 0.0), 0.16, 0.92);
    float liquidAlpha = clamp(0.76 + glassFresnel * 0.20 + edgeMask * 0.22 + clamp(foamLine, 0.0, 1.0) * 0.18 + glassBase * 0.20, 0.76, 0.98);
    float activeAlpha = mix(1.0, mix(airAlpha, liquidAlpha, waterMask), beachMorph);
    float alpha = vGhost > 0.5 ? clamp(activeAlpha * 0.82, 0.22, 0.84) : activeAlpha;
    if (vGhost > 0.5) lit = mix(lit, vec3(dot(lit, vec3(0.3, 0.59, 0.11))), 0.28) * 0.82;
    fragColor = vec4(lit * alpha, alpha);
    return;

#elif THEME_ID == 11
    vec2 pUv = (vUv - 0.5) * 2.0;
    vec2 diagUv = vec2(pUv.x + pUv.y, pUv.x - pUv.y);
    float starCut = smoothstep(0.06, 0.0, abs(fract(diagUv.x * 2.0) - 0.5))
                  + smoothstep(0.06, 0.0, abs(fract(diagUv.y * 2.0) - 0.5));
    vec2 fCell = floor(diagUv * 2.5);
    vec2 fTilt = (vec2(bHash(fCell), bHash(fCell + 19.3)) - 0.5) * 0.26;
    vec3 cN = normalize(N + vec3(fTilt.x, fTilt.y, 0.0) * (1.0 - step(0.92, abs(N.z)) * 0.55));

    float ndv = max(dot(cN, V), 0.0);
    float fresnel = 0.08 + 0.92 * pow(1.0 - ndv, 2.6);

    vec3 refrR = refract(-V, cN, 0.650);
    vec3 refrG = refract(-V, cN, 0.630);
    vec3 refrB = refract(-V, cN, 0.610);

    vec2 pavR = fract((vUv + refrR.xy * 0.62) * 3.8) - 0.5;
    vec2 pavG = fract((vUv + refrG.xy * 0.62) * 3.8) - 0.5;
    vec2 pavB = fract((vUv + refrB.xy * 0.62) * 3.8) - 0.5;

    float tirR = pow(clamp(1.0 - length(pavR) * 1.9, 0.0, 1.0), 3.0);
    float tirG = pow(clamp(1.0 - length(pavG) * 1.9, 0.0, 1.0), 3.0);
    float tirB = pow(clamp(1.0 - length(pavB) * 1.9, 0.0, 1.0), 3.0);
    vec3 fire = vec3(tirR * 1.15, tirG * 1.08, tirB * 1.25);

    float angPhase = dot(cN, L1) * 9.0 + (pUv.x * 3.2 - pUv.y * 2.4) + uTime * 0.55 + vPulse * 2.2;
    vec3 rainbow = 0.5 + 0.5 * cos(angPhase + vec3(0.0, 2.094, 4.188));
    float bevelMask = 1.0 - smoothstep(0.88, 0.99, abs(N.z));

    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    vec3 H3 = normalize(L3 + V);
    float spec1 = pow(max(dot(cN, H1), 0.0), 110.0) * 2.2;
    float spec2 = pow(max(dot(cN, H2), 0.0), 76.0) * 1.15;
    float spec3 = pow(max(dot(cN, H3), 0.0), 64.0) * 0.85;
    float totalSpec = spec1 + spec2 + spec3;

    vec3 crystalBase = vAccent > 0.5
      ? mix(vec3(0.95, 0.82, 0.42), vec3(1.0, 0.96, 0.86), 0.55)
      : mix(vec3(0.76, 0.82, 0.92), vec3(0.98, 0.95, 0.88), 0.65);

    vec2 eDist = abs(vUv - 0.5);
    float facetEdge = smoothstep(0.41, 0.495, max(eDist.x, eDist.y)) + bevelMask * 0.45 + starCut * 0.25;

    vec3 lit = crystalBase * (0.30 + 0.40 * max(dot(cN, L1), 0.0) + fresnel * 0.44)
             + fire * (0.58 + vPulse * 0.32)
             + rainbow * (bevelMask * 0.46 + fresnel * 0.38) * (0.68 + vPulse * 0.42)
             + vec3(1.0, 0.99, 0.96) * totalSpec * 0.72
             + vec3(0.88, 0.76, 0.42) * clamp(facetEdge, 0.0, 1.0) * 0.38;
    lit = mix(lit, vec3(0.12, 0.12, 0.15), smoothstep(0.455, 0.495, max(eDist.x, eDist.y)) * 0.55);
    if (vEdited > 0.5) {
      vec3 edCol = editedStripeColor(vUv, vSizePx);
      float edEdge = smoothstep(0.35, 0.46, max(eDist.x, eDist.y));
      lit = mix(lit, edCol, clamp(0.42 + edEdge * 0.52, 0.0, 0.90));
    }
    if (vPulse > 0.02) {
      lit = mix(lit, mix(lit, uHighlightCol, 0.38), vPulse * 0.48);
    }

    float fireLum = dot(fire, vec3(0.333));
    float activeAlpha = clamp(0.48 + fresnel * 0.44 + clamp(facetEdge, 0.0, 1.0) * 0.34 + fireLum * 0.36 + totalSpec * 0.45, 0.48, 1.0);
    float alpha = vRest > 0.5 ? clamp(activeAlpha * 0.44, 0.24, 0.48) : (vGhost > 0.5 ? clamp(activeAlpha * 0.66, 0.34, 0.68) : activeAlpha);
    if (vGhost > 0.5) lit *= 0.72;
    fragColor = vec4(lit * alpha, alpha);
    return;

#else
  vec3 base = vBaseCol;
  float specMul = 1.0;
  float matRough = uRough;
  float opticalBoost = 0.0;

#if THEME_ID == 0
    // PISTACHIO: Strictly NON-EMISSIVE Carved Natural Wood & Roasted Pistachio Blocks!
    // Normal = warm natural carved cedar/walnut woodblock; Accent = natural roasted pistachio-green kernel wood inlay; Rest = dark oiled walnut!
    float ring = sin(vUv.x * 20.0 + sin(vUv.y * 8.5) * 1.9 + vLocalPos.z * 12.0) * 0.5 + 0.5;
    float fiber = bNoise(vec2(vUv.x * 64.0, vUv.y * 10.0));
    vec3 timberCol = mix(vec3(0.56, 0.38, 0.21), vec3(0.80, 0.64, 0.42), ring * 0.66 + fiber * 0.34);
    vec3 pistachioCol = mix(vBaseCol * 0.92, vec3(0.46, 0.72, 0.28), 0.36) * (0.86 + 0.24 * (ring * 0.55 + fiber * 0.45));
    vec3 walnutRest = mix(vBaseCol * 0.75, vec3(0.28, 0.19, 0.11), 0.52) * (0.86 + 0.24 * ring);
    vec3 endGrain = mix(vec3(0.32, 0.21, 0.11), vBaseCol * 0.55, 0.38) * (0.85 + 0.25 * fiber);
    float sideMask = 1.0 - smoothstep(0.75, 0.96, abs(N.z));
    // Crisp pistachio nut-shell split crease + roasted green kernel center harmonized with 2D beat color!
    // Per-theme beat physics (#11): nut-shell cracks slightly wider on beat hits/accents revealing more roasted kernel!
    vec2 np = (vUv - 0.5) * vec2(1.15, 1.45);
    float crack = vPulse * 0.085;
    float kernel = smoothstep(0.27 + crack, 0.20 + crack * 0.7, length(np)) * (1.0 - vRest);
    float shellLip = smoothstep(0.32 + crack, 0.26 + crack, length(np)) * (1.0 - kernel) * (1.0 - vRest);
    vec3 harmonizedWood = mix(timberCol, vBaseCol * (0.86 + 0.28 * (ring * 0.6 + fiber * 0.4)), 0.56);
    vec3 faceWood = vRest > 0.5 ? walnutRest : (vAccent > 0.5 ? mix(timberCol, pistachioCol, 0.52) : harmonizedWood);
    faceWood = mix(faceWood, vec3(0.90, 0.80, 0.60), shellLip * 0.70);
    faceWood = mix(faceWood, pistachioCol, kernel * (vAccent > 0.5 ? 0.92 : 0.72));
    base = mix(faceWood, endGrain, sideMask * 0.76);
    specMul = 0.52;
    matRough = 24.0;

#elif THEME_ID == 1
    // SYNTHWAVE: Smoked-Acrylic Translucent Synth Key with Neon Edge Lightpipes & Internal CRT Scanlines
    vec3 refr = refract(-V, N, 0.68);
    float refl = smoothstep(0.38, 0.62, vUv.y + refr.y * 0.48 + N.y * 0.30);
    base = mix(base * 0.72, mix(vec3(1.0, 0.14, 0.72), vec3(0.0, 0.96, 1.0), refl), 0.42);
    float scan = smoothstep(0.22, 0.04, abs(fract((vUv.y + refr.y * 0.22) * 9.0) - 0.5));
    vec2 lp = abs(vUv - 0.5);
    float lightpipe = smoothstep(0.36, 0.42, max(lp.x, lp.y)) * (1.0 - smoothstep(0.43, 0.47, max(lp.x, lp.y)));
    base += vec3(0.0, 0.94, 1.0) * scan * 0.20 + mix(vec3(0.0, 0.98, 1.0), vec3(1.0, 0.18, 0.82), vAccent) * lightpipe * (0.65 + vPulse * 0.6);
    opticalBoost = scan * 0.16 + lightpipe * 0.32;
    specMul = 1.55;

#elif THEME_ID == 2
    // ROBOT (EVA-01): Translucent NERV Entry-Plug / AT-Field Containment Cell with LCL Amber Fluid & Synch Trace
    vec3 refr = refract(-V, N, 0.65);
    vec2 rp = (vUv - 0.5 + refr.xy * 0.28) * 2.0;
    float ang = atan(rp.y, rp.x) + uTime * 0.38;
    float oct = cos(floor(0.5 + ang / 0.785398) * 0.785398 - ang) * length(rp);
    float atRings = smoothstep(0.08, 0.0, abs(fract(oct * 3.8 - uTime * 0.45) - 0.5) - 0.06);
    vec2 g = abs(fract(vUv * 3.0) - 0.5);
    float seam = smoothstep(0.44, 0.49, max(g.x, g.y));
    float synchWave = exp(-pow((vUv.y - 0.5 - sin(vUv.x * 16.0 - uTime * 8.0) * (0.06 + vPulse * 0.14)) / 0.032, 2.0));
    base = mix(base, vec3(0.95, 0.48, 0.08), 0.36);
    base += vec3(1.0, 0.62, 0.14) * atRings * (0.52 + vPulse * 0.55);
    base += vec3(0.52, 1.0, 0.18) * (seam * (vAccent > 0.5 ? 0.62 : 0.28) + synchWave * (0.22 + vPulse * 0.75));
    opticalBoost = atRings * 0.28 + seam * 0.18 + synchWave * 0.22;
    specMul = 1.45;

#elif THEME_ID == 3
    // SPIDER: Opaque Raised Spider-Suit Textured Tile with Glossy Black 3D Webbing Ridges & Metallic Bevels
    vec2 wp = (vUv - 0.5) * 2.0;
    float wr = length(wp);
    float wang = atan(wp.y, wp.x);
    float spoke = smoothstep(0.075, 0.015, abs(fract(wang * 1.2732 + 0.25) - 0.5) * max(0.35, wr));
    float ringWeb = smoothstep(0.055, 0.012, abs(fract(wr * 3.2) - 0.5));
    float webLine = clamp(max(spoke, ringWeb), 0.0, 1.0);
    vec2 h = fract(vUv * vec2(14.0, 10.0)) - 0.5;
    float weave = smoothstep(0.36, 0.12, length(h));
    base *= (0.86 + 0.18 * weave);
    base = mix(base, vec3(0.07, 0.08, 0.12), webLine * 0.76);
    specMul = 1.28 + webLine * 0.65;

#elif THEME_ID == 4
    // AUTOMATA: YoRHa Plug-in Chip Installation Matrix!
    // Rest = empty recessed dark motherboard socket; Active = matte beige memory cartridge with PCB pins & ♦ cost pips!
    vec2 fUv = vUv;
    float bezel = smoothstep(0.44, 0.485, max(abs(fUv.x - 0.5), abs(fUv.y - 0.5)));
    if (vRest > 0.5) {
      vec3 slotBg = vec3(0.20, 0.19, 0.16);
      float slotCross = smoothstep(0.018, 0.0, abs(fUv.x - 0.5)) * step(abs(fUv.y - 0.5), 0.16)
                      + smoothstep(0.018, 0.0, abs(fUv.y - 0.5)) * step(abs(fUv.x - 0.5), 0.16);
      float slotInner = smoothstep(0.36, 0.40, max(abs(fUv.x - 0.5), abs(fUv.y - 0.5))) * (1.0 - bezel);
      base = mix(slotBg, vec3(0.36, 0.34, 0.28), clamp(slotCross * 0.45 + slotInner * 0.55, 0.0, 1.0));
      base = mix(base, vec3(0.12, 0.11, 0.09), bezel * 0.85);
    } else {
      float brush = (bNoise(vec2(fUv.x * 8.0, fUv.y * 64.0)) - 0.5) * 0.05;
      vec3 chipBody = mix(vec3(0.84, 0.81, 0.71), vec3(0.76, 0.73, 0.62), fUv.y * 0.45) + brush;
      // Left-edge segmented gold/olive PCB connector pins
      float pinZone = step(fUv.x, 0.14) * step(0.10, fUv.y) * step(fUv.y, 0.90);
      float pinTooth = step(0.35, fract(fUv.y * 6.0));
      vec3 pinCol = mix(vec3(0.32, 0.30, 0.25), vec3(0.74, 0.64, 0.36), pinTooth);
      base = mix(chipBody, pinCol, pinZone * 0.88);
      // Recessed memory circuit header stripe
      float headerBar = step(0.17, fUv.x) * step(fUv.x, 0.92) * smoothstep(0.025, 0.0, abs(fUv.y - 0.74));
      base = mix(base, vec3(0.28, 0.26, 0.22), headerBar * 0.65);
      // Top-right diamond memory-cost pip ♦ (double diamond on Accents!)
      vec2 d1 = (fUv - vec2(0.82, 0.84)) * vec2(1.0, 1.0);
      float dia1 = smoothstep(0.068, 0.048, abs(d1.x) + abs(d1.y));
      vec2 d2 = (fUv - vec2(0.68, 0.84)) * vec2(1.0, 1.0);
      float dia2 = smoothstep(0.068, 0.048, abs(d2.x) + abs(d2.y)) * vAccent;
      vec3 pipCol = vAccent > 0.5 ? vec3(0.76, 0.26, 0.20) : vec3(0.27, 0.25, 0.21);
      base = mix(base, pipCol, clamp(dia1 + dia2, 0.0, 1.0));
      // Bottom equipped LED indicator bar + diagnostic bus-scanline flash on beat hit!
      float ledBar = step(0.20, fUv.x) * step(fUv.x, 0.88) * step(0.10, fUv.y) * step(fUv.y, 0.19);
      vec3 ledCol = vAccent > 0.5 ? vec3(0.86, 0.28, 0.20) : vec3(0.36, 0.34, 0.28);
      base = mix(base, ledCol * (1.0 + vPulse * 0.9), ledBar);
      float busScan = exp(-pow((fUv.x - fract(uTime * 1.6)) / 0.07, 2.0)) * vPulse;
      base += vec3(0.96, 0.84, 0.56) * busScan * 0.45;
      base = mix(base, vec3(0.24, 0.22, 0.19), bezel * 0.88);
    }
    specMul = 0.72;

#elif THEME_ID == 5
    // ICE CREAM: Ultra-Glossy Melting Dipped Ice-Cream Glaze Dripping Over Waffle/Wafer + Candy Sprinkles!
    // Per-theme beat physics (#11): viscous glaze stretches downward smoothly on beat hits!
    float dripCurve = 0.52 - vPulse * 0.14
      + 0.16 * sin(vUv.x * 16.0 + 0.5)
      + 0.09 * sin(vUv.x * 29.0 - 1.3)
      + 0.05 * cos(vUv.x * 46.0 + 0.4);
    float glazeMask = smoothstep(dripCurve - 0.035, dripCurve + 0.025, vUv.y);
    float dripShadow = smoothstep(dripCurve - 0.095, dripCurve - 0.02, vUv.y) * (1.0 - glazeMask);
    // Waffle / chocolate-sandwich wafer base underneath the melted drips
    vec2 wf = abs(fract(vec2(vUv.x + vUv.y, vUv.x - vUv.y) * 5.5) - 0.5);
    float wfGrid = smoothstep(0.14, 0.04, min(wf.x, wf.y));
    vec3 waferCol = vRest > 0.5
      ? mix(vec3(0.36, 0.22, 0.13), vec3(0.24, 0.13, 0.07), wfGrid)
      : mix(vec3(0.86, 0.68, 0.42), vec3(0.62, 0.40, 0.18), wfGrid * 0.65);
    waferCol *= (1.0 - dripShadow * 0.36);
    // Lush glossy melted ice-cream scoop glaze on top + bright candy sprinkles
    vec3 glazeCol = mix(vBaseCol, vec3(1.0, 0.96, 0.98), 0.16);
    vec2 spCell = floor(vUv * vec2(14.0, 8.0));
    float spRnd = bHash(spCell);
    if (spRnd > 0.78 && glazeMask > 0.5) {
      vec2 sf = fract(vUv * vec2(14.0, 8.0)) - 0.5;
      float sAng = spRnd * 6.283;
      vec2 rsf = vec2(sf.x * cos(sAng) - sf.y * sin(sAng), sf.x * sin(sAng) + sf.y * cos(sAng));
      if (abs(rsf.x) < 0.26 && abs(rsf.y) < 0.09) {
        glazeCol = 0.56 + 0.44 * cos(spRnd * 22.0 + vec3(0.0, 2.09, 4.18));
      }
    }
    // Wet liquid sheen ribbon right along the top curve & bottom tip of each drip (crisp pinpoint gloss, ZERO whiteout!)
    float wetArc = exp(-pow((vUv.y - 0.84) / 0.068, 2.0)) * smoothstep(0.46, 0.12, abs(vUv.x - 0.5)) * glazeMask;
    float dripBeadSheen = exp(-pow((vUv.y - (dripCurve + 0.04)) / 0.028, 2.0)) * glazeMask * 0.28;
    base = mix(waferCol, glazeCol * 0.86, glazeMask);
    base += vec3(0.98, 0.96, 0.98) * (wetArc * 0.22 + dripBeadSheen * 0.14);
    specMul = mix(0.16, 0.58, glazeMask);
    matRough = mix(22.0, 96.0, glazeMask);

#elif THEME_ID == 6
    // HELLO KITTY: Plush Furry 3D Buttons! (Soft convex pillow dome + micro-fur pile + velvety fuzz rim + 4 stitched buttonholes)
    vec2 bp = vUv - 0.5;
    float br = length(bp);
    // Soft puffy button dome normal perturbation for plush rounded volume
    N = normalize(N + vec3(bp.x, bp.y, 0.0) * 0.72 * smoothstep(0.52, 0.08, br));
    // Multi-directional micro-fur fiber texture
    float fur1 = bNoise(vUv * vec2(54.0, 16.0) + vec2(0.0, sin(vUv.x * 18.0) * 1.4));
    float fur2 = bNoise(vUv * vec2(18.0, 56.0) + vec2(cos(vUv.y * 18.0) * 1.4, 0.0));
    float furGrain = (fur1 * 0.55 + fur2 * 0.45) - 0.5;
    vec3 plushCol = mix(base, vec3(1.0, 0.86, 0.93), 0.24) * (1.0 + furGrain * 0.22);
    // Velvety grazing-angle "peach fuzz" sheen halo (classic plush fabric rim scatter!)
    float fuzzRim = pow(1.0 - max(dot(N, V), 0.0), 2.1);
    plushCol = mix(plushCol, vec3(1.0, 0.95, 0.98), fuzzRim * 0.58);
    // Soft stitched outer button ridge ring
    float rimGroove = exp(-pow((br - 0.36) / 0.032, 2.0));
    plushCol = mix(plushCol, vec3(0.86, 0.32, 0.58), rimGroove * 0.34);
    // 4 stitched buttonhole dimples + criss-cross thread stitch in the center!
    vec2 bh = abs(bp) - vec2(0.095, 0.095);
    float hole = smoothstep(0.044, 0.022, length(bh));
    float threadX = smoothstep(0.018, 0.005, abs(bp.x - bp.y)) * step(br, 0.135);
    float threadY = smoothstep(0.018, 0.005, abs(bp.x + bp.y)) * step(br, 0.135);
    float stitchCross = clamp(threadX + threadY, 0.0, 1.0);
    plushCol = mix(plushCol, vec3(0.68, 0.18, 0.42), hole * 0.72);
    plushCol = mix(plushCol, vAccent > 0.5 ? vec3(1.0, 0.22, 0.46) : vec3(1.0, 0.97, 0.99), stitchCross * 0.88);
    base = plushCol;
    specMul = 0.22;
    matRough = 12.0;

#elif THEME_ID == 8
    // DARK: Deep-Space Obsidian Glass Lenses with Tilt-Parallax Star-Clusters & Swirling Nebula Wisps
    vec3 refr = refract(-V, N, 0.66);
    vec2 tiltShift = clamp(uCamTilt / 145.0, -1.0, 1.0) * 0.18;
    vec2 starUv = vUv + refr.xy * 0.42 + tiltShift;
    base = max(base, vec3(0.07, 0.13, 0.28));
    float neb = bNoise(starUv * 5.5 + vec2(uTime * 0.12, -uTime * 0.08));
    base = mix(base, vec3(0.20, 0.36, 0.78), neb * 0.46);
    base = mix(base, vec3(0.58, 0.26, 0.78), smoothstep(0.58, 0.88, neb) * 0.38);
    vec2 sc = floor(starUv * 18.0);
    float sr = bHash(sc);
    if (sr > 0.84) {
      float tw = 0.65 + 0.35 * sin(uTime * 3.2 + sr * 40.0);
      float sGlow = smoothstep(0.32, 0.0, length(fract(starUv * 18.0) - 0.5));
      base += mix(vec3(0.68, 0.90, 1.0), vec3(1.0, 0.92, 0.58), fract(sr * 17.0)) * tw * sGlow * 1.15;
      opticalBoost += sGlow * 0.32;
    }
    specMul = 1.55;

#elif THEME_ID == 9
    // GUNDAM: Opaque Weathered Mobile-Suit Armor Plate with Panel Seams, Hex Bolts, Hazard Ticks & Edge Paint Wear
    float panel = smoothstep(0.022, 0.0, abs(vUv.x - 0.22)) + smoothstep(0.022, 0.0, abs(vUv.y - 0.78));
    vec2 corner = min(abs(vUv - 0.12), abs(vUv - 0.88));
    float bolt = smoothstep(0.045, 0.02, length(corner));
    float edgeWear = smoothstep(0.38, 0.49, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5))) * step(0.56, bNoise(vUv * 26.0));
    float hazBand = step(vUv.y, 0.14) * step(0.24, vUv.x) * step(vUv.x, 0.86) * step(0.5, fract((vUv.x + vUv.y) * 14.0));
    base = mix(base, vec3(0.18, 0.24, 0.32), clamp(panel * 0.58 + bolt * 0.48, 0.0, 0.88));
    // Per-theme beat physics (#11): brief warm amber hydraulic cooling-vent seam flash on recoil hit
    base = mix(base, vec3(0.96, 0.58, 0.16), clamp(panel * vPulse * 0.65, 0.0, 0.65));
    base = mix(base, vec3(0.95, 0.76, 0.12), hazBand * (vAccent > 0.5 ? 0.72 : 0.24));
    base = mix(base, vec3(0.58, 0.62, 0.68), edgeWear * 0.45);

#elif THEME_ID == 10
    vec3 refr = refract(-V, N, 0.66);
    vec2 prUv = (vUv + refr.xy * 0.25) * vec2(10.0, 6.0);
    vec2 pCell = floor(prUv);
    vec2 pf = fract(prUv) - 0.5;
    float triFacet = abs(pf.x) + abs(pf.y);
    float facetTilt = bHash(pCell);
    float retroFlash = pow(max(0.0, dot(normalize(N + vec3((facetTilt - 0.5) * 0.6, (fract(facetTilt * 7.3) - 0.5) * 0.6, 0.0)), normalize(L1 + V))), 12.0);
    float prismGrid = smoothstep(0.46, 0.36, triFacet);
    base = mix(base * 0.84, base * 1.18, prismGrid * 0.75);
    base += vec3(0.95, 1.0, 0.32) * retroFlash * (0.65 + vPulse * 0.5);
    opticalBoost = retroFlash * 0.28 + (1.0 - prismGrid) * 0.12;
    specMul = 1.50;

#elif THEME_ID == 12
    // PASTEL: Strictly NON-EMISSIVE, OPAQUE Heavy Cold-Press Watercolor Paper Tiles!
    // Real matte paper fiber tooth + soft pigment watercolor edge-pooling + crisp paper-deckle border (ZERO glow, ZERO glass!)
    float pTooth = bNoise(vUv * 42.0) * 0.55 + bNoise(vUv * 18.0 + vec2(4.2, 1.7)) * 0.45;
    float wash = bNoise(vUv * 5.2 + vec2(vLocalPos.x * 1.4, vLocalPos.y * 1.4));
    vec2 pEdge = abs(vUv - 0.5);
    float edgePool = smoothstep(0.28, 0.47, max(pEdge.x, pEdge.y));
    vec3 paperBase = mix(vec3(0.95, 0.93, 0.94), base * 0.90, 0.62 + wash * 0.24);
    // Subtle deeper watercolor pigment pooling right near the wet paper margins
    vec3 poolTint = base * 0.72;
    base = mix(paperBase, poolTint, edgePool * 0.46) * (0.93 + 0.12 * pTooth);
    specMul = 0.05;
    matRough = 10.0;

#elif THEME_ID == 13
    // COLORBLIND: Matte Architectural Drafting Block with Redundant Embossed Geometric Beat-State Symbols!
    float dLine = smoothstep(0.06, 0.0, abs(fract((vUv.x + vUv.y) * 6.0) - 0.5));
    base = mix(base, base * 1.12, dLine * 0.28);
    vec2 cp = vUv - 0.5;
    float sym = 0.0;
    if (vRest > 0.5) {
      // Hollow recessed outline square for Rest
      float box = max(abs(cp.x), abs(cp.y));
      sym = smoothstep(0.18, 0.15, box) * smoothstep(0.10, 0.13, box);
    } else if (vAccent > 0.5) {
      // Bold embossed diamond for Accent
      sym = smoothstep(0.22, 0.18, abs(cp.x) + abs(cp.y));
    } else {
      // Crisp embossed circle dot for normal beats
      sym = smoothstep(0.15, 0.12, length(cp));
    }
    base = mix(base, vRest > 0.5 ? vec3(0.15, 0.18, 0.24) : vec3(0.98, 0.99, 1.0), sym * 0.65);

#elif THEME_ID == 16
    vec3 refr = refract(-V, N, 0.74);
    float iceCrack = smoothstep(0.07, 0.0, abs(bNoise((vUv + refr.xy * 0.32) * 7.5) - 0.5));
    base = mix(base, vec3(0.86, 0.99, 0.98), iceCrack * 0.42);
    vec2 dewGrid = vUv * vec2(8.0, 6.0);
    vec2 dewId = floor(dewGrid);
    vec2 dewF = fract(dewGrid) - 0.5;
    float hasDew = step(0.56, bHash(dewId));
    float dDist = length(dewF);
    float dewMask = smoothstep(0.24, 0.16, dDist) * hasDew;
    float dewSpec = smoothstep(0.11, 0.02, length(dewF - vec2(-0.07, 0.07))) * hasDew;
    base = mix(base, base * 0.80, smoothstep(0.26, 0.20, dDist) * (1.0 - dewMask) * hasDew * 0.5);
    base += vec3(0.96, 1.0, 1.0) * (dewMask * 0.18 + dewSpec * 0.85);
    opticalBoost = iceCrack * 0.20 + dewMask * 0.24;
    specMul = 1.45;

#elif THEME_ID == 17
    // RANDOM: Tactile Impasto Oil-Canvas Relief Block
    float stroke1 = bNoise(vec2(vUv.x * 26.0, vUv.y * 6.0));
    float stroke2 = bNoise(vec2(vUv.x * 8.0, vUv.y * 28.0));
    float weave = (sin(vUv.x * 38.0) * sin(vUv.y * 38.0)) * 0.05;
    base *= (0.90 + 0.18 * stroke1 + 0.08 * stroke2 + weave);
#endif

  // Smooth 2D -> 3D material transition as depth slider moves 0% -> 100%!
  // At low depth, beats match 2D colors verbatim and organically grow 3D material relief & shading!
  float matMorph = smoothstep(0.0, 0.38, uDepth);
  base = mix(vBaseCol, base, matMorph);

  // Beat Edit (custom sound override) — unmistakable 4-color diagonal ribbon matching 2D .beat-square.beat-edited!
  if (vEdited > 0.5 && vRest < 0.5) {
    vec3 edStripe = editedStripeColor(vUv, vSizePx);
    base = mix(base, edStripe, 0.76);
  }
  // Playing beat highlight unified with 2D --HighlightedBeatColor!
  if (vPulse > 0.02 && vRest < 0.5) {
    base = mix(base, uHighlightCol, vPulse * 0.42);
  }

  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0);
  float diff3 = max(dot(N, L3), 0.0);

#if THEME_ID == 14 || THEME_ID == 15
  diff1 = diff1 > 0.62 ? 1.0 : diff1 > 0.26 ? 0.58 : 0.24;
  diff2 *= 0.30;
#endif

  vec3 H = normalize(L1 + V);
  float rawSpec = pow(max(dot(N, H), 0.0), matRough) * uSpecStr * specMul;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);

// ============================================================================
// PHYSICAL vs EMISSIVE LIGHTING SPLIT:
// Only inherently light-emitting themes (1=Synthwave, 2=Robot/EVA, 8=Dark Stars, 10=Hi-Vis)
// generate self-emission! ALL physical materials (wood, paper, ice cream, plush, armor,
// fabric, ink, stone, ice, chip cartridges) reflect natural ambient/key light ONLY with ZERO glow!
// ============================================================================
#if THEME_ID == 1 || THEME_ID == 2 || THEME_ID == 8 || THEME_ID == 10
  float spec = min(rawSpec, 0.44);
  vec3 lit = base * (0.34 + diff1 * 0.46 * uKeyCol + diff2 * 0.20 * uFillCol + diff3 * 0.12 * uRimCol)
           + uKeyCol * spec * 0.55
           + uRimCol * fresnel * (0.32 + vPulse * 0.36)
           + base * (vEmissive * 0.24 + vPulse * 0.20 + uAudio * 0.05);
#else
  float spec = min(rawSpec, 0.36);
  float natShade = 0.56 + diff1 * 0.32 + diff2 * 0.11 + diff3 * 0.04;
  vec3 lightTint = mix(vec3(1.0), uKeyCol, 0.26);
  // Modest non-emissive bounce/contrast emphasis on beat hit without blowing out into white light!
  float hitCrisp = 1.0 + vPulse * 0.12;
  vec3 lit = base * natShade * lightTint * hitCrisp
           + mix(vec3(1.0), uKeyCol, 0.45) * spec * 0.48;
#endif
  // Gentle filmic highlight rolloff so NO beat column ever clips to blown-out white under direct specular!
  lit = lit / (1.0 + max(vec3(0.0), lit - 0.84) * 0.72);

#if THEME_ID == 14 || THEME_ID == 15
  {
    float inkAmt = 0.55 + 0.45 * uDepth;
    vec2 rotUv = vec2(vUv.x + vUv.y, vUv.x - vUv.y);
    float shadeMask = clamp((1.0 - diff1) * 1.15 + vRest * 0.55, 0.0, 1.0);
#if THEME_ID == 15
    float h1 = smoothstep(0.22, 0.06, abs(fract(rotUv.x * 11.0) - 0.5));
    float h2 = smoothstep(0.22, 0.06, abs(fract(rotUv.y * 11.0) - 0.5));
    float dotFreq = 14.0;
#else
    float h1 = smoothstep(0.22, 0.06, abs(fract(rotUv.x * 8.5) - 0.5));
    float h2 = smoothstep(0.22, 0.06, abs(fract(rotUv.y * 8.5) - 0.5));
    float dotFreq = 9.5;
#endif
    float crossHatch = clamp(h1 * smoothstep(0.18, 0.50, shadeMask) + h2 * smoothstep(0.48, 0.82, shadeMask), 0.0, 1.0);
    float dotRad = (0.20 + 0.16 * shadeMask) * inkAmt;
    float benDay = smoothstep(dotRad + 0.04, dotRad - 0.04, length(fract(rotUv * dotFreq) - 0.5));
#if THEME_ID == 15
    float lum = dot(base, vec3(0.299, 0.587, 0.114));
    if (lum < 0.28) {
      lit = max(lit, vec3(0.16, 0.16, 0.20));
      float litMask = smoothstep(0.30, 0.85, diff1);
      lit = mix(lit, vec3(0.92, 0.92, 0.94), clamp((benDay * 0.42 + h1 * 0.34 * litMask) * inkAmt, 0.0, 0.72));
    } else {
      lit = mix(lit, vec3(0.05, 0.05, 0.07), clamp(crossHatch * 0.62 * inkAmt + benDay * 0.34 * inkAmt, 0.0, 0.82));
    }
#else
    lit = mix(lit, vec3(0.05, 0.05, 0.07), clamp(crossHatch * 0.62 * inkAmt + benDay * 0.28 * inkAmt, 0.0, 0.82));
#endif
  }
#endif

  // Exact pixel-locked rounded-rectangle SDF border matching 2D CSS border-radius!
  float edgePx = sdRoundedPx(vUv, vSizePx, uCornerRad);
  float border = smoothstep(-3.2, -0.3, edgePx);
#if THEME_ID == 14 || THEME_ID == 15
  float thickBorder = smoothstep(-4.0, -1.0, edgePx);
  lit = mix(lit, vec3(0.04, 0.04, 0.06), thickBorder * 0.98);
#elif THEME_ID == 1 || THEME_ID == 2 || THEME_ID == 8 || THEME_ID == 10
  // Emissive themes: controlled neon/accent rim inside a crisp dark outer separator following the exact rounded contour!
  float innerRim = smoothstep(-4.4, -2.0, edgePx) * (1.0 - smoothstep(-1.8, -0.2, edgePx));
  float outerSep = smoothstep(-1.8, -0.1, edgePx);
  vec3 edgeCol = vAccent > 0.5 ? uAccentCol : mix(uFillCol, uRimCol, 0.45);
  lit = mix(lit, edgeCol * (0.95 + vPulse * 0.38), innerRim * (vRest > 0.5 ? 0.32 : 0.72));
  lit = mix(lit, vec3(0.04, 0.04, 0.08), outerSep * 0.78);
#else
  // Physical non-emissive themes: clean shadowed bevel edges + unified 2D Accent / Edited rims along exact rounded corners!
  float outerSep = smoothstep(-2.4, -0.1, edgePx);
  if (vEdited > 0.5 && vRest < 0.5) {
    float edRing = smoothstep(-4.2, -1.4, edgePx) * (1.0 - smoothstep(-1.4, 0.0, edgePx));
    lit = mix(lit, uAlt2Col, edRing * 0.92);
  } else if (vAccent > 0.5 && vRest < 0.5) {
    float accRing = smoothstep(-4.2, -1.4, edgePx) * (1.0 - smoothstep(-1.4, 0.0, edgePx));
    lit = mix(lit, uAccentCol, accRing * 0.86);
  }
  lit *= (1.0 - outerSep * 0.34);
#endif

  if (vGhost > 0.5) {
    float gLum = dot(lit, vec3(0.299, 0.587, 0.114));
    lit = mix(lit, vec3(gLum), 0.38) * 0.74;
    float dash = step(0.5, fract((vUv.x + vUv.y) * 9.0));
    lit = mix(lit, vec3(0.22), border * dash * 0.42);
  }
#if THEME_ID == 1 || THEME_ID == 2 || THEME_ID == 8 || THEME_ID == 10 || THEME_ID == 16
#if THEME_ID == 8
  float baseA = 0.62;
#elif THEME_ID == 2
  float baseA = 0.64;
#elif THEME_ID == 10
  float baseA = 0.68;
#elif THEME_ID == 16
  float baseA = 0.70;
#else
  float baseA = 0.66;
#endif
  float optA = clamp(baseA + fresnel * 0.28 + border * 0.30 + spec * 0.20 + opticalBoost * 0.85, baseA, 0.98);
  float alpha = vRest > 0.5 ? clamp(optA * 0.48, 0.28, 0.50) : (vGhost > 0.5 ? clamp(optA * 0.72, 0.42, 0.76) : optA);
#elif THEME_ID == 14 || THEME_ID == 15
  float alpha = vRest > 0.5 ? 0.94 : (vGhost > 0.5 ? 0.88 : 1.0);
#else
  float alpha = vRest > 0.5 ? 0.76 : (vGhost > 0.5 ? 0.86 : 1.0);
#endif
  fragColor = vec4(lit * alpha, alpha);
#endif
}`;

/* ============================================================================
 * GLSL SHADERS — Per-Bar Additive Theme Flair Bursts, Scanners & Theme-Native Playhead Travelers
 * ========================================================================== */
const FLAIR_VS = `#version 300 es
precision highp float;
const vec2 QUAD[4] = vec2[4](vec2(-1.0,-1.0), vec2(1.0,-1.0), vec2(-1.0,1.0), vec2(1.0,1.0));
layout(location = 0) in vec4 iData;  // cx, cy, size, life
layout(location = 1) in vec4 iColor; // r, g, b, flairType (0-4=burst,5=scannerBar,6-11=themeTravelers)
uniform vec2 uRes;
out vec2 vLocal;
out vec3 vCol;
out float vLife;
out float vType;
void main() {
  vec2 q = QUAD[gl_VertexID];
  vLocal = q;
  vCol = iColor.rgb;
  vLife = iData.w;
  vType = iColor.a;
  vec2 aspectScale = (vType > 4.5 && vType < 5.5) ? vec2(4.0, iData.z) : vec2(iData.z, iData.z);
  vec2 px = iData.xy + q * aspectScale;
  vec2 ndc = (px / max(vec2(1.0), uRes)) * 2.0;
  gl_Position = vec4(ndc.x, ndc.y, 0.0, 1.0);
}`;

const FLAIR_FS = `#version 300 es
precision highp float;
in vec2 vLocal;
in vec3 vCol;
in float vLife;
in float vType;
out vec4 fragColor;
void main() {
  float r = length(vLocal);
  float a = 0.0;
  if (vType > 5.5) {
    // Theme-Native 3D Playhead Travelers (#15): crisp sculpted glyphs with clean dark outline for readability
    float fillM = 0.0;
    float rimM = 0.0;
    if (vType > 10.5) {
      // 11: 4-point star charm / golden firefly orb (Hello Kitty, Pistachio, Dark, Tuxedo, Pastel, etc.)
      float s4 = pow(abs(vLocal.x), 0.62) + pow(abs(vLocal.y), 0.62);
      fillM = smoothstep(0.76, 0.56, s4);
      rimM = smoothstep(0.92, 0.72, s4) * (1.0 - fillM);
    } else if (vType > 9.5) {
      // 10: Octagonal AT-Field emblem (Robot / EVA)
      float ang = atan(vLocal.y, vLocal.x) + vLife * 1.4;
      float oct = cos(floor(0.5 + ang / 0.785398) * 0.785398 - ang) * r;
      fillM = smoothstep(0.14, 0.04, abs(oct - 0.56)) + smoothstep(0.28, 0.14, r) * 0.75;
      rimM = smoothstep(0.76, 0.62, oct) * (1.0 - clamp(fillM, 0.0, 1.0)) * 0.55;
    } else if (vType > 8.5) {
      // 9: Skipping glossy water/glaze droplet (Beach, Ice Cream, Arizona)
      vec2 dp = vLocal;
      dp.x *= mix(1.55, 0.92, clamp((dp.y + 0.65) * 0.75, 0.0, 1.0));
      float d = length(dp + vec2(0.0, 0.10));
      fillM = smoothstep(0.68, 0.50, d);
      rimM = smoothstep(0.84, 0.66, d) * (1.0 - fillM);
    } else if (vType > 7.5) {
      // 8: Spider-silk 6-spoke zip node (Spider)
      float ang = atan(vLocal.y, vLocal.x);
      float hex = cos(floor(0.5 + ang / 1.0472) * 1.0472 - ang) * r;
      float spokes = smoothstep(0.14, 0.03, abs(sin(ang * 3.0)) * r) * step(r, 0.76);
      fillM = clamp(smoothstep(0.32, 0.18, r) + smoothstep(0.10, 0.03, abs(hex - 0.58)) + spokes * 0.7, 0.0, 1.0);
      rimM = smoothstep(0.84, 0.66, hex) * (1.0 - fillM) * 0.6;
    } else if (vType > 6.5) {
      // 7: YoRHa Pod / Gundam hexagonal tactical reticle
      float ang = atan(vLocal.y, vLocal.x);
      float hex = cos(floor(0.5 + ang / 1.0472) * 1.0472 - ang) * r;
      float cross = (smoothstep(0.09, 0.02, abs(vLocal.x)) + smoothstep(0.09, 0.02, abs(vLocal.y))) * step(0.24, r) * step(r, 0.80);
      fillM = clamp(smoothstep(0.10, 0.03, abs(hex - 0.58)) + smoothstep(0.22, 0.12, r) + cross * 0.7, 0.0, 1.0);
      rimM = smoothstep(0.76, 0.62, hex) * (1.0 - fillM) * 0.65;
    } else {
      // 6: Lightcycle diamond spark (Synthwave, Hi-Vis)
      float dia = abs(vLocal.x) * 0.85 + abs(vLocal.y) * 1.15;
      fillM = smoothstep(0.72, 0.44, dia);
      rimM = smoothstep(0.92, 0.68, dia) * (1.0 - fillM);
    }
    a = clamp(fillM + rimM, 0.0, 0.96) * vLife;
    if (a < 0.01) discard;
    float spec = smoothstep(0.34, 0.06, length(vLocal - vec2(-0.16, 0.20))) * fillM;
    vec3 bodyCol = mix(vec3(0.08, 0.09, 0.12), vCol + vec3(0.32) * spec, clamp(fillM / max(0.01, fillM + rimM), 0.0, 1.0));
    fragColor = vec4(bodyCol, a);
    return;
  }
  if (vType > 4.5) {
    a = (1.0 - abs(vLocal.x)) * (1.0 - pow(abs(vLocal.y), 4.0)) * 0.90;
  } else if (vType > 3.5) {
    float s = max(exp(-abs(vLocal.x) * 9.0) * exp(-abs(vLocal.y) * 2.2),
                  exp(-abs(vLocal.y) * 9.0) * exp(-abs(vLocal.x) * 2.2));
    a = s * vLife;
  } else if (vType > 2.5) {
    float ang = atan(vLocal.y, vLocal.x);
    float hex = cos(floor(0.5 + ang / 1.0472) * 1.0472 - ang) * r;
    a = smoothstep(0.08, 0.0, abs(hex - 0.72)) * vLife;
  } else if (vType > 1.5) {
    float ang = atan(vLocal.y, vLocal.x) + (1.0 - vLife) * 0.8;
    float oct = cos(floor(0.5 + ang / 0.785398) * 0.785398 - ang) * r;
    a = smoothstep(0.11, 0.0, abs(oct - 0.76)) * vLife;
  } else if (vType > 0.5) {
    float d1 = abs(vLocal.x + vLocal.y) * 0.707;
    float d2 = abs(vLocal.x - vLocal.y) * 0.707;
    a = max(exp(-d1 * 12.0), exp(-d2 * 12.0)) * smoothstep(1.0, 0.15, r) * vLife;
  } else {
    a = smoothstep(0.12, 0.0, abs(r - 0.76)) * vLife;
  }
  if (a < 0.01) discard;
  fragColor = vec4(vCol * (1.25 + (1.0 - vLife) * 0.4), clamp(a, 0.0, 0.96));
}`;

/* ============================================================================
 * GLSL SHADERS — Hybrid GPU Card-Chassis Soft Directional Cast Shadows (#20)
 * ========================================================================== */
const SHADOW_VS = `#version 300 es
precision highp float;
const vec2 QUAD[4] = vec2[4](vec2(-1.0,-1.0), vec2(1.0,-1.0), vec2(-1.0,1.0), vec2(1.0,1.0));
layout(location = 0) in vec4 iRect;  // docCx, docCy (CSS px in document space), halfW, halfH
layout(location = 1) in vec4 iStyle; // radiusPx, blurPx, alpha, unused
uniform vec2 uCssRes;
uniform vec2 uOffset;
uniform float uScrollY;
out vec2 vLocalPx;
out vec2 vHalfPx;
out float vRadPx;
out float vBlurPx;
out float vAlpha;
void main() {
  vec2 q = QUAD[gl_VertexID];
  float pad = iStyle.y * 2.1 + 4.0;
  vec2 halfExt = iRect.zw + vec2(pad);
  vec2 posCss = vec2(iRect.x, iRect.y - uScrollY) + uOffset + q * halfExt;
  vec2 ndc = vec2((posCss.x / max(1.0, uCssRes.x)) * 2.0 - 1.0, 1.0 - (posCss.y / max(1.0, uCssRes.y)) * 2.0);
  vLocalPx = q * halfExt;
  vHalfPx = iRect.zw;
  vRadPx = iStyle.x;
  vBlurPx = max(2.0, iStyle.y);
  vAlpha = iStyle.z;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision highp float;
in vec2 vLocalPx;
in vec2 vHalfPx;
in float vRadPx;
in float vBlurPx;
in float vAlpha;
uniform vec3 uShadowCol;
out vec4 fragColor;
void main() {
  float r = min(vRadPx, min(vHalfPx.x, vHalfPx.y));
  vec2 q = abs(vLocalPx) - max(vec2(0.0), vHalfPx - vec2(r));
  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  float soft = 1.0 - smoothstep(-vBlurPx * 0.35, vBlurPx * 1.45, sd);
  float a = soft * soft * vAlpha;
  if (a < 0.004) discard;
  fragColor = vec4(uShadowCol, a);
}`;

/* ============================================================================
 * Procedural Indexed 3D Mesh Builders (Box, Hex-Piston, Rounded Cylinder)
 * ========================================================================== */
// Parametric Rounded-Rectangle 3D Extruded Prism: matches ANY 2D CSS border-radius (0px sharp -> 25px pill!)
// with ZERO elliptical distortion at any aspect ratio via per-vertex aCorner unit arc vectors!
function buildBoxMesh(cornerSegs = 5) {
  const pos = [], norm = [], uv = [], corner = [], idx = [];
  // Build ordered CCW perimeter around all 4 rounded corners (quadrants: TR, TL, BL, BR)
  const quads = [
    [+1, +1, 0, Math.PI * 0.5],
    [-1, +1, Math.PI * 0.5, Math.PI],
    [-1, -1, Math.PI, Math.PI * 1.5],
    [+1, -1, Math.PI * 1.5, Math.PI * 2.0],
  ];
  const ring = [];
  for (let q = 0; q < 4; q++) {
    const [qx, qy, a0, a1] = quads[q];
    for (let s = 0; s <= cornerSegs; s++) {
      const a = a0 + (a1 - a0) * (s / cornerSegs);
      ring.push({ qx: qx * 0.5, qy: qy * 0.5, cx: Math.cos(a), cy: Math.sin(a) });
    }
  }
  const nRing = ring.length;

  // Front cap (+Z) fan from center
  const frontCenter = 0;
  pos.push(0, 0, 0.5); norm.push(0, 0, 1); uv.push(0.5, 0.5); corner.push(0, 0);
  for (let i = 0; i < nRing; i++) {
    const p = ring[i];
    pos.push(p.qx, p.qy, 0.5); norm.push(0, 0, 1); uv.push(p.qx + 0.5, p.qy + 0.5); corner.push(p.cx, p.cy);
  }
  for (let i = 0; i < nRing; i++) {
    idx.push(frontCenter, frontCenter + 1 + i, frontCenter + 1 + ((i + 1) % nRing));
  }

  // Back cap (-Z) fan from center
  const backCenter = pos.length / 3;
  pos.push(0, 0, -0.5); norm.push(0, 0, -1); uv.push(0.5, 0.5); corner.push(0, 0);
  for (let i = 0; i < nRing; i++) {
    const p = ring[i];
    pos.push(p.qx, p.qy, -0.5); norm.push(0, 0, -1); uv.push(p.qx + 0.5, p.qy + 0.5); corner.push(p.cx, p.cy);
  }
  for (let i = 0; i < nRing; i++) {
    idx.push(backCenter, backCenter + 1 + ((i + 1) % nRing), backCenter + 1 + i);
  }

  // Smooth extruded rounded side walls (connecting z=-0.5 to z=+0.5 around the rounded perimeter)
  let base = pos.length / 3;
  for (let i = 0; i < nRing; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % nRing];
    const u0 = i / nRing;
    const u1 = (i + 1) / nRing;
    pos.push(
      p0.qx, p0.qy, -0.5,
      p1.qx, p1.qy, -0.5,
      p1.qx, p1.qy,  0.5,
      p0.qx, p0.qy,  0.5
    );
    norm.push(
      p0.cx, p0.cy, 0,
      p1.cx, p1.cy, 0,
      p1.cx, p1.cy, 0,
      p0.cx, p0.cy, 0
    );
    uv.push(u0, 0, u1, 0, u1, 1, u0, 1);
    corner.push(p0.cx, p0.cy, p1.cx, p1.cy, p1.cx, p1.cy, p0.cx, p0.cy);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  return {
    pos: new Float32Array(pos),
    norm: new Float32Array(norm),
    uv: new Float32Array(uv),
    corner: new Float32Array(corner),
    idx: new Uint16Array(idx),
    isRounded: true,
  };
}

function buildPrismMesh(sides = 6) {
  const pos = [], norm = [], uv = [], idx = [];
  const rad = 0.49;
  const frontCenter = 0;
  pos.push(0, 0, 0.5); norm.push(0, 0, 1); uv.push(0.5, 0.5);
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2 + (sides === 6 ? Math.PI / 6 : 0);
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    pos.push(x, y, 0.5); norm.push(0, 0, 1); uv.push(x + 0.5, y + 0.5);
  }
  for (let i = 0; i < sides; i++) idx.push(frontCenter, frontCenter + 1 + i, frontCenter + 2 + i);

  let base = pos.length / 3;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2 + (sides === 6 ? Math.PI / 6 : 0);
    const a1 = ((i + 1) / sides) * Math.PI * 2 + (sides === 6 ? Math.PI / 6 : 0);
    const x0 = Math.cos(a0) * rad, y0 = Math.sin(a0) * rad;
    const x1 = Math.cos(a1) * rad, y1 = Math.sin(a1) * rad;
    const nx = Math.cos((a0 + a1) * 0.5), ny = Math.sin((a0 + a1) * 0.5);
    pos.push(x0, y0, -0.5, x1, y1, -0.5, x1, y1, 0.5, x0, y0, 0.5);
    norm.push(nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

// Octagonal emerald-cut Swarovski crystal mesh: flat top table + 8 angled crown facets + 8 pavilion walls!
function buildEmeraldCutCrystalMesh() {
  const pos = [], norm = [], uv = [], idx = [];
  const pushQuad = (a, b, c, d) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const base = pos.length / 3;
    const pts = [a, b, c, d];
    for (const p of pts) {
      pos.push(p[0], p[1], p[2]);
      norm.push(nx, ny, nz);
      uv.push(p[0] + 0.5, p[1] + 0.5);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const oct = (rx, ry, c, z) => [
    [-rx + c, -ry, z], [rx - c, -ry, z],
    [rx, -ry + c, z],  [rx, ry - c, z],
    [rx - c, ry, z],   [-rx + c, ry, z],
    [-rx, ry - c, z],  [-rx, -ry + c, z],
  ];
  const table = oct(0.35, 0.31, 0.08, 0.50);
  const girdle = oct(0.50, 0.49, 0.11, 0.14);
  const baseRing = oct(0.45, 0.44, 0.10, -0.50);

  // Polished flat center crystal table (fan of 8 triangles)
  const tc = pos.length / 3;
  pos.push(0, 0, 0.50); norm.push(0, 0, 1); uv.push(0.5, 0.5);
  for (let i = 0; i < 8; i++) {
    pos.push(table[i][0], table[i][1], table[i][2]);
    norm.push(0, 0, 1);
    uv.push(table[i][0] + 0.5, table[i][1] + 0.5);
  }
  for (let i = 0; i < 8; i++) idx.push(tc, tc + 1 + i, tc + 1 + ((i + 1) % 8));

  // 8 angled Swarovski crown bevel facets + 8 pavilion side walls
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    pushQuad(girdle[i], girdle[j], table[j], table[i]);
    pushQuad(baseRing[i], baseRing[j], girdle[j], girdle[i]);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

function compileProgram(gl, vsSrc, fsSrc) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(err || 'Shader compile error');
    }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const err = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(err || 'Program link error');
  }
  return prog;
}

/* ============================================================================
 * Runtime State
 * ========================================================================== */
let depthPct = 0;
let tiltLocked = false;
let qualityTier = 'std';
let activeTheme = 'default';
let mashup = { world: '', beat: '' };
let webglFailed = false;
let listenersBound = false;
let contextListenersBound = false;
let controlsApi = null;

// Layer 1B: Hybrid GPU Card-Chassis Soft Directional Cast Shadows (#20, 1 draw call!)
let shadowProg = null;
let shadowVao = null;
let shadowBuf = null;
let shadowLoc = {};
const shadowData = new Float32Array(MAX_CARD_SHADOWS * 8);
let shadowCount = 0;
let cardShadowRectsDirty = true;
let shadowBufferDirty = true;
let scrollingUntil = 0;
let scrollResumeTimer = 0;
let lastScrollPlayMs = 0;
let lastAnimBeatMs = 0;

// Audio-Spectrum Reactive 3D Lighting scratch vectors (#13, zero per-frame allocations!)
const dynKeyCol = new Float32Array(3);
const dynRimCol = new Float32Array(3);
const dynShadowCol = new Float32Array(3);

// Layer 1: Unified Single-Context WebGL2 Viewport (shared with interactionFx.js!) + Static GPU FBO World Cache
let viewportGL = null;
let unifiedWorld = false;
let worldCanvas = null;
let worldWorker = null;
let worldWorkerReady = false;
let worldWorkerFailed = false;
let worldWidthPx = 640;
let worldHeightPx = 360;
let wgl = null;
let worldVao = null;
let worldNoiseTex = null;
let worldFbo = null;
let worldFboTex = null;
let worldFboW = 0;
let worldFboH = 0;
let worldFboKey = '';
let lastWorldBakeMs = 0;
let latestWorldFrame = null;
const worldProgCache = new Map(); // tid -> { prog, loc }
let lastWorldKey = '';
let worldDirty = true;

// Layer 2: ONE Shared OffscreenCanvas WebGL2 Beat Engine -> zero-copy ImageBitmap transfer into per-bar canvases!
let offCanvas = null;
let useZeroCopyBitmap = false;
let bgl = null;
let beatNoiseTex = null;
const beatProgCache = new Map(); // tid -> { prog, loc }
let flairProg = null;
let beatMeshes = {};
let fLoc = {};
let instBuf = null;
let flairVao = null;
let flairBuf = null;
const instData = new Float32Array(MAX_INSTANCES * 12);
const flairData = new Float32Array(MAX_FLAIRS * 8);

// Adaptive Dynamic Resolution Auto-Scaler (keeps FPS locked under heavy load!)
let dynScale = 1.0;
let emaFrameMs = 16.0;
let slowFrameStreak = 0;
let fastFrameStreak = 0;

const WORLD_UNIFORMS = ['uRes','uTime','uDepth','uAudio','uLow','uLight','uSkyTop','uSkyBot','uFloorCol','uGridCol','uRimCol','uFillCol','uNoiseTex'];
const BEAT_UNIFORMS = ['uRes','uDepth','uCamTilt','uDeckRot','uCornerRad','uUseRounded','uKeyCol','uFillCol','uRimCol','uMainCol','uAccentCol','uAlt1Col','uAlt2Col','uHighlightCol','uLightPos','uStyle','uTime','uSpecStr','uRough','uAudio','uNoiseTex'];

function createNoiseTexture(gl) {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let s = 133791;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s >>> 24) & 255;
  };
  for (let i = 0; i < size * size; i++) {
    const o = i * 4;
    data[o] = rand();
    data[o + 1] = rand();
    data[o + 2] = rand();
    data[o + 3] = 255;
  }
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

function specializeShader(src, tid) {
  return src.replace('#version 300 es', `#version 300 es\n#define THEME_ID ${tid}`);
}

function getWorldProgram(tid) {
  if (!wgl) return null;
  let entry = worldProgCache.get(tid);
  if (!entry) {
    const prog = compileProgram(wgl, WORLD_VS, specializeShader(WORLD_FS, tid));
    const loc = {};
    for (const u of WORLD_UNIFORMS) loc[u] = wgl.getUniformLocation(prog, u);
    entry = { prog, loc };
    worldProgCache.set(tid, entry);
  }
  return entry;
}

function getBeatProgram(tid) {
  if (!bgl) return null;
  let entry = beatProgCache.get(tid);
  if (!entry) {
    const prog = compileProgram(bgl, BEAT_VS, specializeShader(BEAT_FS, tid));
    const loc = {};
    for (const u of BEAT_UNIFORMS) loc[u] = bgl.getUniformLocation(prog, u);
    entry = { prog, loc };
    beatProgCache.set(tid, entry);
  }
  return entry;
}

// Per-Bar Records (pure local offsetLeft/offsetTop inside each .bar-visual -> ZERO scroll lag!)
let barRecords = []; // { barKey, t, b, barEl, canvas, ctx2d, cssW, cssH, pw, ph, visible, layoutDirty, dirty, beats: [...] }
const beatByKey = new Map();
const barRecByEl = new WeakMap();
const activeScanners = new Map(); // "t:b" -> beatKey
const barTravelers = new Map();   // "t:b" -> { fromLx, fromLy, toLx, toLy, prog, active, beatKey }
const flairByBar = new Map();     // "t:b" -> [{ lx, ly, size, life, r, g, b, type }]
let barVisObserver = null;
let structureDirty = true;
let hoveredKey = null;
let pressedKey = null;

let rafId = null;
let lastFrameMs = 0;
let lastIdleRenderMs = 0;
let phaseSec = 0;
let smoothNx = 0.5;
let smoothNy = 0.34;
let prevTiltNormX = 0;
let prevTiltVelX = 0;
let targetNx = 0.5;
let targetNy = 0.34;
let gyroActive = false;
let dirtyFrames = 0;
let cachedRandPal = null;
let lastTiltRx = '';
let lastTiltRy = '';
let lastCamKey = '';
let tiltCardEls = [];
const visibleTiltCards = new Set();
let tiltCardObserver = null;
let lastTiltTf = '';
let lastTiltUpdateMs = 0;

const reducedMotionMq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const forcedColorsMq = typeof matchMedia === 'function' ? matchMedia('(forced-colors: active)') : null;

function isSuppressed() {
  if (reducedMotionMq?.matches || forcedColorsMq?.matches) return true;
  if (document.body?.dataset?.plate === '3dRoom' || activeTheme === '3dRoom') return true;
  return false;
}

export function load3DDepthPref() {
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEY));
    if (Number.isFinite(raw)) return Math.max(0, Math.min(100, Math.round(raw)));
  } catch { /* ignore */ }
  return 0;
}

export function save3DDepthPref(val) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
  try { localStorage.setItem(STORAGE_KEY, String(clamped)); } catch { /* ignore */ }
  return clamped;
}

function loadTiltLockPref() {
  try { return localStorage.getItem(LOCK_STORAGE_KEY) === '1'; } catch { return false; }
}

function saveTiltLockPref(locked) {
  try { localStorage.setItem(LOCK_STORAGE_KEY, locked ? '1' : '0'); } catch { /* ignore */ }
}

function loadQualityPref() {
  try {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (QUALITY_TIERS.includes(raw)) return raw;
  } catch { /* ignore */ }
  return 'std';
}

function saveQualityPref(tier) {
  const valid = QUALITY_TIERS.includes(tier) ? tier : 'std';
  try { localStorage.setItem(QUALITY_STORAGE_KEY, valid); } catch { /* ignore */ }
  return valid;
}

function loadMashupPref() {
  try {
    const raw = JSON.parse(localStorage.getItem(MASHUP_STORAGE_KEY) || '{}');
    const world = raw && typeof raw.world === 'string' && THEME_PROFILES[raw.world] ? raw.world : '';
    const beat = raw && typeof raw.beat === 'string' && THEME_PROFILES[raw.beat] ? raw.beat : '';
    return { world, beat };
  } catch {
    return { world: '', beat: '' };
  }
}

function saveMashupPref(next) {
  const clean = {
    world: next?.world && THEME_PROFILES[next.world] ? next.world : '',
    beat: next?.beat && THEME_PROFILES[next.beat] ? next.beat : '',
  };
  try { localStorage.setItem(MASHUP_STORAGE_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
  return clean;
}

function getThemeSkin(themeName = activeTheme) {
  return themeName === 'random' ? (document.body.dataset.randomFx || 'random') : (themeName || 'default');
}

function getProfile(themeName = activeTheme) {
  return THEME_PROFILES[getThemeSkin(themeName)] || THEME_PROFILES.default;
}

function getWorldProfile() {
  if (mashup.world && THEME_PROFILES[mashup.world]) return THEME_PROFILES[mashup.world];
  return getProfile(activeTheme);
}

function getBeatProfile() {
  if (mashup.beat && THEME_PROFILES[mashup.beat]) return THEME_PROFILES[mashup.beat];
  return getProfile(activeTheme);
}

function getTravelerType(beatId) {
  if (beatId === 1 || beatId === 10) return 6.0; // Synthwave / Hi-Vis lightcycle diamond
  if (beatId === 4 || beatId === 9) return 7.0;  // Automata / Gundam hexagonal Pod reticle
  if (beatId === 3) return 8.0;                  // Spider 6-spoke silk zip node
  if (beatId === 7 || beatId === 5 || beatId === 16) return 9.0; // Beach / Ice Cream / Arizona droplet
  if (beatId === 2) return 10.0;                 // Robot / EVA AT-Field octagon
  return 11.0;                                   // Hello Kitty / Pistachio / Dark / Tuxedo / Pastel / etc. star charm
}

let paletteTransitionUntil = 0;
let colorProbeCtx = null;

function cssColorToRgb01(cssStr, fallback = [0.2, 0.7, 0.4]) {
  const s = String(cssStr || '').trim();
  if (!s) return fallback;
  const hex3 = s.match(/^#([0-9a-f]{3})$/i);
  const full = hex3 ? '#' + hex3[1].split('').map((c) => c + c).join('') : s;
  const hex6 = full.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const rgb = full.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (rgb) return [+rgb[1] / 255, +rgb[2] / 255, +rgb[3] / 255];
  try {
    if (!colorProbeCtx && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 1; c.height = 1;
      colorProbeCtx = c.getContext('2d', { willReadFrequently: true });
    }
    if (colorProbeCtx) {
      colorProbeCtx.clearRect(0, 0, 1, 1);
      colorProbeCtx.fillStyle = '#000000';
      colorProbeCtx.fillStyle = s;
      colorProbeCtx.fillRect(0, 0, 1, 1);
      const d = colorProbeCtx.getImageData(0, 0, 1, 1).data;
      if (d[3] > 0) return [d[0] / 255, d[1] / 255, d[2] / 255];
    }
  } catch { /* ignore */ }
  return fallback;
}

function readThemePaletteRgb() {
  const rootEl = document.body || document.documentElement;
  const cs = getComputedStyle(rootEl);
  const pick = (k, fb) => cssColorToRgb01(cs.getPropertyValue(k), fb);
  const main = pick('--Main', [0.0, 0.71, 0.19]);
  const accent = pick('--Accent', [1.0, 0.6, 0.0]);
  const highlight = pick('--Highlight', [0.5, 0.88, 0.63]);
  const alt1 = pick('--Alt1', [0.27, 0.51, 0.71]);
  const alt2 = pick('--Alt2', [0.86, 0.08, 0.24]);
  const bg = pick('--Background', [0.1, 0.1, 0.14]);
  // Match exact 2D .beat-square semantic colors from style.css (--track-background mix for main beats, --SubdivisionBeatColor for subdivisions)!
  let beatMain = [main[0] * 0.6 + 0.4, main[1] * 0.6 + 0.4, main[2] * 0.6 + 0.4];
  const sampleTrack = document.querySelector('#all-tracks-wrapper .track');
  if (sampleTrack) {
    const trBg = getComputedStyle(sampleTrack).getPropertyValue('--track-background').trim();
    if (trBg) {
      const tb = cssColorToRgb01(trBg, null);
      if (tb) beatMain = [tb[0] * 0.6 + 0.4, tb[1] * 0.6 + 0.4, tb[2] * 0.6 + 0.4];
    }
  }
  const beatSub = pick('--SubdivisionBeatColor', [main[0] * 0.52 + highlight[0] * 0.48, main[1] * 0.52 + highlight[1] * 0.48, main[2] * 0.52 + highlight[2] * 0.48]);
  const beatRest = pick('--RestBeatColor', [alt2[0] * 0.75, alt2[1] * 0.75, alt2[2] * 0.75]);
  const beatHighlight = pick('--HighlightedBeatColor', accent);
  let cornerRad = parseFloat(cs.getPropertyValue('--BorderRadius'));
  const sampleBeat = document.querySelector('.bar-visual .beat-square');
  if (sampleBeat) {
    const bRad = parseFloat(getComputedStyle(sampleBeat).borderTopLeftRadius);
    if (Number.isFinite(bRad)) cornerRad = bRad;
  }
  if (!Number.isFinite(cornerRad) || cornerRad < 0) cornerRad = 8;
  return { bg, main, accent, highlight, alt1, alt2, beatMain, beatSub, beatRest, beatHighlight, cornerRad };
}

function refreshLiveBeatPaletteColors() {
  const pal = (cachedRandPal = readThemePaletteRgb());
  for (let rIdx = 0; rIdx < barRecords.length; rIdx++) {
    const rec = barRecords[rIdx];
    rec.dirty = true;
    for (let i = 0; i < rec.beats.length; i++) {
      const st = rec.beats[i];
      let rgb;
      if (st.effMuted) rgb = [0.34, 0.36, 0.42];
      else if (st.isRest) rgb = pal.beatRest;
      else if (st.isEdited) rgb = pal.alt2;
      else if (st.isGhost) rgb = [pal.beatMain[0] * 0.52 + pal.bg[0] * 0.48, pal.beatMain[1] * 0.52 + pal.bg[1] * 0.48, pal.beatMain[2] * 0.52 + pal.bg[2] * 0.48];
      else if (st.isMainBeat) rgb = pal.beatMain;
      else rgb = pal.beatSub;
      st.r = rgb[0]; st.g = rgb[1]; st.bCol = rgb[2];
    }
  }
}

let isSoftwareGL = false;

function getBeatDpr() {
  if (isSoftwareGL || qualityTier === 'eco') return 1.0;
  const raw = window.devicePixelRatio || 1;
  if (qualityTier === 'ultra') return Math.min(1.75, Math.max(1, raw));
  return Math.min(window.innerWidth <= 767 ? 1.15 : 1.35, Math.max(1, raw));
}

function getWorldDpr() {
  if (isSoftwareGL) return 0.75;
  if (qualityTier === 'eco') return 0.72;
  const raw = window.devicePixelRatio || 1;
  const base = qualityTier === 'ultra' ? Math.min(1.35, Math.max(1, raw)) : Math.min(1.0, Math.max(1, raw));
  return Math.max(0.55, +(base * dynScale).toFixed(2));
}

function releaseWorldFbo() {
  if (wgl) {
    if (worldFbo) wgl.deleteFramebuffer(worldFbo);
    if (worldFboTex) wgl.deleteTexture(worldFboTex);
  }
  worldFbo = null;
  worldFboTex = null;
  worldFboW = 0;
  worldFboH = 0;
  worldFboKey = '';
}

function ensureWorldFbo(gl, w, h) {
  const tw = Math.max(2, w);
  const th = Math.max(2, h);
  if (worldFbo && worldFboTex && worldFboW === tw && worldFboH === th) return true;
  releaseWorldFbo();
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) {
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
    return false;
  }
  worldFbo = fb;
  worldFboTex = tex;
  worldFboW = tw;
  worldFboH = th;
  worldFboKey = '';
  return true;
}

function drawWorldShader(gl, f, renderW, renderH) {
  const wp = getWorldProgram(f.themeId);
  if (!wp) return;
  const wl = wp.loc;
  gl.disable(gl.BLEND);
  gl.useProgram(wp.prog);
  gl.bindVertexArray(worldVao);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, worldNoiseTex);
  if (wl.uNoiseTex !== null) gl.uniform1i(wl.uNoiseTex, 0);
  gl.uniform2f(wl.uRes, renderW, renderH);
  gl.uniform1f(wl.uTime, f.time);
  gl.uniform1f(wl.uDepth, f.depth);
  gl.uniform1f(wl.uAudio, f.audio);
  gl.uniform1f(wl.uLow, f.low);
  gl.uniform2f(wl.uLight, f.lightX, f.lightY);
  gl.uniform3fv(wl.uSkyTop, f.skyTop);
  gl.uniform3fv(wl.uSkyBot, f.skyBot);
  gl.uniform3fv(wl.uFloorCol, f.floorCol);
  gl.uniform3fv(wl.uGridCol, f.gridCol);
  gl.uniform3fv(wl.uRimCol, f.rimCol);
  gl.uniform3fv(wl.uFillCol, f.fillCol);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function renderWorldIntoViewport(gl, pw, ph) {
  const f = latestWorldFrame;
  if (!f || !worldVao || !worldNoiseTex) return;
  const isMobile = window.innerWidth <= 767;
  const baseScale = isSoftwareGL ? 0.42 : (isMobile ? 0.54 : (qualityTier === 'eco' ? 0.62 : qualityTier === 'ultra' ? 1.0 : 0.78));
  const scale = Math.min(1.0, Math.max(0.38, dynScale * baseScale));
  const useFbo = ensureWorldFbo(gl, Math.round(pw * scale), Math.round(ph * scale));
  if (useFbo) {
    const nowMs = performance.now();
    const isScrolling = nowMs < scrollingUntil;
    const animInterval = isSoftwareGL ? 180 : (isMobile ? 85 : (qualityTier === 'eco' ? 64 : 42));
    const cacheKey = `${f.themeId}:${f.depth.toFixed(3)}:${f.lightX.toFixed(3)}:${f.lightY.toFixed(3)}:${f.audio.toFixed(3)}:${f.low.toFixed(3)}:${worldFboW}x${worldFboH}`;
    // Freeze expensive procedural world FBO rebakes while scrolling or mid-beat-press (pure 1-call hardware blit -> <2ms tap latency!)
    const pacedReady = (nowMs - lastWorldBakeMs) >= animInterval;
    const keyChanged = cacheKey !== worldFboKey && (!isSoftwareGL || pacedReady);
    const needBake = f.forceBake || !worldFboKey || (!isScrolling && !pressedKey && (keyChanged || (f.animated && pacedReady)));
    if (needBake) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, worldFbo);
      gl.viewport(0, 0, worldFboW, worldFboH);
      drawWorldShader(gl, f, worldFboW, worldFboH);
      worldFboKey = cacheKey;
      lastWorldBakeMs = nowMs;
      f.forceBake = false;
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, worldFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, worldFboW, worldFboH, 0, 0, pw, ph, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  } else {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pw, ph);
    drawWorldShader(gl, f, pw, ph);
  }
}

function initCardShadowPass(gl) {
  if (!gl || shadowProg) return Boolean(shadowProg);
  try {
    shadowProg = compileProgram(gl, SHADOW_VS, SHADOW_FS);
    shadowLoc = {
      uCssRes: gl.getUniformLocation(shadowProg, 'uCssRes'),
      uOffset: gl.getUniformLocation(shadowProg, 'uOffset'),
      uScrollY: gl.getUniformLocation(shadowProg, 'uScrollY'),
      uShadowCol: gl.getUniformLocation(shadowProg, 'uShadowCol'),
    };
    shadowVao = gl.createVertexArray();
    gl.bindVertexArray(shadowVao);
    shadowBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, shadowBuf);
    gl.bufferData(gl.ARRAY_BUFFER, shadowData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    return true;
  } catch (err) {
    console.warn('Theme3DStage: card shadow pass disabled:', err);
    shadowProg = null;
    return false;
  }
}

function measureCardShadowRects(norm) {
  // Measure once in document-space coordinates (NEVER called on scroll -> 0 layout thrashing while scrolling!)
  const els = document.querySelectorAll('.track, .global-app-controls, .top-controls-area');
  const sy = window.scrollY || document.documentElement.scrollTop || 0;
  let n = 0;
  const blurPx = 12 + norm * 16;
  const alpha = Math.min(0.42, 0.14 + norm * 0.24);
  for (let i = 0; i < els.length && n < MAX_CARD_SHADOWS; i++) {
    const el = els[i];
    if (!el.isConnected || el.offsetParent === null) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 20) continue;
    const o = n * 8;
    shadowData[o] = r.left + r.width * 0.5;
    shadowData[o + 1] = r.top + sy + r.height * 0.5;
    shadowData[o + 2] = r.width * 0.5;
    shadowData[o + 3] = r.height * 0.5;
    shadowData[o + 4] = 14.0;
    shadowData[o + 5] = blurPx;
    shadowData[o + 6] = alpha;
    shadowData[o + 7] = 0;
    n++;
  }
  shadowCount = n;
  cardShadowRectsDirty = false;
  shadowBufferDirty = true;
}

function renderCardShadowsIntoViewport(gl, pw, ph, cssW, cssH) {
  if (depthPct <= 0 || isSuppressed() || !shadowProg || !shadowVao || !shadowBuf) return;
  // On compact mobile screens (edge-to-edge cards) or software WebGL, skip full-card SDF pass!
  if (cssW <= 767 || isSoftwareGL) return;
  const norm = depthPct / 100;
  if (cardShadowRectsDirty) {
    measureCardShadowRects(norm);
  }
  if (shadowCount <= 0) return;

  const wp = getWorldProfile();
  // Theme-matched ambient cast shadow tint (deep cool indigo on dark themes, warm umber on organic themes)
  if (wp.id === 1 || wp.id === 2 || wp.id === 3 || wp.id === 8 || wp.id === 10) {
    dynShadowCol[0] = 0.01; dynShadowCol[1] = 0.02; dynShadowCol[2] = 0.08;
  } else if (wp.id === 0 || wp.id === 5 || wp.id === 7) {
    dynShadowCol[0] = 0.14; dynShadowCol[1] = 0.09; dynShadowCol[2] = 0.04;
  } else {
    dynShadowCol[0] = 0.05; dynShadowCol[1] = 0.06; dynShadowCol[2] = 0.10;
  }

  const tiltMul = (tiltLocked || qualityTier === 'eco') ? 0 : 1;
  const offX = (0.5 - smoothNx) * 28 * norm * tiltMul;
  const offY = (10 + (0.5 - smoothNy) * 16 * tiltMul) * norm;
  const sy = window.scrollY || document.documentElement.scrollTop || 0;

  gl.useProgram(shadowProg);
  gl.uniform2f(shadowLoc.uCssRes, cssW, cssH);
  gl.uniform2f(shadowLoc.uOffset, offX, offY);
  gl.uniform1f(shadowLoc.uScrollY, sy);
  gl.uniform3fv(shadowLoc.uShadowCol, dynShadowCol);
  gl.bindVertexArray(shadowVao);
  if (shadowBufferDirty) {
    gl.bindBuffer(gl.ARRAY_BUFFER, shadowBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, shadowData.subarray(0, shadowCount * 8));
    shadowBufferDirty = false;
  }
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shadowCount);
  gl.bindVertexArray(null);
}

function bindContextRecovery() {
  if (contextListenersBound) return;
  contextListenersBound = true;
  if (unifiedWorld && viewportGL) {
    viewportGL.onContextLost(() => {
      stopLoop();
      worldVao = null; worldNoiseTex = null; worldProgCache.clear(); releaseWorldFbo(); worldDirty = true;
      shadowProg = null; shadowVao = null; shadowBuf = null; cardShadowRectsDirty = true;
    });
    viewportGL.onContextRestored((restoredGl) => {
      webglFailed = false;
      wgl = restoredGl;
      if (wgl) {
        worldVao = wgl.createVertexArray();
        worldNoiseTex = createNoiseTexture(wgl);
        worldProgCache.clear();
        worldFboKey = '';
        initCardShadowPass(wgl);
        cardShadowRectsDirty = true;
      }
      if (depthPct > 0 && !isSuppressed() && initWebGL2()) {
        structureDirty = true;
        worldDirty = true;
        applyDepthCSS();
        wake(20);
      }
    });
  } else if (worldCanvas && !worldWorker) {
    worldCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      stopLoop();
      wgl = null; worldVao = null; worldNoiseTex = null; worldProgCache.clear(); worldDirty = true;
    });
    worldCanvas.addEventListener('webglcontextrestored', () => {
      webglFailed = false;
      if (depthPct > 0 && !isSuppressed() && initWebGL2()) {
        structureDirty = true;
        worldDirty = true;
        applyDepthCSS();
        wake(20);
      }
    });
  }
  if (offCanvas && typeof offCanvas.addEventListener === 'function') {
    offCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      stopLoop();
      bgl = null; beatNoiseTex = null; beatProgCache.clear(); flairProg = null; beatMeshes = {}; instBuf = null; flairVao = null; flairBuf = null;
    });
    offCanvas.addEventListener('webglcontextrestored', () => {
      webglFailed = false;
      if (depthPct > 0 && !isSuppressed() && initWebGL2()) {
        structureDirty = true;
        worldDirty = true;
        applyDepthCSS();
        wake(20);
      }
    });
  }
}

function initMainThreadWorldFallback() {
  if (wgl || !worldCanvas) return Boolean(wgl);
  // If canvas was already transferred to a failed worker, replace it cleanly
  if (worldWorkerFailed) {
    const fresh = document.createElement('canvas');
    fresh.id = 'theme-3d-stage-canvas';
    fresh.setAttribute('aria-hidden', 'true');
    worldCanvas.replaceWith(fresh);
    worldCanvas = fresh;
  }
  wgl = worldCanvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!wgl) return false;
  const dbg = wgl.getExtension('WEBGL_debug_renderer_info');
  const rName = String(dbg ? wgl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : wgl.getParameter(wgl.RENDERER) || '');
  isSoftwareGL = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(rName);
  worldVao = wgl.createVertexArray();
  worldNoiseTex = createNoiseTexture(wgl);
  getWorldProgram(getProfile(activeTheme).id);
  resizeWorldCanvas();
  return true;
}

function initWebGL2() {
  if ((unifiedWorld || worldWorker || wgl) && bgl) return true;
  if (webglFailed) return false;
  try {
    // Remove any legacy fixed beat overlay canvas
    document.getElementById('theme-3d-beat-canvas')?.remove();

    // 1. Unified Single-Context WebGL2 Viewport (#abgStarfieldGL, shared with interactionFx.js!)
    //    Drops total active WebGL contexts from 3 -> 2 in 3D mode (eliminates duplicate fullscreen swapchain & worker context!)
    if (!unifiedWorld && !worldWorker && !wgl) {
      const vp = getViewportGL();
      if (vp && vp.isWebGL2) {
        viewportGL = vp;
        unifiedWorld = true;
        worldCanvas = vp.canvas;
        wgl = vp.gl;
        if (vp.isSoftwareGL) isSoftwareGL = true;
        worldVao = wgl.createVertexArray();
        worldNoiseTex = createNoiseTexture(wgl);
        getWorldProgram(getWorldProfile().id);
        vp.registerWorldRenderer(renderWorldIntoViewport);
        if (initCardShadowPass(wgl)) {
          vp.registerCardShadowRenderer(renderCardShadowsIntoViewport);
        }
        document.getElementById('theme-3d-stage-canvas')?.remove();
      }
    }

    if (!unifiedWorld && !worldWorker && !wgl) {
      worldCanvas = document.getElementById('theme-3d-stage-canvas');
      if (!worldCanvas) {
        worldCanvas = document.createElement('canvas');
        worldCanvas.id = 'theme-3d-stage-canvas';
        worldCanvas.setAttribute('aria-hidden', 'true');
        const osc = document.getElementById('background-oscilloscope');
        if (osc && osc.parentNode) osc.before(worldCanvas);
        else document.body.prepend(worldCanvas);
      }
      if (!initMainThreadWorldFallback()) throw new Error('WebGL2 unavailable');
    }

    // 2. Shared OffscreenCanvas WebGL2 Beat Renderer -> zero-copy ImageBitmap transfer into per-bar canvases!
    if (!offCanvas) {
      if (typeof OffscreenCanvas === 'function') {
        try {
          const probe = document.createElement('canvas');
          const bmpOk = Boolean(probe.getContext('bitmaprenderer'));
          if (bmpOk) {
            offCanvas = new OffscreenCanvas(512, 160);
            useZeroCopyBitmap = true;
          }
        } catch { /* fallback to HTMLCanvasElement */ }
      }
      if (!offCanvas) {
        offCanvas = document.createElement('canvas');
        offCanvas.width = 512;
        offCanvas.height = 160;
        useZeroCopyBitmap = false;
      }
    }
    bgl = offCanvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!bgl) throw new Error('WebGL2 beat context unavailable');
    const bDbg = bgl.getExtension('WEBGL_debug_renderer_info');
    const brName = String(bDbg ? bgl.getParameter(bDbg.UNMASKED_RENDERER_WEBGL) : bgl.getParameter(bgl.RENDERER) || '');
    if (/SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(brName)) isSoftwareGL = true;
    beatNoiseTex = createNoiseTexture(bgl);
    getBeatProgram(getBeatProfile().id);
    flairProg = compileProgram(bgl, FLAIR_VS, FLAIR_FS);
    fLoc.uRes = bgl.getUniformLocation(flairProg, 'uRes');

    instBuf = bgl.createBuffer();
    bgl.bindBuffer(bgl.ARRAY_BUFFER, instBuf);
    bgl.bufferData(bgl.ARRAY_BUFFER, instData.byteLength, bgl.DYNAMIC_DRAW);

    const makeShapeVao = (mesh) => {
      const vao = bgl.createVertexArray();
      bgl.bindVertexArray(vao);
      const bindStatic = (loc, arr, size) => {
        const buf = bgl.createBuffer();
        bgl.bindBuffer(bgl.ARRAY_BUFFER, buf);
        bgl.bufferData(bgl.ARRAY_BUFFER, arr, bgl.STATIC_DRAW);
        bgl.enableVertexAttribArray(loc);
        bgl.vertexAttribPointer(loc, size, bgl.FLOAT, false, 0, 0);
      };
      bindStatic(0, mesh.pos, 3);
      bindStatic(1, mesh.norm, 3);
      bindStatic(2, mesh.uv, 2);
      const cornerArr = mesh.corner || new Float32Array((mesh.pos.length / 3) * 2);
      bindStatic(6, cornerArr, 2);

      const ebo = bgl.createBuffer();
      bgl.bindBuffer(bgl.ELEMENT_ARRAY_BUFFER, ebo);
      bgl.bufferData(bgl.ELEMENT_ARRAY_BUFFER, mesh.idx, bgl.STATIC_DRAW);

      bgl.bindBuffer(bgl.ARRAY_BUFFER, instBuf);
      for (let k = 0; k < 3; k++) {
        bgl.enableVertexAttribArray(3 + k);
        bgl.vertexAttribPointer(3 + k, 4, bgl.FLOAT, false, 48, k * 16);
        bgl.vertexAttribDivisor(3 + k, 1);
      }
      bgl.bindVertexArray(null);
      return { vao, count: mesh.idx.length, isRounded: Boolean(mesh.isRounded) };
    };

    beatMeshes[0] = makeShapeVao(buildBoxMesh());
    beatMeshes[1] = makeShapeVao(buildPrismMesh(6));
    beatMeshes[2] = makeShapeVao(buildPrismMesh(16));
    beatMeshes[3] = makeShapeVao(buildEmeraldCutCrystalMesh());

    flairVao = bgl.createVertexArray();
    bgl.bindVertexArray(flairVao);
    flairBuf = bgl.createBuffer();
    bgl.bindBuffer(bgl.ARRAY_BUFFER, flairBuf);
    bgl.bufferData(bgl.ARRAY_BUFFER, flairData.byteLength, bgl.DYNAMIC_DRAW);
    bgl.enableVertexAttribArray(0);
    bgl.vertexAttribPointer(0, 4, bgl.FLOAT, false, 32, 0);
    bgl.vertexAttribDivisor(0, 1);
    bgl.enableVertexAttribArray(1);
    bgl.vertexAttribPointer(1, 4, bgl.FLOAT, false, 32, 16);
    bgl.vertexAttribDivisor(1, 1);
    bgl.bindVertexArray(null);

    bindContextRecovery();
    resizeWorldCanvas();
    return true;
  } catch (err) {
    console.warn('Theme3DStage: WebGL2 unavailable, falling back to CSS 3D depth.', err);
    webglFailed = true;
    return false;
  }
}

function resizeWorldCanvas() {
  if (unifiedWorld && viewportGL) {
    const cssW = window.visualViewport ? Math.round(window.visualViewport.width) : window.innerWidth;
    const cssH = window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, depthPct > 0 ? 1.0 : 1.5);
    viewportGL.resize(cssW, cssH, dpr);
    worldWidthPx = viewportGL.width;
    worldHeightPx = viewportGL.height;
    worldDirty = true;
    return;
  }
  if (!worldCanvas) return;
  const w = Math.max(2, Math.round(window.innerWidth * getWorldDpr()));
  const h = Math.max(2, Math.round(window.innerHeight * getWorldDpr()));
  worldWidthPx = w;
  worldHeightPx = h;
  if (worldWorker) {
    worldWorker.postMessage({ type: 'resize', width: w, height: h });
    worldDirty = true;
    return;
  }
  if (!wgl) return;
  if (worldCanvas.width !== w || worldCanvas.height !== h) {
    worldCanvas.width = w;
    worldCanvas.height = h;
  }
  wgl.viewport(0, 0, worldCanvas.width, worldCanvas.height);
  worldDirty = true;
}

function markAllBarsLayoutDirty() {
  for (let i = 0; i < barRecords.length; i++) {
    barRecords[i].layoutDirty = true;
    barRecords[i].dirty = true;
  }
}

function ensureBarVisObserver() {
  if (barVisObserver || typeof IntersectionObserver === 'undefined') return barVisObserver;
  barVisObserver = new IntersectionObserver((entries) => {
    let becameVisible = false;
    const poolTrim = barRecords.length > 16;
    for (let i = 0; i < entries.length; i++) {
      const rec = barRecByEl.get(entries[i].target);
      if (!rec) continue;
      const nowVis = entries[i].isIntersecting;
      if (rec.visible !== nowVis) {
        rec.visible = nowVis;
        if (nowVis) {
          if (rec.cssW < 8) {
            rec.layoutDirty = true;
            rec.dirty = true;
            becameVisible = true;
          }
        } else if (poolTrim && rec.canvas) {
          // Release GPU backing texture for far off-screen bars only on very large songs (>16 bars)
          rec.canvas.width = 1;
          rec.canvas.height = 1;
          rec.cssW = 0;
          rec.layoutDirty = true;
        }
      }
    }
    if (becameVisible && depthPct > 0 && !isSuppressed()) wake(6);
  }, { rootMargin: '280px 0px' });
  return barVisObserver;
}

/** Pure local offset inside barEl — 100% immune to page scroll & CSS 3D card tilt! */
function getLocalCenterInBar(beatEl, barEl) {
  let ox = beatEl.offsetLeft;
  let oy = beatEl.offsetTop;
  let cur = beatEl.offsetParent;
  while (cur && cur !== barEl && barEl.contains(cur)) {
    ox += cur.offsetLeft;
    oy += cur.offsetTop;
    cur = cur.offsetParent;
  }
  const w = beatEl.offsetWidth;
  const h = beatEl.offsetHeight;
  return { lx: ox + w * 0.5 + PAD_X, ly: oy + h * 0.5 + PAD_Y, w, h };
}

function removeAllBarCanvases() {
  barVisObserver?.disconnect();
  document.querySelectorAll('#all-tracks-wrapper .d3-bar-gl-canvas').forEach((c) => c.remove());
  barRecords = [];
  beatByKey.clear();
  flairByBar.clear();
}

/** Build/sync per-bar child canvases & beat metadata inside every .bar-visual */
export function sync3DBeatBlocks(force = false) {
  if (!force && !structureDirty) return;
  structureDirty = false;

  const active = depthPct > 0 && !isSuppressed() && !webglFailed;
  if (!active) {
    removeAllBarCanvases();
    return;
  }

  const prevPulses = new Map();
  for (const [k, b] of beatByKey.entries()) {
    if (b.pulse > 0.01) prevPulses.set(k, b.pulse);
  }

  const keepCanvases = new Set();
  const nextRecords = [];
  beatByKey.clear();

  const tracks = AppState.getTracks?.() || [];
  const pal = (cachedRandPal = readThemePaletteRgb());
  const anySolo = tracks.some((t) => t.solo);

  for (let tIdx = 0; tIdx < tracks.length; tIdx++) {
    const track = tracks[tIdx];
    const bars = track.barSettings || [];
    const effMuted = Boolean(track.muted) || (anySolo && !track.solo);

    for (let bIdx = 0; bIdx < bars.length; bIdx++) {
      const bar = bars[bIdx];
      const barEl = document.querySelector(`.bar-visual[data-container-index="${tIdx}"][data-bar-index="${bIdx}"]`);
      if (!barEl) continue;

      let canvas = barEl.querySelector(':scope > .d3-bar-gl-canvas');
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.className = 'd3-bar-gl-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        barEl.appendChild(canvas);
      }
      keepCanvases.add(canvas);
      const bmpCtx = useZeroCopyBitmap ? canvas.getContext('bitmaprenderer') : null;
      const ctx2d = bmpCtx ? null : (canvas.getContext('2d', { alpha: true, desynchronized: true }) || canvas.getContext('2d'));
      if (!bmpCtx && !ctx2d) continue;

      const slots = getVisualBeatSlots(bar);
      const rests = new Set(bar.rests || []);
      const velocities = bar.velocities || {};
      const slices = bar.beatSlices || {};
      const beatSounds = bar.beatSounds || {};
      const barBeats = [];

      for (const slot of slots) {
        const beatIdx = slot.index;
        const beatEl = barEl.querySelector(`.beat-square[data-beat-index="${beatIdx}"]`);
        if (!beatEl) continue;

        const isRest = rests.has(beatIdx);
        const vel = velocities[beatIdx] ?? (beatIdx === 0 ? 1.0 : 0.7);
        const isAccent = !isRest && vel >= 0.95;
        const isGhost = !isRest && vel <= 0.35;
        const sliceCount = Number(slices[beatIdx]) || 1;
        const isEdited = !isRest && hasBeatSoundOverride(beatSounds[beatIdx], track);
        const isMainBeat = !beatEl.classList.contains('subdivision');

        // Unified 2D <-> 3D semantic beat colors matching style.css 1:1!
        let rgb;
        if (effMuted) rgb = [0.34, 0.36, 0.42];
        else if (isRest) rgb = pal.beatRest;
        else if (isEdited) rgb = pal.alt2;
        else if (isGhost) rgb = [pal.beatMain[0] * 0.52 + pal.bg[0] * 0.48, pal.beatMain[1] * 0.52 + pal.bg[1] * 0.48, pal.beatMain[2] * 0.52 + pal.bg[2] * 0.48];
        else if (isMainBeat) rgb = pal.beatMain;
        else rgb = pal.beatSub;

        const key = `${tIdx}:${bIdx}:${beatIdx}`;
        const entry = {
          key, barKey: `${tIdx}:${bIdx}`, t: tIdx, b: bIdx, idx: beatIdx, el: beatEl,
          lx: 0, ly: 0, w: 0, h: 0,
          isRest, isAccent, isGhost, isEdited, isMainBeat, effMuted, sliceCount,
          r: rgb[0], g: rgb[1], bCol: rgb[2],
          pulse: prevPulses.get(key) || 0,
          hover: 0, press: 0,
        };
        barBeats.push(entry);
        beatByKey.set(key, entry);
      }

      const rec = {
        barKey: `${tIdx}:${bIdx}`, t: tIdx, b: bIdx,
        barEl, canvas, bmpCtx, ctx2d,
        cssW: 0, cssH: 0, pw: 0, ph: 0,
        visible: true,
        layoutDirty: true,
        dirty: true,
        beats: barBeats,
      };
      barRecByEl.set(barEl, rec);
      nextRecords.push(rec);
    }
  }

  // Clean up orphaned canvases from removed bars/tracks
  document.querySelectorAll('#all-tracks-wrapper .d3-bar-gl-canvas').forEach((c) => {
    if (!keepCanvases.has(c)) c.remove();
  });

  barRecords = nextRecords;
  refreshTiltCards();
  const io = ensureBarVisObserver();
  if (io) {
    io.disconnect();
    for (let i = 0; i < barRecords.length; i++) io.observe(barRecords[i].barEl);
  }
  wake(20);
}

function trigger3DBeatPulse(trackIndex, barIndex, beatIndex) {
  if (depthPct <= 0 || isSuppressed()) return;
  const barKey = `${trackIndex}:${barIndex}`;
  const key = `${trackIndex}:${barIndex}:${beatIndex}`;
  activeScanners.set(barKey, key);
  const entry = beatByKey.get(key);
  if (entry) {
    const rec = barRecords.find((r) => r.barKey === barKey);
    if (rec) rec.dirty = true;
    // Theme-Native 3D Playhead Traveler (#15): smooth parabolic hop from previous beat to current beat!
    const prevTr = barTravelers.get(barKey);
    if (prevTr && prevTr.active) {
      const pe = prevTr.prog * prevTr.prog * (3 - 2 * prevTr.prog);
      prevTr.fromLx = prevTr.fromLx + (prevTr.toLx - prevTr.fromLx) * pe;
      prevTr.fromLy = prevTr.fromLy + (prevTr.toLy - prevTr.fromLy) * pe;
      prevTr.toLx = entry.lx;
      prevTr.toLy = entry.ly;
      prevTr.prog = 0;
      prevTr.beatKey = key;
    } else {
      barTravelers.set(barKey, {
        fromLx: entry.lx,
        fromLy: entry.ly,
        toLx: entry.lx,
        toLy: entry.ly,
        prog: 1,
        active: true,
        beatKey: key,
      });
    }
  }
  if (entry && !entry.isRest) {
    entry.pulse = 1.0;
    const beatProf = getBeatProfile();
    let list = flairByBar.get(barKey);
    if (!list) { list = []; flairByBar.set(barKey, list); }
    if (list.length >= 10) list.shift();
    list.push({
      beatKey: key,
      lx: entry.lx, ly: entry.ly,
      size: Math.max(entry.w, entry.h) * 0.68,
      life: 1.0,
      r: beatProf.rim[0], g: beatProf.rim[1], b: beatProf.rim[2],
      type: beatProf.flair,
    });
  }
  wake(40);
}

function clear3DPlayheads() {
  activeScanners.clear();
  barTravelers.clear();
  wake(10);
}

function applyDepthCSS() {
  const norm = isSuppressed() ? 0 : depthPct / 100;
  const root = document.documentElement;
  root.style.setProperty('--theme-3d-depth', norm.toFixed(3));
  root.style.setProperty('--theme-3d-tilt-lock', tiltLocked ? '0' : '1');
  const wasActive = document.body?.classList.contains('theme-3d-active');
  document.body?.classList.toggle('theme-3d-active', norm > 0);
  document.body?.classList.toggle('theme-3d-beats-gl', norm > 0 && !webglFailed);
  document.body?.classList.toggle('theme-3d-tilt-locked', tiltLocked);
  document.body.dataset.theme3dDepth = String(Math.round(norm * 100));
  document.body.dataset.theme3dQuality = qualityTier;
  worldDirty = true;
  if (wasActive !== (norm > 0)) {
    document.dispatchEvent(new CustomEvent('theme3dchange', { detail: { active: norm > 0, depth: Math.round(norm * 100) } }));
  }

  if (norm <= 0) {
    lastTiltRx = '';
    lastTiltRy = '';
    lastTiltTf = '';
    lastCamKey = '';
    clearTiltCards();
  }

  const show = norm > 0 && !webglFailed;
  if (unifiedWorld && viewportGL) {
    viewportGL.setWorldActive(show);
    if (!show) {
      releaseWorldFbo();
      latestWorldFrame = null;
      viewportGL.compositeNow();
    }
  } else if (worldCanvas) {
    worldCanvas.style.display = show ? 'block' : 'none';
    worldCanvas.style.opacity = show ? String(Math.min(1, 0.35 + norm * 0.65)) : '0';
  }
}

const TILT_CARD_SELECTOR = '.track, .global-app-controls, #personal-monitoring[open], #rehearsal-tools-panel[open], .song-mode-panel:not([hidden])';

function clearTiltCards() {
  tiltCardObserver?.disconnect();
  visibleTiltCards.clear();
  for (let i = 0; i < tiltCardEls.length; i++) {
    if (tiltCardEls[i]?.isConnected) tiltCardEls[i].style.transform = '';
  }
  tiltCardEls = [];
}

function refreshTiltCards() {
  const nextEls = [...document.querySelectorAll(TILT_CARD_SELECTOR)];
  const nextSet = new Set(nextEls);
  for (let i = 0; i < tiltCardEls.length; i++) {
    const oldEl = tiltCardEls[i];
    if (!nextSet.has(oldEl) && oldEl?.isConnected) oldEl.style.transform = '';
  }
  tiltCardEls = nextEls;
  visibleTiltCards.clear();
  if (typeof IntersectionObserver !== 'undefined') {
    if (!tiltCardObserver) {
      tiltCardObserver = new IntersectionObserver((entries) => {
        for (let i = 0; i < entries.length; i++) {
          const el = entries[i].target;
          if (entries[i].isIntersecting) {
            visibleTiltCards.add(el);
            if (lastTiltTf && depthPct > 0 && !isSuppressed()) el.style.transform = lastTiltTf;
          } else {
            visibleTiltCards.delete(el);
          }
        }
      }, { rootMargin: '120px 0px' });
    } else {
      tiltCardObserver.disconnect();
    }
    for (let i = 0; i < tiltCardEls.length; i++) {
      visibleTiltCards.add(tiltCardEls[i]);
      tiltCardObserver.observe(tiltCardEls[i]);
    }
  } else {
    for (let i = 0; i < tiltCardEls.length; i++) visibleTiltCards.add(tiltCardEls[i]);
  }
  if (lastTiltTf && depthPct > 0 && !isSuppressed()) {
    for (const el of visibleTiltCards) {
      if (el.isConnected) el.style.transform = lastTiltTf;
    }
  }
}

/** Write GPU-composited deck tilt transform DIRECTLY onto only the ~2–6 visible top-level cards!
 * Avoids inherited CSS custom properties on .main-container (eliminates 58ms/frame full-DOM style recalc!). */
function updateCompositorTilt(norm, nowMs = performance.now()) {
  if (norm <= 0) return;
  if (tiltCardEls.length === 0) refreshTiltCards();
  // Pace direct card transform writes at ~20Hz while CSS compositor interpolates smoothly at 60/120Hz!
  if (lastTiltTf && (nowMs - lastTiltUpdateMs) < 48) return;
  const rxVal = tiltLocked
    ? 4.5 * norm
    : (4.5 * norm) + (0.5 - smoothNy) * 9.0 * norm;
  const ryVal = tiltLocked
    ? 0
    : (smoothNx - 0.5) * 11.0 * norm;
  // Quantize to 0.2deg steps so tiny micro-jitter never invalidates styles
  const cardRx = `${(Math.round(rxVal * 5) / 5).toFixed(1)}deg`;
  const cardRy = `${(Math.round(ryVal * 5) / 5).toFixed(1)}deg`;
  if (cardRx === lastTiltRx && cardRy === lastTiltRy) return;
  lastTiltRx = cardRx;
  lastTiltRy = cardRy;
  lastTiltUpdateMs = nowMs;
  const tf = `perspective(1150px) rotateX(${cardRx}) rotateY(${cardRy})`;
  lastTiltTf = tf;
  for (const el of visibleTiltCards) {
    if (el.isConnected) el.style.transform = tf;
  }
}

function wake(frames = 8) {
  dirtyFrames = Math.max(dirtyFrames, isSoftwareGL ? Math.min(frames, 4) : frames);
  if (rafId === null && depthPct > 0 && !isSuppressed() && !document.hidden) {
    lastFrameMs = performance.now();
    rafId = requestAnimationFrame(renderLoop);
  }
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function renderLoop(now) {
  rafId = null;
  if (depthPct <= 0 || isSuppressed() || document.hidden) return;

  const audio = visualBus.audio;
  const isScrollingNow = now < scrollingUntil;
  if (isScrollingNow) {
    if (!audio.isPlaying) {
      // Yield main thread completely while scrolling paused — resume smoothly once scroll settles!
      if (!scrollResumeTimer) {
        scrollResumeTimer = setTimeout(() => {
          scrollResumeTimer = 0;
          if (depthPct > 0 && !isSuppressed() && !document.hidden) wake(6);
        }, 165);
      }
      return;
    }
    // While playing + scrolling, pace 3D loop to ~30Hz so compositor scroll stays silky smooth!
    if ((now - lastScrollPlayMs) < 32) {
      rafId = requestAnimationFrame(renderLoop);
      return;
    }
    lastScrollPlayMs = now;
  }
  const ptr = visualBus.pointer;
  if (!gyroActive) {
    if (ptr.inside && ptr.active > 0.02) {
      targetNx = ptr.nx;
      targetNy = ptr.ny;
    } else {
      targetNx = 0.5;
      targetNy = 0.34;
    }
  }
  const settling = Math.abs(targetNx - smoothNx) > 0.003 || Math.abs(targetNy - smoothNy) > 0.003;
  const isIdleAmbient = !audio.isPlaying && !settling && dirtyFrames <= 0 && !hoveredKey && !pressedKey && activeScanners.size === 0 && flairByBar.size === 0;

  // Pace idle ambient world/water/crystal animations cleanly by quality tier to save GPU power;
  // snap immediately to full 60/120fps on playback, pointer tilt, hover, press, or beat pulses!
  const idleIntervalMs = qualityTier === 'ultra' ? 0 : qualityTier === 'eco' ? 42 : 32;
  if (isIdleAmbient && idleIntervalMs > 0 && (now - lastIdleRenderMs) < idleIntervalMs) {
    rafId = requestAnimationFrame(renderLoop);
    return;
  }
  lastIdleRenderMs = now;

  const frameDeltaMs = Math.max(1, now - lastFrameMs);
  const dt = Math.min(0.05, Math.max(0.001, frameDeltaMs / 1000));
  lastFrameMs = now;
  const norm = depthPct / 100;

  // Adaptive Dynamic Resolution Auto-Scaler (active frames only, hardware GPUs in Std/Ultra)
  if (!isIdleAmbient && !isSoftwareGL && qualityTier !== 'eco' && frameDeltaMs < 120) {
    emaFrameMs = emaFrameMs * 0.88 + frameDeltaMs * 0.12;
    if (emaFrameMs > 22.0) {
      slowFrameStreak++;
      fastFrameStreak = 0;
      if (slowFrameStreak >= 12 && dynScale > 0.65) {
        dynScale = Math.max(0.65, +(dynScale - 0.10).toFixed(2));
        slowFrameStreak = 0;
        resizeWorldCanvas();
      }
    } else if (emaFrameMs < 14.5) {
      fastFrameStreak++;
      slowFrameStreak = 0;
      if (fastFrameStreak >= 45 && dynScale < 1.0) {
        dynScale = Math.min(1.0, +(dynScale + 0.05).toFixed(2));
        fastFrameStreak = 0;
        resizeWorldCanvas();
      }
    } else {
      slowFrameStreak = 0;
      fastFrameStreak = 0;
    }
  }

  if (structureDirty) sync3DBeatBlocks(true);
  if (now < paletteTransitionUntil) {
    refreshLiveBeatPaletteColors();
    worldDirty = true;
  }

  const realEnergy = audio.isPlaying ? Math.min(1, audio.energy * 1.55 + audio.beatPulse * 0.45) : 0;
  const realLow = audio.isPlaying ? Math.min(1, audio.low * 1.7) : 0;
  const realMid = audio.isPlaying ? Math.min(1, (audio.mid || 0) * 1.65) : 0;
  const realHigh = audio.isPlaying ? Math.min(1, (audio.high || 0) * 1.65) : 0;

  smoothNx += (targetNx - smoothNx) * Math.min(1, dt * 7);
  smoothNy += (targetNy - smoothNy) * Math.min(1, dt * 7);

  phaseSec += dt * (audio.isPlaying ? (1 + realEnergy * 1.4) : 0.28);
  const worldProf = getWorldProfile();
  const beatProf = getBeatProfile();
  const isRandWorld = !mashup.world && activeTheme === 'random';
  const isRandBeat = !mashup.beat && activeTheme === 'random';
  const randPal = (isRandWorld || isRandBeat) ? (cachedRandPal || (cachedRandPal = readThemePaletteRgb())) : null;

  // Audio-Spectrum Reactive 3D Scene Lighting (#13): bass warms key light, mids breathe rim, highs crisp up specular!
  // Carefully capped so the 14 physical non-emissive materials remain crisp with zero glow blowout.
  const baseKey = beatProf.key;
  dynKeyCol[0] = Math.min(1.15, baseKey[0] + realLow * 0.14 + realHigh * 0.04);
  dynKeyCol[1] = Math.min(1.15, baseKey[1] + realLow * 0.05 + realHigh * 0.08);
  dynKeyCol[2] = Math.min(1.15, Math.max(0.05, baseKey[2] - realLow * 0.04 + realHigh * 0.14));

  const baseRim = isRandBeat ? randPal.accent : beatProf.rim;
  const rimBoost = 1.0 + realMid * 0.18 + realHigh * 0.08;
  dynRimCol[0] = Math.min(1.2, baseRim[0] * rimBoost);
  dynRimCol[1] = Math.min(1.2, baseRim[1] * rimBoost);
  dynRimCol[2] = Math.min(1.2, baseRim[2] * rimBoost);

  const isScrolling = now < scrollingUntil;
  const isCompact = window.innerWidth <= 767;
  const animBeatTick = (now - lastAnimBeatMs) >= (isCompact ? 42 : 24);
  if (animBeatTick) lastAnimBeatMs = now;

  // === DRAW CALL #1: Unified Single-Context WebGL2 World + Static GPU FBO Cache + Card Shadows (#20) ===
  const isAnimatedWorldTheme = worldProf.id === 0 || worldProf.id === 1 || worldProf.id === 2 || worldProf.id === 6 || worldProf.id === 7 || worldProf.id === 8 || worldProf.id === 10 || worldProf.id === 12 || worldProf.id === 16;
  const worldKey = `${worldProf.id}:${norm.toFixed(3)}:${smoothNx.toFixed(3)}:${smoothNy.toFixed(3)}:${realEnergy.toFixed(3)}:${realLow.toFixed(3)}:${worldWidthPx}x${worldHeightPx}`;
  const shouldDrawWorld = worldDirty || cardShadowRectsDirty || (!isScrolling && (worldKey !== lastWorldKey || (isAnimatedWorldTheme && !isSoftwareGL)));
  if (shouldDrawWorld) {
    const worldRim = isRandWorld ? randPal.accent : [
      Math.min(1.2, worldProf.rim[0] * (1 + realMid * 0.18)),
      Math.min(1.2, worldProf.rim[1] * (1 + realLow * 0.10)),
      Math.min(1.2, worldProf.rim[2] * (1 + realHigh * 0.18)),
    ];
    if (unifiedWorld && viewportGL && !viewportGL.isLost()) {
      const forceBake = worldDirty;
      lastWorldKey = worldKey;
      worldDirty = false;
      latestWorldFrame = {
        themeId: worldProf.id,
        time: phaseSec,
        depth: norm,
        audio: realEnergy,
        low: realLow,
        lightX: smoothNx,
        lightY: smoothNy,
        skyTop: worldProf.skyTop,
        skyBot: worldProf.skyBot,
        floorCol: isRandWorld ? randPal.bg : worldProf.floor,
        gridCol: isRandWorld ? randPal.main : worldProf.grid,
        rimCol: worldRim,
        fillCol: isRandWorld ? randPal.main : worldProf.fill,
        animated: isAnimatedWorldTheme && !isSoftwareGL,
        forceBake,
      };
      viewportGL.setWorldActive(true);
      viewportGL.compositeNow();
    } else if (wgl) {
      const wp = getWorldProgram(worldProf.id);
      if (wp) {
        lastWorldKey = worldKey;
        worldDirty = false;
        const wl = wp.loc;
        wgl.useProgram(wp.prog);
        wgl.bindVertexArray(worldVao);
        wgl.activeTexture(wgl.TEXTURE0);
        wgl.bindTexture(wgl.TEXTURE_2D, worldNoiseTex);
        if (wl.uNoiseTex !== null) wgl.uniform1i(wl.uNoiseTex, 0);
        wgl.uniform2f(wl.uRes, worldCanvas.width, worldCanvas.height);
        wgl.uniform1f(wl.uTime, phaseSec);
        wgl.uniform1f(wl.uDepth, norm);
        wgl.uniform1f(wl.uAudio, realEnergy);
        wgl.uniform1f(wl.uLow, realLow);
        wgl.uniform2f(wl.uLight, smoothNx, smoothNy);
        wgl.uniform3fv(wl.uSkyTop, worldProf.skyTop);
        wgl.uniform3fv(wl.uSkyBot, worldProf.skyBot);
        wgl.uniform3fv(wl.uFloorCol, isRandWorld ? randPal.bg : worldProf.floor);
        wgl.uniform3fv(wl.uGridCol, isRandWorld ? randPal.main : worldProf.grid);
        wgl.uniform3fv(wl.uRimCol, worldRim);
        wgl.uniform3fv(wl.uFillCol, isRandWorld ? randPal.main : worldProf.fill);
        wgl.drawArrays(wgl.TRIANGLE_STRIP, 0, 4);
      }
    }
  }

  // === LAYER 2: Specialized Beat Shader + Zero-Copy ImageBitmap Transfer (Viewport Culled!) ===
  let anyMoving = false;
  const bp = bgl ? getBeatProgram(beatProf.id) : null;
  if (bgl && bp && barRecords.length > 0) {
    const bl = bp.loc;
    const dpr = getBeatDpr();
    const tiltMul = (tiltLocked || qualityTier === 'eco') ? 0 : 1;
    // Smoothly extrude from flat 2D (~1.2px) at 1% up to full 40px 3D depth at 100%!
    const extrudeBaseZ = 1.2 + norm * 38.8;
    const shape = beatMeshes[beatProf.shape] || beatMeshes[0];
    const palNow = cachedRandPal || (cachedRandPal = readThemePaletteRgb());

    const camKey = `${smoothNx.toFixed(3)}:${smoothNy.toFixed(3)}:${norm.toFixed(3)}:${beatProf.id}:${tiltMul}:${qualityTier}`;
    const camChanged = camKey !== lastCamKey;
    lastCamKey = camKey;

    const isAnimatedBeatTheme = beatProf.id === 2 || beatProf.id === 7 || beatProf.id === 8 || beatProf.id === 11;

    let maxPw = offCanvas.width;
    let maxPh = offCanvas.height;
    for (let rIdx = 0; rIdx < barRecords.length; rIdx++) {
      const rec = barRecords[rIdx];
      if (!rec.barEl.isConnected || !rec.visible) continue;
      if (rec.layoutDirty || rec.cssW < 8) {
        const bw = rec.barEl.offsetWidth;
        const bh = rec.barEl.offsetHeight;
        if (bw < 8 || bh < 8) { rec.cssW = 0; continue; }
        rec.cssW = bw + PAD_X * 2;
        rec.cssH = bh + PAD_Y * 2;
        rec.pw = Math.max(1, Math.round(rec.cssW * dpr));
        rec.ph = Math.max(1, Math.round(rec.cssH * dpr));
        if (rec.canvas.width !== rec.pw || rec.canvas.height !== rec.ph) {
          rec.canvas.width = rec.pw;
          rec.canvas.height = rec.ph;
        }
        for (let i = 0; i < rec.beats.length; i++) {
          const st = rec.beats[i];
          if (!st.el?.isConnected) { st.w = 0; continue; }
          const loc = getLocalCenterInBar(st.el, rec.barEl);
          st.lx = loc.lx; st.ly = loc.ly; st.w = loc.w; st.h = loc.h;
        }
        rec.layoutDirty = false;
        rec.dirty = true;
      }
      if (!useZeroCopyBitmap) {
        if (rec.pw > maxPw) maxPw = rec.pw;
        if (rec.ph > maxPh) maxPh = rec.ph;
      }
    }
    if (!useZeroCopyBitmap && (offCanvas.width < maxPw || offCanvas.height < maxPh)) {
      offCanvas.width = maxPw;
      offCanvas.height = maxPh;
    }

    bgl.enable(bgl.SCISSOR_TEST);
    const camTiltX = (smoothNx - 0.5) * 145 * norm * tiltMul;
    const camTiltY = (0.5 - smoothNy) * 115 * norm * tiltMul;
    const deckRotX = (0.14 + (0.5 - smoothNy) * 0.22) * norm * tiltMul;
    const deckRotY = ((smoothNx - 0.5) * 0.26) * norm * tiltMul;
    const lightX = (smoothNx - 0.5) * 760;
    const lightY = 240 + (0.5 - smoothNy) * 280;

    // Real horizontal shake acceleration of the glass containers from cursor/phone tilt
    const physDt = Math.min(0.033, Math.max(0.004, dt));
    const tiltNormX = (smoothNx - 0.5) * 2.0 * norm * tiltMul;
    const tiltVelX = (tiltNormX - prevTiltNormX) / physDt;
    const tiltAccX = Math.max(-18, Math.min(18, (tiltVelX - prevTiltVelX) / physDt));
    prevTiltNormX = tiltNormX;
    prevTiltVelX = tiltVelX;
    const isBeachFluid = beatProf.id === 7;
    // Per-Theme Beat Physics spring parameters (#11) for non-Beach themes
    const physOmega = beatProf.id === 6 ? 15.0 : beatProf.id === 5 ? 9.5 : beatProf.id === 4 ? 24.0 : beatProf.id === 9 ? 20.0 : beatProf.id === 11 ? 22.0 : 17.0;
    const physZeta = beatProf.id === 6 ? 0.22 : beatProf.id === 5 ? 0.28 : beatProf.id === 4 ? 0.50 : beatProf.id === 9 ? 0.42 : beatProf.id === 11 ? 0.18 : 0.32;

    for (let rIdx = 0; rIdx < barRecords.length; rIdx++) {
      const rec = barRecords[rIdx];
      if (!rec.visible || rec.cssW < 8 || !rec.barEl.isConnected) continue;

      let barMoving = false;
      for (let i = 0; i < rec.beats.length; i++) {
        const st = rec.beats[i];
        if (st.w < 3 || st.h < 3) continue;
        const prevPulse = st.pulse;
        if (st.pulse > 0.004) {
          st.pulse *= Math.pow(0.032, dt);
          barMoving = true;
        } else if (st.pulse !== 0) {
          st.pulse = 0;
          barMoving = true;
        }
        const hTarget = hoveredKey === st.key ? 1 : 0;
        const pTarget = pressedKey === st.key ? 1 : 0;
        if (Math.abs(hTarget - st.hover) > 0.01) { st.hover += (hTarget - st.hover) * Math.min(1, dt * 14); barMoving = true; }
        else if (st.hover !== hTarget) { st.hover = hTarget; barMoving = true; }
        if (Math.abs(pTarget - st.press) > 0.01) { st.press += (pTarget - st.press) * Math.min(1, dt * 20); barMoving = true; }
        else if (st.press !== pTarget) { st.press = pTarget; barMoving = true; }

        if (isBeachFluid) {
          // Real 2-DOF coupled damped spring-mass shallow-water slosh + vertical G-force splash physics!
          const curPop = st.pulse * 1.0 + st.hover * 0.24 - st.press * 0.36;
          const prevPop = st.prevPop ?? curPop;
          const popVel = (curPop - prevPop) / physDt;
          const prevPopVel = st.prevPopVel ?? 0;
          const popAcc = Math.max(-32, Math.min(32, (popVel - prevPopVel) / physDt));
          st.prevPop = curPop;
          st.prevPopVel = popVel;

          let sloshAng = st.sloshAng || 0;
          let sloshVel = st.sloshVel || 0;
          let splashY = st.splashY || 0;
          let splashVel = st.splashVel || 0;
          let churn = st.churn || 0;

          // Unique per-tank natural slosh frequency so neighboring cubes slosh organically out-of-phase
          const omegaS = 10.2 + (i % 5) * 1.15;
          const zetaS = 0.20;
          const omegaV = 12.6 + (i % 3) * 1.3;
          const zetaV = 0.26;

          // Fresh beat pop-up fires a sharp upward G-force + asymmetric side-wall slosh impulse!
          if (prevPulse > 0.82 && !st.sloshKicked) {
            const kickDir = ((i + rIdx) % 2 === 0 ? 1 : -1) * (0.80 + 0.40 * Math.sin(i * 1.9 + phaseSec * 3.1));
            sloshVel += kickDir * (st.isAccent ? 8.2 : 6.2);
            // Upward pop compresses water initially, then flings water column & spray upward at the apex!
            splashVel += st.isAccent ? 4.8 : 3.6;
            churn = Math.min(1, churn + (st.isAccent ? 0.94 : 0.76));
            st.sloshKicked = true;
          } else if (prevPulse < 0.35) {
            st.sloshKicked = false;
          }

          // Gravity equilibrium angle follows static container tilt (-tiltNormX * 0.24),
          // while horizontal shake acceleration (-tiltAccX) + vertical container deceleration (-popAcc) drive real inertia!
          const eqAng = -tiltNormX * 0.24;
          const sloshAcc = -omegaS * omegaS * (sloshAng - eqAng) - 2 * zetaS * omegaS * sloshVel - tiltAccX * 0.45;
          sloshVel += sloshAcc * physDt;
          sloshAng = Math.max(-0.95, Math.min(0.95, sloshAng + sloshVel * physDt));

          // Vertical fluid heave driven by container vertical acceleration (-popAcc) + slosh-to-splash wall-impact coupling!
          const wallSlam = Math.max(0, Math.abs(sloshAng) - 0.32) * Math.abs(sloshVel) * 0.95;
          const splashAcc = -omegaV * omegaV * splashY - 2 * zetaV * omegaV * splashVel - popAcc * 0.14 + wallSlam;
          splashVel += splashAcc * physDt;
          splashY = Math.max(-0.34, Math.min(0.54, splashY + splashVel * physDt));

          // Turbulent churning energy spikes on violent slosh/pop acceleration and decays smoothly to calm water
          const energyIn = (Math.abs(popAcc) * 0.035 + Math.abs(tiltAccX) * 0.03 + Math.abs(sloshVel) * 0.08 + Math.abs(splashVel) * 0.10) * physDt * 8.0;
          churn = Math.min(1, Math.max(0, churn * Math.pow(0.24, physDt) + energyIn));

          st.sloshAng = sloshAng;
          st.sloshVel = sloshVel;
          st.splashY = splashY;
          st.splashVel = splashVel;
          st.churn = churn;

          if (Math.abs(sloshAng - eqAng) > 0.005 || Math.abs(sloshVel) > 0.015 || Math.abs(splashY) > 0.005 || Math.abs(splashVel) > 0.015 || churn > 0.012) {
            barMoving = true;
          }
        } else {
          // Per-Theme 3D Beat Spring Physics (#11): plush squish, glaze wobble, nut recoil, hydraulic snap, chip detent, crystal chime!
          let pAmp = st.physAmp || 0;
          let pVel = st.physVel || 0;
          if (prevPulse > 0.82 && !st.physKicked) {
            const impulse = beatProf.id === 6 ? 7.8 : beatProf.id === 5 ? 5.6 : beatProf.id === 4 ? -6.5 : beatProf.id === 9 ? -7.2 : 5.4;
            pVel += impulse * (st.isAccent ? 1.25 : 1.0);
            st.physKicked = true;
          } else if (prevPulse < 0.35) {
            st.physKicked = false;
          }
          const pAcc = -physOmega * physOmega * pAmp - 2 * physZeta * physOmega * pVel;
          pVel += pAcc * physDt;
          pAmp = Math.max(-0.55, Math.min(0.65, pAmp + pVel * physDt));
          st.physAmp = pAmp;
          st.physVel = pVel;
          if (Math.abs(pAmp) > 0.004 || Math.abs(pVel) > 0.018) {
            barMoving = true;
          } else if (pAmp !== 0 || pVel !== 0) {
            st.physAmp = 0;
            st.physVel = 0;
          }
        }
      }
      const trState = barTravelers.get(rec.barKey);
      if (trState && trState.active && trState.prog < 1) {
        trState.prog = Math.min(1, trState.prog + dt * 7.6);
        barMoving = true;
      }
      const flListCheck = flairByBar.get(rec.barKey);
      const hasActiveFlair = Boolean(flListCheck && flListCheck.length > 0);
      if (barMoving) anyMoving = true;

      // Smart per-bar redraw culling: only redraw bars that actually changed, pulsed, moved, or run an animated material!
      const needsDraw = rec.dirty || camChanged || barMoving || hasActiveFlair || (isAnimatedBeatTheme && !isSoftwareGL && !isScrolling && animBeatTick);
      if (!needsDraw) continue;
      rec.dirty = false;

      if (rec.bmpCtx && (offCanvas.width !== rec.pw || offCanvas.height !== rec.ph)) {
        offCanvas.width = rec.pw;
        offCanvas.height = rec.ph;
      }

      const w = rec.cssW;
      const h = rec.cssH;
      let instCount = 0;

      for (let i = 0; i < rec.beats.length && instCount < MAX_INSTANCES; i++) {
        const st = rec.beats[i];
        if (st.w < 3 || st.h < 3) continue;

        const cx = st.lx - w * 0.5;
        const cy = h * 0.5 - st.ly;
        const restMul = st.isRest ? 0.24 : st.isGhost ? 0.48 : st.isAccent ? 1.32 : 1.0;
        const ghostScale = st.isGhost ? 0.80 : 1.0;
        const pSpring = isBeachFluid ? 0 : (st.physAmp || 0);
        // Theme-specific 3D deformation from spring physics (#11):
        // Hello Kitty (6): elastic plush squash-and-stretch bulge; Ice Cream (5): viscous wobble;
        // Gundam (9) / Automata (4): crisp axial recoil/detent kick; others: lively harmonic bounce!
        const wSpringMul = beatProf.id === 6 ? (1 + pSpring * 0.16) : beatProf.id === 5 ? (1 + pSpring * 0.10) : (1 + pSpring * 0.05);
        const hSpringMul = beatProf.id === 6 ? (1 + pSpring * 0.14) : beatProf.id === 5 ? (1 - pSpring * 0.08) : (1 + pSpring * 0.05);
        const dzSpring = beatProf.id === 6 ? (-pSpring * 14 * norm) : (pSpring * 12 * norm);
        const pzSpring = (beatProf.id === 4 || beatProf.id === 9) ? (pSpring * 14 * norm) : (pSpring * 7 * norm);
        const dz = Math.max(1.2, extrudeBaseZ * restMul * (1 - st.press * 0.55) + st.hover * 9 * norm + st.pulse * (10 + norm * 42) + dzSpring);
        const pz = (st.isRest ? -4 : st.isGhost ? -2.5 : st.isAccent ? 7 : 0) * norm + st.hover * 7 * norm - st.press * 9 * norm + st.pulse * (8 + norm * 32) + pzSpring;
        const flags = (st.isRest ? 1 : 0) + (st.isAccent ? 2 : 0) + (st.isGhost ? 4 : 0) + (st.isEdited ? 8 : 0);
        const em = (st.isAccent ? 0.38 : st.isGhost ? 0.04 : 0.14) + st.hover * 0.24;

        if (st.sliceCount > 1 && !st.isRest) {
          const blades = Math.min(8, st.sliceCount);
          const gap = Math.min(3, st.w * 0.07);
          const bw = Math.max(2.5, (st.w * ghostScale - gap * (blades - 1)) / blades);
          for (let s = 0; s < blades && instCount < MAX_INSTANCES; s++) {
            const bx = cx - (st.w * ghostScale) * 0.5 + bw * 0.5 + s * (bw + gap);
            const o = instCount * 12;
            instData[o]     = bx;
            instData[o + 1] = cy;
            instData[o + 2] = bw * wSpringMul;
            instData[o + 3] = st.h * 0.92 * ghostScale * hSpringMul;
            instData[o + 4] = dz * (0.88 + (s % 2) * 0.26);
            instData[o + 5] = pz;
            instData[o + 6] = st.pulse;
            instData[o + 7] = flags | 2;
            instData[o + 8] = isBeachFluid ? (st.sloshAng || 0) : beatProf.rim[0];
            instData[o + 9] = isBeachFluid ? (st.splashY || 0) : beatProf.rim[1];
            instData[o + 10] = isBeachFluid ? (st.churn || 0) : beatProf.rim[2];
            instData[o + 11] = em + 0.2;
            instCount++;
          }
        } else {
          const o = instCount * 12;
          instData[o]     = cx;
          instData[o + 1] = cy;
          instData[o + 2] = st.w * ghostScale * (1 + st.pulse * 0.07 - st.press * 0.04) * wSpringMul;
          instData[o + 3] = st.h * ghostScale * (1 + st.pulse * 0.09 - st.press * 0.04) * hSpringMul;
          instData[o + 4] = dz;
          instData[o + 5] = pz;
          instData[o + 6] = st.pulse;
          instData[o + 7] = flags;
          instData[o + 8] = isBeachFluid ? (st.sloshAng || 0) : st.r;
          instData[o + 9] = isBeachFluid ? (st.splashY || 0) : st.g;
          instData[o + 10] = isBeachFluid ? (st.churn || 0) : st.bCol;
          instData[o + 11] = em;
          instCount++;
        }
      }

      bgl.viewport(0, 0, rec.pw, rec.ph);
      bgl.scissor(0, 0, rec.pw, rec.ph);
      bgl.clearColor(0, 0, 0, 0);
      bgl.clear(bgl.COLOR_BUFFER_BIT | bgl.DEPTH_BUFFER_BIT);

      if (instCount > 0) {
        bgl.enable(bgl.DEPTH_TEST);
        bgl.enable(bgl.BLEND);
        bgl.blendFunc(bgl.ONE, bgl.ONE_MINUS_SRC_ALPHA);

        bgl.useProgram(bp.prog);
        bgl.activeTexture(bgl.TEXTURE0);
        bgl.bindTexture(bgl.TEXTURE_2D, beatNoiseTex);
        if (bl.uNoiseTex !== null) bgl.uniform1i(bl.uNoiseTex, 0);
        bgl.bindBuffer(bgl.ARRAY_BUFFER, instBuf);
        bgl.bufferSubData(bgl.ARRAY_BUFFER, 0, instData.subarray(0, instCount * 12));

        bgl.uniform2f(bl.uRes, w, h);
        bgl.uniform1f(bl.uDepth, norm);
        bgl.uniform2f(bl.uCamTilt, camTiltX, camTiltY);
        bgl.uniform2f(bl.uDeckRot, deckRotX, deckRotY);
        if (bl.uCornerRad !== null) bgl.uniform1f(bl.uCornerRad, palNow.cornerRad ?? 8);
        if (bl.uUseRounded !== null) bgl.uniform1f(bl.uUseRounded, shape.isRounded ? 1.0 : 0.0);
        bgl.uniform3fv(bl.uKeyCol, dynKeyCol);
        bgl.uniform3fv(bl.uFillCol, isRandBeat ? randPal.main : beatProf.fill);
        bgl.uniform3fv(bl.uRimCol, dynRimCol);
        if (bl.uMainCol !== null) bgl.uniform3fv(bl.uMainCol, palNow.main);
        if (bl.uAccentCol !== null) bgl.uniform3fv(bl.uAccentCol, palNow.accent);
        if (bl.uAlt1Col !== null) bgl.uniform3fv(bl.uAlt1Col, palNow.alt1);
        if (bl.uAlt2Col !== null) bgl.uniform3fv(bl.uAlt2Col, palNow.alt2);
        if (bl.uHighlightCol !== null) bgl.uniform3fv(bl.uHighlightCol, palNow.beatHighlight);
        bgl.uniform3f(bl.uLightPos, lightX, lightY, 640);
        bgl.uniform1f(bl.uStyle, beatProf.style);
        bgl.uniform1f(bl.uTime, phaseSec);
        bgl.uniform1f(bl.uSpecStr, beatProf.spec * (1 + realHigh * 0.18));
        bgl.uniform1f(bl.uRough, beatProf.rough);
        bgl.uniform1f(bl.uAudio, realEnergy);

        bgl.bindVertexArray(shape.vao);
        bgl.drawElementsInstanced(bgl.TRIANGLES, shape.count, bgl.UNSIGNED_SHORT, 0, instCount);
      }

      // Per-Bar Playhead Laser Scanner + Theme Flair Bursts — ONLY for inherently light-emitting themes!
      // Physical non-emissive materials (wood, paper, ice cream, plush, water, armor, ink) NEVER emit neon halos or laser beams!
      const isEmissiveTheme = beatProf.id === 1 || beatProf.id === 2 || beatProf.id === 8 || beatProf.id === 10;
      let fCount = 0;
      const scanBeatKey = isEmissiveTheme ? activeScanners.get(rec.barKey) : null;
      if (scanBeatKey) {
        const st = beatByKey.get(scanBeatKey);
        if (st && st.w >= 3) {
          const o = fCount * 8;
          flairData[o] = st.lx - w * 0.5;
          flairData[o + 1] = h * 0.5 - st.ly;
          flairData[o + 2] = st.h * 0.68;
          flairData[o + 3] = 1.0;
          flairData[o + 4] = dynRimCol[0]; flairData[o + 5] = dynRimCol[1]; flairData[o + 6] = dynRimCol[2]; flairData[o + 7] = 5.0;
          fCount++;
        }
      }
      const flList = flairByBar.get(rec.barKey);
      if (flList && flList.length > 0) {
        if (!isEmissiveTheme) {
          flairByBar.delete(rec.barKey);
        } else {
          for (let i = flList.length - 1; i >= 0; i--) {
            const fl = flList[i];
            fl.life -= dt * 2.5;
            if (fl.life <= 0) {
              flList.splice(i, 1);
            } else if (fCount < MAX_FLAIRS) {
              anyMoving = true;
              const liveB = beatByKey.get(fl.beatKey);
              if (liveB && liveB.w >= 3) { fl.lx = liveB.lx; fl.ly = liveB.ly; }
              const t = 1 - fl.life;
              const o = fCount * 8;
              flairData[o] = fl.lx - w * 0.5;
              flairData[o + 1] = h * 0.5 - fl.ly;
              flairData[o + 2] = fl.size * (0.7 + t * 2.1);
              flairData[o + 3] = fl.life;
              flairData[o + 4] = fl.r; flairData[o + 5] = fl.g; flairData[o + 6] = fl.b; flairData[o + 7] = fl.type;
              fCount++;
            }
          }
          if (flList.length === 0) flairByBar.delete(rec.barKey);
        }
      }
      if (fCount > 0) {
        bgl.disable(bgl.DEPTH_TEST);
        bgl.blendFunc(bgl.SRC_ALPHA, bgl.ONE);
        bgl.useProgram(flairProg);
        bgl.uniform2f(fLoc.uRes, w, h);
        bgl.bindVertexArray(flairVao);
        bgl.bindBuffer(bgl.ARRAY_BUFFER, flairBuf);
        bgl.bufferSubData(bgl.ARRAY_BUFFER, 0, flairData.subarray(0, fCount * 8));
        bgl.drawArraysInstanced(bgl.TRIANGLE_STRIP, 0, 4, fCount);
      }

      // Theme-Native 3D Playhead Traveler (#15): glides smoothly beat-to-beat with parabolic arc!
      // Uses crisp SRC_ALPHA/ONE_MINUS_SRC_ALPHA on physical themes (zero neon blowout!) and additive on emissive themes.
      if (trState && trState.active) {
        const liveTarget = beatByKey.get(trState.beatKey);
        if (liveTarget && liveTarget.w >= 3) {
          trState.toLx = liveTarget.lx;
          trState.toLy = liveTarget.ly;
        }
        const te = trState.prog * trState.prog * (3 - 2 * trState.prog);
        const hopY = Math.sin(te * Math.PI) * (9 + norm * 8);
        const tx = trState.fromLx + (trState.toLx - trState.fromLx) * te;
        const ty = trState.fromLy + (trState.toLy - trState.fromLy) * te - hopY - ((liveTarget?.h || 32) * 0.44);
        const trType = getTravelerType(beatProf.id);
        const trCol = isEmissiveTheme ? dynRimCol : (beatProf.id === 7 ? [0.18, 0.86, 0.96] : beatProf.id === 0 ? [0.98, 0.86, 0.36] : palNow.accent);
        flairData[0] = tx - w * 0.5;
        flairData[1] = h * 0.5 - ty;
        flairData[2] = Math.max(8, Math.min(14, (liveTarget?.h || 32) * 0.32));
        flairData[3] = 0.96;
        flairData[4] = trCol[0];
        flairData[5] = trCol[1];
        flairData[6] = trCol[2];
        flairData[7] = trType;

        bgl.disable(bgl.DEPTH_TEST);
        bgl.blendFunc(bgl.SRC_ALPHA, isEmissiveTheme ? bgl.ONE : bgl.ONE_MINUS_SRC_ALPHA);
        bgl.useProgram(flairProg);
        bgl.uniform2f(fLoc.uRes, w, h);
        bgl.bindVertexArray(flairVao);
        bgl.bindBuffer(bgl.ARRAY_BUFFER, flairBuf);
        bgl.bufferSubData(bgl.ARRAY_BUFFER, 0, flairData.subarray(0, 8));
        bgl.drawArraysInstanced(bgl.TRIANGLE_STRIP, 0, 4, 1);
      }

      // Zero-copy GPU ImageBitmap handoff straight to compositor (falls back cleanly to 2D blit!)
      if (rec.bmpCtx) {
        rec.bmpCtx.transferFromImageBitmap(offCanvas.transferToImageBitmap());
      } else if (rec.ctx2d) {
        rec.ctx2d.clearRect(0, 0, rec.pw, rec.ph);
        rec.ctx2d.drawImage(offCanvas, 0, offCanvas.height - rec.ph, rec.pw, rec.ph, 0, 0, rec.pw, rec.ph);
      }
    }
    bgl.disable(bgl.SCISSOR_TEST);
  }

  // Apply GPU deck tilt AFTER all bar layout reads (skip during active scrolling for 0 style recalc!)
  if (!isScrolling) updateCompositorTilt(norm, now);

  if (dirtyFrames > 0) dirtyFrames--;
  const isAnimatedTheme = isAnimatedWorldTheme || beatProf.id === 11 || beatProf.id === 7;
  if (audio.isPlaying || anyMoving || settling || dirtyFrames > 0 || now < paletteTransitionUntil || (isAnimatedTheme && norm > 0 && !isSoftwareGL)) {
    rafId = requestAnimationFrame(renderLoop);
  }
}

function resolveBeatKeyFromTarget(target) {
  const sq = target?.closest?.('.beat-square[data-beat-index]');
  const bar = sq?.closest?.('.bar-visual');
  if (!sq || !bar) return null;
  return `${bar.dataset.containerIndex}:${bar.dataset.barIndex}:${sq.dataset.beatIndex}`;
}

function bindGlobalListeners() {
  if (listenersBound) return;
  listenersBound = true;

  window.addEventListener('resize', () => {
    resizeWorldCanvas();
    markAllBarsLayoutDirty();
    cardShadowRectsDirty = true;
    if (depthPct > 0) wake(12);
  }, { passive: true });

  window.addEventListener('scroll', () => {
    if (depthPct <= 0 || isSuppressed()) return;
    scrollingUntil = performance.now() + 150;
    // Desktop only: shift document-space GPU card shadows with 0 layout reads & 0 FBO rebakes!
    // Mobile skips shadow compositing on scroll for 100% compositor-driven 60/120Hz scrolling.
    if (window.innerWidth > 767 && unifiedWorld && viewportGL && !viewportGL.isLost() && shadowCount > 0) {
      viewportGL.requestComposite();
    }
  }, { passive: true });

  document.addEventListener('pointerover', (e) => {
    if (depthPct <= 0) return;
    const k = resolveBeatKeyFromTarget(e.target);
    if (k !== hoveredKey) { hoveredKey = k; wake(16); }
  }, true);
  document.addEventListener('pointerdown', (e) => {
    if (depthPct <= 0) return;
    const k = resolveBeatKeyFromTarget(e.target);
    if (k) { pressedKey = k; wake(16); }
  }, true);
  ['pointerup', 'pointercancel', 'blur'].forEach((ev) => {
    window.addEventListener(ev, () => {
      if (pressedKey) { pressedKey = null; wake(16); }
    }, true);
  });

  window.addEventListener('deviceorientation', (e) => {
    if (depthPct <= 0 || tiltLocked || isSuppressed()) return;
    if (typeof e.gamma !== 'number' || typeof e.beta !== 'number') return;
    gyroActive = true;
    targetNx = Math.max(0.05, Math.min(0.95, 0.5 + (e.gamma / 42) * 0.45));
    targetNy = Math.max(0.05, Math.min(0.95, 0.5 + ((e.beta - 38) / 42) * 0.45));
    wake(16);
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (depthPct > 0 && !isSuppressed()) wake(10);
  });

  document.addEventListener('themeapplied', (e) => {
    activeTheme = e.detail?.themeName || AppState.getCurrentTheme?.() || 'default';
    // Track live 300ms CSS @property color & border-radius transitions so 3D beats cross-fade smoothly in lockstep with 2D!
    paletteTransitionUntil = performance.now() + 420;
    refreshLiveBeatPaletteColors();
    applyDepthCSS();
    if (depthPct > 0 && !isSuppressed()) {
      structureDirty = true;
      wake(30);
    }
  });

  document.addEventListener('metronometrackbeat', (e) => {
    const d = e.detail || {};
    if (d.stopped) { clear3DPlayheads(); return; }
    trigger3DBeatPulse(d.trackIndex, d.bar, d.beat);
  });

  for (const ev of ['trackselectionchanged', 'barstructurechanged', 'beatsoundedited', 'historyapplied', 'appstatechange', 'editmodechanged']) {
    document.addEventListener(ev, () => {
      if (depthPct > 0) { structureDirty = true; cardShadowRectsDirty = true; wake(12); }
    });
  }
  AppState.subscribeMusicalMutations?.(() => {
    if (depthPct > 0) { structureDirty = true; wake(12); }
  });

  const tracksRoot = document.getElementById('all-tracks-wrapper');
  if (tracksRoot && typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver((mutations) => {
      if (depthPct <= 0) return;
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n.nodeType === 1 && !n.classList?.contains('d3-bar-gl-canvas')) {
            structureDirty = true;
            wake(12);
            return;
          }
        }
        if (m.removedNodes.length > 0) {
          structureDirty = true;
          wake(12);
          return;
        }
      }
    });
    mo.observe(tracksRoot, { childList: true, subtree: true });
  }
  if (tracksRoot && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      markAllBarsLayoutDirty();
      if (depthPct > 0 && !isSuppressed()) wake(10);
    });
    ro.observe(tracksRoot);
  }

  visualBus.subscribePointer(() => {
    gyroActive = false;
    if (depthPct > 0 && !isSuppressed()) wake(18);
  });
  visualBus.subscribeBeat(() => {
    if (depthPct > 0 && !isSuppressed()) wake(24);
  });
}

export function set3DDepth(nextPct, { persist = true } = {}) {
  depthPct = persist ? save3DDepthPref(nextPct) : Math.max(0, Math.min(100, Math.round(Number(nextPct) || 0)));
  activeTheme = AppState.getCurrentTheme?.() || document.body?.dataset?.plate || 'default';
  bindGlobalListeners();
  applyDepthCSS();
  controlsApi?.sync(depthPct);

  if (depthPct <= 0 || isSuppressed()) {
    stopLoop();
    clear3DPlayheads();
    removeAllBarCanvases();
    clearTiltCards();
    return depthPct;
  }

  updateCompositorTilt(depthPct / 100);
  if (!initWebGL2()) {
    applyDepthCSS();
    return depthPct;
  }

  structureDirty = true;
  applyDepthCSS();
  sync3DBeatBlocks(true);
  wake(24);
  return depthPct;
}

export function set3DTiltLocked(locked) {
  tiltLocked = Boolean(locked);
  saveTiltLockPref(tiltLocked);
  applyDepthCSS();
  controlsApi?.sync(depthPct);
  if (depthPct > 0) {
    updateCompositorTilt(depthPct / 100);
    wake(14);
  }
}

export function set3DQuality(tier) {
  qualityTier = saveQualityPref(tier);
  applyDepthCSS();
  resizeWorldCanvas();
  markAllBarsLayoutDirty();
  cardShadowRectsDirty = true;
  controlsApi?.sync(depthPct);
  if (depthPct > 0) {
    updateCompositorTilt(depthPct / 100);
    wake(14);
  }
}

export function set3DMashup(next = {}, { persist = true } = {}) {
  const merged = {
    world: next.world !== undefined ? next.world : mashup.world,
    beat: next.beat !== undefined ? next.beat : mashup.beat,
  };
  mashup = persist ? saveMashupPref(merged) : {
    world: merged.world && THEME_PROFILES[merged.world] ? merged.world : '',
    beat: merged.beat && THEME_PROFILES[merged.beat] ? merged.beat : '',
  };
  worldDirty = true;
  worldFboKey = '';
  lastCamKey = '';
  for (let i = 0; i < barRecords.length; i++) barRecords[i].dirty = true;
  controlsApi?.sync(depthPct);
  if (depthPct > 0 && !isSuppressed()) {
    wake(20);
  }
  return { ...mashup };
}

export function get3DMashup() {
  return { ...mashup };
}

export function get3DDepth() {
  return depthPct;
}

export function mount3DStageControls(themeMenu) {
  if (!themeMenu || themeMenu.querySelector('.theme-3d-controls')) {
    return controlsApi || { sync() {}, getDepth: () => depthPct };
  }

  tiltLocked = loadTiltLockPref();
  qualityTier = loadQualityPref();
  mashup = loadMashupPref();

  const section = document.createElement('div');
  section.className = 'theme-3d-controls';
  section.setAttribute('role', 'group');
  section.setAttribute('aria-label', '3D scene depth');

  const head = document.createElement('div');
  head.className = 'theme-3d-head';

  const label = document.createElement('label');
  label.htmlFor = 'theme-3d-depth-slider';
  label.className = 'theme-3d-label';
  label.textContent = '3D Scene:';

  const headRight = document.createElement('div');
  headRight.className = 'theme-3d-head-right';

  const qualBtn = document.createElement('button');
  qualBtn.type = 'button';
  qualBtn.id = 'theme-3d-quality-btn';
  qualBtn.className = 'theme-3d-quality-btn';
  qualBtn.title = 'Cycle 3D performance tier (Eco / Std / Ultra)';
  qualBtn.dataset.quality = qualityTier;
  qualBtn.textContent = QUALITY_LABELS[qualityTier];
  qualBtn.addEventListener('click', () => {
    const idx = (QUALITY_TIERS.indexOf(qualityTier) + 1) % QUALITY_TIERS.length;
    set3DQuality(QUALITY_TIERS[idx]);
  });

  const lockBtn = document.createElement('button');
  lockBtn.type = 'button';
  lockBtn.id = 'theme-3d-lock-btn';
  lockBtn.className = 'theme-3d-lock-btn';
  lockBtn.title = 'Lock or unlock interactive 3D deck tilt';
  lockBtn.setAttribute('aria-pressed', String(tiltLocked));
  lockBtn.textContent = tiltLocked ? '🔒 Tilt' : '🔓 Tilt';
  lockBtn.addEventListener('click', () => set3DTiltLocked(!tiltLocked));

  const readout = document.createElement('output');
  readout.className = 'theme-3d-readout';
  readout.htmlFor = 'theme-3d-depth-slider';
  readout.textContent = 'Off';

  headRight.append(qualBtn, lockBtn, readout);
  head.append(label, headRight);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.id = 'theme-3d-depth-slider';
  slider.className = 'theme-3d-slider';
  slider.min = '0';
  slider.max = '100';
  slider.step = '1';
  slider.value = '0';
  slider.setAttribute('aria-label', '3D scene intensity percentage');

  const presetRow = document.createElement('div');
  presetRow.className = 'theme-3d-preset-row';
  const presetBtns = [];

  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-3d-preset-btn';
    btn.dataset.depthPreset = String(preset.val);
    btn.textContent = preset.label;
    btn.addEventListener('click', () => { set3DDepth(preset.val); });
    presetRow.appendChild(btn);
    presetBtns.push(btn);
  }

  slider.addEventListener('input', () => {
    set3DDepth(Number(slider.value));
  });

  // Custom 3D Theme Mashup Studio (#18): lives INSIDE .theme-3d-controls so .theme-3d-controls stays #theme-menu's last child!
  const mashupDetails = document.createElement('details');
  mashupDetails.className = 'theme-3d-mashup';
  mashupDetails.id = 'theme-3d-mashup-panel';

  const mashupSummary = document.createElement('summary');
  mashupSummary.textContent = '🎛️ 3D Theme Mashup Studio';

  const mashupBody = document.createElement('div');
  mashupBody.className = 'theme-3d-mashup-body';

  const buildSelectRow = (id, labelText, key) => {
    const row = document.createElement('div');
    row.className = 'theme-3d-mashup-row';
    const lbl = document.createElement('label');
    lbl.htmlFor = id;
    lbl.textContent = labelText;
    const sel = document.createElement('select');
    sel.id = id;
    for (const opt of MASHUP_THEME_OPTIONS) {
      const o = document.createElement('option');
      o.value = opt.id;
      o.textContent = opt.label;
      sel.appendChild(o);
    }
    sel.value = mashup[key] || '';
    sel.addEventListener('change', () => {
      set3DMashup({ [key]: sel.value });
    });
    row.append(lbl, sel);
    return { row, sel };
  };

  const worldSel = buildSelectRow('theme-3d-mashup-world', '3D World', 'world');
  const beatSel = buildSelectRow('theme-3d-mashup-beat', '3D Beats', 'beat');

  const mashupPresetsEl = document.createElement('div');
  mashupPresetsEl.className = 'theme-3d-mashup-presets';
  for (const mp of MASHUP_PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = mp.label;
    b.dataset.mashupWorld = mp.world;
    b.dataset.mashupBeat = mp.beat;
    b.addEventListener('click', () => {
      if (depthPct <= 0) set3DDepth(85);
      set3DMashup({ world: mp.world, beat: mp.beat });
    });
    mashupPresetsEl.appendChild(b);
  }
  const resetMashupBtn = document.createElement('button');
  resetMashupBtn.type = 'button';
  resetMashupBtn.id = 'theme-3d-mashup-reset';
  resetMashupBtn.textContent = '↺ Match Theme';
  resetMashupBtn.addEventListener('click', () => set3DMashup({ world: '', beat: '' }));
  mashupPresetsEl.appendChild(resetMashupBtn);

  mashupBody.append(worldSel.row, beatSel.row, mashupPresetsEl);
  mashupDetails.append(mashupSummary, mashupBody);

  section.append(head, slider, presetRow, mashupDetails);
  themeMenu.appendChild(section);

  const sync = (val = depthPct) => {
    const pct = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
    if (Number(slider.value) !== pct) slider.value = String(pct);
    slider.style.setProperty('--slider-fill-start', '0%');
    slider.style.setProperty('--slider-fill-end', `${pct}%`);
    readout.textContent = pct === 0 ? 'Off' : `${pct}%`;
    lockBtn.setAttribute('aria-pressed', String(tiltLocked));
    lockBtn.textContent = tiltLocked ? '🔒 Tilt' : '🔓 Tilt';
    lockBtn.hidden = pct === 0;
    qualBtn.dataset.quality = qualityTier;
    qualBtn.textContent = QUALITY_LABELS[qualityTier];
    qualBtn.hidden = pct === 0;
    mashupDetails.hidden = pct === 0;
    if (worldSel.sel.value !== (mashup.world || '')) worldSel.sel.value = mashup.world || '';
    if (beatSel.sel.value !== (mashup.beat || '')) beatSel.sel.value = mashup.beat || '';
    for (const btn of presetBtns) {
      const pVal = Number(btn.dataset.depthPreset);
      const isMatch = pVal === 0
        ? pct === 0
        : (pVal === 35 ? (pct > 0 && pct <= 50) : pVal === 70 ? (pct > 50 && pct < 90) : pct >= 90);
      btn.setAttribute('aria-pressed', String(isMatch));
    }
  };

  controlsApi = { sync, getDepth: () => depthPct };
  const initial = load3DDepthPref();
  sync(initial);
  if (initial > 0) {
    set3DDepth(initial, { persist: false });
  } else {
    bindGlobalListeners();
    applyDepthCSS();
  }

  return controlsApi;
}

if (typeof window !== 'undefined') {
  window.__metro3DStage = {
    set3DDepth,
    set3DTiltLocked,
    set3DQuality,
    set3DMashup,
    get3DMashup,
    get3DDepth,
    sync3DBeatBlocks,
    getStats: () => ({
      engine: 'webgl2-specialized-zerocopy',
      tracks: new Set(barRecords.map((v) => v.t)).size,
      bars: barRecords.length,
      beats: beatByKey.size,
      barCanvases: document.querySelectorAll('#all-tracks-wrapper .bar-visual > .d3-bar-gl-canvas').length,
      flair: getBeatProfile().flair,
      worldThemeId: getWorldProfile().id,
      beatThemeId: getBeatProfile().id,
      mashup: { ...mashup },
      gpuCardShadows: Boolean(shadowProg && shadowCount > 0),
      cardShadowCount: shadowCount,
      travelerCount: barTravelers.size,
      zeroLagChildCanvas: true,
      specializedShaders: true,
      zeroCopyBitmap: useZeroCopyBitmap,
      unifiedViewportGL: unifiedWorld,
      activeWebGLContexts: (unifiedWorld ? 1 : (worldWorker || wgl ? 1 : 0)) + (bgl ? 1 : 0),
      worldWorkerActive: Boolean(worldWorker && worldWorkerReady),
      fboWorldCache: Boolean(worldFbo || (worldWorker && worldWorkerReady)),
      gpuNoiseTex: true,
      dynScale,
      emaFrameMs: Number(emaFrameMs.toFixed(1)),
      quality: qualityTier,
      compiledWorldProgs: worldProgCache.size,
      compiledBeatProgs: beatProgCache.size,
    }),
  };
}
