export const GRAPHICS_LEVELS = ['low', 'medium', 'high'];

export const GRAPHICS_PRESETS = {
  low: {
    id: 'low',
    label: 'Low',
    modelDetail: 'low',
    antialias: false,
    textureAnisotropy: 1,
    toonSteps: 2,
    characterOutlines: false,
    propOutlines: false,
    shadows: false,
    shadowMapSize: 0,
    mobileShadowMapSize: 0,
    shadowDistance: 0,
    shadowUpdateInterval: 0,
    shadowType: 'basic',
    shadowRadius: 1.0,
    buildingShadowDist: 0,
    treeShadowDist: 0,
    propShadowDist: 0,
    rockShadows: false,
    botShadows: false,
    maxBotShadows: 0,
    botShadowDist: 0,
    iblEnabled: false,
    envMapIntensity: 0,
    toneMappingExposure: 1.08,
    maxPixelRatio: 0.9,
    mobileMaxPixelRatio: 0.9,
    bloom: false,
    treeSway: false,
    simpleWater: true,
    cloudShadows: false,
    drawDistanceScale: 0.78,
    cameraFar: 290,
    natureCullDist: 66,
    treeDensity: 0.42,
    bushDensity: 0.36,
    rockDensity: 0.62,
    grassCullDist: 20,
    grassDensity: 0.28,
    smallPropCullDist: 28,
    propCullDist: 44,
    lootCullDist: 32,
    botCullDist: 52,
    botAirCullDist: 90,
    characterNearLodDist: 10,
    characterMidLodDist: 18,
    terrainHighDist: 0,
    natureNearDist: 0,
    propNearDist: 0,
    buildingDetail: 'low',
    grassTuftDetail: 'low',
    particleScale: 0.38,
    maxParticlesSparks: 40,
    maxParticlesDust: 24,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    modelDetail: 'medium',
    antialias: true,
    textureAnisotropy: 4,
    toonSteps: 4,
    characterOutlines: true,
    propOutlines: false,
    shadows: true,
    shadowMapSize: 1024,
    mobileShadowMapSize: 512,
    shadowDistance: 20,
    shadowUpdateInterval: 3,
    shadowType: 'pcf',
    shadowRadius: 1.0,
    buildingShadowDist: 42,
    treeShadowDist: 22,
    propShadowDist: 22,
    rockShadows: false,
    botShadows: true,
    maxBotShadows: 2,
    botShadowDist: 14,
    iblEnabled: true,
    envMapIntensity: 0.44,
    toneMappingExposure: 1.05,
    maxPixelRatio: 1.35,
    mobileMaxPixelRatio: 1.0,
    bloom: false,
    treeSway: true,
    simpleWater: false,
    cloudShadows: true,
    drawDistanceScale: 0.9,
    cameraFar: 400,
    natureCullDist: 88,
    treeDensity: 0.74,
    bushDensity: 0.7,
    rockDensity: 0.85,
    grassCullDist: 34,
    grassDensity: 0.56,
    smallPropCullDist: 40,
    propCullDist: 60,
    lootCullDist: 48,
    botCullDist: 80,
    botAirCullDist: 124,
    characterNearLodDist: 18,
    characterMidLodDist: 32,
    terrainHighDist: 80,
    natureNearDist: 42,
    propNearDist: 36,
    buildingDetail: 'high',
    grassTuftDetail: 'high',
    particleScale: 0.65,
    maxParticlesSparks: 90,
    maxParticlesDust: 56,
  },
  high: {
    id: 'high',
    label: 'High',
    modelDetail: 'high',
    antialias: true,
    textureAnisotropy: 8,
    toonSteps: 4,
    characterOutlines: true,
    propOutlines: false,
    shadows: true,
    shadowMapSize: 2048,
    mobileShadowMapSize: 1024,
    shadowDistance: 28,
    shadowUpdateInterval: 2,
    shadowType: 'pcfSoft',
    shadowRadius: 1.6,
    buildingShadowDist: 62,
    treeShadowDist: 34,
    propShadowDist: 34,
    rockShadows: true,
    botShadows: true,
    maxBotShadows: 3,
    botShadowDist: 18,
    iblEnabled: true,
    envMapIntensity: 0.62,
    toneMappingExposure: 1.04,
    maxPixelRatio: 2.0,
    mobileMaxPixelRatio: 1.25,
    bloom: false,
    treeSway: true,
    simpleWater: false,
    cloudShadows: true,
    drawDistanceScale: 1.0,
    cameraFar: 520,
    natureCullDist: 112,
    treeDensity: 1.0,
    bushDensity: 1.0,
    rockDensity: 1.0,
    grassCullDist: 48,
    grassDensity: 1.0,
    smallPropCullDist: 52,
    propCullDist: 76,
    lootCullDist: 62,
    botCullDist: 98,
    botAirCullDist: 150,
    characterNearLodDist: 22,
    characterMidLodDist: 42,
    terrainHighDist: 110,
    natureNearDist: 58,
    propNearDist: 50,
    buildingDetail: 'high',
    grassTuftDetail: 'high',
    particleScale: 0.9,
    maxParticlesSparks: 140,
    maxParticlesDust: 90,
  },
};

/**
 * Normalizes a graphics preset key safely.
 * @param {string | undefined | null} level
 * @returns {'low' | 'medium' | 'high'}
 */
export function normalizeGraphicsLevel(level) {
  if (level === 'low' || level === 'medium' || level === 'high') {
    return level;
  }
  return 'medium';
}

/**
 * Returns the full preset configuration for a given graphics level.
 * @param {string | undefined | null} level
 */
export function getGraphicsConfig(level) {
  return GRAPHICS_PRESETS[normalizeGraphicsLevel(level)];
}

/**
 * Detects touch/mobile devices without needing hints from the renderer.
 * @returns {boolean}
 */
export function detectMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  const coarse =
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  return Boolean(coarse || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
}

/**
 * Auto-detects a sensible default graphics preset. Phones now default to Low/Medium
 * (previously a phone with no hints fell through to the desktop path and got High).
 * @param {{ isSoftwareGl?: boolean, isMobileDevice?: boolean }} [hints]
 * @returns {'low' | 'medium' | 'high'}
 */
export function detectDefaultGraphicsPreset({ isSoftwareGl = false, isMobileDevice } = {}) {
  if (isSoftwareGl) return 'low';
  const mobile = isMobileDevice ?? detectMobileDevice();

  if (typeof navigator !== 'undefined') {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = /** @type {Navigator & { deviceMemory?: number }} */ (navigator).deviceMemory || 4;
    if (mem <= 2 || cores <= 2) return 'low';
    if (mobile) {
      // Only strong phones get Medium; everything else starts on Low for stable FPS.
      return mem >= 6 && cores >= 8 ? 'medium' : 'low';
    }
    if (cores >= 4 && mem >= 4) return 'high';
    return 'medium';
  }

  return mobile ? 'low' : 'high';
}
