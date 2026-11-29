import * as THREE from 'three';
import { MAP_CONFIG, getActiveWorldProfile } from './mapData.js';
import {
  COMPACT_TERRAIN_HALF,
  getCompactMinRoadDistance,
  getCompactTerrainHeight,
  sampleCompactTerrainVertexData,
} from './compactMapProfile.js';
import { getProceduralTexture } from '../utils/TextureFactory.js';

/**
 * Deterministic seeded PRNG (Mulberry32).
 * Ensures the terrain, nature scatter, and props are identical every run.
 * @param {number} seed
 * @returns {() => number}
 */
export function createSeededRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Shortest distance from point (px, pz) to a line segment AB.
 */
export function distanceToSegmentSq(px, pz, ax, az, bx, bz) {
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

/**
 * Computes minimum distance from (x, z) to any road polyline on the active world profile.
 */
export function getMinRoadDistance(x, z) {
  const profile = getActiveWorldProfile();
  if (profile && profile.getMinRoadDistance) {
    return profile.getMinRoadDistance(x, z);
  }
  return getCompactMinRoadDistance(x, z);
}

/**
 * Procedural terrain heightmap at world coordinates (x, z) for the active map profile.
 *
 * @param {number} x
 * @param {number} z
 * @param {number | null} [_refY=null]
 * @returns {number}
 */
export function getTerrainHeight(x, z, _refY = null) {
  const profile = getActiveWorldProfile();
  if (profile && profile.getHeight) {
    return profile.getHeight(x, z, _refY);
  }
  return getCompactTerrainHeight(x, z);
}

/**
 * Returns true when (x, z) is above shallow water and inside playable bounds.
 * @param {number} x
 * @param {number} z
 */
export function isWalkablePoint(x, z) {
  const profile = getActiveWorldProfile();
  const minH = profile ? profile.minWalkableHeight : MAP_CONFIG.minWalkableHeight;
  const b = profile?.playableBounds;
  if (b) {
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) {
      return false;
    }
  } else if (
    x < -MAP_CONFIG.playableHalf ||
    x > MAP_CONFIG.playableHalf ||
    z < -MAP_CONFIG.playableHalf ||
    z > MAP_CONFIG.playableHalf
  ) {
    return false;
  }
  return getTerrainHeight(x, z) >= minH;
}

/**
 * Finds the nearest dry walkable point by stepping inland toward safe map ground.
 * Used when a skydiver or bot lands outside playable bounds or on water.
 * @param {number} x
 * @param {number} z
 * @param {{ x: number, z: number }} [out]
 * @returns {{ x: number, z: number }}
 */
export function findNearestBeach(x, z, out = { x: 0, z: 0 }) {
  if (isWalkablePoint(x, z)) {
    out.x = x;
    out.z = z;
    return out;
  }

  const profile = getActiveWorldProfile();
  const safeTarget = profile?.playerSpawn || MAP_CONFIG.playerSpawn;
  const dx = safeTarget.x - x;
  const dz = safeTarget.z - z;
  const dist = Math.hypot(dx, dz) || 1;
  const dirX = dx / dist;
  const dirZ = dz / dist;
  for (let step = 2; step <= dist + 24; step += 2.5) {
    const cx = x + dirX * step;
    const cz = z + dirZ * step;
    if (isWalkablePoint(cx, cz)) {
      out.x = cx;
      out.z = cz;
      return out;
    }
  }

  out.x = safeTarget.x;
  out.z = safeTarget.z;
  return out;
}

const TERRAIN_CHUNK_GRID = 4;
const TERRAIN_HIGH_SEGS = 24;
const TERRAIN_LOW_SEGS = 10;

/**
 * Computes terrain surface normal analytically via central differences of getTerrainHeight(x, z),
 * guaranteeing 100% seamless smooth normals across LOD chunk borders.
 */
function sampleTerrainNormal(x, z, out) {
  const eps = 0.65;
  const hx = getTerrainHeight(x + eps, z) - getTerrainHeight(x - eps, z);
  const hz = getTerrainHeight(x, z + eps) - getTerrainHeight(x, z - eps);
  const nx = -hx;
  const ny = eps * 2;
  const nz = -hz;
  const invLen = 1 / Math.hypot(nx, ny, nz);
  out[0] = nx * invLen;
  out[1] = ny * invLen;
  out[2] = nz * invLen;
}

/**
 * Builds one terrain chunk geometry (segs x segs) in world coordinates with analytic smooth normals
 * and a subtle downward edge skirt to keep high/low LOD chunk borders watertight.
 */
function buildTerrainChunkGeometry(minX, minZ, chunkSize, segs, vertexSampler) {
  const rowVerts = segs + 1;
  const surfaceCount = rowVerts * rowVerts;
  const skirtCount = rowVerts * 4;
  const totalVerts = surfaceCount + skirtCount;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const terrainMasks = new Float32Array(totalVerts * 3);
  const treeShade = new Float32Array(totalVerts);
  const biomeSand = new Float32Array(totalVerts);

  const tmpNorm = [0, 1, 0];
  const tmpCol = [0, 0, 0];
  const tmpMask = [0, 0, 0, 0];

  for (let iz = 0; iz <= segs; iz += 1) {
    const vz = minZ + (iz / segs) * chunkSize;
    const vCoord = iz / segs;
    for (let ix = 0; ix <= segs; ix += 1) {
      const vx = minX + (ix / segs) * chunkSize;
      const uCoord = ix / segs;
      const idx = iz * rowVerts + ix;
      const vy = getTerrainHeight(vx, vz);

      sampleTerrainNormal(vx, vz, tmpNorm);
      tmpMask[3] = 0;
      vertexSampler(vx, vz, tmpCol, tmpMask);

      positions[idx * 3] = vx;
      positions[idx * 3 + 1] = vy;
      positions[idx * 3 + 2] = vz;

      normals[idx * 3] = tmpNorm[0];
      normals[idx * 3 + 1] = tmpNorm[1];
      normals[idx * 3 + 2] = tmpNorm[2];

      uvs[idx * 2] = uCoord;
      uvs[idx * 2 + 1] = vCoord;

      colors[idx * 3] = tmpCol[0];
      colors[idx * 3 + 1] = tmpCol[1];
      colors[idx * 3 + 2] = tmpCol[2];

      terrainMasks[idx * 3] = tmpMask[0];
      terrainMasks[idx * 3 + 1] = tmpMask[1];
      terrainMasks[idx * 3 + 2] = tmpMask[2];
      biomeSand[idx] = tmpMask[3] || 0;
    }
  }

  // Copy boundary attributes to downward skirt rings (drop by 0.35m)
  const skirtDrop = 0.35;
  const copySkirtVert = (srcIdx, dstIdx) => {
    positions[dstIdx * 3] = positions[srcIdx * 3];
    positions[dstIdx * 3 + 1] = positions[srcIdx * 3 + 1] - skirtDrop;
    positions[dstIdx * 3 + 2] = positions[srcIdx * 3 + 2];

    normals[dstIdx * 3] = normals[srcIdx * 3];
    normals[dstIdx * 3 + 1] = normals[srcIdx * 3 + 1];
    normals[dstIdx * 3 + 2] = normals[srcIdx * 3 + 2];

    uvs[dstIdx * 2] = uvs[srcIdx * 2];
    uvs[dstIdx * 2 + 1] = uvs[srcIdx * 2 + 1];

    colors[dstIdx * 3] = colors[srcIdx * 3];
    colors[dstIdx * 3 + 1] = colors[srcIdx * 3 + 1];
    colors[dstIdx * 3 + 2] = colors[srcIdx * 3 + 2];

    terrainMasks[dstIdx * 3] = terrainMasks[srcIdx * 3];
    terrainMasks[dstIdx * 3 + 1] = terrainMasks[srcIdx * 3 + 1];
    terrainMasks[dstIdx * 3 + 2] = terrainMasks[srcIdx * 3 + 2];
    biomeSand[dstIdx] = biomeSand[srcIdx];
  };

  const skirtOffsetNorth = surfaceCount;
  const skirtOffsetSouth = surfaceCount + rowVerts;
  const skirtOffsetWest = surfaceCount + rowVerts * 2;
  const skirtOffsetEast = surfaceCount + rowVerts * 3;

  for (let i = 0; i < rowVerts; i += 1) {
    copySkirtVert(i, skirtOffsetNorth + i); // iz = 0
    copySkirtVert(segs * rowVerts + i, skirtOffsetSouth + i); // iz = segs
    copySkirtVert(i * rowVerts, skirtOffsetWest + i); // ix = 0
    copySkirtVert(i * rowVerts + segs, skirtOffsetEast + i); // ix = segs
  }

  const surfaceIndices = segs * segs * 6;
  const skirtIndices = segs * 4 * 6;
  const indexCount = surfaceIndices + skirtIndices;
  const indices = totalVerts <= 65535 ? new Uint16Array(indexCount) : new Uint32Array(indexCount);
  let ptr = 0;

  for (let iz = 0; iz < segs; iz += 1) {
    for (let ix = 0; ix < segs; ix += 1) {
      const a = iz * rowVerts + ix;
      const b = a + 1;
      const c = a + rowVerts;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  for (let i = 0; i < segs; i += 1) {
    // North edge (iz = 0, facing -Z)
    const n0 = i;
    const n1 = i + 1;
    const ns0 = skirtOffsetNorth + i;
    const ns1 = skirtOffsetNorth + i + 1;
    indices[ptr++] = n0;
    indices[ptr++] = n1;
    indices[ptr++] = ns0;
    indices[ptr++] = n1;
    indices[ptr++] = ns1;
    indices[ptr++] = ns0;

    // South edge (iz = segs, facing +Z)
    const s0 = segs * rowVerts + i;
    const s1 = s0 + 1;
    const ss0 = skirtOffsetSouth + i;
    const ss1 = skirtOffsetSouth + i + 1;
    indices[ptr++] = s0;
    indices[ptr++] = ss0;
    indices[ptr++] = s1;
    indices[ptr++] = s1;
    indices[ptr++] = ss0;
    indices[ptr++] = ss1;

    // West edge (ix = 0, facing -X)
    const w0 = i * rowVerts;
    const w1 = (i + 1) * rowVerts;
    const ws0 = skirtOffsetWest + i;
    const ws1 = skirtOffsetWest + i + 1;
    indices[ptr++] = w0;
    indices[ptr++] = ws0;
    indices[ptr++] = w1;
    indices[ptr++] = w1;
    indices[ptr++] = ws0;
    indices[ptr++] = ws1;

    // East edge (ix = segs, facing +X)
    const e0 = i * rowVerts + segs;
    const e1 = (i + 1) * rowVerts + segs;
    const es0 = skirtOffsetEast + i;
    const es1 = skirtOffsetEast + i + 1;
    indices[ptr++] = e0;
    indices[ptr++] = e1;
    indices[ptr++] = es0;
    indices[ptr++] = e1;
    indices[ptr++] = es1;
    indices[ptr++] = es0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aTerrainMask', new THREE.BufferAttribute(terrainMasks, 3));
  geometry.setAttribute('aTreeShade', new THREE.BufferAttribute(treeShade, 1));
  geometry.setAttribute('aBiomeSand', new THREE.BufferAttribute(biomeSand, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Builds the terrain mesh as a chunked LOD grid with realistic PBR shading:
 * - High subdivision near the player, coarse near horizon
 * - Low preset uses lightweight MeshLambertMaterial without normal-map overhead
 * - Medium/High presets use MeshStandardMaterial with world-space PBR grass, desert sand,
 *   soil, dirt/asphalt road, gravel/rock, beach sand, roughness map, and distance-faded normal map
 * - Seamless analytic vertex normals across chunk borders
 */
export function createTerrain(options = {}) {
  const profile = options?.profile || getActiveWorldProfile();
  const chunkGrid = profile?.terrainChunkGrid ?? TERRAIN_CHUNK_GRID;
  const half = profile?.terrainHalf ?? COMPACT_TERRAIN_HALF;
  const chunkSize = (half * 2) / chunkGrid;
  const highSegs = profile?.terrainHighSegs ?? TERRAIN_HIGH_SEGS;
  const lowSegs = profile?.terrainLowSegs ?? TERRAIN_LOW_SEGS;
  const vertexSampler = profile?.sampleVertexData || sampleCompactTerrainVertexData;

  const surfacePackTex = getProceduralTexture('terrainSurfacePackPbr');
  const normalRoughTex = getProceduralTexture('terrainNormalRoughPbr');

  const normalStrengthUniform = { value: 1.0 };

  const pbrMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.0,
  });

  pbrMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfacePackTex = { value: surfacePackTex };
    shader.uniforms.uNormalRoughTex = { value: normalRoughTex };
    shader.uniforms.uNormalStrength = normalStrengthUniform;

    shader.vertexShader =
      `attribute vec3 aTerrainMask;\nattribute float aTreeShade;\nattribute float aBiomeSand;\nvarying vec3 vTerrainWorld;\nvarying vec3 vTerrainMask;\nvarying float vTreeShade;\nvarying float vBiomeSand;\nvarying float vTerrainSlope;\nvarying vec3 vTerrainViewT;\nvarying vec3 vTerrainViewB;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vTerrainWorld = position;
         vTerrainMask = aTerrainMask;
         vTreeShade = aTreeShade;
         vBiomeSand = aBiomeSand;
         vec3 _tN = normalize(objectNormal);
         vTerrainSlope = 1.0 - clamp(_tN.y, 0.0, 1.0);
         vec3 _tT = normalize(cross(_tN, vec3(0.0, 0.0, 1.0)));
         vec3 _tB = normalize(cross(_tT, _tN));
         vTerrainViewT = normalize(normalMatrix * _tT);
         vTerrainViewB = normalize(normalMatrix * _tB);`
      );

    shader.fragmentShader =
      `uniform sampler2D uSurfacePackTex;\nuniform sampler2D uNormalRoughTex;\nuniform float uNormalStrength;\nvarying vec3 vTerrainWorld;\nvarying vec3 vTerrainMask;\nvarying float vTreeShade;\nvarying float vBiomeSand;\nvarying float vTerrainSlope;\nvarying vec3 vTerrainViewT;\nvarying vec3 vTerrainViewB;\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float h = vTerrainWorld.y;
           float _viewDist = length(vViewPosition);

           // Crisp close-range UVs (~2.78m tile) + rotated macro UVs (~10.9m tile) with distance-adaptive blend
           vec2 uvFine = vTerrainWorld.xz * 0.36;
           vec2 uvCoarse = mat2(0.866, -0.5, 0.5, 0.866) * vTerrainWorld.xz * 0.092 + vec2(0.37, 0.71);
           float coarseMix = mix(0.34, 0.72, smoothstep(18.0, 72.0, _viewDist));

           // 4 unconditional texture fetches total (down from 12): packed biome details + normal/AO/roughness
           vec4 detFine = texture2D(uSurfacePackTex, uvFine);
           vec4 detCoarse = texture2D(uSurfacePackTex, uvCoarse);
           vec4 nrFine = texture2D(uNormalRoughTex, uvFine);
           vec4 nrCoarse = texture2D(uNormalRoughTex, uvCoarse);

           vec4 det = mix(detFine, detCoarse, coarseMix);
           float microAo = mix(nrFine.b, nrCoarse.b, coarseMix * 0.75);
           float microRough = mix(nrFine.a, nrCoarse.a, coarseMix * 0.80);

           // Low-frequency organic patches (olive meadow, dry khaki grass, exposed topsoil)
           float macroPatch = 0.5 + 0.5 * sin(vTerrainWorld.x * 0.052 + cos(vTerrainWorld.z * 0.046) * 1.9);
           float microPatch = 0.5 + 0.5 * cos(vTerrainWorld.z * 0.135 - sin(vTerrainWorld.x * 0.115) * 1.6);
           float soilPatchWave = 0.5 + 0.5 * sin(vTerrainWorld.x * 0.095 - cos(vTerrainWorld.z * 0.088) * 2.1);
           float grassTone = mix(0.88, 1.12, macroPatch * 0.65 + microPatch * 0.35);

           // Packed channel tonal shaping (R=grass, G=dirt, B=rock, A=sand)
           float grassCurve = mix(0.56, 1.18, det.r * det.r * 0.52 + det.r * 0.48);
           float dirtCurve = mix(0.50, 1.18, det.g);
           float rockCurve = mix(0.42, 1.24, det.b);
           float sandCurve = mix(0.72, 1.12, det.a);

           vec3 seabedCol = vec3(0.14, 0.36, 0.36) * sandCurve;
           vec3 wetSandCol = vec3(0.54, 0.46, 0.31) * sandCurve;
           vec3 sandCol = vec3(0.79, 0.72, 0.52) * sandCurve;

           // Realistic meadow grass base + sunlit thatch + woodland humus
           float bladeTip = smoothstep(0.62, 0.92, detFine.r);
           vec3 grassCol = diffuseColor.rgb * grassCurve * 1.10 * grassTone;
           vec3 dryFieldTint = vec3(0.51, 0.47, 0.28) * grassCurve;
           grassCol = mix(grassCol, dryFieldTint, smoothstep(0.66, 0.94, macroPatch) * 0.30 + bladeTip * 0.18);

           // Exposed topsoil patches with pebble grit contrast on worn ground & steeper slopes
           float pebbleFlecks = smoothstep(0.66, 0.90, detFine.g);
           vec3 soilCol = mix(vec3(0.37, 0.28, 0.19), vec3(0.53, 0.46, 0.36), pebbleFlecks * 0.42) * dirtCurve;
           float slopeSoil = smoothstep(0.065, 0.18, vTerrainSlope);
           float patchSoil = smoothstep(0.68, 0.90, soilPatchWave * 0.7 + (1.0 - vTerrainMask.z) * 0.3);
           float soilBlend = clamp(max(patchSoil * 0.55, slopeSoil * 0.72), 0.0, 0.76);
           grassCol = mix(grassCol, soilCol, soilBlend);

           // Micro-AO crevices + darker mossy humus under dense forests
           float aoShade = mix(0.75, 1.06, microAo);
           grassCol *= aoShade;
           vec3 forestFloorCol = vec3(0.20, 0.27, 0.15) * grassCurve * aoShade;
           grassCol = mix(grassCol, forestFloorCol, clamp(vTreeShade * 0.65, 0.0, 0.62));

           vec3 rockCol = vec3(0.36, 0.37, 0.35) * rockCurve * mix(0.74, 1.08, microAo);
           float roadCore = smoothstep(0.62, 0.92, vTerrainMask.x);
           vec3 dirtRoadCol = mix(vec3(0.52, 0.43, 0.30), vec3(0.42, 0.34, 0.23), roadCore * 0.34) * dirtCurve * mix(0.80, 1.05, microAo);
           vec3 gravelShoulderCol = mix(vec3(0.47, 0.43, 0.36), vec3(0.58, 0.53, 0.45), pebbleFlecks * 0.46) * mix(rockCurve, dirtCurve, 0.48);
           vec3 padCol = vec3(0.38, 0.40, 0.42) * mix(rockCurve, dirtCurve, 0.38) * mix(0.84, 1.04, microAo);

           // Smooth elevation blends: seabed -> wet sand -> dry beach sand -> grass/soil
           vec3 groundCol = mix(seabedCol, wetSandCol, smoothstep(-0.34, 0.16, h));
           groundCol = mix(groundCol, sandCol, smoothstep(0.20, 0.72, h));
           groundCol = mix(groundCol, grassCol, smoothstep(1.18, 1.72, h));

           if (vBiomeSand > 0.005) {
             vec3 desertSandCol = mix(vec3(0.84, 0.67, 0.40), vec3(0.75, 0.56, 0.31), macroPatch * 0.52 + soilPatchWave * 0.25) * sandCurve * aoShade;
             groundCol = mix(groundCol, desertSandCol, vBiomeSand * smoothstep(0.95, 1.55, h));
           }

           // Exposed rocky strata on high mountain ridges & steep coastal bluffs/slopes
           float heightRock = smoothstep(5.4, 7.8, h + (macroPatch - 0.5) * 0.9);
           float slopeRock = smoothstep(0.11, 0.23, vTerrainSlope + (microPatch - 0.5) * 0.04);
           float coastCliff = smoothstep(0.12, 0.24, vTerrainSlope) * smoothstep(0.1, 1.8, h);
           float rockyMask = clamp(max(max(heightRock * 0.84, slopeRock * 0.80), coastCliff * 0.88), 0.0, 1.0);
           vec3 activeRockCol = mix(rockCol, vec3(0.56, 0.43, 0.29) * rockCurve * mix(0.76, 1.06, microAo), vBiomeSand);
           groundCol = mix(groundCol, activeRockCol, rockyMask);

           // Dirt roads with natural gravel/pebble transition shoulder & military concrete pads
           float aboveSand = smoothstep(1.30, 1.64, h);
           float edgeJitter = (microPatch - 0.5) * 0.09 + (soilPatchWave - 0.5) * 0.04;
           float roadSample = vTerrainMask.x + edgeJitter;
           float pebbleHalo = smoothstep(0.18, 0.42, roadSample) * (1.0 - smoothstep(0.48, 0.66, roadSample)) * aboveSand;
           float roadEdge = smoothstep(0.36, 0.64, roadSample) * aboveSand;
           float padEdge = smoothstep(0.32, 0.54, vTerrainMask.y) * aboveSand;

           groundCol = mix(groundCol, gravelShoulderCol, pebbleHalo * 0.66);
           groundCol = mix(groundCol, dirtRoadCol, roadEdge * 0.92);
           groundCol = mix(groundCol, padCol, padEdge * 0.86);

           // Baked canopy dapple + trunk/building perimeter ground contact occlusion
           groundCol *= (1.0 - clamp(vTreeShade, 0.0, 1.0) * 0.34 * smoothstep(0.6, 1.4, h));

           diffuseColor.rgb = groundCol;

           // Material-aware PBR roughness & bump weight from packed roughness channel
           float wetShoreMask = 1.0 - smoothstep(-0.05, 0.42, h);
           float grassRough = mix(0.78, 0.95, microRough);
           float hardRough = mix(0.56, 0.91, microRough);
           float terrainRoughnessVal = mix(grassRough, hardRough, clamp(soilBlend + rockyMask + roadEdge + pebbleHalo, 0.0, 1.0));
           terrainRoughnessVal = mix(terrainRoughnessVal, 0.34, wetShoreMask * 0.88);
           terrainRoughnessVal = mix(terrainRoughnessVal, 0.78, padEdge * 0.85);
           float terrainBumpWeight = mix(0.95, 1.38, clamp(rockyMask + pebbleHalo + slopeSoil + roadEdge * 0.45, 0.0, 1.0)) * (1.0 - wetShoreMask * 0.62);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           roughnessFactor = clamp(terrainRoughnessVal, 0.28, 0.96);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           float _normDistFade = 1.0 - smoothstep(26.0, 82.0, _viewDist);
           float _nWeight = uNormalStrength * terrainBumpWeight * _normDistFade;
           if (_nWeight > 0.01) {
             vec2 _nA = nrFine.rg * 2.0 - 1.0;
             vec2 _nB = nrCoarse.rg * 2.0 - 1.0;
             vec2 _nBrot = mat2(0.866, 0.5, -0.5, 0.866) * _nB;
             vec2 _nXY = mix(_nA, _nBrot, mix(0.32, 0.62, smoothstep(16.0, 64.0, _viewDist))) * _nWeight;
             float _nZ = sqrt(max(0.08, 1.0 - min(0.92, dot(_nXY, _nXY))));
             normal = normalize(vTerrainViewT * _nXY.x + vTerrainViewB * _nXY.y + normal * _nZ);
           }`
        );
  };

  // Ultra-lightweight Lambert material for Low preset (single packed texture read per pixel)
  const lowMaterial = new THREE.MeshLambertMaterial({
    vertexColors: true,
  });

  lowMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfacePackTex = { value: surfacePackTex };

    shader.vertexShader =
      `attribute vec3 aTerrainMask;\nattribute float aTreeShade;\nattribute float aBiomeSand;\nvarying vec3 vTerrainWorld;\nvarying vec3 vTerrainMask;\nvarying float vTreeShade;\nvarying float vBiomeSand;\nvarying float vTerrainSlope;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vTerrainWorld = position;
         vTerrainMask = aTerrainMask;
         vTreeShade = aTreeShade;
         vBiomeSand = aBiomeSand;
         vTerrainSlope = 1.0 - clamp(normalize(objectNormal).y, 0.0, 1.0);`
      );

    shader.fragmentShader =
      `uniform sampler2D uSurfacePackTex;\nvarying vec3 vTerrainWorld;\nvarying vec3 vTerrainMask;\nvarying float vTreeShade;\nvarying float vBiomeSand;\nvarying float vTerrainSlope;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float h = vTerrainWorld.y;
         vec2 uvA = vTerrainWorld.xz * 0.22;

         vec4 det = texture2D(uSurfacePackTex, uvA);
         float grassCurve = mix(0.58, 1.15, det.r);
         float dirtCurve = mix(0.52, 1.16, det.g);
         float rockCurve = mix(0.46, 1.20, det.b);
         float sandCurve = mix(0.74, 1.10, det.a);

         float macroPatch = 0.5 + 0.5 * sin(vTerrainWorld.x * 0.052 + cos(vTerrainWorld.z * 0.046) * 1.9);
         vec3 seabedCol = vec3(0.14, 0.36, 0.36) * sandCurve;
         vec3 wetSandCol = vec3(0.54, 0.46, 0.31) * sandCurve;
         vec3 sandCol = vec3(0.79, 0.72, 0.52) * sandCurve;

         vec3 grassCol = diffuseColor.rgb * grassCurve * 1.10 * mix(0.90, 1.08, macroPatch);
         vec3 soilCol = vec3(0.38, 0.29, 0.19) * dirtCurve;
         grassCol = mix(grassCol, soilCol, smoothstep(0.065, 0.18, vTerrainSlope) * 0.7);
         grassCol = mix(grassCol, vec3(0.20, 0.27, 0.15) * grassCurve, clamp(vTreeShade * 0.55, 0.0, 0.52));

         vec3 rockCol = vec3(0.36, 0.37, 0.35) * rockCurve;
         vec3 dirtRoadCol = vec3(0.48, 0.39, 0.27) * dirtCurve;
         vec3 padCol = vec3(0.38, 0.40, 0.42) * mix(rockCurve, dirtCurve, 0.4);

         vec3 groundCol = mix(seabedCol, wetSandCol, smoothstep(-0.34, 0.16, h));
         groundCol = mix(groundCol, sandCol, smoothstep(0.20, 0.72, h));
         groundCol = mix(groundCol, grassCol, smoothstep(1.18, 1.72, h));

         if (vBiomeSand > 0.005) {
           vec3 desertSandCol = mix(vec3(0.84, 0.67, 0.40), vec3(0.75, 0.56, 0.31), macroPatch * 0.5) * sandCurve;
           groundCol = mix(groundCol, desertSandCol, vBiomeSand * smoothstep(0.95, 1.55, h));
         }

         float rockyMask = clamp(max(smoothstep(5.4, 7.8, h) * 0.82, smoothstep(0.12, 0.23, vTerrainSlope) * 0.78), 0.0, 1.0);
         vec3 activeRockCol = mix(rockCol, vec3(0.56, 0.43, 0.29) * rockCurve, vBiomeSand);
         groundCol = mix(groundCol, activeRockCol, rockyMask);

         float aboveSand = smoothstep(1.30, 1.64, h);
         float roadEdge = smoothstep(0.35, 0.63, vTerrainMask.x) * aboveSand;
         float padEdge = smoothstep(0.32, 0.54, vTerrainMask.y) * aboveSand;
         groundCol = mix(groundCol, dirtRoadCol, roadEdge * 0.92);
         groundCol = mix(groundCol, padCol, padEdge * 0.86);

         groundCol *= (1.0 - clamp(vTreeShade, 0.0, 1.0) * 0.32 * smoothstep(0.6, 1.4, h));

         diffuseColor.rgb = groundCol;`
      );
  };

  const group = new THREE.Group();
  const chunks = [];

  for (let cz = 0; cz < chunkGrid; cz += 1) {
    const minZ = -half + cz * chunkSize;
    const maxZ = minZ + chunkSize;
    const centerZ = minZ + chunkSize * 0.5;
    for (let cx = 0; cx < chunkGrid; cx += 1) {
      const minX = -half + cx * chunkSize;
      const maxX = minX + chunkSize;
      const centerX = minX + chunkSize * 0.5;

      const highGeo = buildTerrainChunkGeometry(minX, minZ, chunkSize, highSegs, vertexSampler);
      const lowGeo = buildTerrainChunkGeometry(minX, minZ, chunkSize, lowSegs, vertexSampler);

      const mesh = new THREE.Mesh(highGeo, pbrMaterial);
      mesh.userData.perfGroup = 'terrain';
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      group.add(mesh);

      chunks.push({
        mesh,
        highGeo,
        lowGeo,
        minX,
        maxX,
        minZ,
        maxZ,
        cx: centerX,
        cz: centerZ,
        isHigh: true,
      });
    }
  }

  const applyTreeDarkeningGeo = (geo, trees) => {
    const posAttr = geo.attributes.position;
    const treeShadeAttr = geo.attributes.aTreeShade;
    const treeShade = treeShadeAttr.array;
    const vertexCount = posAttr.count;

    for (let t = 0; t < trees.length; t += 1) {
      const tr = trees[t];
      const rad = 4.6 * (tr.sx || 1);
      const radSq = rad * rad;
      const rootRad = 1.2 * (tr.sx || 1);
      for (let i = 0; i < vertexCount; i += 1) {
        const vx = posAttr.getX(i);
        const dx = vx - tr.x;
        if (dx > rad || dx < -rad) continue;
        const vz = posAttr.getZ(i);
        const dz = vz - tr.z;
        if (dz > rad || dz < -rad) continue;
        const dSq = dx * dx + dz * dz;
        if (dSq < radSq) {
          const dist = Math.sqrt(dSq);
          const canopyW = 1 - dist / rad;
          const canopyShade = canopyW * canopyW * 0.55;
          const rootW = dist < rootRad ? 1 - dist / rootRad : 0;
          const rootShade = rootW * 0.35;
          const next = treeShade[i] + canopyShade + rootShade;
          treeShade[i] = next > 0.92 ? 0.92 : next;
        }
      }
    }
    treeShadeAttr.needsUpdate = true;
  };

  const applyTreeDarkening = (trees) => {
    if (!trees || trees.length === 0) return;
    for (let c = 0; c < chunks.length; c += 1) {
      const ch = chunks[c];
      const chunkTrees = [];
      for (let t = 0; t < trees.length; t += 1) {
        const tr = trees[t];
        const rad = 4.6 * (tr.sx || 1);
        if (
          tr.x + rad >= ch.minX &&
          tr.x - rad <= ch.maxX &&
          tr.z + rad >= ch.minZ &&
          tr.z - rad <= ch.maxZ
        ) {
          chunkTrees.push(tr);
        }
      }
      if (chunkTrees.length > 0) {
        applyTreeDarkeningGeo(ch.highGeo, chunkTrees);
        applyTreeDarkeningGeo(ch.lowGeo, chunkTrees);
      }
    }
  };

  const applyBuildingDarkeningGeo = (geo, bldList) => {
    const posAttr = geo.attributes.position;
    const shadeAttr = geo.attributes.aTreeShade;
    const shadeArr = shadeAttr.array;
    const vertexCount = posAttr.count;
    const fadeDist = 1.4;

    for (let b = 0; b < bldList.length; b += 1) {
      const sp = bldList[b];
      const hw = sp.w * 0.5 + 0.14;
      const hd = sp.d * 0.5 + 0.14;
      const cos = Math.cos(-(sp.rotY || 0));
      const sin = Math.sin(-(sp.rotY || 0));
      const maxExtent = Math.hypot(hw + fadeDist, hd + fadeDist);

      for (let i = 0; i < vertexCount; i += 1) {
        const rx = posAttr.getX(i) - sp.x;
        if (rx > maxExtent || rx < -maxExtent) continue;
        const rz = posAttr.getZ(i) - sp.z;
        if (rz > maxExtent || rz < -maxExtent) continue;

        const lx = Math.abs(rx * cos - rz * sin);
        const lz = Math.abs(rx * sin + rz * cos);
        const ex = Math.max(0, lx - hw);
        const ez = Math.max(0, lz - hd);
        if (ex > fadeDist || ez > fadeDist) continue;
        const edgeDist = Math.hypot(ex, ez);
        if (edgeDist < fadeDist) {
          const w = 1 - edgeDist / fadeDist;
          const next = shadeArr[i] + w * w * 0.58;
          shadeArr[i] = next > 0.92 ? 0.92 : next;
        }
      }
    }
    shadeAttr.needsUpdate = true;
  };

  const applyBuildingDarkening = (buildingSpecs) => {
    if (!buildingSpecs || buildingSpecs.length === 0) return;
    for (let c = 0; c < chunks.length; c += 1) {
      const ch = chunks[c];
      const chunkBlds = [];
      for (let b = 0; b < buildingSpecs.length; b += 1) {
        const sp = buildingSpecs[b];
        const rad = Math.hypot(sp.w * 0.5 + 1.55, sp.d * 0.5 + 1.55);
        if (
          sp.x + rad >= ch.minX &&
          sp.x - rad <= ch.maxX &&
          sp.z + rad >= ch.minZ &&
          sp.z - rad <= ch.maxZ
        ) {
          chunkBlds.push(sp);
        }
      }
      if (chunkBlds.length > 0) {
        applyBuildingDarkeningGeo(ch.highGeo, chunkBlds);
        applyBuildingDarkeningGeo(ch.lowGeo, chunkBlds);
      }
    }
  };

  const chunkHalfDiag = chunkSize * 0.72;
  const _chunkSphere = new THREE.Sphere();
  let highDist = 95 + chunkHalfDiag;
  let forceLow = false;
  let lastPx = 0;
  let lastPz = 0;
  let lastAlt = 0;
  /** @type {THREE.Frustum | null} */
  let lastFrustum = null;

  const updateVisibility = (px = 0, pz = 0, altitude = 0, frustum = null) => {
    lastPx = px;
    lastPz = pz;
    lastAlt = altitude;
    lastFrustum = frustum;
    const effDistSq = forceLow
      ? -1
      : (highDist + (altitude > 20 ? 35 : 0)) * (highDist + (altitude > 20 ? 35 : 0));
    const cullRad = chunkHalfDiag + 10;

    for (let i = 0; i < chunks.length; i += 1) {
      const ch = chunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const wantsHigh = !forceLow && dx * dx + dz * dz < effDistSq;
      if (wantsHigh !== ch.isHigh) {
        ch.isHigh = wantsHigh;
        ch.mesh.geometry = wantsHigh ? ch.highGeo : ch.lowGeo;
      }
      ch.mesh.visible = !frustum || frustum.intersectsSphere(_chunkSphere.set(ch.cx, 1.5, ch.cz, cullRad));
    }
  };

  return {
    mesh: group,
    applyTreeDarkening,
    applyBuildingDarkening,
    setGraphicsPreset(presetId) {
      const isLow = presetId === 'low';
      forceLow = isLow;
      normalStrengthUniform.value = presetId === 'high' ? 1.28 : 0.92;
      const targetMat = isLow ? lowMaterial : pbrMaterial;
      for (let i = 0; i < chunks.length; i += 1) {
        if (chunks[i].mesh.material !== targetMat) {
          chunks[i].mesh.material = targetMat;
        }
      }
      const baseDist = presetId === 'high' ? 135 : presetId === 'medium' ? 95 : 0;
      highDist = baseDist + chunkHalfDiag;
      updateVisibility(lastPx, lastPz, lastAlt, lastFrustum);
    },
    updateVisibility,
    dispose() {
      for (let i = 0; i < chunks.length; i += 1) {
        chunks[i].highGeo.dispose();
        chunks[i].lowGeo.dispose();
      }
      pbrMaterial.dispose();
      lowMaterial.dispose();
    },
  };
}
