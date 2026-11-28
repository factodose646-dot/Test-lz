import * as THREE from 'three';
import { buildRoadPolyline, registerWorldProfile } from './mapData.js';

export const COMPACT_MAP_ID = 'crossroads';
export const COMPACT_PLAYABLE_HALF = 96;
export const COMPACT_TERRAIN_SIZE = 216; // [-108, +108] extends smoothly beyond +/-96 playable bounds
export const COMPACT_TERRAIN_HALF = COMPACT_TERRAIN_SIZE * 0.5;
export const COMPACT_SEED = 20261128;
export const COMPACT_WATER_LEVEL = 0;
export const COMPACT_MIN_WALKABLE_HEIGHT = 0.25;

export const COMPACT_PLAYER_SPAWN = { x: 0, z: 34 };

/**
 * 4 named zones strictly matching the reference sketch & 3D layout:
 * - North: Water Zone / Lake
 * - West & Southwest: Desert Zone
 * - East: Forest Zone
 * - Center: Central Roads Network & Crossroads
 */
export const COMPACT_ZONES = [
  {
    id: 'water_lake',
    name: 'North Lake',
    x: -4,
    z: -68,
    radius: 30,
    plateauHeight: 0,
    groundTint: 0x4f8446,
    color: '#38bdf8',
  },
  {
    id: 'desert',
    name: 'Desert',
    x: -64,
    z: 28,
    radius: 34,
    plateauHeight: 2.6,
    groundTint: 0xc9a45d,
    color: '#f59e0b',
  },
  {
    id: 'forest',
    name: 'Forest',
    x: 66,
    z: 20,
    radius: 34,
    plateauHeight: 3.1,
    groundTint: 0x3b723c,
    color: '#34d399',
  },
  {
    id: 'central_roads',
    name: 'Central Roads',
    x: -4,
    z: 14,
    radius: 28,
    plateauHeight: 2.3,
    groundTint: 0x5d8d4a,
    color: '#94a3b8',
  },
];

/**
 * Central Roads Network matching the sketch & 3D reference:
 * 1. Main Central N-S Avenue from south edge to northern lake shore road
 * 2. Northern Lake Shore Road wrapping the south rim of North Lake
 * 3. Western Curved Road separating West/SW Desert from Central Hub
 * 4. South-Center Connector linking Western Curved Road to Main Avenue
 * 5. Eastern Curved Road bordering East Forest Zone
 * 6. Northeast Connector linking Main Avenue to Eastern Forest Road / Shore junction
 */
export const COMPACT_ROADS = [
  { from: { x: 2, z: 102 }, to: { x: -2, z: -44 }, width: 4.5, bend: 1.5, wobble: 0 },
  { from: { x: -86, z: -32 }, to: { x: 56, z: -42 }, width: 4.1, bend: -7.5, wobble: 0 },
  { from: { x: -24, z: 102 }, to: { x: -64, z: -36 }, width: 4.1, bend: -8.0, wobble: 0 },
  { from: { x: -45, z: 48 }, to: { x: 1, z: 52 }, width: 3.7, bend: -1.8, wobble: 0 },
  { from: { x: 46, z: -42 }, to: { x: 38, z: 102 }, width: 4.1, bend: 10.0, wobble: 0 },
  { from: { x: 0, z: -14 }, to: { x: 44, z: -39 }, width: 3.6, bend: 2.0, wobble: 0 },
];

export const COMPACT_ROAD_POLYLINES = COMPACT_ROADS.map((road) => buildRoadPolyline(road, 14));

/**
 * 8 carefully distributed buildings providing tactical cover across all 4 zones:
 * - 2 in West/SW Desert
 * - 3 around Central Roads Network
 * - 1 overlooking North Lake shore
 * - 2 in East Clearing / Forest
 */
export const COMPACT_BUILDINGS = [
  // West / Southwest Desert Zone
  { type: 'house', x: -74, z: 16, rotY: 0.28, w: 5.8, d: 4.8, h: 3.1, wallColor: 0xd6c39a, roofColor: 0x9c7b56, trimColor: 0x6e553b },
  { type: 'house', x: -64, z: 52, rotY: -0.22, w: 5.4, d: 4.6, h: 3.0, wallColor: 0xcab58a, roofColor: 0x8b6a46, trimColor: 0x664e36 },

  // Central Roads Hub
  { type: 'house', x: -20, z: -2, rotY: 0.18, w: 6.0, d: 5.0, h: 3.2, wallColor: 0xc8bfa8, roofColor: 0x7c5040, trimColor: 0x624d3b },
  { type: 'two_storey', x: -34, z: -20, rotY: -0.35, w: 6.4, d: 5.2, h: 5.4, wallColor: 0xbeb7a4, roofColor: 0x5c646c, trimColor: 0x56483b },
  { type: 'house', x: -14, z: 72, rotY: 0.12, w: 5.8, d: 4.8, h: 3.1, wallColor: 0xc5b8a0, roofColor: 0x854e3c, trimColor: 0x604c38 },

  // North Water Zone shore
  { type: 'house', x: 37, z: -57, rotY: -0.42, w: 5.6, d: 4.8, h: 3.1, wallColor: 0x968068, roofColor: 0x4f5c4e, trimColor: 0x5c4735 },

  // East Clearing & Forest Zone
  { type: 'house', x: 17, z: 50, rotY: -0.2, w: 5.8, d: 4.8, h: 3.2, wallColor: 0xb7c2c8, roofColor: 0x53626e, trimColor: 0x505a62 },
  { type: 'tower', x: 62, z: 18, rotY: 0.25, w: 4.0, d: 4.0, h: 8.2, wallColor: 0x7e6852, roofColor: 0x4e5c4a, trimColor: 0x584432 },
];

export const COMPACT_SANDBAGS = {
  water_lake: [{ dx: -24, dz: 14, rotY: 0.25 }],
  desert: [
    { dx: 12, dz: -6, rotY: 0.65 },
    { dx: -10, dz: 18, rotY: -0.4 },
  ],
  forest: [{ dx: -14, dz: -10, rotY: 0.85 }],
  central_roads: [
    { dx: 8, dz: -18, rotY: 0.12 },
    { dx: -12, dz: 14, rotY: -0.5 },
  ],
};

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hash2D(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7 + COMPACT_SEED * 0.001) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x, z) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < 3; i += 1) {
    sum += amp * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.07;
    amp *= 0.48;
  }
  return sum;
}

function distToSegSq(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq <= 1e-6) return apx * apx + apz * apz;
  const t = Math.max(0, Math.min(1, (apx * abx + apz * abz) / abLenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

export function getCompactMinRoadDistance(x, z) {
  let minSq = Infinity;
  let nearestWidth = 4;
  for (let r = 0; r < COMPACT_ROAD_POLYLINES.length; r += 1) {
    const poly = COMPACT_ROAD_POLYLINES[r];
    const dxBox = x < poly.minX ? poly.minX - x : x > poly.maxX ? x - poly.maxX : 0;
    const dzBox = z < poly.minZ ? poly.minZ - z : z > poly.maxZ ? z - poly.maxZ : 0;
    if (dxBox * dxBox + dzBox * dzBox >= minSq) continue;

    const pts = poly.points;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const dSq = distToSegSq(x, z, pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z);
      if (dSq < minSq) {
        minSq = dSq;
        nearestWidth = poly.width;
      }
    }
  }
  return { distance: Math.sqrt(minSq), width: nearestWidth };
}

/**
 * Returns [0..1] Desert biome weight (West & Southwest up to the curved western road).
 */
export function getCompactDesertWeight(x, z) {
  const t = Math.max(0, Math.min(1, (96 - z) / 132));
  const omt = 1 - t;
  const roadX = omt * omt * -24 + 2 * omt * t * -59.2 + t * t * -64;
  const westMask = smoothstep(roadX + 1.8, roadX - 6.2, x);
  const southOfLake = smoothstep(-44, -26, z);
  return westMask * southOfLake;
}

/**
 * Returns [0..1] Forest biome weight (East of the eastern curved road).
 */
export function getCompactForestWeight(x, z) {
  const t = Math.max(0, Math.min(1, (z + 42) / 138));
  const omt = 1 - t;
  const roadX = omt * omt * 46 + 2 * omt * t * 22 + t * t * 38;
  const eastMask = smoothstep(roadX - 2.0, roadX + 7.5, x);
  const southOfLakeCorner = smoothstep(-52, -32, z);
  return eastMask * southOfLakeCorner;
}

/**
 * Normalized elliptical distance from North Lake center (-4, -69).
 * Values <= 1.0 are submerged lakebed; ~1.0..1.28 form the shoreline bank.
 */
function getLakeNormDist(x, z) {
  const dx = (x + 4) / 33.5;
  const dz = (z + 69) / 18.5;
  const ang = Math.atan2(dz, dx);
  const wobble = Math.sin(ang * 3 + 0.7) * 0.045 + Math.cos(ang * 5 - 1.1) * 0.03;
  return Math.hypot(dx, dz) + wobble;
}

/**
 * Continuous 200x200 terrain heightmap for the Crossroads compact 4-zone battlefield.
 * - North (-Z): Carved oval Lake basin down to -2.4m with walkable sandy shore
 * - West/SW (-X): Golden rolling desert dunes & gentle sandstone rises
 * - East (+X): Rolling woodland forest hills
 * - Center: Gentle crossroads plateau
 * - Outer perimeter (outside +/-96): Natural canyon/ridge rim preventing hard platform edges
 *
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function getCompactTerrainHeight(x, z) {
  const desertW = getCompactDesertWeight(x, z);
  const forestW = getCompactForestWeight(x, z);

  const roadInfo = getCompactMinRoadDistance(x, z);
  const roadSmooth = 1 - smoothstep(roadInfo.width * 0.52, roadInfo.width * 1.45, roadInfo.distance);

  // Subtle multi-biome relief
  const baseUndulation = fbm2D(x * 0.022 + 3.1, z * 0.022 - 1.7) * 0.85;
  const fineDetail = fbm2D(x * 0.055 - 2.3, z * 0.055 + 4.4) * 0.32 * (1 - roadSmooth * 0.78);

  // Desert dunes (long sweeping ridges oriented diagonally SW-NE)
  const duneWave = Math.sin((x * 0.095 + z * 0.065) + fbm2D(x * 0.03, z * 0.03) * 1.4);
  const desertRelief = (0.55 + duneWave * 0.85 + fbm2D(x * 0.028 - 4.0, z * 0.028 + 2.0) * 0.75) * desertW;

  // Forest rolling hills (rising gently toward east/northeast edge)
  const forestSlope = smoothstep(38, 92, x) * 1.65;
  const forestMound = Math.max(0, fbm2D(x * 0.024 + 7.2, z * 0.024 - 5.1)) * 1.55;
  const forestHill = (forestSlope + forestMound) * forestW;

  // Northern ridge framing behind North Lake (matches background hill silhouette in sketch)
  const northBackdrop = smoothstep(-82, -104, z) * 3.6;

  let h = 2.15 + baseUndulation + fineDetail + desertRelief + forestHill + northBackdrop;

  // Keep Central Crossroads & Roads cleanly graded
  const centerHub = 1 - smoothstep(14, 34, Math.hypot(x, z - 12));
  h = h * (1 - centerHub * 0.45) + 2.25 * (centerHub * 0.45);
  h = h * (1 - roadSmooth * 0.32) + Math.max(1.95, h) * (roadSmooth * 0.32);

  // Flatten building pads smoothly so every building sits flush with zero floating corners
  for (let i = 0; i < COMPACT_BUILDINGS.length; i += 1) {
    const b = COMPACT_BUILDINGS[i];
    const d = Math.hypot(x - b.x, z - b.z);
    const padR = Math.max(b.w, b.d) * 0.75 + 2.5;
    if (d < padR + 4.5) {
      const blend = 1 - smoothstep(padR * 0.55, padR + 4.5, d);
      const padBase = b.x < -38 ? 2.45 : b.x > 46 ? 3.15 : b.z < -48 ? 1.85 : 2.25;
      h = h * (1 - blend) + padBase * blend;
    }
  }

  // Carve North Lake basin (-4, -69)
  const lakeD = getLakeNormDist(x, z);
  if (lakeD < 1.38) {
    // 0.0..0.72 -> deep lakebed (-2.35m), 0.72..1.0 -> shore slope (0m), 1.0..1.38 -> dry bank (+1.8m+)
    const basinT = smoothstep(0.55, 1.02, lakeD);
    const bankT = smoothstep(1.0, 1.38, lakeD);
    const lakeH = -2.35 + basinT * 2.35 + bankT * 1.85;
    const carveWeight = 1 - smoothstep(1.06, 1.38, lakeD);
    h = h * (1 - carveWeight) + Math.min(h, lakeH) * carveWeight;
  }

  // Natural perimeter rim hills just outside +/-95 playable boundaries (prevents exposed cut edges)
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > 93) {
    const rimT = smoothstep(93, 108, edgeDist);
    const rimNoise = 0.75 + 0.35 * fbm2D(x * 0.045, z * 0.045);
    h += rimT * 6.8 * rimNoise;
  }

  return h;
}

const _cForestBase = new THREE.Color(0x457035);
const _cForestLush = new THREE.Color(0x325a2b);
const _cCentralGrass = new THREE.Color(0x5b7f40);
const _cCentralDry = new THREE.Color(0x7c7b48);
const _cDesertGold = new THREE.Color(0xd2a862);
const _cDesertWarm = new THREE.Color(0xc1934d);
const _tmpCol = new THREE.Color();
const _tmpBiomeCol = new THREE.Color();

/**
 * Samples vertex color & shader masks for Crossroads:
 * - outMask[0]: road mask (for gravel shoulder + roadway)
 * - outMask[1]: asphalt/compacted central roadway core mask
 * - outMask[2]: patch variation
 * - Returns biomeSand weight [0..1] in outMask[3] (optional 4th slot)
 */
export function sampleCompactTerrainVertexData(x, z, outColor, outMask) {
  const nBroad = valueNoise2D(x * 0.03 + 4.1, z * 0.03 - 2.8);
  const nFine = valueNoise2D(x * 0.075 - 6.3, z * 0.075 + 5.2);
  const desertW = getCompactDesertWeight(x, z);
  const forestW = getCompactForestWeight(x, z);

  // Base meadow/central tint
  _tmpCol.copy(_cCentralGrass).lerp(_cCentralDry, nBroad * 0.42);
  // Lush deeper woodland greens in East Forest
  if (forestW > 0.01) {
    _tmpBiomeCol.copy(_cForestBase).lerp(_cForestLush, nFine * 0.65);
    _tmpCol.lerp(_tmpBiomeCol, forestW * 0.85);
  }
  // Golden desert tones in West/SW Desert
  if (desertW > 0.01) {
    _tmpBiomeCol.copy(_cDesertGold).lerp(_cDesertWarm, nBroad * 0.6);
    _tmpCol.lerp(_tmpBiomeCol, desertW);
  }

  outColor[0] = _tmpCol.r;
  outColor[1] = _tmpCol.g;
  outColor[2] = _tmpCol.b;

  const { distance, width } = getCompactMinRoadDistance(x, z);
  const roadVal = 1 - Math.min(1, distance / (width * 1.25));
  // Crisp paved/compacted center roadbed inside the inner road core
  const roadCoreVal = 1 - smoothstep(width * 0.42, width * 0.78, distance);

  outMask[0] = roadVal;
  outMask[1] = roadCoreVal * 0.92;
  outMask[2] = nBroad * 0.65 + nFine * 0.35;
  if (outMask.length > 3) {
    outMask[3] = desertW;
  }
}

export function createCompactWorldProfile() {
  return {
    id: COMPACT_MAP_ID,
    seed: COMPACT_SEED,
    size: 200,
    halfSize: 100,
    terrainHalf: COMPACT_TERRAIN_HALF,
    terrainChunkGrid: 4,
    terrainHighSegs: 24,
    terrainLowSegs: 10,
    playableBounds: { minX: -COMPACT_PLAYABLE_HALF, maxX: COMPACT_PLAYABLE_HALF, minZ: -COMPACT_PLAYABLE_HALF, maxZ: COMPACT_PLAYABLE_HALF },
    waterLevel: COMPACT_WATER_LEVEL,
    minWalkableHeight: COMPACT_MIN_WALKABLE_HEIGHT,
    hasWater: true,
    waterConfig: {
      minX: -44,
      maxX: 40,
      minZ: -94,
      maxZ: -44,
      gridX: 2,
      gridZ: 1,
      lookupRes: 128,
    },
    playerSpawn: { ...COMPACT_PLAYER_SPAWN },
    zones: COMPACT_ZONES,
    roads: COMPACT_ROADS,
    roadPolylines: COMPACT_ROAD_POLYLINES,
    buildings: COMPACT_BUILDINGS,
    sandbagLayouts: COMPACT_SANDBAGS,
    getHeight: getCompactTerrainHeight,
    getMinRoadDistance: getCompactMinRoadDistance,
    sampleVertexData: sampleCompactTerrainVertexData,
    getDesertWeight: getCompactDesertWeight,
    getForestWeight: getCompactForestWeight,
    natureConfig: {
      maxTrees: 165,
      maxCoastalRocks: 10,
      maxInlandRocks: 34,
      maxBushes: 75,
      scatterHalf: 93,
      desertRockTint: true,
    },
    grassConfig: {
      grid: 4,
      targetTufts: 1650,
      maxAttempts: 6500,
      scatterHalf: 92,
      excludeDesertThreshold: 0.32,
    },
  };
}

// Register Tri-Zone Basin profile cleanly
registerWorldProfile(COMPACT_MAP_ID, createCompactWorldProfile());
