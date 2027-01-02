/* js/viewportGL.js
 * Unified Single-Context WebGL2 Viewport Compositor
 *
 * Unifies the fullscreen 3D World Backdrop (theme3DStage.js) and GPU Cursor FX
 * (interactionFx.js) onto ONE shared <canvas id="abgStarfieldGL"> WebGL2 context:
 *   • Drops total active WebGL contexts from 3 -> 2 in 3D mode (1 in 2D mode!)
 *   • Eliminates the duplicate fullscreen #theme-3d-stage-canvas swapchain & worker IPC
 *   • Composites [3D World -> Cursor FX] in a single atomic GPU render pass with zero flicker
 *   • Guarantees strict VAO, framebuffer, scissor, and blend-mode hygiene between passes
 *   • Coordinates a single webglcontextlost / webglcontextrestored lifecycle for both engines
 */

let instance = null;

export function getViewportGL() {
  if (instance) return instance;
  if (typeof document === 'undefined') return null;

  let canvas = document.getElementById('abgStarfieldGL');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'abgStarfieldGL';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
  }

  const attrs = {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  };

  let gl = canvas.getContext('webgl2', attrs);
  let isWebGL2 = Boolean(gl);
  if (!gl) {
    gl = canvas.getContext('webgl', attrs);
    isWebGL2 = false;
  }
  if (!gl) {
    canvas.remove();
    return null;
  }

  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = String(
    dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || ''
  );
  const isSoftwareGL = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(rendererName);

  let cssW = Math.max(1, window.innerWidth || 1);
  let cssH = Math.max(1, window.innerHeight || 1);
  let dpr = 1;
  let contextLost = false;
  let dirty = false;

  let worldRenderer = null;
  let cardShadowRenderer = null;
  let fxRenderer = null;
  let worldActive = false;
  let fxActive = false;
  let compositeRaf = 0;

  const lostListeners = new Set();
  const restoredListeners = new Set();

  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault();
      contextLost = true;
      dirty = false;
      if (compositeRaf) {
        cancelAnimationFrame(compositeRaf);
        compositeRaf = 0;
      }
      for (const cb of lostListeners) {
        try { cb(); } catch { /* ignore */ }
      }
    },
    false
  );

  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      contextLost = false;
      dirty = true;
      for (const cb of restoredListeners) {
        try { cb(gl); } catch { /* ignore */ }
      }
      api.requestComposite();
    },
    false
  );

  function resize(w, h, nextDpr = 1) {
    cssW = Math.max(1, Math.round(w));
    cssH = Math.max(1, Math.round(h));
    dpr = Math.max(0.5, Number(nextDpr) || 1);
    if (contextLost || gl.isContextLost()) return false;
    const nw = Math.max(1, Math.round(cssW * dpr));
    const nh = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width === nw && canvas.height === nh) return false;
    canvas.width = nw;
    canvas.height = nh;
    gl.viewport(0, 0, nw, nh);
    dirty = true;
    return true;
  }

  function compositeNow() {
    if (compositeRaf) {
      cancelAnimationFrame(compositeRaf);
      compositeRaf = 0;
    }
    if (contextLost || gl.isContextLost()) return false;

    const drawWorld = Boolean(worldActive && worldRenderer);
    const drawFx = Boolean(fxActive && fxRenderer);

    if (!drawWorld && !drawFx) {
      if (dirty) {
        if (isWebGL2) gl.bindVertexArray(null);
        gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        dirty = false;
      }
      return true;
    }

    if (isWebGL2) gl.bindVertexArray(null);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    if (drawWorld) {
      worldRenderer(gl, canvas.width, canvas.height);
      if (cardShadowRenderer) {
        if (isWebGL2) gl.bindVertexArray(null);
        gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        cardShadowRenderer(gl, canvas.width, canvas.height, cssW, cssH);
      }
      // Restore default framebuffer & unbind WebGL2 VAO so GLSL 1.00 cursor FX never inherit stale state!
      if (isWebGL2) gl.bindVertexArray(null);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    if (drawFx) {
      fxRenderer(gl, canvas.width, canvas.height, { worldActive: drawWorld });
      if (isWebGL2) gl.bindVertexArray(null);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    dirty = true;
    return true;
  }

  function requestComposite() {
    if (compositeRaf || contextLost || gl.isContextLost()) return;
    compositeRaf = requestAnimationFrame(() => {
      compositeRaf = 0;
      compositeNow();
    });
  }

  const api = {
    canvas,
    gl,
    isWebGL2,
    isSoftwareGL,
    get width() { return canvas.width; },
    get height() { return canvas.height; },
    get cssW() { return cssW; },
    get cssH() { return cssH; },
    get dpr() { return dpr; },
    isLost() { return contextLost || gl.isContextLost(); },
    resize,
    registerWorldRenderer(fn) { worldRenderer = fn; },
    registerCardShadowRenderer(fn) { cardShadowRenderer = fn; },
    registerFxRenderer(fn) { fxRenderer = fn; },
    setWorldActive(active) {
      const next = Boolean(active);
      if (worldActive === next) return;
      worldActive = next;
      dirty = true;
    },
    setFxActive(active) {
      const next = Boolean(active);
      if (fxActive === next) return;
      fxActive = next;
      dirty = true;
    },
    isWorldActive() { return worldActive; },
    isFxActive() { return fxActive; },
    compositeNow,
    requestComposite,
    onContextLost(cb) { lostListeners.add(cb); return () => lostListeners.delete(cb); },
    onContextRestored(cb) { restoredListeners.add(cb); return () => restoredListeners.delete(cb); },
  };

  instance = api;
  return api;
}

export default getViewportGL;
