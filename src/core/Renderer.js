import * as THREE from 'three';
import { detectMobileDevice, getGraphicsConfig } from '../data/graphicsConfig.js';
import { configureTextureFactory, setTextureAnisotropy } from '../utils/TextureFactory.js';
import { disposeSharedKtx2Loader, registerModelLoaderRenderer } from './ModelLoader.js';

/**
 * Probes WebGL2 renderer info to detect software rasterizers
 * (e.g., SwiftShader, llvmpipe) without altering scene content.
 * @returns {boolean}
 */
export function detectSoftwareWebGL() {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;

  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererParam = debugExt ? debugExt.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const rendererName = String(gl.getParameter(rendererParam) || '');

  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
}

/**
 * Creates and manages a single direct WebGLRenderer with ACES Filmic tone mapping,
 * preset-driven mobile-aware pixel ratio, throttled PCFSoftShadowMap shadows (disabled on Low),
 * window resize, and mobile rotation handling.
 *
 * @param {HTMLElement} container
 * @param {(width: number, height: number, aspect: number) => void} onResize
 * @param {{ antialias?: boolean }} [options]
 */
export function createRenderer(container, onResize, { antialias = true } = {}) {
  const isSoftwareGl = detectSoftwareWebGL();
  const isLowEndMobile =
    typeof navigator !== 'undefined' &&
    detectMobileDevice() &&
    ((navigator.deviceMemory || 4) < 6 || (navigator.hardwareConcurrency || 4) < 8);
  const useAntialias = Boolean(antialias && !isSoftwareGl && !isLowEndMobile);

  // alpha:false avoids per-frame canvas/page alpha blending in the WebView compositor.
  const renderer = new THREE.WebGLRenderer({
    antialias: useAntialias,
    alpha: false,
    stencil: false,
    powerPreference: 'high-performance',
  });

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 1);

  configureTextureFactory(renderer);
  registerModelLoaderRenderer(renderer);

  const isMobileDevice =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

  let maxPixelRatio = isMobileDevice ? 1.0 : 1.35;
  let shadowUpdateInterval = 1;
  let shadowFrameCounter = 0;
  let appliedPresetId = null;
  let curWidth = 1;
  let curHeight = 1;

  // Adaptive resolution: scales the pixel ratio down when FPS stays low during gameplay
  // and slowly restores it when FPS is healthy again.
  // Floor keeps the picture from turning to mush: below ~0.75 the 3D view looks visibly blurry on phones,
  // and when the bottleneck is geometry (not pixels) lowering resolution further does not buy FPS anyway.
  const ADAPT_MIN_SCALE = 0.75;
  const ADAPT_STEP = 0.125;
  // Phones are happy at ~30 FPS: only shrink the picture when it really struggles (<28) and
  // only try to restore when there is clear headroom, instead of chasing 60 FPS and blurring everything.
  const lowFpsLimit = isMobileDevice ? 28 : 40;
  const highFpsLimit = isMobileDevice ? 50 : 57;
  let adaptiveScale = 1;
  let lowFpsStreak = 0;
  let highFpsStreak = 0;
  let adaptiveCeiling = 1;
  let sampleIndex = 0;
  let lastUpStep = -999;
  let lastDownStep = -999;

  const getEffectivePixelRatio = () =>
    isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, maxPixelRatio) * adaptiveScale;

  const applyPixelRatio = () => {
    const ratio = getEffectivePixelRatio();
    renderer.setPixelRatio(ratio);
    return ratio;
  };
  applyPixelRatio();

  renderer.shadowMap.enabled = false;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = isSoftwareGl ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

  container.appendChild(renderer.domElement);

  if (typeof screen !== 'undefined' && screen.orientation?.lock) {
    screen.orientation.lock('landscape').catch(() => {
      // Orientation lock requires fullscreen or native wrapper; safe to ignore in browser.
    });
  }

  let resizeTimer = 0;

  const syncSize = () => {
    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    curWidth = width;
    curHeight = height;

    applyPixelRatio();
    renderer.setSize(width, height, false);
    onResize(width, height, width / height);
  };

  const handleOrientationChange = () => {
    syncSize();
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(syncSize, 120);
  };

  window.addEventListener('resize', syncSize);
  window.addEventListener('orientationchange', handleOrientationChange);
  screen.orientation?.addEventListener?.('change', handleOrientationChange);

  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
  resizeObserver?.observe(container);

  syncSize();

  let contextLostHandler = null;
  let contextRestoredHandler = null;

  return {
    renderer,
    isSoftwareGl,
    isMobileDevice,
    antialiasEnabled: useAntialias,

    /**
     * Applies Low / Medium / High pixel ratio cap, exposure, texture anisotropy, and shadow map state/cadence immediately.
     * @param {'low'|'medium'|'high'} presetId
     * @returns {boolean} True when shadow shader defines changed and scene materials need recompilation
     */
    applyGraphicsPreset(presetId) {
      const cfg = getGraphicsConfig(presetId);
      if (cfg.id === appliedPresetId) return false;
      appliedPresetId = cfg.id;

      const prevMaxRatio = maxPixelRatio;
      const prevAdaptiveScale = adaptiveScale;
      adaptiveScale = 1;
      adaptiveCeiling = 1;
      lowFpsStreak = 0;
      highFpsStreak = 0;
      maxPixelRatio = isMobileDevice
        ? (cfg.mobileMaxPixelRatio ?? cfg.maxPixelRatio)
        : cfg.maxPixelRatio;

      renderer.toneMappingExposure = cfg.toneMappingExposure ?? 1.05;
      setTextureAnisotropy(isSoftwareGl ? 1 : (cfg.textureAnisotropy ?? 4));

      const nextShadows = Boolean(cfg.shadows && !isSoftwareGl);
      const nextInterval = cfg.shadowUpdateInterval ?? 2;
      const nextShadowType =
        isSoftwareGl || cfg.shadowType === 'pcf'
          ? THREE.PCFShadowMap
          : cfg.shadowType === 'basic'
            ? THREE.BasicShadowMap
            : THREE.PCFSoftShadowMap;

      const prevShadows = renderer.shadowMap.enabled;
      const prevShadowType = renderer.shadowMap.type;
      const shadowShaderChanged =
        prevShadows !== nextShadows || (nextShadows && prevShadowType !== nextShadowType);

      shadowUpdateInterval = nextInterval;
      shadowFrameCounter = 0;

      renderer.shadowMap.enabled = nextShadows;
      renderer.shadowMap.type = nextShadowType;
      if (nextShadows) {
        renderer.shadowMap.autoUpdate = nextInterval <= 1;
        renderer.shadowMap.needsUpdate = true;
      } else {
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = false;
      }

      if (maxPixelRatio !== prevMaxRatio || prevAdaptiveScale !== adaptiveScale) {
        syncSize();
      }
      return shadowShaderChanged;
    },

    /**
     * Call with the smoothed FPS while a match is being rendered. Lowers the render
     * resolution in small steps on sustained low FPS and restores it when FPS recovers.
     * @param {number} fps
     */
    adaptResolution(fps) {
      if (isSoftwareGl || !Number.isFinite(fps) || fps <= 0) return;
      sampleIndex += 1;

      // Drop quickly (each step reallocates the drawing buffer, so use larger steps).
      if (fps < lowFpsLimit) {
        lowFpsStreak += 1;
        highFpsStreak = 0;
        if (lowFpsStreak >= 2 && adaptiveScale > ADAPT_MIN_SCALE) {
          lowFpsStreak = 0;
          // If we just tried a higher scale and it failed, never go back above the lower value.
          if (sampleIndex - lastUpStep < 12) {
            adaptiveCeiling = Math.max(ADAPT_MIN_SCALE, adaptiveScale - ADAPT_STEP);
          }
          adaptiveScale = Math.max(ADAPT_MIN_SCALE, +(adaptiveScale - ADAPT_STEP).toFixed(3));
          lastDownStep = sampleIndex;
          syncSize();
        }
      } else if (fps >= highFpsLimit) {
        highFpsStreak += 1;
        lowFpsStreak = 0;
        // Only restore after a long healthy streak, and never above the proven ceiling.
        if (
          highFpsStreak >= 20 &&
          adaptiveScale < adaptiveCeiling &&
          sampleIndex - lastDownStep > 30
        ) {
          highFpsStreak = 0;
          adaptiveScale = Math.min(adaptiveCeiling, +(adaptiveScale + ADAPT_STEP).toFixed(3));
          lastUpStep = sampleIndex;
          syncSize();
        }
      } else {
        lowFpsStreak = 0;
        highFpsStreak = 0;
      }
    },

    /** Current adaptive resolution multiplier (1 = full preset resolution). */
    getEffectiveScale() {
      return adaptiveScale;
    },

    /** Last frame draw-call / triangle counts for the on-screen perf readout. */
    getRenderStats() {
      const r = renderer.info.render;
      return { calls: r.calls, triangles: r.triangles };
    },

    /**
     * Direct single-pass render with throttled shadow map updates.
     * @param {THREE.Scene} scene
     * @param {THREE.Camera} camera
     * @param {boolean} [forceShadowUpdate=false]
     */
    render(scene, camera, forceShadowUpdate = false) {
      if (renderer.shadowMap.enabled && shadowUpdateInterval > 1) {
        shadowFrameCounter += 1;
        if (forceShadowUpdate || shadowFrameCounter >= shadowUpdateInterval) {
          shadowFrameCounter = 0;
          renderer.shadowMap.needsUpdate = true;
        }
      }
      renderer.render(scene, camera);
    },

    /**
     * Register WebGL context loss handlers.
     * @param {() => void} onLost
     * @param {() => void} onRestored
     */
    onContextEvents(onLost, onRestored) {
      const canvas = renderer.domElement;
      if (contextLostHandler) {
        canvas.removeEventListener('webglcontextlost', contextLostHandler);
      }
      if (contextRestoredHandler) {
        canvas.removeEventListener('webglcontextrestored', contextRestoredHandler);
      }
      contextLostHandler = (event) => {
        event.preventDefault();
        onLost();
      };
      contextRestoredHandler = () => {
        onRestored();
      };
      canvas.addEventListener('webglcontextlost', contextLostHandler);
      canvas.addEventListener('webglcontextrestored', contextRestoredHandler);
    },

    dispose() {
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', syncSize);
      window.removeEventListener('orientationchange', handleOrientationChange);
      screen.orientation?.removeEventListener?.('change', handleOrientationChange);
      resizeObserver?.disconnect();
      if (contextLostHandler) {
        renderer.domElement.removeEventListener('webglcontextlost', contextLostHandler);
        contextLostHandler = null;
      }
      if (contextRestoredHandler) {
        renderer.domElement.removeEventListener('webglcontextrestored', contextRestoredHandler);
        contextRestoredHandler = null;
      }
      disposeSharedKtx2Loader({ clearRenderer: true });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
