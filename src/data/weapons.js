/**
 * Last Zone — Weapon & Ammo Definitions (Phase 4)
 * Offline-bundled stats, rarities, ammo types, and muzzle/tracer profiles.
 */

export const AUTO_AIM_RANGE = 10;

export const ARMOR_CONFIG = {
  maxArmor: 100,
  vestAmount: 50,
};

export const SCOPES = {
  '2x': {
    id: '2x',
    name: '2x Scope',
    shortLabel: '2X',
    fov: 29,
    sensitivityScale: 0.46,
    shoulderOffset: 0,
    distance: 0,
    forwardLead: 24,
    eyeHeight: 2.12,
    rarity: 'rare',
    rarityColor: 0x38bdf8,
    rarityCss: '#38bdf8',
  },
  '4x': {
    id: '4x',
    name: '4x Scope',
    shortLabel: '4X',
    fov: 15,
    sensitivityScale: 0.28,
    shoulderOffset: 0,
    distance: 0,
    forwardLead: 24,
    eyeHeight: 2.12,
    rarity: 'epic',
    rarityColor: 0xc084fc,
    rarityCss: '#c084fc',
  },
};

export const SCOPE_IDS = Object.keys(SCOPES);

export const RARITY_COLORS = {
  common: { hex: 0xf8fafc, css: '#f8fafc', label: 'Common' },
  uncommon: { hex: 0x4ade80, css: '#4ade80', label: 'Uncommon' },
  rare: { hex: 0x38bdf8, css: '#38bdf8', label: 'Rare' },
  epic: { hex: 0xc084fc, css: '#c084fc', label: 'Epic' },
};

export const AMMO_TYPES = {
  light: {
    id: 'light',
    name: 'Light Ammo',
    shortName: '9mm',
    color: 0xfbbf24,
    css: '#fbbf24',
    pickupAmount: 24,
  },
  shells: {
    id: 'shells',
    name: 'Shotgun Shells',
    shortName: '12G',
    color: 0xf87171,
    css: '#f87171',
    pickupAmount: 10,
  },
  medium: {
    id: 'medium',
    name: 'Rifle Ammo',
    shortName: '5.56',
    color: 0x4ade80,
    css: '#4ade80',
    pickupAmount: 30,
  },
  heavy: {
    id: 'heavy',
    name: 'Sniper Ammo',
    shortName: '.308',
    color: 0xc084fc,
    css: '#c084fc',
    pickupAmount: 8,
  },
};

/**
 * Canonical per-weapon muzzle flash profiles for all 5 supported weapons.
 * All flashes use a bright white/yellow central core with warm orange flame edges.
 */
export const MUZZLE_FLASH_PROFILES = {
  pistol: {
    duration: 0.048,
    length: 0.28,
    width: 0.16,
    starSize: 0.21,
    sideScale: 0,
    coreTint: 0xfff8dc,
    edgeTint: 0xffb347,
    lightIntensity: 1.0,
    lightDistance: 5.5,
  },
  smg: {
    duration: 0.04,
    length: 0.3,
    width: 0.14,
    starSize: 0.18,
    sideScale: 0,
    coreTint: 0xfffbeb,
    edgeTint: 0xffa73b,
    lightIntensity: 0.85,
    lightDistance: 5.0,
  },
  shotgun: {
    duration: 0.088,
    length: 0.48,
    width: 0.35,
    starSize: 0.44,
    sideScale: 0.14,
    coreTint: 0xfff4cc,
    edgeTint: 0xff7b24,
    lightIntensity: 2.1,
    lightDistance: 7.5,
  },
  rifle: {
    duration: 0.056,
    length: 0.44,
    width: 0.21,
    starSize: 0.29,
    sideScale: 0.22,
    coreTint: 0xfff8db,
    edgeTint: 0xff922b,
    lightIntensity: 1.45,
    lightDistance: 6.5,
  },
  sniper: {
    duration: 0.092,
    length: 0.64,
    width: 0.22,
    starSize: 0.34,
    sideScale: 0.42,
    coreTint: 0xffffff,
    edgeTint: 0xff8c24,
    lightIntensity: 2.3,
    lightDistance: 8.5,
  },
};

export function getMuzzleFlashProfile(weaponId) {
  return MUZZLE_FLASH_PROFILES[weaponId] || MUZZLE_FLASH_PROFILES.pistol;
}

/**
 * 5 Core Weapons:
 * - Pistol (Common / White)
 * - Shotgun (Rare / Blue)
 * - Assault Rifle (Rare / Blue)
 * - SMG (Uncommon / Green)
 * - Sniper (Epic / Purple)
 */
export const WEAPONS = {
  pistol: {
    id: 'pistol',
    name: 'Pistol',
    shortName: 'Pistol',
    rarity: 'common',
    rarityColor: RARITY_COLORS.common.hex,
    rarityCss: RARITY_COLORS.common.css,
    ammoType: 'light',
    damage: 22,
    fireRate: 4.5, // shots per second
    magSize: 12,
    reloadTime: 1.25,
    range: 24,
    spread: 0.035, // radians
    bulletSpeed: 48,
    pellets: 1,
    auto: true,
    recoil: 0.9,
    muzzleFlash: MUZZLE_FLASH_PROFILES.pistol,
    tracer: false,
    supportedScopes: [],
  },
  smg: {
    id: 'smg',
    name: 'SMG',
    shortName: 'SMG',
    rarity: 'uncommon',
    rarityColor: RARITY_COLORS.uncommon.hex,
    rarityCss: RARITY_COLORS.uncommon.css,
    ammoType: 'light',
    damage: 13,
    fireRate: 13.5, // very fast fire rate
    magSize: 30,
    reloadTime: 1.5,
    range: 22,
    spread: 0.085,
    bulletSpeed: 52,
    pellets: 1,
    auto: true,
    recoil: 0.55,
    muzzleFlash: MUZZLE_FLASH_PROFILES.smg,
    tracer: false,
    supportedScopes: ['2x'],
  },
  shotgun: {
    id: 'shotgun',
    name: 'Shotgun',
    shortName: 'Shotgun',
    rarity: 'rare',
    rarityColor: RARITY_COLORS.rare.hex,
    rarityCss: RARITY_COLORS.rare.css,
    ammoType: 'shells',
    damage: 14, // x6 pellets = 84 max point-blank
    fireRate: 1.25,
    magSize: 6,
    reloadTime: 1.85,
    range: 14,
    spread: 0.24, // wide pellet cone
    bulletSpeed: 44,
    pellets: 6,
    auto: true,
    recoil: 1.45,
    muzzleFlash: MUZZLE_FLASH_PROFILES.shotgun,
    tracer: false,
    supportedScopes: [],
  },
  rifle: {
    id: 'rifle',
    name: 'Assault Rifle',
    shortName: 'AR',
    rarity: 'rare',
    rarityColor: RARITY_COLORS.rare.hex,
    rarityCss: RARITY_COLORS.rare.css,
    ammoType: 'medium',
    damage: 24,
    fireRate: 7.8,
    magSize: 28,
    reloadTime: 1.75,
    range: 30,
    spread: 0.045,
    bulletSpeed: 58,
    // Scoped long-range profile (player only): damage fades from `range` to `scopedRange`
    scopedRange: 120,
    scopedBulletSpeed: 135,
    scopedMinDamageMult: 0.7,
    scopedSpreadMult: 0.45,
    pellets: 1,
    auto: true,
    recoil: 0.8,
    muzzleFlash: MUZZLE_FLASH_PROFILES.rifle,
    tracer: false,
    supportedScopes: ['2x', '4x'],
  },
  sniper: {
    id: 'sniper',
    name: 'Sniper',
    shortName: 'Sniper',
    rarity: 'epic',
    rarityColor: RARITY_COLORS.epic.hex,
    rarityCss: RARITY_COLORS.epic.css,
    ammoType: 'heavy',
    damage: 88,
    fireRate: 0.85,
    magSize: 5,
    reloadTime: 2.2,
    range: 48,
    spread: 0.008,
    bulletSpeed: 92,
    scopedRange: 190,
    scopedBulletSpeed: 200,
    scopedMinDamageMult: 1.0,
    scopedSpreadMult: 0.25,
    pellets: 1,
    auto: false,
    recoil: 1.65,
    muzzleFlash: MUZZLE_FLASH_PROFILES.sniper,
    tracer: true,
    supportedScopes: ['2x', '4x'],
  },
};

export const WEAPON_IDS = Object.keys(WEAPONS);
