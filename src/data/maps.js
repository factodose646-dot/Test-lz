import { ZONE_INITIAL_RADIUS, ZONE_POST_PLANE_DELAY, ZONE_STAGES } from './zoneConfig.js';
import {
  COMPACT_MAP_ID,
  COMPACT_MIN_WALKABLE_HEIGHT,
  COMPACT_PLAYER_SPAWN,
  COMPACT_WATER_LEVEL,
  COMPACT_ZONES,
} from '../world/compactMapProfile.js';

export const DEFAULT_MAP_ID = COMPACT_MAP_ID;

/**
 * Playable battleground registry for Last Zone (Tri-Zone Basin).
 */
export const MAPS = {
  [COMPACT_MAP_ID]: {
    id: COMPACT_MAP_ID,
    name: 'Tri-Zone Basin',
    subtitle: 'Desert · Lake · Forest',
    badgeText: '10 Players',
    shortBadge: '10P',
    previewImage: 'assets/aistudio/file_0000000096a08207bce5419c39b970e3_4a8e65b5.png',
    type: 'procedural',
    dimensionsLabel: '200 x 200',
    totalPlayers: 10,
    humanCount: 1,
    botCount: 9,
    hasWater: true,
    waterLevel: COMPACT_WATER_LEVEL,
    minWalkableHeight: COMPACT_MIN_WALKABLE_HEIGHT,
    defaultGroundY: 2.2,
    playerSpawn: { ...COMPACT_PLAYER_SPAWN },
    bounds: {
      minX: -96,
      maxX: 96,
      minZ: -96,
      maxZ: 96,
    },
    sizeX: 200,
    sizeZ: 200,
    plane: {
      altitude: 84,
      speed: 24,
      halfSpan: 108,
      crossOffset: 16,
      jumpWindowStart: 0.14,
      jumpWindowEnd: 0.86,
      autoEjectT: 0.84,
    },
    parachute: {
      autoDeployAlt: 26,
      freefallHorizSpeed: 16.0,
      glideHorizSpeed: 10.8,
      freefallVy: -26.0,
      glideVy: -8.2,
    },
    botDrop: {
      deployAltMin: 24,
      deployAltSpan: 9,
      freefallSteerSpeed: 14.5,
      glideSteerSpeed: 10.2,
      freefallVy: -22.5,
      glideVy: -8.2,
    },
    zone: {
      initialRadius: ZONE_INITIAL_RADIUS,
      postPlaneDelay: ZONE_POST_PLANE_DELAY,
      baseY: 0,
      centerMargin: 0.2,
      stages: ZONE_STAGES,
    },
    loot: {
      targetCount: 68,
      weaponClusterSpacing: 18,
    },
    pois: COMPACT_ZONES,
    environment: {
      skyTop: 0x2668bd,
      skyHorizon: 0xc2ddf0,
      skyBottom: 0x6cb0e0,
      fogColor: 0xc2ddf0,
      fogNear: 72,
      fogFar: 185,
      sunColor: 0xfff1d4,
      sunIntensity: 2.18,
      sunPos: [84, 112, 62],
      hemiSky: 0x9ad0f5,
      hemiGround: 0x5c583c,
      hemiIntensity: 0.90,
      ambColor: 0xe6f4ff,
      ambIntensity: 0.26,
      cloudSpread: 120,
      cloudAlt: 72,
      cloudWrap: 135,
      cameraFar: 540,
    },
    minimap: {
      bgHex: '#2c3d2a',
      groundBaseHex: '#5a8f49',
      highlightHex: '#d4b46a',
      accentHex: '#25799e',
    },
  },
};

export const MAP_ORDER = [COMPACT_MAP_ID];

export function getMapById(mapId) {
  return MAPS[mapId] || MAPS[DEFAULT_MAP_ID];
}
