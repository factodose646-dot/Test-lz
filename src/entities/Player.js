import * as THREE from 'three';
import { getGraphicsConfig } from '../data/graphicsConfig.js';
import { DEFAULT_MAP_ID, getMapById } from '../data/maps.js';
import { AMMO_TYPES, ARMOR_CONFIG, AUTO_AIM_RANGE, SCOPES, SCOPE_IDS, WEAPONS } from '../data/weapons.js';
import { gameEvents, GAME_EVENTS } from '../core/EventBus.js';
import { clamp, damp, dampAngle } from '../utils/math.js';
import { createToonMaterial, disposeToonMaterial } from '../utils/TextureFactory.js';
import { createMuzzleFlashSystem, createTracerBoltGeometry } from '../systems/MuzzleFlashSystem.js';
import { findNearestBeach, getTerrainHeight, isWalkablePoint } from '../world/terrain.js';
import { createCharacterModel } from './CharacterModel.js';
import { createParachuteRig } from './Parachute.js';
import { buildLootPropGeometries } from './WeaponModels.js';

const GRAVITY = 22.0;
const GRENADE_BLAST_RADIUS = 7.5;
const GRENADE_MAX_DAMAGE = 85;
const GRENADE_FUSE_TIME = 1.85;
const MEDKIT_CHANNEL_TIME = 3.0;
const MEDKIT_HEAL_AMOUNT = 50;
const FLASH_SPEED_DURATION = 5.0;
const FLASH_SPEED_COOLDOWN = 30.0;
const FLASH_SPEED_MULTIPLIER = 1.4;
const SPRINT_SPEED_MULTIPLIER = 1.3;

/**
 * Phase 4 Player Controller:
 * - 1.3x scaled stylized character with matching collision radius (0.68)
 * - 2 weapon slots + ammo reserve per bullet type + reload from reserve
 * - All 5 weapon behaviors (pistol, shotgun pellets, rifle auto, SMG rapid fire, sniper tracer)
 * - Pooled bullets (48), tracers (4), grenades (4), shockwaves (4) — zero per-frame allocations
 * - 3-second interruptible medkit channel (+50 HP)
 * - Hold-to-aim parabolic grenade throw with building-blocked partial blast damage + camera shake
 */
export class Player {
  /**
   * @param {object} options
   * @param {THREE.Scene} options.scene
   * @param {import('../world/collision.js').CollisionSystem} options.collision
   * @param {THREE.Camera} options.camera
   * @param {ReturnType<import('./Parachute.js').createSharedParachuteAssets>} options.parachuteAssets
   * @param {(px: number, pz: number, range: number) => object | null} [options.findNearestTarget]
   * @param {(rayOrigin: THREE.Vector3, rayDir: THREE.Vector3, minDist: number, maxRange: number, outPoint: THREE.Vector3) => boolean} [options.findCrosshairTarget]
   * @param {(bx: number, bz: number, damage: number, weaponName: string) => boolean} [options.onBulletActorHit]
   * @param {(gx: number, gz: number, radius: number, maxDamage: number) => void} [options.onGrenadeExplodeActors]
   * @param {(victim: any, attacker: any, weaponName: string) => void} [options.onActorDeath]
   * @param {(trauma: number) => void} [options.onExplosion]
   * @param {ReturnType<import('../systems/ParticleSystem.js').createParticleSystem> | null} [options.particles]
   * @param {(amount: number, isZoneDamage: boolean, sourceX?: number | null, sourceZ?: number | null) => void} [options.onDamageTaken]
   * @param {string} [options.playerName='Player']
   * @param {{ teamColor: number, accentColor: number, css: string }} [options.teamPalette]
   */
  constructor({
    scene,
    collision,
    camera,
    parachuteAssets,
    findNearestTarget = null,
    findCrosshairTarget = null,
    onBulletActorHit = null,
    onGrenadeExplodeActors = null,
    onActorDeath = null,
    onExplosion = null,
    particles = null,
    muzzleFlashes = null,
    onDamageTaken = null,
    playerName = 'Player',
    teamPalette = { teamColor: 0x2563eb, accentColor: 0x38bdf8, css: '#38bdf8' },
    mapConfig = null,
  }) {
    this.mapConfig = mapConfig || getMapById(DEFAULT_MAP_ID);
    this.scene = scene;
    this.collision = collision;
    this.camera = camera;
    this.findNearestTarget = findNearestTarget;
    this.findCrosshairTarget = findCrosshairTarget;
    this.onBulletActorHit = onBulletActorHit;
    this.onGrenadeExplodeActors = onGrenadeExplodeActors;
    this.onActorDeath = onActorDeath;
    this.onExplosion = onExplosion;
    this.particles = particles;
    this._ownsMuzzleFlashes = !muzzleFlashes;
    this.muzzleFlashes = muzzleFlashes || createMuzzleFlashSystem(scene, { botPoolSize: 0 });
    this.onDamageTaken = onDamageTaken;

    this.isPlayer = true;
    this.name = playerName || 'Player';
    this.colorCss = teamPalette.css || '#38bdf8';
    this.kills = 0;
    this.killedBy = '';
    this.killedWith = '';
    this._isFirstPersonView = false;

    // 1. Character model (lightweight Military Male GLB, same as bots, with procedural fallback, scaled 1.25x)
    this.model = createCharacterModel({
      teamColor: teamPalette.teamColor,
      accentColor: teamPalette.accentColor,
      shareMaterials: false,
      useBotGlb: true,
    });
    this.model.setShadowCasting(false);
    this.mesh = this.model.root;
    this.mesh.scale.setScalar(1.25);
    this.mesh.visible = false; // Starts inside cargo plane

    // Attached striped parachute rig (visible only during parachute descent)
    this.parachute = createParachuteRig(parachuteAssets, teamPalette.teamColor);
    this.mesh.add(this.parachute.group);

    const spawnX = this.mapConfig.playerSpawn.x;
    const spawnZ = this.mapConfig.playerSpawn.z;
    this.mesh.position.set(spawnX, this.mapConfig.plane.altitude, spawnZ);
    scene.add(this.mesh);

    // Phase 5A Drop state ('in_plane' | 'freefall' | 'parachute' | 'grounded')
    this.dropState = 'in_plane';
    this.vy = 0;
    this.altitude = this.mapConfig.plane.altitude;
    this.airSpeed = this.mapConfig.plane.speed;
    this.airTime = 0;
    this.landingTimer = 0;
    this.landingPoiName = this.mapConfig.name;
    this.landingPoiColor = '#94a3b8';

    // Phase 5B Target Highlight (optional) + Manual Crosshair Aiming
    this.autoAimEnabled = false;
    this.lockedTarget = null;
    this.aimSearchTimer = 0;

    // 2. Movement & scaled collision tuning
    this.maxSpeed = 10.2;
    this.accel = 16.0;
    this.decel = 20.0;
    this.turnSpeed = 14.0;
    this.colRadius = 0.68; // Scaled 1.3x to match larger character silhouette

    // Flash Speed ability state (5s boost +40%, 30s cooldown)
    this.sprintActive = false;
    this.fpCam = false;
    this.crosshairKick = 0;
    this.crosshairSpread = 0;
    this.crosshairOnEnemy = false;
    this._xhEnemyTimer = 0;
    this.flashSpeedActive = false;
    this.flashSpeedTimer = 0;
    this.flashSpeedCooldown = 0;
    this.flashSpeedDuration = FLASH_SPEED_DURATION;
    this.flashSpeedCooldownDuration = FLASH_SPEED_COOLDOWN;

    this.velX = 0;
    this.velZ = 0;
    this.aimYaw = 0;
    this.cameraAimActive = false;
    this.cameraAimYaw = Math.PI;
    this.hasAimRay = false;
    this.aimRayOrigin = new THREE.Vector3();
    this.aimRayDir = new THREE.Vector3(0, 0, -1);
    this._aimTargetOut = new THREE.Vector3();
    this._aimBotHitOut = new THREE.Vector3();
    this.isFiring = false;
    this.mesh.rotation.order = 'YXZ';

    // 3. Health, Armor & Medkit channeling state
    this.maxHealth = 100;
    this.health = 100;
    this.maxArmor = ARMOR_CONFIG.maxArmor;
    this.armor = 0;
    this.isDead = false;
    this.respawnTimer = 0;

    // Scope inventory & ADS state ('2x' / '4x')
    this.ownedScopes = { '2x': false, '4x': false };
    /** @type {'2x' | '4x' | null} */
    this.equippedScope = null;
    this.isScoped = false;

    this.medkitCount = 1;
    this.isChannelingMedkit = false;
    this.medkitTimer = 0;
    this.medkitDuration = MEDKIT_CHANNEL_TIME;

    // 4. 2-Slot Weapon Inventory + Ammo Reserve + Grenades
    /** @type {Array<{ id: string, ammo: number } | null>} */
    this.weaponSlots = [{ id: 'pistol', ammo: WEAPONS.pistol.magSize }, null];
    this.activeSlot = 0;
    this.ammoReserve = {
      light: 36,
      shells: 12,
      medium: 45,
      heavy: 6,
    };
    this.grenadeCount = 2;

    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.reloadDuration = 1.5;
    this._reloadStage = 0;
    this.isReloading = false;
    this._syncModelWeapons();

    // Reusable zero-GC SFX payloads
    this._sfxPos = { x: 0, y: 0, z: 0, isPlayer: true, surface: 'dirt' };
    this._sfxFire = { weaponId: 'pistol', x: 0, y: 0, z: 0, isPlayer: true };
    this._sfxPickup = { kind: 'weapon', rarityId: 'common' };

    // 5. Ground aim line + reticle arc (visible while holding fire)
    this.aimLineSegments = 16;
    const aimPositions = new Float32Array((this.aimLineSegments + 1) * 3);
    this.aimLineGeo = new THREE.BufferGeometry();
    this.aimLineGeo.setAttribute('position', new THREE.BufferAttribute(aimPositions, 3));
    const aimLineMat = new THREE.LineBasicMaterial({
      color: 0xf87171,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.aimLine = new THREE.Line(this.aimLineGeo, aimLineMat);
    this.aimLine.frustumCulled = false;
    this.aimLine.visible = false;
    scene.add(this.aimLine);

    const arcGeo = new THREE.RingGeometry(0.45, 0.62, 20, 1, -Math.PI * 0.35, Math.PI * 0.7);
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0xf87171,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.aimArc = new THREE.Mesh(arcGeo, arcMat);
    this.aimArc.rotation.order = 'YXZ';
    this.aimArc.visible = false;
    scene.add(this.aimArc);

    // 7. Grenade throw arc & landing blast-radius preview ring
    this.isAimingGrenade = false;
    this.grenadeAimYaw = 0;
    this.grenadeThrowDist = 11.5;
    this.grenadeDragActive = false;

    this.throwArcSegments = 18;
    const throwPositions = new Float32Array((this.throwArcSegments + 1) * 3);
    this.throwArcGeo = new THREE.BufferGeometry();
    this.throwArcGeo.setAttribute('position', new THREE.BufferAttribute(throwPositions, 3));
    const throwArcMat = new THREE.LineBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.throwArcLine = new THREE.Line(this.throwArcGeo, throwArcMat);
    this.throwArcLine.frustumCulled = false;
    this.throwArcLine.visible = false;
    scene.add(this.throwArcLine);

    const blastPreviewGeo = new THREE.RingGeometry(GRENADE_BLAST_RADIUS - 0.32, GRENADE_BLAST_RADIUS, 32);
    blastPreviewGeo.rotateX(-Math.PI / 2);
    const blastPreviewMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.blastPreviewRing = new THREE.Mesh(blastPreviewGeo, blastPreviewMat);
    this.blastPreviewRing.visible = false;
    scene.add(this.blastPreviewRing);

    // 8. Weapon-specific barrel-locked muzzle flash (managed via shared pooled MuzzleFlashSystem)
    this._muzzleFwd = new THREE.Vector3(0, 0, 1);

    // 9. Pre-allocated Bullet Pool (single InstancedMesh with tapered tracer bolts)
    this.poolSize = 48;
    this.bulletGeo = createTracerBoltGeometry({
      noseHex: 0xffffff,
      midHex: 0xfef08a,
      tailHex: 0xf97316,
    });
    this.bulletMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      toneMapped: false,
    });
    this.bulletInstMesh = new THREE.InstancedMesh(this.bulletGeo, this.bulletMat, this.poolSize);
    this.bulletInstMesh.frustumCulled = false;
    this.bulletInstMesh.count = 0;
    this.bulletInstMesh.visible = false;
    this.bulletInstMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.bulletInstMesh);

    // Cached aim indicator inputs (rebuilt only when player position/aim changes meaningfully)
    this._aimIndLineX = NaN;
    this._aimIndLineZ = NaN;
    this._aimIndLineYaw = NaN;
    this._aimIndLineLen = NaN;
    this._aimIndVisible = false;
    this._throwArcX = NaN;
    this._throwArcY = NaN;
    this._throwArcZ = NaN;
    this._throwArcYaw = NaN;
    this._throwArcDist = NaN;
    this._throwArcVisible = false;

    this._bulletUpAxis = new THREE.Vector3(0, 1, 0);
    this._bulletUnitScale = new THREE.Vector3(1, 1, 1);
    this._bulletPos = new THREE.Vector3();
    this._bulletQuat = new THREE.Quaternion();
    this._bulletMat4 = new THREE.Matrix4();

    this.bullets = [];
    for (let i = 0; i < this.poolSize; i += 1) {
      this.bullets.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        vx: 0,
        vz: 0,
        life: 0,
        damage: 22,
        weaponName: 'Pistol',
        startX: 0,
        startZ: 0,
        falloffStart: 0,
        falloffEnd: 1,
        minDmgMult: 1,
        speed: 0,
      });
    }

    // 10. Pre-allocated Sniper Tracer Pool (4 crisp glowing streaks)
    this.tracers = [];
    for (let i = 0; i < 4; i += 1) {
      const tGeo = new THREE.BufferGeometry();
      tGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const tMat = new THREE.LineBasicMaterial({
        color: 0xfef3c7,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const tLine = new THREE.Line(tGeo, tMat);
      tLine.frustumCulled = false;
      tLine.visible = false;
      scene.add(tLine);
      this.tracers.push({ line: tLine, geo: tGeo, mat: tMat, timer: 0 });
    }

    // 11. Pre-allocated Thrown Grenade Pool (4) + Shockwave Pool (4)
    const propGeos = buildLootPropGeometries();
    this._thrownGrenadeMat = createToonMaterial({
      color: 0xffffff,
      vertexColors: true,
    });
    this.thrownGrenades = [];
    for (let i = 0; i < 4; i += 1) {
      const gMesh = new THREE.Mesh(propGeos.grenadeGeo, this._thrownGrenadeMat);
      gMesh.scale.setScalar(1.35);
      gMesh.visible = false;
      scene.add(gMesh);
      this.thrownGrenades.push({
        mesh: gMesh,
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        fuse: 0,
      });
    }

    const shockRingGeo = new THREE.RingGeometry(0.65, 1.0, 28);
    shockRingGeo.rotateX(-Math.PI / 2);
    const shockFireGeo = new THREE.SphereGeometry(1, 14, 10);
    this.shockwaves = [];
    for (let i = 0; i < 4; i += 1) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(shockRingGeo, rMat);
      const fire = new THREE.Mesh(shockFireGeo, fMat);
      ring.visible = false;
      fire.visible = false;
      scene.add(ring, fire);
      this.shockwaves.push({
        ring,
        fire,
        rMat,
        fMat,
        active: false,
        timer: 0,
        duration: 0.48,
      });
    }

    // 12. Phase 5A Freefall wind streak lines (pre-allocated LineSegments, zero GC)
    const streakCount = 26;
    const windPositions = new Float32Array(streakCount * 2 * 3);
    this.windStreaksData = [];
    for (let i = 0; i < streakCount; i += 1) {
      const ang = (i / streakCount) * Math.PI * 2 + (i % 3) * 0.41;
      const rad = 1.6 + ((i * 37) % 10) * 0.34;
      this.windStreaksData.push({
        rx: Math.cos(ang) * rad,
        rz: Math.sin(ang) * rad,
        yOffset: ((i * 19) % 14) - 6,
        speed: 24 + (i % 5) * 4.5,
        length: 2.2 + (i % 4) * 0.65,
      });
    }
    this.windGeo = new THREE.BufferGeometry();
    this.windGeo.setAttribute('position', new THREE.BufferAttribute(windPositions, 3));
    const windMat = new THREE.LineBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    this.windStreaks = new THREE.LineSegments(this.windGeo, windMat);
    this.windStreaks.frustumCulled = false;
    this.windStreaks.visible = false;
    scene.add(this.windStreaks);

    // 13. Phase 5A Landing target ground marker (visible while descending)
    const markerOuterGeo = new THREE.RingGeometry(1.55, 1.95, 28);
    markerOuterGeo.rotateX(-Math.PI / 2);
    const markerInnerGeo = new THREE.RingGeometry(0.45, 0.72, 20);
    markerInnerGeo.rotateX(-Math.PI / 2);

    this.markerOuterMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.markerInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.markerOuterRing = new THREE.Mesh(markerOuterGeo, this.markerOuterMat);
    this.markerInnerRing = new THREE.Mesh(markerInnerGeo, this.markerInnerMat);
    this.landingMarker = new THREE.Group();
    this.landingMarker.add(this.markerOuterRing, this.markerInnerRing);
    this.landingMarker.visible = false;
    scene.add(this.landingMarker);

    // 14. Phase 5B Red Auto-Aim target lock ring
    const targetRingGeo = new THREE.RingGeometry(0.72, 0.96, 24);
    targetRingGeo.rotateX(-Math.PI / 2);
    const targetRingMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.targetLockRing = new THREE.Mesh(targetRingGeo, targetRingMat);
    this.targetLockRing.renderOrder = 4;
    this.targetLockRing.visible = false;
    scene.add(this.targetLockRing);

    // 15. Lightweight Flash Speed ground indicator ring (shown only during 5s boost)
    const flashRingGeo = new THREE.RingGeometry(0.46, 0.66, 24);
    flashRingGeo.rotateX(-Math.PI / 2);
    this.flashBoostRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.flashBoostRing = new THREE.Mesh(flashRingGeo, this.flashBoostRingMat);
    this.flashBoostRing.position.set(0, 0.08, 0);
    this.flashBoostRing.renderOrder = 3;
    this.flashBoostRing.visible = false;
    this.mesh.add(this.flashBoostRing);

    // Pre-allocated scratch objects
    this._resolvedPos = { x: spawnX, z: spawnZ };
    this._beachPos = { x: spawnX, z: spawnZ };
    this._muzzlePos = new THREE.Vector3();

    this._disposables = [
      this.aimLineGeo,
      aimLineMat,
      arcGeo,
      arcMat,
      this.throwArcGeo,
      throwArcMat,
      blastPreviewGeo,
      blastPreviewMat,
      this.bulletGeo,
      this.bulletMat,
      propGeos.ammoGeo,
      propGeos.medkitGeo,
      propGeos.grenadeGeo,
      shockRingGeo,
      shockFireGeo,
      this.windGeo,
      windMat,
      markerOuterGeo,
      markerInnerGeo,
      this.markerOuterMat,
      this.markerInnerMat,
      targetRingGeo,
      targetRingMat,
      flashRingGeo,
      this.flashBoostRingMat,
    ];
    for (const t of this.tracers) {
      this._disposables.push(t.geo, t.mat);
    }
    for (const s of this.shockwaves) {
      this._disposables.push(s.rMat, s.fMat);
    }
  }

  get position() {
    return this.mesh.position;
  }

  getActiveSlot() {
    return this.weaponSlots[this.activeSlot];
  }

  getActiveWeaponDef() {
    const slot = this.weaponSlots[this.activeSlot];
    return slot ? WEAPONS[slot.id] : WEAPONS.pistol;
  }

  /** Returns finite character facing yaw in radians. */
  get yaw() {
    return Number.isFinite(this.mesh.rotation.y) ? this.mesh.rotation.y : 0;
  }

  /** Returns normalized medkit channel progress (0..1), or 0 if inactive. */
  getMedkitProgress() {
    if (!this.isChannelingMedkit) return 0;
    return clamp(1 - this.medkitTimer / this.medkitDuration, 0, 1);
  }

  setGraphicsPreset(presetId) {
    const cfg = getGraphicsConfig(presetId);
    this.model.setQualityTier(cfg.modelDetail);
    this.model.setOutlineVisible(cfg.characterOutlines, cfg.propOutlines);
    if (this._ownsMuzzleFlashes) {
      this.muzzleFlashes.setGraphicsPreset(cfg.id);
    }
  }

  /**
   * Synchronizes first-person weapon viewmodel and third-person player visibility with the camera.
   * @param {THREE.Camera | null | undefined} camera
   * @param {boolean} hideBody
   * @param {boolean} [syncTransform=true]
   */
  syncFirstPersonView(camera, hideBody, syncTransform = true) {
    const shouldBeFp = this.dropState === 'grounded' && !this.isDead && Boolean(hideBody);
    this._isFirstPersonView = shouldBeFp;
    this.model.setFirstPersonMode?.(shouldBeFp);
    if (shouldBeFp && camera && syncTransform) {
      this.model.syncFirstPersonView?.(camera);
    }
    if (syncTransform) {
      this.muzzleFlashes?.syncSource(this, shouldBeFp);
    }
  }

  /**
   * Syncs player state while aboard the cargo plane.
   * @param {ReturnType<import('./Plane.js').createCargoPlane>} plane
   */
  syncToPlane(plane) {
    if (this.dropState !== 'in_plane') return;
    const px = plane.position.x;
    const pz = plane.position.z;
    this.mesh.position.set(px, plane.position.y, pz);
    this.mesh.rotation.y = plane.heading;
    this.aimYaw = plane.heading;
    const groundH = Math.max(this.mapConfig.waterLevel, getTerrainHeight(px, pz));
    this.altitude = Math.max(0, plane.position.y - groundH);
    this.airSpeed = this.mapConfig.plane.speed;
    this._updatePoiUnderfoot(px, pz);
  }

  /**
   * Ejects the player from the cargo plane into freefall skydiving.
   * @param {ReturnType<import('./Plane.js').createCargoPlane>} plane
   */
  jumpFromPlane(plane) {
    if (this.dropState !== 'in_plane') return false;
    this.dropState = 'freefall';
    this.isScoped = false;
    this._isFirstPersonView = false;
    this.muzzleFlashes?.hideForSource(this);
    this.model.setFirstPersonMode?.(false);
    this.mesh.visible = true;
    this.parachute.setVisible(false);
    this.windStreaks.visible = true;
    this.landingMarker.visible = true;

    const px = plane.position.x;
    const py = plane.position.y - 2.4;
    const pz = plane.position.z;
    this.mesh.position.set(px, py, pz);
    this.mesh.rotation.y = plane.heading;
    this.aimYaw = plane.heading;
    this.velX = Math.sin(plane.heading) * 6.5;
    this.velZ = Math.cos(plane.heading) * 6.5;
    this.vy = -24;
    this.airTime = 0;

    this._updatePoiUnderfoot(px, pz);
    this._updateLandingMarker(px, pz);
    this._updateWindStreaks(0.016);
    gameEvents.emit(GAME_EVENTS.DROP_JUMP);
    return true;
  }

  /**
   * Manually deploys the parachute earlier than the 30-unit auto-deploy height.
   */
  deployParachute() {
    if (this.dropState !== 'freefall') return false;
    this.dropState = 'parachute';
    this.parachute.setVisible(true);
    this.windStreaks.visible = false;
    if (this.vy < -10) {
      this.vy = -10;
    }
    this._sfxPos.x = this.mesh.position.x;
    this._sfxPos.y = this.mesh.position.y;
    this._sfxPos.z = this.mesh.position.z;
    this._sfxPos.isPlayer = true;
    gameEvents.emit(GAME_EVENTS.DROP_PARACHUTE_OPEN, this._sfxPos);
    return true;
  }

  _updatePoiUnderfoot(x, z) {
    const terrainH = getTerrainHeight(x, z);
    if (this.mapConfig.hasWater && terrainH < this.mapConfig.minWalkableHeight) {
      this.landingPoiName = 'Ocean Water';
      this.landingPoiColor = '#38bdf8';
      return false;
    }

    const pois = this.mapConfig.pois || [];
    let bestPoi = null;
    let bestScore = Infinity;
    for (let i = 0; i < pois.length; i += 1) {
      const p = pois[i];
      const d = Math.hypot(x - p.x, z - p.z);
      if (d <= p.radius * 1.45 && d < bestScore) {
        bestScore = d;
        bestPoi = p;
      }
    }

    if (bestPoi) {
      this.landingPoiName = bestPoi.name;
      this.landingPoiColor = bestPoi.color;
    } else {
      this.landingPoiName = this.mapConfig.name;
      this.landingPoiColor = '#a3e635';
    }
    return this.mapConfig.hasWater ? true : isWalkablePoint(x, z);
  }

  _updateLandingMarker(x, z) {
    const overLand = this._updatePoiUnderfoot(x, z);
    const groundY = Math.max(this.mapConfig.waterLevel, getTerrainHeight(x, z));
    this.landingMarker.position.set(x, groundY + 0.16, z);
    const pulse = 1 + Math.sin(this.airTime * 5.5) * 0.12;
    this.markerOuterRing.scale.setScalar(pulse);
    this.markerOuterMat.color.set(overLand ? '#facc15' : '#38bdf8');
    this.markerOuterMat.opacity = overLand ? 0.85 : 0.68;
  }

  _updateWindStreaks(dt) {
    const px = this.mesh.position.x;
    const py = this.mesh.position.y;
    const pz = this.mesh.position.z;
    const posAttr = this.windGeo.attributes.position;

    for (let i = 0; i < this.windStreaksData.length; i += 1) {
      const s = this.windStreaksData[i];
      s.yOffset += s.speed * dt;
      if (s.yOffset > 8) {
        s.yOffset -= 14;
      }
      const x = px + s.rx;
      const y = py + s.yOffset;
      const z = pz + s.rz;
      posAttr.setXYZ(i * 2, x, y, z);
      posAttr.setXYZ(i * 2 + 1, x, y + s.length, z);
    }
    posAttr.needsUpdate = true;
  }

  _completeLanding() {
    let lx = this.mesh.position.x;
    let lz = this.mesh.position.z;
    if (!isWalkablePoint(lx, lz)) {
      findNearestBeach(lx, lz, this._beachPos);
      lx = this._beachPos.x;
      lz = this._beachPos.z;
    }

    this.collision.resolve(lx, lz, lx, lz, this.colRadius, this._resolvedPos);
    lx = this._resolvedPos.x;
    lz = this._resolvedPos.z;

    const groundY = getTerrainHeight(lx, lz);
    this.mesh.position.set(lx, groundY, lz);
    this.velX *= 0.25;
    this.velZ *= 0.25;
    this.vy = 0;
    this.altitude = 0;
    this.airSpeed = 0;
    this.dropState = 'grounded';
    this.aimYaw = this.mesh.rotation.y;
    this.landingTimer = 0.35;
    this.parachute.setVisible(false);
    this.windStreaks.visible = false;
    this.landingMarker.visible = false;
    this.model.setShadowCasting(true);
    this.particles?.emitLandingDust(lx, groundY, lz);
    this._sfxPos.x = lx;
    this._sfxPos.y = groundY;
    this._sfxPos.z = lz;
    this._sfxPos.isPlayer = true;
    gameEvents.emit(GAME_EVENTS.MOVE_LAND, this._sfxPos);
  }

  /**
   * Switches active weapon slot (0 or 1) when occupied.
   * @param {number} slotIndex
   */
  switchWeapon(slotIndex) {
    if (
      this.dropState !== 'grounded' ||
      this.isDead ||
      (slotIndex !== 0 && slotIndex !== 1)
    ) {
      return;
    }
    if (slotIndex === this.activeSlot || !this.weaponSlots[slotIndex]) return;

    const wasMedkit = this.isChannelingMedkit;
    this.activeSlot = slotIndex;
    this.isReloading = false;
    this.reloadTimer = 0;
    this._reloadStage = 0;
    this.isChannelingMedkit = false;
    if (wasMedkit) {
      gameEvents.emit(GAME_EVENTS.MEDKIT_STOP);
    }
    this.fireCooldown = Math.min(this.fireCooldown, 0.12);
    this.muzzleFlashes?.hideForSource(this);
    this._reconcileScopeWithActiveWeapon(true);
    this._syncModelWeapons();
    gameEvents.emit(GAME_EVENTS.WEAPON_SWITCH);
  }

  /**
   * Returns supported scope IDs for the given (or active) weapon ID.
   * @param {string | null} [weaponId=null]
   * @returns {string[]}
   */
  getWeaponSupportedScopes(weaponId = null) {
    const id = weaponId || this.getActiveSlot()?.id || null;
    const def = id ? WEAPONS[id] : null;
    return Array.isArray(def?.supportedScopes) ? def.supportedScopes : [];
  }

  /**
   * Returns owned scope IDs compatible with the active (or specified) weapon.
   * @param {string | null} [weaponId=null]
   * @returns {string[]}
   */
  getCompatibleOwnedScopes(weaponId = null) {
    const supported = this.getWeaponSupportedScopes(weaponId);
    const compat = [];
    for (let i = 0; i < SCOPE_IDS.length; i += 1) {
      const sId = SCOPE_IDS[i];
      if (this.ownedScopes[sId] && supported.includes(sId)) {
        compat.push(sId);
      }
    }
    return compat;
  }

  /**
   * Returns the equipped compatible scope ID for the active weapon, or null if none.
   * @returns {'2x' | '4x' | null}
   */
  getEffectiveEquippedScope() {
    const compat = this.getCompatibleOwnedScopes();
    if (compat.length === 0) return null;
    if (this.equippedScope && compat.includes(this.equippedScope)) {
      return this.equippedScope;
    }
    return /** @type {'2x' | '4x'} */ (compat[0]);
  }

  /**
   * Reconciles equippedScope & isScoped whenever active weapon changes.
   * @param {boolean} [closeOnSwitch=false]
   */
  _reconcileScopeWithActiveWeapon(closeOnSwitch = false) {
    const effective = this.getEffectiveEquippedScope();
    this.equippedScope = effective;
    if (closeOnSwitch || !effective) {
      this.isScoped = false;
    }
  }

  /**
   * Activates or deactivates magnified scope aiming view.
   * @param {boolean} active
   * @returns {boolean}
   */
  setScoped(active) {
    if (!active) {
      this.isScoped = false;
      return false;
    }
    if (
      this.dropState !== 'grounded' ||
      this.isDead ||
      this.isAimingGrenade ||
      this.isChannelingMedkit
    ) {
      this.isScoped = false;
      return false;
    }
    const effective = this.getEffectiveEquippedScope();
    if (!effective) {
      this.equippedScope = null;
      this.isScoped = false;
      return false;
    }
    this.equippedScope = effective;
    this.isScoped = true;
    return true;
  }

  /** Toggles scope aiming on/off if a compatible scope is owned for the active weapon. */
  toggleScope() {
    return this.setScoped(!this.isScoped);
  }

  /**
   * Cycles between owned scopes compatible with the active weapon (e.g., 2x <-> 4x).
   * @returns {'2x' | '4x' | null}
   */
  cycleScope() {
    if (this.dropState !== 'grounded' || this.isDead) return null;
    const compat = this.getCompatibleOwnedScopes();
    if (compat.length === 0) {
      this.equippedScope = null;
      this.isScoped = false;
      return null;
    }
    const currentIdx = this.equippedScope ? compat.indexOf(this.equippedScope) : -1;
    const nextScope = /** @type {'2x' | '4x'} */ (
      compat[(currentIdx + 1) % compat.length]
    );
    this.equippedScope = nextScope;
    return nextScope;
  }

  /** Returns active scope ID ('2x' | '4x') only while scoped in, else null. */
  getActiveScopeId() {
    if (!this.isScoped || this.dropState !== 'grounded' || this.isDead) {
      return null;
    }
    return this.getEffectiveEquippedScope();
  }

  /**
   * Sets Behind-camera forward aim reference and world-space center-crosshair ray.
   * @param {boolean} active
   * @param {number} [yaw]
   * @param {THREE.Vector3 | null} [rayOrigin=null]
   * @param {THREE.Vector3 | null} [rayDir=null]
   */
  setCameraAim(active, yaw, rayOrigin = null, rayDir = null) {
    this.cameraAimActive = Boolean(active);
    if (Number.isFinite(yaw)) {
      this.cameraAimYaw = yaw;
    }
    if (rayOrigin && rayDir) {
      this.aimRayOrigin.copy(rayOrigin);
      this.aimRayDir.copy(rayDir);
      if (this.aimRayDir.lengthSq() > 1e-6) {
        this.aimRayDir.normalize();
        this.hasAimRay = true;
      } else {
        this.hasAimRay = false;
      }
    }
  }

  /** Toggles run mode (only meaningful on the ground). */
  toggleSprint() {
    if (this.dropState !== 'grounded' || this.isDead) {
      this.sprintActive = false;
      return false;
    }
    this.sprintActive = !this.sprintActive;
    return this.sprintActive;
  }

  /** @param {boolean} firing */
  setFiring(firing) {
    if (this.dropState !== 'grounded') {
      this.isFiring = false;
      return;
    }
    if (firing && this.isDead) return;
    if (firing && this.isAimingGrenade) return;
    if (firing && this.isChannelingMedkit) {
      this.isChannelingMedkit = false;
      gameEvents.emit(GAME_EVENTS.MEDKIT_STOP);
    }
    this.isFiring = firing && !this.isDead;
  }

  startReload(preserveFlash = false) {
    if (this.dropState !== 'grounded' || this.isDead || this.isReloading) return;
    const slot = this.getActiveSlot();
    if (!slot) return;
    const def = WEAPONS[slot.id];
    const reserve = this.ammoReserve[def.ammoType] || 0;
    if (slot.ammo >= def.magSize || reserve <= 0) return;

    if (!preserveFlash) {
      this.muzzleFlashes?.hideForSource(this);
    }
    if (this.isChannelingMedkit) {
      this.isChannelingMedkit = false;
      gameEvents.emit(GAME_EVENTS.MEDKIT_STOP);
    }
    this.isReloading = true;
    this.reloadDuration = def.reloadTime;
    this.reloadTimer = def.reloadTime;
    this._reloadStage = 0;
    gameEvents.emit(GAME_EVENTS.WEAPON_RELOAD_STAGE, { stage: 'mag_out' });
  }

  startMedkit() {
    if (
      this.dropState !== 'grounded' ||
      this.isDead ||
      this.isChannelingMedkit ||
      this.isAimingGrenade ||
      this.medkitCount <= 0 ||
      this.health >= this.maxHealth
    ) {
      return;
    }
    this.isFiring = false;
    this.isScoped = false;
    this.isReloading = false;
    this._reloadStage = 0;
    this.muzzleFlashes?.hideForSource(this);
    this.isChannelingMedkit = true;
    this.medkitTimer = MEDKIT_CHANNEL_TIME;
    this.medkitDuration = MEDKIT_CHANNEL_TIME;
    gameEvents.emit(GAME_EVENTS.MEDKIT_START);
  }

  /**
   * Activates Flash Speed (+40% movement speed for 5s, followed by 30s cooldown).
   * Prevents repeated activation, airborne activation, or timer stacking.
   * @returns {boolean}
   */
  activateFlashSpeed() {
    if (
      this.dropState !== 'grounded' ||
      this.isDead ||
      this.flashSpeedActive ||
      this.flashSpeedTimer > 0 ||
      this.flashSpeedCooldown > 0
    ) {
      return false;
    }
    this.flashSpeedActive = true;
    this.flashSpeedTimer = FLASH_SPEED_DURATION;
    this.flashSpeedCooldown = 0;
    this.flashBoostRing.visible = true;
    this.flashBoostRing.scale.setScalar(1);
    return true;
  }

  _resetFlashSpeed() {
    this.flashSpeedActive = false;
    this.flashSpeedTimer = 0;
    this.flashSpeedCooldown = 0;
    this.flashBoostRing.visible = false;
  }

  /**
   * Starts or updates grenade throw aim.
   * Optional normalized drag (-1..1) controls throw yaw and distance on touch.
   * @param {boolean} active
   * @param {number} [dragX=0]
   * @param {number} [dragZ=0]
   */
  setGrenadeAim(active, dragX = 0, dragZ = 0) {
    if (!active || this.dropState !== 'grounded') {
      this.isAimingGrenade = false;
      this.grenadeDragActive = false;
      this.throwArcLine.visible = false;
      this.blastPreviewRing.visible = false;
      return;
    }

    if (this.isDead || this.grenadeCount <= 0) return;

    this.isFiring = false;
    this.isScoped = false;
    this.isReloading = false;
    this._reloadStage = 0;
    if (this.isChannelingMedkit) {
      this.isChannelingMedkit = false;
      gameEvents.emit(GAME_EVENTS.MEDKIT_STOP);
    }

    if (!this.isAimingGrenade) {
      this.isAimingGrenade = true;
      this.grenadeAimYaw = this.aimYaw;
      this.grenadeThrowDist = 11.5;
      this.grenadeDragActive = false;
      gameEvents.emit(GAME_EVENTS.GRENADE_PIN);
    }

    const dragMag = Math.hypot(dragX, dragZ);
    if (dragMag > 0.14) {
      this.grenadeDragActive = true;
      this.grenadeAimYaw = Math.atan2(dragX, dragZ);
      this.grenadeThrowDist = clamp(6.0 + dragMag * 12.0, 6.0, 17.5);
    }
  }

  /** Launches the aimed grenade if aiming & available. */
  releaseGrenade() {
    if (!this.isAimingGrenade) return;
    this.isAimingGrenade = false;
    this.grenadeDragActive = false;
    this.throwArcLine.visible = false;
    this.blastPreviewRing.visible = false;

    if (this.dropState !== 'grounded' || this.isDead || this.grenadeCount <= 0) return;

    let slot = null;
    for (let i = 0; i < this.thrownGrenades.length; i += 1) {
      if (!this.thrownGrenades[i].active) {
        slot = this.thrownGrenades[i];
        break;
      }
    }
    if (!slot) return;

    this.grenadeCount -= 1;

    const flightTime = 0.85;
    const startX = this.mesh.position.x + Math.sin(this.grenadeAimYaw) * 0.65;
    const startZ = this.mesh.position.z + Math.cos(this.grenadeAimYaw) * 0.65;
    const startY = this.mesh.position.y + 1.75;

    const landX = this.mesh.position.x + Math.sin(this.grenadeAimYaw) * this.grenadeThrowDist;
    const landZ = this.mesh.position.z + Math.cos(this.grenadeAimYaw) * this.grenadeThrowDist;
    const landY = getTerrainHeight(landX, landZ) + 0.16;

    slot.active = true;
    slot.x = startX;
    slot.y = startY;
    slot.z = startZ;
    slot.vx = (landX - startX) / flightTime;
    slot.vz = (landZ - startZ) / flightTime;
    slot.vy = (landY - startY + 0.5 * GRAVITY * flightTime * flightTime) / flightTime;
    slot.fuse = GRENADE_FUSE_TIME;
    slot.mesh.position.set(startX, startY, startZ);
    slot.mesh.visible = true;

    this._sfxPos.x = startX;
    this._sfxPos.y = startY;
    this._sfxPos.z = startZ;
    this._sfxPos.isPlayer = true;
    gameEvents.emit(GAME_EVENTS.GRENADE_THROW, this._sfxPos);
  }

  /**
   * Picks up the nearest ground loot item, swapping active weapon if both slots are full.
   * @param {object} item
   * @param {ReturnType<import('../world/Loot.js').createLootManager>} lootManager
   */
  pickupItem(item, lootManager) {
    if (this.dropState !== 'grounded' || !item || !item.active || this.isDead) return false;

    if (item.kind === 'weapon') {
      const emptyIdx = this.weaponSlots[0] === null ? 0 : this.weaponSlots[1] === null ? 1 : -1;
      if (emptyIdx !== -1) {
        this.weaponSlots[emptyIdx] = { id: item.subType, ammo: item.ammo };
        this.activeSlot = emptyIdx;
      } else {
        const old = this.weaponSlots[this.activeSlot];
        if (old) {
          lootManager.dropWeapon(this.mesh.position.x, this.mesh.position.z, old.id, old.ammo);
        }
        this.weaponSlots[this.activeSlot] = { id: item.subType, ammo: item.ammo };
      }
      this.isReloading = false;
      this.reloadTimer = 0;
      this._reconcileScopeWithActiveWeapon(true);
      this._syncModelWeapons();
    } else if (item.kind === 'ammo') {
      if (this.ammoReserve[item.subType] !== undefined) {
        this.ammoReserve[item.subType] += item.amount;
      }
    } else if (item.kind === 'medkit') {
      this.medkitCount += item.amount;
    } else if (item.kind === 'grenade') {
      this.grenadeCount += item.amount;
    } else if (item.kind === 'armor') {
      if (this.armor >= this.maxArmor) {
        return false;
      }
      const gain = Number.isFinite(item.amount) ? item.amount : ARMOR_CONFIG.vestAmount;
      this.armor = Math.min(this.maxArmor, this.armor + gain);
    } else if (item.kind === 'scope') {
      const scopeId = SCOPES[item.subType] ? item.subType : '2x';
      if (this.ownedScopes[scopeId]) {
        return false;
      }
      this.ownedScopes[scopeId] = true;
      const supported = this.getWeaponSupportedScopes();
      if (supported.includes(scopeId)) {
        if (!this.equippedScope || !supported.includes(this.equippedScope) || (!this.isScoped && scopeId === '4x')) {
          this.equippedScope = /** @type {'2x' | '4x'} */ (scopeId);
        }
      }
    }

    this.particles?.emitLootSparkle(
      item.x,
      item.y,
      item.z,
      item.rarityColor || item.rarityHex || 0x38bdf8
    );
    this._sfxPickup.kind = item.kind;
    this._sfxPickup.rarityId = item.rarityId || 'common';
    gameEvents.emit(GAME_EVENTS.LOOT_PICKUP, this._sfxPickup);
    lootManager.consumeItem(item);
    return true;
  }

  /**
   * Updates Aim Assist highlight setting. Auto-fire has been removed.
   * @param {{ autoAim: boolean }} settings
   */
  applyAimSettings(settings) {
    this.autoAimEnabled = Boolean(settings.autoAim);
    if (!this.autoAimEnabled) {
      this.lockedTarget = null;
      this.targetLockRing.visible = false;
    }
  }

  /**
   * Apply damage, interrupt medkit channel, trigger white hit flash, and handle death.
   * @param {number} amount
   * @param {object | null} [attacker]
   * @param {string} [weaponName]
   * @param {(victim: any, attacker: any, weaponName: string) => void} [onDeath]
   * @param {number | null} [sourceX]
   * @param {number | null} [sourceZ]
   */
  takeDamage(amount, attacker = null, weaponName = 'Hazard', onDeath = null, sourceX = null, sourceZ = null) {
    if (this.dropState !== 'grounded' || this.isDead || amount <= 0) return false;
    const isZoneDamage = weaponName === 'Zone';
    let srcX = Number.isFinite(sourceX) ? sourceX : null;
    let srcZ = Number.isFinite(sourceZ) ? sourceZ : null;
    if ((srcX === null || srcZ === null) && attacker && attacker !== this) {
      const ax = attacker.isPlayer ? attacker.position?.x : attacker.x;
      const az = attacker.isPlayer ? attacker.position?.z : attacker.z;
      if (Number.isFinite(ax) && Number.isFinite(az)) {
        srcX = ax;
        srcZ = az;
      }
    }
    if (!isZoneDamage) {
      if (this.isChannelingMedkit) {
        this.isChannelingMedkit = false;
        gameEvents.emit(GAME_EVENTS.MEDKIT_STOP);
      }
      this.model.triggerHitFlash();
      gameEvents.emit(GAME_EVENTS.COMBAT_HURT);
    }
    const prevArmor = this.armor;
    const armorAbsorbed = prevArmor > 0 ? Math.min(prevArmor, amount) : 0;
    if (armorAbsorbed > 0) {
      this.armor = Math.max(0, prevArmor - armorAbsorbed);
    }
    const healthDamage = Math.max(0, amount - armorAbsorbed);
    if (healthDamage > 0) {
      this.health = Math.max(0, this.health - healthDamage);
    }
    this.onDamageTaken?.(amount, isZoneDamage, srcX, srcZ, armorAbsorbed, healthDamage);

    if (this.health <= 0) {
      this.isDead = true;
      this.isFiring = false;
      this.isScoped = false;
      this.muzzleFlashes?.hideForSource(this);
      this.model.setFirstPersonMode?.(false);
      this.isReloading = false;
      this._reloadStage = 0;
      if (this.isChannelingMedkit) {
        this.isChannelingMedkit = false;
        gameEvents.emit(GAME_EVENTS.MEDKIT_STOP);
      }
      this.lockedTarget = null;
      this.targetLockRing.visible = false;
      this._resetFlashSpeed();
      this.setGrenadeAim(false);
      this.velX = 0;
      this.velZ = 0;
      this.aimLine.visible = false;
      this.aimArc.visible = false;
      this.killedBy = attacker ? attacker.name : isZoneDamage ? 'The Zone' : 'Hazard';
      this.killedWith = isZoneDamage ? '' : weaponName || '';
      this._sfxPos.x = this.mesh.position.x;
      this._sfxPos.y = this.mesh.position.y;
      this._sfxPos.z = this.mesh.position.z;
      this._sfxPos.isPlayer = true;
      gameEvents.emit(GAME_EVENTS.COMBAT_DEATH, this._sfxPos);
      const deathCb = onDeath || this.onActorDeath;
      deathCb?.(this, attacker, weaponName);
    }
    return true;
  }

  /** @param {number} amount */
  heal(amount) {
    if (this.isDead || amount <= 0) return;
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  respawn() {
    const spawnX = this.mapConfig.playerSpawn.x;
    const spawnZ = this.mapConfig.playerSpawn.z;
    this.health = this.maxHealth;
    this.armor = 0;
    this.ownedScopes['2x'] = false;
    this.ownedScopes['4x'] = false;
    this.equippedScope = null;
    this.isScoped = false;
    this.muzzleFlashes?.hideForSource(this);
    this.model.setFirstPersonMode?.(false);
    this.isDead = false;
    this.isFiring = false;
    this.isReloading = false;
    this.isChannelingMedkit = false;
    this._resetFlashSpeed();
    this.setGrenadeAim(false);

    this.weaponSlots[0] = { id: 'pistol', ammo: WEAPONS.pistol.magSize };
    this.weaponSlots[1] = null;
    this.activeSlot = 0;
    this.ammoReserve.light = 36;
    this.ammoReserve.shells = 12;
    this.ammoReserve.medium = 45;
    this.ammoReserve.heavy = 6;
    this.medkitCount = 1;
    this.grenadeCount = 2;
    this._syncModelWeapons();
    this.model.setWeaponVisible(true);

    this.fireCooldown = 0;
    this.velX = 0;
    this.velZ = 0;
    this.dropState = 'grounded';
    this.mesh.position.set(spawnX, getTerrainHeight(spawnX, spawnZ), spawnZ);
    this.mesh.rotation.set(0, 0, 0);
    this.model.setShadowCasting(true);
    this.model.reset();
  }

  _syncModelWeapons() {
    const activeSlot = this.weaponSlots[this.activeSlot];
    const otherSlot = this.weaponSlots[1 - this.activeSlot];
    this.model.setWeapon(activeSlot ? activeSlot.id : null);
    this.model.setSecondaryWeapon(otherSlot ? otherSlot.id : null);
  }

  _spawnSniperTracer(sx, sy, sz, yaw, maxRange) {
    let tracer = null;
    for (let i = 0; i < this.tracers.length; i += 1) {
      if (this.tracers[i].timer <= 0) {
        tracer = this.tracers[i];
        break;
      }
    }
    if (!tracer) tracer = this.tracers[0];

    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    let endX = sx + dirX * maxRange;
    let endZ = sz + dirZ * maxRange;
    let endY = sy;

    // Coarse-to-fine raymarch to stop tracer cleanly on buildings/rocks/trees/terrain
    const coarseSteps = 12;
    const stepLen = maxRange / coarseSteps;
    let prevDist = 0;
    let hitDist = -1;
    for (let s = 1; s <= coarseSteps; s += 1) {
      const dist = s * stepLen;
      const px = sx + dirX * dist;
      const pz = sz + dirZ * dist;
      if (this._checkBulletHit(px, sy, pz)) {
        hitDist = dist;
        break;
      }
      prevDist = dist;
    }

    if (hitDist > 0) {
      let lo = prevDist;
      let hi = hitDist;
      for (let r = 0; r < 4; r += 1) {
        const mid = (lo + hi) * 0.5;
        if (this._checkBulletHit(sx + dirX * mid, sy, sz + dirZ * mid)) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      endX = sx + dirX * hi;
      endZ = sz + dirZ * hi;
      endY = sy;
    }

    const pos = tracer.geo.attributes.position;
    pos.setXYZ(0, sx, sy, sz);
    pos.setXYZ(1, endX, endY, endZ);
    pos.needsUpdate = true;

    tracer.mat.opacity = 0.95;
    tracer.line.visible = true;
    tracer.timer = 0.2;
  }

  /**
   * Resolves the 3D world point currently under the center crosshair along camera ray,
   * strictly in front of the player so parallax never misses near or far targets.
   * @param {number} maxRange
   * @param {THREE.Vector3} outPoint
   * @returns {boolean}
   */
  _resolveCrosshairAimTarget(maxRange, outPoint) {
    if (!this.cameraAimActive || !this.hasAimRay) return false;

    const ox = this.aimRayOrigin.x;
    const oy = this.aimRayOrigin.y;
    const oz = this.aimRayOrigin.z;
    const dx = this.aimRayDir.x;
    const dy = this.aimRayDir.y;
    const dz = this.aimRayDir.z;

    const px = this.mesh.position.x;
    const py = this.mesh.position.y + 1.25;
    const pz = this.mesh.position.z;

    const tPlayer = (px - ox) * dx + (py - oy) * dy + (pz - oz) * dz;
    const tMin = Math.max(0.4, tPlayer + 0.6);
    const effRange = clamp(maxRange, 18, 190);
    let bestT = tMin + effRange;

    if (this.findCrosshairTarget) {
      if (this.findCrosshairTarget(this.aimRayOrigin, this.aimRayDir, tMin, bestT, this._aimBotHitOut)) {
        const tBot =
          (this._aimBotHitOut.x - ox) * dx +
          (this._aimBotHitOut.y - oy) * dy +
          (this._aimBotHitOut.z - oz) * dz;
        if (tBot >= tMin && tBot < bestT) {
          bestT = tBot;
        }
      }
    }

    if (this.collision) {
      const startX = ox + dx * tMin;
      const startZ = oz + dz * tMin;
      const endX = ox + dx * bestT;
      const endZ = oz + dz * bestT;
      const hitFrac = this.collision.getSegmentBuildingHitT(startX, startZ, endX, endZ, 0.14);
      if (hitFrac < 0.999) {
        bestT = tMin + (bestT - tMin) * hitFrac;
      }
    }

    if (dy < -0.01) {
      const coarse = 8;
      const span = bestT - tMin;
      let prevT = tMin;
      for (let i = 1; i <= coarse; i += 1) {
        const curT = tMin + (span * i) / coarse;
        const sx = ox + dx * curT;
        const sy = oy + dy * curT;
        const sz = oz + dz * curT;
        if (sy <= getTerrainHeight(sx, sz) + 0.15) {
          let lo = prevT;
          let hi = curT;
          for (let r = 0; r < 3; r += 1) {
            const mid = (lo + hi) * 0.5;
            if (oy + dy * mid <= getTerrainHeight(ox + dx * mid, oz + dz * mid) + 0.15) {
              hi = mid;
            } else {
              lo = mid;
            }
          }
          bestT = hi;
          break;
        }
        prevT = curT;
      }
    }

    outPoint.set(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT);
    return true;
  }

  _fireShot() {
    const slot = this.getActiveSlot();
    if (!slot) return;
    const def = WEAPONS[slot.id];

    if (slot.ammo <= 0) {
      const reserve = this.ammoReserve[def.ammoType] || 0;
      if (reserve > 0) {
        this.startReload();
      } else {
        this.fireCooldown = 0.28;
        gameEvents.emit(GAME_EVENTS.WEAPON_EMPTY);
      }
      return;
    }

    slot.ammo -= 1;
    this.fireCooldown = 1 / def.fireRate;
    this.model.triggerShootRecoil(def.recoil);
    const useFpSync = Boolean(this._isFirstPersonView && this.camera && this.model.syncFirstPersonView);
    if (useFpSync) {
      this.model.syncFirstPersonView(this.camera);
    }
    if (this.model.getMuzzleWorldTransform) {
      this.model.getMuzzleWorldTransform(this._muzzlePos, this._muzzleFwd, useFpSync);
    } else {
      this.model.getMuzzleWorldPosition(this._muzzlePos);
      this._muzzleFwd.set(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw));
    }

    const shotOriginX = this._muzzlePos.x;
    const shotOriginY = this._muzzlePos.y;
    const shotOriginZ = this._muzzlePos.z;

    // Scoped long-range profile (Assault / Sniper): farther, faster, tighter, with damage falloff
    const scopeId = this.getActiveScopeId();
    const useScopedProfile = Boolean(scopeId && def.scopedRange);
    const rangeMul = scopeId === '2x' ? 0.72 : 1;
    const shotRange = useScopedProfile ? Math.max(def.range, def.scopedRange * rangeMul) : def.range;
    const shotSpeed = useScopedProfile ? def.scopedBulletSpeed || def.bulletSpeed : def.bulletSpeed;
    const spreadMul = useScopedProfile ? def.scopedSpreadMult ?? 0.5 : 1;
    this.crosshairKick = Math.min(1, (this.crosshairKick || 0) + (useScopedProfile ? 0.15 : 0.3));

    let baseShotYaw = this.aimYaw;
    if (this._resolveCrosshairAimTarget(shotRange, this._aimTargetOut)) {
      const aimDx = this._aimTargetOut.x - shotOriginX;
      const aimDz = this._aimTargetOut.z - shotOriginZ;
      const camFwdX = Math.sin(this.cameraAimYaw);
      const camFwdZ = Math.cos(this.cameraAimYaw);
      if (aimDx * aimDx + aimDz * aimDz > 0.04 && aimDx * camFwdX + aimDz * camFwdZ > 0.1) {
        baseShotYaw = Math.atan2(aimDx, aimDz);
        this.aimYaw = baseShotYaw;
      }
    }

    this._sfxFire.weaponId = slot.id;
    this._sfxFire.x = shotOriginX;
    this._sfxFire.y = shotOriginY;
    this._sfxFire.z = shotOriginZ;
    this._sfxFire.isPlayer = true;
    gameEvents.emit(GAME_EVENTS.WEAPON_FIRE, this._sfxFire);

    const pellets = def.pellets || 1;
    for (let p = 0; p < pellets; p += 1) {
      let bullet = null;
      for (let i = 0; i < this.poolSize; i += 1) {
        if (!this.bullets[i].active) {
          bullet = this.bullets[i];
          break;
        }
      }
      if (!bullet) break;

      const spreadOffset = (Math.random() - 0.5) * def.spread * spreadMul;
      const shotYaw = baseShotYaw + spreadOffset;
      const dirX = Math.sin(shotYaw);
      const dirZ = Math.cos(shotYaw);

      bullet.active = true;
      bullet.x = shotOriginX;
      bullet.y = shotOriginY;
      bullet.z = shotOriginZ;
      bullet.yaw = shotYaw;
      bullet.vx = dirX * shotSpeed;
      bullet.vz = dirZ * shotSpeed;
      bullet.speed = shotSpeed;
      bullet.life = shotRange / shotSpeed;
      bullet.damage = def.damage;
      bullet.weaponName = def.name;
      bullet.startX = shotOriginX;
      bullet.startZ = shotOriginZ;
      bullet.falloffStart = def.range;
      bullet.falloffEnd = shotRange;
      bullet.minDmgMult = useScopedProfile ? def.scopedMinDamageMult ?? 1 : 1;

      if (def.tracer && p === 0) {
        this._spawnSniperTracer(
          shotOriginX,
          shotOriginY,
          shotOriginZ,
          shotYaw,
          shotRange
        );
      }
    }

    // Per-weapon barrel-locked 3D muzzle flash + warm muzzle sparks
    this.muzzleFlashes?.trigger(slot.id, this, {
      isPlayer: true,
      fallbackPos: this._muzzlePos,
      fallbackDir: this._muzzleFwd,
      yaw: baseShotYaw,
      preSynced: Boolean(this.model.getMuzzleWorldTransform),
    });

    this.particles?.emitMuzzleSparks(
      shotOriginX,
      shotOriginY,
      shotOriginZ,
      baseShotYaw,
      0xfdb84d
    );

    if (slot.ammo === 0 && (this.ammoReserve[def.ammoType] || 0) > 0) {
      this.startReload(true);
    }
  }

  /**
   * Checks whether point (x, y, z) hits a solid building, tree, rock, prop, or terrain.
   */
  _checkBulletHit(x, y, z) {
    if (y <= getTerrainHeight(x, z) + 0.08) {
      return true;
    }
    return this.collision.isPointBlocked(x, z, 0.12);
  }

  _explodeGrenade(gx, gy, gz) {
    // 1. Spawn pooled shockwave ring + flash
    for (let i = 0; i < this.shockwaves.length; i += 1) {
      const sw = this.shockwaves[i];
      if (!sw.active) {
        sw.active = true;
        sw.timer = sw.duration;
        sw.ring.position.set(gx, gy + 0.08, gz);
        sw.ring.scale.setScalar(0.5);
        sw.ring.visible = true;
        sw.fire.position.set(gx, gy + 0.6, gz);
        sw.fire.scale.setScalar(0.8);
        sw.fire.visible = true;
        break;
      }
    }

    this.particles?.emitExplosion(gx, gy, gz);
    this._sfxPos.x = gx;
    this._sfxPos.y = gy;
    this._sfxPos.z = gz;
    this._sfxPos.isPlayer = true;
    gameEvents.emit(GAME_EVENTS.GRENADE_EXPLODE, this._sfxPos);

    // 2. Camera shake scaled by proximity
    const px = this.mesh.position.x;
    const pz = this.mesh.position.z;
    const dist = Math.hypot(px - gx, pz - gz);
    const shakeFactor = clamp(1 - dist / 36, 0.25, 1);
    this.onExplosion?.(0.82 * shakeFactor);

    // 3. Area damage with partial building occlusion across all actors
    if (this.onGrenadeExplodeActors) {
      this.onGrenadeExplodeActors(gx, gz, GRENADE_BLAST_RADIUS, GRENADE_MAX_DAMAGE);
    } else if (!this.isDead && dist <= GRENADE_BLAST_RADIUS) {
      const falloff = clamp(1 - dist / (GRENADE_BLAST_RADIUS + 0.6), 0.12, 1);
      const blocked = this.collision.isBlockedByBuilding(gx, gz, px, pz);
      const dmg = GRENADE_MAX_DAMAGE * falloff * (blocked ? 0.28 : 1);
      this.takeDamage(Math.round(dmg), this, 'Frag Grenade', null, gx, gz);
    }
  }

  _updateProjectilesAndFx(dt) {
    // Bullets
    let activeBulletCount = 0;
    for (let i = 0; i < this.poolSize; i += 1) {
      const b = this.bullets[i];
      if (!b.active) continue;

      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        continue;
      }

      // Fast long-range bullets are swept in <=0.45m steps so they never tunnel through bots or trees
      const travel = (b.speed || 50) * dt;
      const subSteps = clamp(Math.ceil(travel / 0.45), 2, 12);
      const stepDt = dt / subSteps;
      let hit = false;
      let hitActor = false;
      for (let s = 0; s < subSteps; s += 1) {
        b.x += b.vx * stepDt;
        b.z += b.vz * stepDt;
        let dmg = b.damage;
        if (b.minDmgMult < 1) {
          const flown = Math.hypot(b.x - b.startX, b.z - b.startZ);
          if (flown > b.falloffStart) {
            const ft = clamp((flown - b.falloffStart) / Math.max(1, b.falloffEnd - b.falloffStart), 0, 1);
            dmg = b.damage * (1 - (1 - b.minDmgMult) * ft);
          }
        }
        if (this.onBulletActorHit && this.onBulletActorHit(b.x, b.z, dmg, b.weaponName)) {
          hit = true;
          hitActor = true;
          break;
        }
        if (this._checkBulletHit(b.x, b.y, b.z)) {
          hit = true;
          break;
        }
      }

      if (hit) {
        b.active = false;
        this.particles?.emitImpactSparks(
          b.x,
          b.y,
          b.z,
          hitActor,
          0xfde047
        );
        this._sfxPos.x = b.x;
        this._sfxPos.y = b.y;
        this._sfxPos.z = b.z;
        this._sfxPos.isPlayer = true;
        this._sfxPos.surface = hitActor
          ? 'body'
          : this.collision.getImpactSurface(b.x, b.z);
        gameEvents.emit(GAME_EVENTS.COMBAT_IMPACT, this._sfxPos);
      } else {
        this._bulletPos.set(b.x, b.y, b.z);
        this._bulletQuat.setFromAxisAngle(this._bulletUpAxis, b.yaw);
        this._bulletMat4.compose(this._bulletPos, this._bulletQuat, this._bulletUnitScale);
        this.bulletInstMesh.setMatrixAt(activeBulletCount, this._bulletMat4);
        activeBulletCount += 1;
      }
    }
    this.bulletInstMesh.count = activeBulletCount;
    this.bulletInstMesh.visible = activeBulletCount > 0;
    if (activeBulletCount > 0) {
      this.bulletInstMesh.instanceMatrix.clearUpdateRanges?.();
      this.bulletInstMesh.instanceMatrix.addUpdateRange?.(0, activeBulletCount * 16);
      this.bulletInstMesh.instanceMatrix.needsUpdate = true;
    }

    // Sniper tracers
    for (let i = 0; i < this.tracers.length; i += 1) {
      const t = this.tracers[i];
      if (t.timer <= 0) continue;
      t.timer = Math.max(0, t.timer - dt);
      t.mat.opacity = (t.timer / 0.2) * 0.95;
      if (t.timer <= 0) {
        t.line.visible = false;
      }
    }

    // Thrown grenades
    for (let i = 0; i < this.thrownGrenades.length; i += 1) {
      const g = this.thrownGrenades[i];
      if (!g.active) continue;

      g.fuse -= dt;
      g.vy -= GRAVITY * dt;
      const nextX = g.x + g.vx * dt;
      const nextZ = g.z + g.vz * dt;
      g.y += g.vy * dt;

      // Simple building/wall bounce
      if (this.collision.isBlockedByBuilding(g.x, g.z, nextX, nextZ)) {
        g.vx *= -0.35;
        g.vz *= -0.35;
        this._sfxPos.x = g.x;
        this._sfxPos.y = g.y;
        this._sfxPos.z = g.z;
        gameEvents.emit(GAME_EVENTS.GRENADE_BOUNCE, this._sfxPos);
      } else {
        g.x = nextX;
        g.z = nextZ;
      }

      const groundY = getTerrainHeight(g.x, g.z) + 0.16;
      if (g.y <= groundY) {
        g.y = groundY;
        if (Math.abs(g.vy) > 1.8) {
          g.vy = -g.vy * 0.34;
          g.vx *= 0.55;
          g.vz *= 0.55;
          this._sfxPos.x = g.x;
          this._sfxPos.y = g.y;
          this._sfxPos.z = g.z;
          gameEvents.emit(GAME_EVENTS.GRENADE_BOUNCE, this._sfxPos);
        } else {
          g.vy = 0;
          g.vx *= 0.82;
          g.vz *= 0.82;
        }
      }

      g.mesh.position.set(g.x, g.y, g.z);
      g.mesh.rotation.x += dt * 7.5;
      g.mesh.rotation.z += dt * 5.0;

      if (g.fuse <= 0) {
        g.active = false;
        g.mesh.visible = false;
        this._explodeGrenade(g.x, getTerrainHeight(g.x, g.z), g.z);
      }
    }

    // Shockwaves
    for (let i = 0; i < this.shockwaves.length; i += 1) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      sw.timer -= dt;
      if (sw.timer <= 0) {
        sw.active = false;
        sw.ring.visible = false;
        sw.fire.visible = false;
        continue;
      }
      const p = 1 - sw.timer / sw.duration;
      const eased = 1 - (1 - p) * (1 - p);
      sw.ring.scale.setScalar(0.8 + eased * (GRENADE_BLAST_RADIUS - 0.5));
      sw.rMat.opacity = (1 - p) * 0.88;

      sw.fire.scale.setScalar(0.9 + eased * 3.4);
      sw.fMat.opacity = Math.max(0, 1 - p * 1.4) * 0.92;
    }

    // 3D Muzzle flash update (when standalone)
    if (this._ownsMuzzleFlashes) {
      this.muzzleFlashes.update(dt);
    }
  }

  _updateAimIndicators() {
    // 1. Weapon ground aim line (while holding fire, hidden in first-person scope)
    if (
      this.isFiring &&
      !this.isDead &&
      !this.isAimingGrenade &&
      !this.isScoped
    ) {
      const def = this.getActiveWeaponDef();
      const px = this.mesh.position.x;
      const pz = this.mesh.position.z;
      const length = Math.min(def.range * 0.72, 20);

      const lineDirty =
        !this._aimIndVisible ||
        Math.abs(px - this._aimIndLineX) > 0.06 ||
        Math.abs(pz - this._aimIndLineZ) > 0.06 ||
        Math.abs(this.aimYaw - this._aimIndLineYaw) > 0.008 ||
        Math.abs(length - this._aimIndLineLen) > 0.05;

      if (lineDirty) {
        this._aimIndLineX = px;
        this._aimIndLineZ = pz;
        this._aimIndLineYaw = this.aimYaw;
        this._aimIndLineLen = length;

        const dirX = Math.sin(this.aimYaw);
        const dirZ = Math.cos(this.aimYaw);
        const posAttr = this.aimLineGeo.attributes.position;
        for (let i = 0; i <= this.aimLineSegments; i += 1) {
          const dist = 0.9 + (i / this.aimLineSegments) * length;
          const sx = px + dirX * dist;
          const sz = pz + dirZ * dist;
          posAttr.setXYZ(i, sx, getTerrainHeight(sx, sz) + 0.1, sz);
        }
        posAttr.needsUpdate = true;

        const endX = px + dirX * (length + 0.9);
        const endZ = pz + dirZ * (length + 0.9);
        this.aimArc.position.set(endX, getTerrainHeight(endX, endZ) + 0.1, endZ);
        this.aimArc.rotation.set(-Math.PI / 2, this.aimYaw - Math.PI / 2, 0);
      }

      this._aimIndVisible = true;
      this.aimLine.visible = true;
      this.aimArc.visible = true;
    } else {
      this._aimIndVisible = false;
      this.aimLine.visible = false;
      this.aimArc.visible = false;
    }

    // 2. Grenade parabolic throw arc + blast preview ring (while holding grenade)
    if (this.isAimingGrenade && !this.isDead) {
      const px = this.mesh.position.x;
      const py = this.mesh.position.y;
      const pz = this.mesh.position.z;

      const throwDirty =
        !this._throwArcVisible ||
        Math.abs(px - this._throwArcX) > 0.06 ||
        Math.abs(py - this._throwArcY) > 0.06 ||
        Math.abs(pz - this._throwArcZ) > 0.06 ||
        Math.abs(this.grenadeAimYaw - this._throwArcYaw) > 0.008 ||
        Math.abs(this.grenadeThrowDist - this._throwArcDist) > 0.06;

      if (throwDirty) {
        this._throwArcX = px;
        this._throwArcY = py;
        this._throwArcZ = pz;
        this._throwArcYaw = this.grenadeAimYaw;
        this._throwArcDist = this.grenadeThrowDist;

        const flightTime = 0.85;
        const startX = px + Math.sin(this.grenadeAimYaw) * 0.65;
        const startZ = pz + Math.cos(this.grenadeAimYaw) * 0.65;
        const startY = py + 1.75;

        const landX = px + Math.sin(this.grenadeAimYaw) * this.grenadeThrowDist;
        const landZ = pz + Math.cos(this.grenadeAimYaw) * this.grenadeThrowDist;
        const landY = getTerrainHeight(landX, landZ) + 0.16;

        const vx = (landX - startX) / flightTime;
        const vz = (landZ - startZ) / flightTime;
        const vy = (landY - startY + 0.5 * GRAVITY * flightTime * flightTime) / flightTime;

        const arcPos = this.throwArcGeo.attributes.position;
        for (let i = 0; i <= this.throwArcSegments; i += 1) {
          const t = (i / this.throwArcSegments) * flightTime;
          const ax = startX + vx * t;
          const az = startZ + vz * t;
          const ay = startY + vy * t - 0.5 * GRAVITY * t * t;
          arcPos.setXYZ(i, ax, ay, az);
        }
        arcPos.needsUpdate = true;
        this.blastPreviewRing.position.set(landX, landY - 0.08, landZ);
      }

      this._throwArcVisible = true;
      this.throwArcLine.visible = true;
      this.blastPreviewRing.visible = true;
    } else {
      this._throwArcVisible = false;
      this.throwArcLine.visible = false;
      this.blastPreviewRing.visible = false;
    }
  }

  /**
   * Fixed-timestep player update.
   * @param {number} dt
   * @param {{ x: number, z: number }} moveInput
   * @param {((willFire: boolean) => void) | null} [onSyncCamera=null]
   * @param {boolean} [isFinalSubstep=true]
   */
  update(dt, moveInput, onSyncCamera = null, isFinalSubstep = true) {
    this._updateProjectilesAndFx(dt);

    const moveX = Number.isFinite(moveInput?.x) ? moveInput.x : 0;
    const moveZ = Number.isFinite(moveInput?.z) ? moveInput.z : 0;

    // Phase 5A: Inside cargo plane (synced by WorldManager via syncToPlane)
    if (this.dropState === 'in_plane') {
      onSyncCamera?.(false);
      return;
    }

    // Phase 5A: Freefall skydiving & Parachute glide descent
    if (this.dropState === 'freefall' || this.dropState === 'parachute') {
      this.airTime += dt;
      const inputMag = Math.hypot(moveX, moveZ);
      const isFreefall = this.dropState === 'freefall';
      const paraCfg = this.mapConfig.parachute;
      const maxAirHorizSpeed = isFreefall ? paraCfg.freefallHorizSpeed : paraCfg.glideHorizSpeed;
      const steerRate = isFreefall ? 4.2 : 5.4;

      this.velX = damp(this.velX, moveX * maxAirHorizSpeed, steerRate, dt);
      this.velZ = damp(this.velZ, moveZ * maxAirHorizSpeed, steerRate, dt);

      const targetVy = isFreefall ? paraCfg.freefallVy : paraCfg.glideVy;
      this.vy = damp(this.vy, targetVy, isFreefall ? 3.8 : 6.2, dt);

      const bounds = this.mapConfig.bounds;
      const nextX = clamp(this.mesh.position.x + this.velX * dt, bounds.minX, bounds.maxX);
      const nextZ = clamp(this.mesh.position.z + this.velZ * dt, bounds.minZ, bounds.maxZ);
      const nextY = this.mesh.position.y + this.vy * dt;

      const groundH = Math.max(this.mapConfig.waterLevel, getTerrainHeight(nextX, nextZ));
      this.altitude = Math.max(0, nextY - groundH);
      this.airSpeed = Math.hypot(this.velX, this.vy, this.velZ);

      this.mesh.position.set(nextX, nextY, nextZ);

      // Auto-deploy parachute at map-configured altitude above ground/water
      if (this.dropState === 'freefall' && this.altitude <= paraCfg.autoDeployAlt) {
        this.deployParachute();
      }

      if (this.dropState === 'freefall') {
        this._updateWindStreaks(dt);
      } else {
        this.parachute.updateSway(this.airTime, 0, this.velX / 12, this.velZ / 12);
      }

      if (nextY <= groundH) {
        this._completeLanding();
      } else {
        this._updateLandingMarker(nextX, nextZ);
      }

      this.model.updateAnimation(dt, {
        speedRatio: 0,
        isFiring: false,
        isDead: false,
        dropState: this.dropState,
      });
      onSyncCamera?.(false);
      return;
    }

    if (this.landingTimer > 0) {
      this.landingTimer = Math.max(0, this.landingTimer - dt);
    }

    if (this.isDead) {
      this._isFirstPersonView = false;
      this.targetLockRing.visible = false;
      this._resetFlashSpeed();
      this.model.updateAnimation(dt, { speedRatio: 0, isFiring: false, isDead: true });
      onSyncCamera?.(false);
      return;
    }

    // 0. Flash Speed ability timer & cooldown progression
    if (this.flashSpeedActive) {
      this.flashSpeedTimer -= dt;
      if (this.flashSpeedTimer <= 0) {
        this.flashSpeedActive = false;
        this.flashSpeedTimer = 0;
        this.flashSpeedCooldown = FLASH_SPEED_COOLDOWN;
        this.flashBoostRing.visible = false;
      } else {
        const phase = (FLASH_SPEED_DURATION - this.flashSpeedTimer) * 9.0;
        this.flashBoostRing.visible = true;
        this.flashBoostRing.scale.setScalar(1 + Math.sin(phase) * 0.09);
        this.flashBoostRingMat.opacity = 0.68 + Math.sin(phase) * 0.16;
      }
    } else if (this.flashSpeedCooldown > 0) {
      this.flashSpeedCooldown = Math.max(0, this.flashSpeedCooldown - dt);
      this.flashBoostRing.visible = false;
    }

    // 1. Accelerated velocity from joystick / WASD
    const inputMag = Math.hypot(moveX, moveZ);
    // Run toggle: stops when the stick is released, while scoped/aiming a grenade, or when not grounded
    if (
      this.sprintActive &&
      (inputMag < 0.05 || this.isScoped || this.isAimingGrenade || this.dropState !== 'grounded' || this.isDead)
    ) {
      this.sprintActive = false;
    }
    // Free Fire style dynamic crosshair: opens while moving/firing, tightens when standing still
    this.crosshairKick = Math.max(0, (this.crosshairKick || 0) - dt * 3.2);
    const xhMove = clamp(Math.hypot(this.velX, this.velZ) / Math.max(0.1, this.maxSpeed), 0, 1.5);
    const xhTarget = clamp(xhMove * 0.5 + (this.sprintActive ? 0.15 : 0) + this.crosshairKick, 0, 1);
    this.crosshairSpread = damp(this.crosshairSpread || 0, xhTarget, xhTarget > this.crosshairSpread ? 22 : 9, dt);

    // Crosshair turns red when an enemy is under it (checked ~12x per second)
    this._xhEnemyTimer -= dt;
    if (this._xhEnemyTimer <= 0) {
      this._xhEnemyTimer = 0.08;
      let onEnemy = false;
      const xhDef = this.getActiveWeaponDef();
      if (
        xhDef &&
        this.findCrosshairTarget &&
        this.cameraAimActive &&
        this.hasAimRay &&
        this.dropState === 'grounded' &&
        !this.isDead
      ) {
        const xhRange = this.getActiveScopeId() && xhDef.scopedRange ? xhDef.scopedRange : xhDef.range;
        const ox = this.aimRayOrigin.x;
        const oy = this.aimRayOrigin.y;
        const oz = this.aimRayOrigin.z;
        const dx = this.aimRayDir.x;
        const dy = this.aimRayDir.y;
        const dz = this.aimRayDir.z;
        const tPlayer =
          (this.mesh.position.x - ox) * dx + (this.mesh.position.y + 1.25 - oy) * dy + (this.mesh.position.z - oz) * dz;
        const tMin = Math.max(0.4, tPlayer + 0.6);
        const tMax = tMin + xhRange;
        if (this.findCrosshairTarget(this.aimRayOrigin, this.aimRayDir, tMin, tMax, this._aimBotHitOut)) {
          const tBot =
            (this._aimBotHitOut.x - ox) * dx + (this._aimBotHitOut.y - oy) * dy + (this._aimBotHitOut.z - oz) * dz;
          onEnemy = tBot >= tMin && tBot <= tMax;
          if (onEnemy && this.collision) {
            const frac = this.collision.getSegmentBuildingHitT(ox + dx * tMin, oz + dz * tMin, ox + dx * tBot, oz + dz * tBot, 0.14);
            if (frac < 0.999) onEnemy = false;
          }
        }
      }
      this.crosshairOnEnemy = onEnemy;
    }

    const activeMaxSpeed = this.flashSpeedActive
      ? this.maxSpeed * FLASH_SPEED_MULTIPLIER
      : this.sprintActive
        ? this.maxSpeed * SPRINT_SPEED_MULTIPLIER
        : this.maxSpeed;
    const targetVx = moveX * activeMaxSpeed;
    const targetVz = moveZ * activeMaxSpeed;
    const rate = inputMag > 0.01 ? this.accel : this.decel;

    this.velX = damp(this.velX, targetVx, rate, dt);
    this.velZ = damp(this.velZ, targetVz, rate, dt);

    let speed = Math.hypot(this.velX, this.velZ);
    if (inputMag <= 0.01 && speed < 0.08) {
      this.velX = 0;
      this.velZ = 0;
      speed = 0;
    }
    if (speed > 0.02) {
      const prevX = this.mesh.position.x;
      const prevZ = this.mesh.position.z;
      const nextX = prevX + this.velX * dt;
      const nextZ = prevZ + this.velZ * dt;

      this.collision.resolve(prevX, prevZ, nextX, nextZ, this.colRadius, this._resolvedPos);
      this.mesh.position.x = this._resolvedPos.x;
      this.mesh.position.z = this._resolvedPos.z;
      this.mesh.position.y = getTerrainHeight(
        this._resolvedPos.x,
        this._resolvedPos.z,
        this.mesh.position.y
      );
    }

    // 2. Medkit 3-second channel (interrupted by movement)
    if (this.isChannelingMedkit) {
      if (inputMag > 0.14 || speed > 0.5) {
        this.isChannelingMedkit = false;
        gameEvents.emit(GAME_EVENTS.MEDKIT_STOP);
      } else {
        this.medkitTimer -= dt;
        if (this.medkitTimer <= 0) {
          this.isChannelingMedkit = false;
          if (this.medkitCount > 0) {
            this.medkitCount -= 1;
            this.heal(MEDKIT_HEAL_AMOUNT);
            gameEvents.emit(GAME_EVENTS.MEDKIT_FINISH);
          } else {
            gameEvents.emit(GAME_EVENTS.MEDKIT_STOP);
          }
        }
      }
    }

    // 3. Optional target highlight ring on enemies under crosshair (never fires automatically)
    const def = this.getActiveWeaponDef();
    const px = this.mesh.position.x;
    const pz = this.mesh.position.z;

    const autoAimRange = Math.min(def.range, AUTO_AIM_RANGE);
    const allowAutoAim = this.autoAimEnabled && !this.isScoped;
    if (allowAutoAim && this.findNearestTarget) {
      if (this.lockedTarget) {
        const lt = this.lockedTarget;
        const dSq = (lt.x - px) * (lt.x - px) + (lt.z - pz) * (lt.z - pz);
        if (
          lt.isDead ||
          lt.dropState !== 'grounded' ||
          dSq > autoAimRange * autoAimRange ||
          this.collision.isLineBlocked(px, pz, lt.x, lt.z, true)
        ) {
          this.lockedTarget = null;
        }
      }

      this.aimSearchTimer -= dt;
      if (this.aimSearchTimer <= 0) {
        this.aimSearchTimer = 0.1; // Max once every 100 ms
        this.lockedTarget = this.findNearestTarget(px, pz, autoAimRange);
      }

      if (this.lockedTarget) {
        const tx = this.lockedTarget.x;
        const tz = this.lockedTarget.z;
        this.targetLockRing.position.set(tx, getTerrainHeight(tx, tz) + 0.09, tz);
        this.targetLockRing.visible = !this.isAimingGrenade;
      } else {
        this.targetLockRing.visible = false;
      }
    } else {
      this.lockedTarget = null;
      this.targetLockRing.visible = false;
    }

    // 4. Unified Body Rotation & Manual Crosshair Aim Ownership:
    // Priority: Grenade aim > First-person scope > Manual Fire (camera/crosshair direction) > Joystick movement > Preserve facing
    const manualAimYaw = this.cameraAimActive ? this.cameraAimYaw : this.mesh.rotation.y;
    const wantsFire = Boolean(this.isFiring);

    if (this.isAimingGrenade) {
      if (!this.grenadeDragActive && this.cameraAimActive) {
        this.grenadeAimYaw = this.cameraAimYaw;
      }
      this.aimYaw = this.grenadeAimYaw;
      this.mesh.rotation.y = dampAngle(
        this.mesh.rotation.y,
        this.grenadeAimYaw,
        this.turnSpeed * 1.35,
        dt
      );
    } else if (this.isScoped || this.fpCam) {
      this.aimYaw = manualAimYaw;
      this.mesh.rotation.y = dampAngle(this.mesh.rotation.y, this.aimYaw, this.turnSpeed * 1.6, dt);
    } else if (wantsFire) {
      if (this._resolveCrosshairAimTarget(def.range, this._aimTargetOut)) {
        const dxAim = this._aimTargetOut.x - px;
        const dzAim = this._aimTargetOut.z - pz;
        const camFwdX = Math.sin(manualAimYaw);
        const camFwdZ = Math.cos(manualAimYaw);
        if (dxAim * dxAim + dzAim * dzAim > 0.25 && dxAim * camFwdX + dzAim * camFwdZ > 0.1) {
          this.aimYaw = Math.atan2(dxAim, dzAim);
        } else {
          this.aimYaw = manualAimYaw;
        }
      } else {
        this.aimYaw = manualAimYaw;
      }
      this.mesh.rotation.y = dampAngle(this.mesh.rotation.y, this.aimYaw, this.turnSpeed * 1.45, dt);
    } else if (inputMag > 0.05) {
      const moveYaw = Math.atan2(moveX, moveZ);
      this.mesh.rotation.y = dampAngle(this.mesh.rotation.y, moveYaw, this.turnSpeed, dt);
      this.aimYaw = this.mesh.rotation.y;
    } else {
      // Preserve last valid facing direction when stationary / joystick released
      this.aimYaw = this.mesh.rotation.y;
    }

    // Keep mesh.rotation.y bounded in [-PI, PI) across arbitrary continuous turns
    let wrappedYaw = (this.mesh.rotation.y + Math.PI) % (Math.PI * 2);
    if (wrappedYaw < 0) wrappedYaw += Math.PI * 2;
    this.mesh.rotation.y = wrappedYaw - Math.PI;

    // 5. Reload & Manual Fire
    if (this.isReloading) {
      this.reloadTimer -= dt;
      const frac = this.reloadDuration > 0 ? this.reloadTimer / this.reloadDuration : 0;
      if (this._reloadStage < 1 && frac <= 0.55 && this.reloadTimer > 0) {
        this._reloadStage = 1;
        gameEvents.emit(GAME_EVENTS.WEAPON_RELOAD_STAGE, { stage: 'mag_in' });
      } else if (this._reloadStage < 2 && frac <= 0.18 && this.reloadTimer > 0) {
        this._reloadStage = 2;
        gameEvents.emit(GAME_EVENTS.WEAPON_RELOAD_STAGE, { stage: 'bolt' });
      }
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this._reloadStage = 0;
        const slot = this.getActiveSlot();
        if (slot) {
          const slotDef = WEAPONS[slot.id];
          const avail = this.ammoReserve[slotDef.ammoType] || 0;
          const needed = slotDef.magSize - slot.ammo;
          const loaded = Math.min(needed, avail);
          slot.ammo += loaded;
          this.ammoReserve[slotDef.ammoType] = avail - loaded;
        }
      }
    }

    if (this.fireCooldown > 0) {
      this.fireCooldown -= dt;
    }

    const canFireNow =
      wantsFire && !this.isReloading && !this.isAimingGrenade && this.fireCooldown <= 0;

    // 6. Character animation before firing so third-person & reload blends are current
    let lookYaw = (this.aimYaw - this.mesh.rotation.y + Math.PI) % (Math.PI * 2);
    if (lookYaw < 0) lookYaw += Math.PI * 2;
    lookYaw -= Math.PI;
    const reloadProgress =
      this.isReloading && this.reloadDuration > 0
        ? 1 - this.reloadTimer / this.reloadDuration
        : 0;
    const stepTriggered = this.model.updateAnimation(dt, {
      speedRatio: clamp(speed / this.maxSpeed, 0, 1),
      isFiring: wantsFire,
      isDead: false,
      isAimingThrow: this.isAimingGrenade,
      isReloading: this.isReloading,
      reloadProgress,
      dropState: 'grounded',
      landingRatio: this.landingTimer > 0 ? this.landingTimer / 0.35 : 0,
      lookYaw,
    });
    if (stepTriggered) {
      this._sfxPos.x = px;
      this._sfxPos.y = this.mesh.position.y;
      this._sfxPos.z = pz;
      this._sfxPos.isPlayer = true;
      this._sfxPos.surface = this.collision.getGroundSurface(px, pz);
      gameEvents.emit(GAME_EVENTS.MOVE_FOOTSTEP, this._sfxPos);
    }

    // Sync camera & first-person viewmodel state right before firing reads barrel transform
    onSyncCamera?.(canFireNow);

    let firedThisFrame = false;
    if (canFireNow) {
      this._fireShot();
      firedThisFrame = true;
    }

    if (!firedThisFrame) {
      this.muzzleFlashes?.syncSource(this, this._isFirstPersonView);
    }
    if (isFinalSubstep) {
      this._updateAimIndicators();
    }
  }

  /**
   * Produces a compact HUD snapshot (reusing caller-supplied object to avoid GC).
   * @param {object} out
   */
  getHudSnapshot(out) {
    const slot0 = this.weaponSlots[0];
    const slot1 = this.weaponSlots[1];
    const activeDef = this.getActiveWeaponDef();

    out.dropState = this.dropState;
    out.altitude = this.altitude;
    out.airSpeed = this.airSpeed;
    out.landingPoiName = this.landingPoiName;
    out.landingPoiColor = this.landingPoiColor;

    out.health = this.health;
    out.maxHealth = this.maxHealth;
    out.armor = this.armor;
    out.maxArmor = this.maxArmor;
    out.isDead = this.isDead;
    out.activeSlot = this.activeSlot;
    out.isReloading = this.isReloading;
    out.medkitCount = this.medkitCount;
    out.medkitProgress = this.getMedkitProgress();
    out.grenadeCount = this.grenadeCount;
    out.isAimingGrenade = this.isAimingGrenade;
    out.activeWeaponName = activeDef.name;
    out.activeAmmoTypeLabel = AMMO_TYPES[activeDef.ammoType].shortName;

    const compatScopes = this.getCompatibleOwnedScopes();
    const effectiveScope = this.getEffectiveEquippedScope();
    out.isScoped = Boolean(this.isScoped && effectiveScope && this.dropState === 'grounded' && !this.isDead);
    out.equippedScope = effectiveScope;
    out.activeScopeId = out.isScoped ? effectiveScope : null;
    out.hasScope2x = this.ownedScopes['2x'];
    out.hasScope4x = this.ownedScopes['4x'];
    out.canUseScope = this.dropState === 'grounded' && !this.isDead && compatScopes.length > 0;
    out.canSwitchScope = out.canUseScope && compatScopes.length > 1;
    out.weaponSupportsScope = this.getWeaponSupportedScopes().length > 0;

    out.slot0Id = slot0 ? slot0.id : null;
    out.slot0Ammo = slot0 ? slot0.ammo : 0;
    out.slot0Reserve = slot0 ? this.ammoReserve[WEAPONS[slot0.id].ammoType] || 0 : 0;

    out.slot1Id = slot1 ? slot1.id : null;
    out.slot1Ammo = slot1 ? slot1.ammo : 0;
    out.slot1Reserve = slot1 ? this.ammoReserve[WEAPONS[slot1.id].ammoType] || 0 : 0;

    out.sprintActive = this.sprintActive;
    out.crosshairSpread = this.crosshairSpread;
    out.crosshairOnEnemy = this.crosshairOnEnemy;
    out.flashSpeedActive = this.flashSpeedActive;
    out.flashSpeedRemaining = this.flashSpeedActive ? this.flashSpeedTimer : 0;
    out.flashSpeedCooldown = this.flashSpeedCooldown;
    out.flashSpeedDuration = FLASH_SPEED_DURATION;
    out.flashSpeedCooldownDuration = FLASH_SPEED_COOLDOWN;

    return out;
  }

  dispose() {
    this._resetFlashSpeed();
    this.muzzleFlashes?.hideForSource(this);
    if (this._ownsMuzzleFlashes) {
      this.muzzleFlashes.dispose();
    }
    this.model.setFirstPersonMode?.(false);
    this.mesh.remove(this.flashBoostRing);
    this.scene.remove(this.bulletInstMesh);
    this.bulletInstMesh.dispose();
    this.model.dispose();
    disposeToonMaterial(this._thrownGrenadeMat);
    for (const item of this._disposables) {
      item.dispose();
    }
  }
}
