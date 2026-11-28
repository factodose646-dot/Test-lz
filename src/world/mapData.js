/**
 * Last Zone — Map & World Profile Registry
 *
 * Single source of truth for active arena configuration defaults,
 * road polyline builder, and world profile registration/lookup.
 */

export const DEFAULT_WORLD_PROFILE_ID = 'crossroads';

export const MAP_CONFIG = {
  seed: 20261128,
  size: 200,
  halfSize: 100,
  playableHalf: 96,
  terrainHalf: 108,
  waterLevel: 0,
  minWalkableHeight: 0.25, // Prevents player from walking into deep water
  playerSpawn: { x: 0, z: 34 },
};

export function buildRoadPolyline(road, segments = 12) {
  const ax = road.from.x;
  const az = road.from.z;
  const bx = road.to.x;
  const bz = road.to.z;
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const bend = road.bend || 0;
  const wobble = road.wobble || 0;

  const pts = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    const offset = envelope * bend + Math.sin(t * Math.PI * 2) * envelope * wobble;
    const px = ax + dx * t + nx * offset;
    const pz = az + dz * t + nz * offset;
    pts.push({ x: px, z: pz });
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }

  return {
    width: road.width,
    points: pts,
    minX: minX - road.width * 2,
    maxX: maxX + road.width * 2,
    minZ: minZ - road.width * 2,
    maxZ: maxZ + road.width * 2,
  };
}

/** @type {Map<string, object>} */
const WORLD_PROFILES = new Map();
/** @type {object | null} */
let activeWorldProfile = null;

/**
 * Look up a zone descriptor by id on the active world profile.
 * @param {string} id
 */
export function getZoneById(id) {
  const zones = getActiveWorldProfile()?.zones || [];
  return zones.find((zone) => zone.id === id) || null;
}

/**
 * Returns the POI zone containing or nearest to (x, z) within threshold.
 * @param {number} x
 * @param {number} z
 */
export function getNearestZone(x, z) {
  const zones = getActiveWorldProfile()?.zones || [];
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < zones.length; i += 1) {
    const zone = zones[i];
    const d = Math.hypot(x - zone.x, z - zone.z);
    if (d <= zone.radius * 1.35 && d < bestDist) {
      bestDist = d;
      best = zone;
    }
  }
  return best;
}

/**
 * Registers a map world profile by id.
 * @param {string} id
 * @param {object} profile
 */
export function registerWorldProfile(id, profile) {
  WORLD_PROFILES.set(id, profile);
  if (!activeWorldProfile && id === DEFAULT_WORLD_PROFILE_ID) {
    activeWorldProfile = profile;
  }
}

/**
 * Returns a registered world profile by id, falling back to the primary profile.
 * @param {string} id
 */
export function getWorldProfile(id) {
  return (
    WORLD_PROFILES.get(id) ||
    WORLD_PROFILES.get(DEFAULT_WORLD_PROFILE_ID) ||
    activeWorldProfile ||
    WORLD_PROFILES.values().next().value ||
    null
  );
}

/**
 * Activates a world profile (by id or object) so shared terrain/water/collision/minimap
 * helpers evaluate the active battlefield.
 * @param {string | object | null | undefined} profileOrId
 */
export function setActiveWorldProfile(profileOrId) {
  if (!profileOrId) {
    activeWorldProfile =
      WORLD_PROFILES.get(DEFAULT_WORLD_PROFILE_ID) ||
      activeWorldProfile ||
      WORLD_PROFILES.values().next().value ||
      null;
    return activeWorldProfile;
  }
  if (typeof profileOrId === 'string') {
    activeWorldProfile = getWorldProfile(profileOrId);
    return activeWorldProfile;
  }
  activeWorldProfile = profileOrId;
  return activeWorldProfile;
}

/**
 * Returns the currently active world profile.
 */
export function getActiveWorldProfile() {
  return (
    activeWorldProfile ||
    WORLD_PROFILES.get(DEFAULT_WORLD_PROFILE_ID) ||
    WORLD_PROFILES.values().next().value ||
    null
  );
}
