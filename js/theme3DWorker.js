/**
 * theme3DWorker.js
 * Dedicated Off-Main-Thread WebGL2 World Renderer (v276):
 *  - Compiles specialized per-theme GLSL ES 3.00 shaders (#define THEME_ID N) off the main thread (0ms UI hitch!)
 *  - Uploads a 256x256 tileable RGBA GPU noise texture (uNoiseTex) for 1-cycle hardware bilinear noise lookups
 *  - Caches heavy procedural WORLD_FS output into a GPU Framebuffer Texture (FBO) and blits at 60/120Hz with
 *    instant micro-parallax tilt & live audio bloom (re-baking heavy procedural layers only when needed!)
 */

const WORLD_UNIFORMS = [
  'uRes', 'uTime', 'uDepth', 'uAudio', 'uLow', 'uLight',
  'uSkyTop', 'uSkyBot', 'uFloorCol', 'uGridCol', 'uRimCol', 'uFillCol', 'uNoiseTex',
];

const BLIT_VS = `#version 300 es
precision highp float;
const vec2 POS[4] = vec2[4](vec2(-1.0,-1.0), vec2(1.0,-1.0), vec2(-1.0,1.0), vec2(1.0,1.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const BLIT_FS = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uDeltaCam;
uniform vec3 uRimCol;
uniform float uAudioBoost;
void main() {
  vec2 uv = clamp(vUv + uDeltaCam, vec2(0.002), vec2(0.998));
  vec4 c = texture(uTex, uv);
  c.rgb += uRimCol * uAudioBoost * 0.06;
  fragColor = c;
}`;

let canvas = null;
let gl = null;
let vao = null;
let worldVsSrc = '';
let worldFsSrc = '';
let noiseTex = null;
let blitProg = null;
let blitLoc = {};

// GPU FBO World Layer Cache
let fbo = null;
let fboTex = null;
let fboW = 0;
let fboH = 0;
let lastBakeMs = 0;
let lastBakeTheme = -1;
let lastBakeDepth = -1;
let lastBakeLightX = -9;
let lastBakeLightY = -9;
let fboValid = false;

const progCache = new Map();

function compileProgram(vsSrc, fsSrc) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(err || 'Worker shader compile error');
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
    throw new Error(err || 'Worker program link error');
  }
  return prog;
}

function createNoiseTexture() {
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

function ensureFbo(w, h) {
  if (!gl || w < 2 || h < 2) return false;
  if (fbo && fboTex && fboW === w && fboH === h) return true;
  if (fboTex) gl.deleteTexture(fboTex);
  if (fbo) gl.deleteFramebuffer(fbo);
  fboTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, fboTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboTex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(fboTex);
    fbo = null;
    fboTex = null;
    fboW = 0;
    fboH = 0;
    fboValid = false;
    return false;
  }
  fboW = w;
  fboH = h;
  fboValid = false;
  return true;
}

function getWorldProgram(tid) {
  let entry = progCache.get(tid);
  if (!entry) {
    const specialized = worldFsSrc.replace('#version 300 es', `#version 300 es\n#define THEME_ID ${tid}`);
    const prog = compileProgram(worldVsSrc, specialized);
    const loc = {};
    for (const u of WORLD_UNIFORMS) loc[u] = gl.getUniformLocation(prog, u);
    entry = { prog, loc };
    progCache.set(tid, entry);
  }
  return entry;
}

function drawWorldDirect(wp, msg, w, h) {
  const wl = wp.loc;
  gl.useProgram(wp.prog);
  gl.bindVertexArray(vao);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, noiseTex);
  if (wl.uNoiseTex !== null) gl.uniform1i(wl.uNoiseTex, 0);
  gl.uniform2f(wl.uRes, w, h);
  gl.uniform1f(wl.uTime, msg.time);
  gl.uniform1f(wl.uDepth, msg.depth);
  gl.uniform1f(wl.uAudio, msg.audio);
  gl.uniform1f(wl.uLow, msg.low);
  gl.uniform2f(wl.uLight, msg.lightX, msg.lightY);
  gl.uniform3fv(wl.uSkyTop, msg.skyTop);
  gl.uniform3fv(wl.uSkyBot, msg.skyBot);
  gl.uniform3fv(wl.uFloorCol, msg.floorCol);
  gl.uniform3fv(wl.uGridCol, msg.gridCol);
  gl.uniform3fv(wl.uRimCol, msg.rimCol);
  gl.uniform3fv(wl.uFillCol, msg.fillCol);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

self.onmessage = (e) => {
  const msg = e.data;
  if (!msg) return;

  if (msg.type === 'init') {
    try {
      canvas = msg.canvas;
      worldVsSrc = msg.worldVs;
      worldFsSrc = msg.worldFs;
      canvas.width = Math.max(2, msg.width || 640);
      canvas.height = Math.max(2, msg.height || 360);
      gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
      });
      if (!gl) throw new Error('Worker WebGL2 unavailable');
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
      const isSoftwareGL = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(rName);
      vao = gl.createVertexArray();
      noiseTex = createNoiseTexture();
      blitProg = compileProgram(BLIT_VS, BLIT_FS);
      blitLoc = {
        uTex: gl.getUniformLocation(blitProg, 'uTex'),
        uDeltaCam: gl.getUniformLocation(blitProg, 'uDeltaCam'),
        uRimCol: gl.getUniformLocation(blitProg, 'uRimCol'),
        uAudioBoost: gl.getUniformLocation(blitProg, 'uAudioBoost'),
      };
      getWorldProgram(msg.initialThemeId || 0);
      ensureFbo(canvas.width, canvas.height);
      self.postMessage({ type: 'ready', isSoftwareGL });
    } catch (err) {
      self.postMessage({ type: 'error', message: String(err?.message || err) });
    }
    return;
  }

  if (!gl || !canvas) return;

  if (msg.type === 'resize') {
    const w = Math.max(2, msg.width | 0);
    const h = Math.max(2, msg.height | 0);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      fboValid = false;
    }
    return;
  }

  if (msg.type === 'frame') {
    const w = canvas.width;
    const h = canvas.height;
    const wp = getWorldProgram(msg.themeId);
    const now = performance.now();
    const bakeInterval = msg.quality === 'ultra' ? 16 : msg.quality === 'eco' ? 48 : 32;
    const camDrift = Math.hypot(msg.lightX - lastBakeLightX, msg.lightY - lastBakeLightY);
    const needBake = !fboValid
      || msg.forceBake
      || msg.themeId !== lastBakeTheme
      || Math.abs(msg.depth - lastBakeDepth) > 0.002
      || camDrift > 0.016
      || (msg.animated && (now - lastBakeMs) >= bakeInterval)
      || (msg.audio > 0.02 && (now - lastBakeMs) >= bakeInterval);

    if (ensureFbo(w, h)) {
      if (needBake) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, w, h);
        drawWorldDirect(wp, msg, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        fboValid = true;
        lastBakeMs = now;
        lastBakeTheme = msg.themeId;
        lastBakeDepth = msg.depth;
        lastBakeLightX = msg.lightX;
        lastBakeLightY = msg.lightY;
      }
      // Ultra-fast 1-sample GPU FBO blit with smooth instant micro-parallax between bakes!
      gl.viewport(0, 0, w, h);
      gl.useProgram(blitProg);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, fboTex);
      gl.uniform1i(blitLoc.uTex, 1);
      const dx = (msg.lightX - lastBakeLightX) * 0.09 * msg.depth;
      const dy = -(msg.lightY - lastBakeLightY) * 0.06 * msg.depth;
      gl.uniform2f(blitLoc.uDeltaCam, dx, dy);
      gl.uniform3fv(blitLoc.uRimCol, msg.rimCol);
      gl.uniform1f(blitLoc.uAudioBoost, msg.audio);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      gl.viewport(0, 0, w, h);
      drawWorldDirect(wp, msg, w, h);
    }
  }
};
