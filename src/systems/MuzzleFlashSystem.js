import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MUZZLE_FLASH_PROFILES, getMuzzleFlashProfile } from '../data/weapons.js';

export { MUZZLE_FLASH_PROFILES, getMuzzleFlashProfile };

/**
 * Generates an axial muzzle-jet texture (u=0 barrel base -> u=1 flame tip)
 * with an intense white/yellow core and fiery orange forked flame edges.
 */
function createAxialFlameTexture() {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([255, 248, 210, 255, 255, 140, 36, 200, 255, 110, 24, 0, 0, 0, 0, 0]);
    const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const cy = h * 0.5;

  ctx.clearRect(0, 0, w, h);

  // Outer warm orange flame envelope (smooth falloff at all borders)
  const outerGrad = ctx.createRadialGradient(w * 0.24, cy, 2, w * 0.42, cy, w * 0.54);
  outerGrad.addColorStop(0, 'rgba(255, 240, 175, 0.95)');
  outerGrad.addColorStop(0.28, 'rgba(255, 168, 48, 0.88)');
  outerGrad.addColorStop(0.62, 'rgba(249, 105, 20, 0.45)');
  outerGrad.addColorStop(1, 'rgba(234, 68, 10, 0)');

  ctx.save();
  ctx.scale(1, 0.48);
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.arc(w * 0.42, cy / 0.48, w * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Organic orange/amber forked flame tongues along barrel axis (+u)
  const drawFlameLick = (tipX, tipY, spreadY, fillStyle) => {
    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    ctx.moveTo(4, cy - spreadY * 0.42);
    ctx.quadraticCurveTo(tipX * 0.42, cy - spreadY * 0.72, tipX, tipY);
    ctx.quadraticCurveTo(tipX * 0.42, cy + spreadY * 0.72, 4, cy + spreadY * 0.42);
    ctx.closePath();
    ctx.fill();
  };

  const mainLickGrad = ctx.createLinearGradient(4, cy, w - 4, cy);
  mainLickGrad.addColorStop(0, 'rgba(255, 250, 220, 0.96)');
  mainLickGrad.addColorStop(0.32, 'rgba(254, 224, 96, 0.9)');
  mainLickGrad.addColorStop(0.68, 'rgba(251, 130, 32, 0.58)');
  mainLickGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');

  drawFlameLick(w * 0.95, cy, h * 0.38, mainLickGrad);
  drawFlameLick(w * 0.78, cy - h * 0.14, h * 0.22, 'rgba(251, 140, 36, 0.42)');
  drawFlameLick(w * 0.74, cy + h * 0.15, h * 0.21, 'rgba(249, 115, 22, 0.4)');

  // Bright white-hot inner spear at muzzle opening
  const coreGrad = ctx.createLinearGradient(3, cy, w * 0.58, cy);
  coreGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  coreGrad.addColorStop(0.45, 'rgba(255, 252, 210, 0.94)');
  coreGrad.addColorStop(1, 'rgba(254, 220, 96, 0)');
  drawFlameLick(w * 0.58, cy, h * 0.22, coreGrad);

  // Soft fade mask near x=0 so base blends cleanly into barrel tip
  ctx.globalCompositeOperation = 'destination-in';
  const edgeFade = ctx.createLinearGradient(0, 0, w, 0);
  edgeFade.addColorStop(0, 'rgba(255,255,255,0)');
  edgeFade.addColorStop(0.05, 'rgba(255,255,255,1)');
  edgeFade.addColorStop(0.88, 'rgba(255,255,255,0.85)');
  edgeFade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = edgeFade;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a front-facing radial star + corona texture with bright white/yellow
 * central flash and soft irregular orange flame edges.
 */
function createRadialStarTexture() {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([255, 252, 224, 255, 255, 150, 42, 160, 255, 110, 24, 0, 0, 0, 0, 0]);
    const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const size = 96;
  const c = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);

  // Soft orange outer flame halo
  const halo = ctx.createRadialGradient(c, c, 2, c, c, c * 0.94);
  halo.addColorStop(0, 'rgba(255, 255, 255, 1)');
  halo.addColorStop(0.18, 'rgba(254, 240, 138, 0.96)');
  halo.addColorStop(0.42, 'rgba(251, 146, 60, 0.72)');
  halo.addColorStop(0.75, 'rgba(234, 88, 12, 0.22)');
  halo.addColorStop(1, 'rgba(234, 88, 12, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.94, 0, Math.PI * 2);
  ctx.fill();

  // 4 primary + 4 secondary tapered radial spikes
  ctx.save();
  ctx.translate(c, c);
  for (let i = 0; i < 8; i += 1) {
    const isPrimary = i % 2 === 0;
    const len = isPrimary ? c * 0.92 : c * 0.62;
    const halfBase = isPrimary ? 5.2 : 3.4;
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    const spikeGrad = ctx.createLinearGradient(0, 0, len, 0);
    spikeGrad.addColorStop(0, 'rgba(255, 255, 245, 0.95)');
    spikeGrad.addColorStop(0.35, 'rgba(254, 224, 102, 0.72)');
    spikeGrad.addColorStop(0.75, 'rgba(251, 118, 28, 0.32)');
    spikeGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = spikeGrad;
    ctx.beginPath();
    ctx.moveTo(0, -halfBase);
    ctx.quadraticCurveTo(len * 0.45, -halfBase * 0.45, len, 0);
    ctx.quadraticCurveTo(len * 0.45, halfBase * 0.45, 0, halfBase);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Blazing central hotspot
  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.34);
  core.addColorStop(0, 'rgba(255, 255, 255, 1)');
  core.addColorStop(0.55, 'rgba(255, 250, 205, 0.9)');
  core.addColorStop(1, 'rgba(254, 220, 100, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.34, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds crossed axial planes oriented along +Z (0 -> +1 length, -0.5 -> +0.5 cross-width).
 * Mapped with u=0 at barrel tip (z=0) to u=1 at flame tip (z=1).
 */
function buildAxialCrossGeometry() {
  const makeCard = (rotZ) => {
    const geo = new THREE.PlaneGeometry(1, 1);
    // Rotate so width along X becomes Z (0..1) and height stays centered across Y (-0.5..+0.5)
    geo.rotateY(-Math.PI * 0.5);
    geo.translate(0, 0, 0.5);
    geo.rotateZ(rotZ);
    const nonIdx = geo.toNonIndexed();
    geo.dispose();
    return nonIdx;
  };
  const p0 = makeCard(0);
  const p1 = makeCard(Math.PI * 0.5);
  const merged = mergeGeometries([p0, p1], false);
  p0.dispose();
  p1.dispose();
  return merged;
}

/**
 * Builds opposing horizontal muzzle-brake side-vent flame cards along ±X.
 */
function buildSideVentGeometry() {
  const makeWing = (sign) => {
    const geo = new THREE.PlaneGeometry(1, 0.55);
    // Plane faces camera-ish top/front tilt; u=0 at center -> u=1 at ±X
    geo.translate(0.5, 0, 0);
    if (sign < 0) {
      geo.rotateY(Math.PI);
    }
    geo.rotateY(sign * 0.24);
    geo.rotateX(Math.PI * 0.22);
    const nonIdx = geo.toNonIndexed();
    geo.dispose();
    return nonIdx;
  };
  const left = makeWing(-1);
  const right = makeWing(1);
  const crossLeft = makeWing(-1);
  crossLeft.rotateX(Math.PI * 0.5);
  const crossRight = makeWing(1);
  crossRight.rotateX(Math.PI * 0.5);

  const merged = mergeGeometries([left, right, crossLeft, crossRight], false);
  left.dispose();
  right.dispose();
  crossLeft.dispose();
  crossRight.dispose();
  return merged;
}

/**
 * Builds a sleek, low-poly tapered tracer-bolt geometry along +Z for InstancedMesh projectiles.
 * Uses vertex colors so the nose shines white-hot and tapers into a bright glowing streak.
 *
 * @param {{ noseHex?: number, midHex?: number, tailHex?: number }} [options]
 * @returns {THREE.BufferGeometry}
 */
export function createTracerBoltGeometry({
  noseHex = 0xffffff,
  midHex = 0xfef08a,
  tailHex = 0xf97316,
} = {}) {
  const parts = [];
  const noseGeo = new THREE.ConeGeometry(0.048, 0.24, 5, 1);
  noseGeo.rotateX(Math.PI * 0.5);
  noseGeo.translate(0, 0, 0.24);

  const tailGeo = new THREE.CylinderGeometry(0.046, 0.014, 0.44, 5, 1);
  tailGeo.rotateX(Math.PI * 0.5);
  tailGeo.translate(0, 0, -0.1);

  const cNose = new THREE.Color(noseHex);
  const cMid = new THREE.Color(midHex);
  const cTail = new THREE.Color(tailHex);

  const applyAxialColors = (geo, zMin, zMax, cStart, cEnd) => {
    const nonIdx = geo.toNonIndexed();
    geo.dispose();
    const pos = nonIdx.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const span = Math.max(1e-4, zMax - zMin);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const t = Math.max(0, Math.min(1, (pos.getZ(i) - zMin) / span));
      tmp.copy(cStart).lerp(cEnd, t);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return nonIdx;
  };

  parts.push(applyAxialColors(noseGeo, 0.12, 0.36, cMid, cNose));
  parts.push(applyAxialColors(tailGeo, -0.32, 0.12, cTail, cMid));

  const merged = mergeGeometries(parts, false);
  parts[0].dispose();
  parts[1].dispose();
  return merged;
}

/**
 * Shared pooled muzzle flash + temporary muzzle illumination manager.
 * Zero per-frame heap allocations; safe across rapid automatic and single-shot weapons.
 *
 * @param {THREE.Scene} scene
 * @param {{ botPoolSize?: number }} [options]
 */
const BOT_MUZZLE_LIGHT_RANGE = 26;
const BOT_MUZZLE_LIGHT_RANGE_SQ = BOT_MUZZLE_LIGHT_RANGE * BOT_MUZZLE_LIGHT_RANGE;
const MAX_BOT_MUZZLE_LIGHTS = 2;

export function createMuzzleFlashSystem(scene, { botPoolSize = 6, botLightPoolSize = MAX_BOT_MUZZLE_LIGHTS } = {}) {
  const axialTex = createAxialFlameTexture();
  const starTex = createRadialStarTexture();
  const axialGeo = buildAxialCrossGeometry();
  const starGeo = new THREE.PlaneGeometry(1, 1);
  const sideGeo = buildSideVentGeometry();

  // Single pre-allocated player PointLight + small capped pooled bot PointLights so shaders
  // compile once at match load. On Medium/High presets, active preset lights stay visible=true
  // with intensity=0 when idle so activating a light never triggers runtime shader recompilation.
  const muzzleLight = new THREE.PointLight(0xffb454, 0, 7.5, 2.0);
  muzzleLight.visible = true;
  scene.add(muzzleLight);

  const botLightCap =
    botPoolSize > 0 ? Math.max(0, Math.min(MAX_BOT_MUZZLE_LIGHTS, botLightPoolSize)) : 0;
  const botLights = [];
  for (let i = 0; i < botLightCap; i += 1) {
    const light = new THREE.PointLight(0xffb454, 0, 6.0, 2.0);
    light.visible = false;
    scene.add(light);
    botLights.push(light);
  }

  let graphicsTier = 'medium';
  let currentFrameId = 1;
  let hasFocusPos = false;
  const _focusPos = new THREE.Vector3();

  const getMaxBotLights = () =>
    graphicsTier === 'low' ? 0 : graphicsTier === 'high' ? botLights.length : Math.min(1, botLights.length);

  const syncPresetLights = () => {
    const allowLights = graphicsTier !== 'low';
    muzzleLight.visible = allowLights;
    if (!allowLights) {
      muzzleLight.intensity = 0;
    }
    const maxBotLights = getMaxBotLights();
    for (let i = 0; i < botLights.length; i += 1) {
      const enabled = allowLights && i < maxBotLights;
      botLights[i].visible = enabled;
      if (!enabled) {
        botLights[i].intensity = 0;
      }
    }
  };
  syncPresetLights();

  const _zAxis = new THREE.Vector3(0, 0, 1);
  const _pos = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _qAlign = new THREE.Quaternion();
  const _qRoll = new THREE.Quaternion();

  const createFlashSlot = (isPlayerSlot) => {
    const group = new THREE.Group();
    group.visible = false;

    const axialMat = new THREE.MeshBasicMaterial({
      map: axialTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const axialMesh = new THREE.Mesh(axialGeo, axialMat);
    axialMesh.frustumCulled = false;

    const starMat = new THREE.MeshBasicMaterial({
      map: starTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const starMesh = new THREE.Mesh(starGeo, starMat);
    starMesh.position.z = 0.035;
    starMesh.frustumCulled = false;

    const sideMat = new THREE.MeshBasicMaterial({
      map: axialTex,
      color: 0xffa94d,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const sideMesh = new THREE.Mesh(sideGeo, sideMat);
    sideMesh.position.z = 0.03;
    sideMesh.visible = false;
    sideMesh.frustumCulled = false;

    group.add(axialMesh, starMesh, sideMesh);
    scene.add(group);

    return {
      isPlayerSlot,
      group,
      axialMesh,
      axialMat,
      starMesh,
      starMat,
      sideMesh,
      sideMat,
      active: false,
      justTriggered: false,
      timer: 0,
      duration: 0.05,
      roll: 0,
      jitter: 1,
      profile: MUZZLE_FLASH_PROFILES.pistol,
      source: null,
      fallbackPos: new THREE.Vector3(),
      fallbackDir: new THREE.Vector3(0, 0, 1),
      fallbackScale: 1,
      worldPos: new THREE.Vector3(),
      worldDir: new THREE.Vector3(0, 0, 1),
      alphaFade: 0,
      lastMatrixSyncFrame: -1,
    };
  };

  const playerSlot = createFlashSlot(true);
  const botSlots = [];
  for (let i = 0; i < botPoolSize; i += 1) {
    botSlots.push(createFlashSlot(false));
  }
  const allSlots = [playerSlot, ...botSlots];

  const clearBotLights = () => {
    const maxBotLights = getMaxBotLights();
    for (let i = 0; i < botLights.length; i += 1) {
      botLights[i].intensity = 0;
      botLights[i].visible = graphicsTier !== 'low' && i < maxBotLights;
    }
  };

  const deactivateSlot = (slot) => {
    slot.active = false;
    slot.justTriggered = false;
    slot.timer = 0;
    slot.alphaFade = 0;
    slot.source = null;
    slot.group.visible = false;
    slot.axialMat.opacity = 0;
    slot.starMat.opacity = 0;
    slot.sideMat.opacity = 0;
    slot.sideMesh.visible = false;
    if (slot.isPlayerSlot) {
      muzzleLight.intensity = 0;
      muzzleLight.visible = graphicsTier !== 'low';
    }
  };

  const syncSlotPoseAndVisuals = (slot, skipMatrixUpdate = false) => {
    if (!slot.active) return;

    const src = slot.source;
    if (src) {
      if (src.isDead || (src.dropState && src.dropState !== 'grounded')) {
        deactivateSlot(slot);
        return;
      }
      if (!src.isPlayer && src.mesh && !src.mesh.visible) {
        deactivateSlot(slot);
        return;
      }
    }

    let barrelScale = slot.fallbackScale;
    const alreadySyncedThisFrame = slot.lastMatrixSyncFrame === currentFrameId;
    const effectiveSkip = Boolean(skipMatrixUpdate || alreadySyncedThisFrame);
    if (src?.model?.getMuzzleWorldTransform) {
      barrelScale = src.model.getMuzzleWorldTransform(_pos, _dir, effectiveSkip);
      slot.lastMatrixSyncFrame = currentFrameId;
    } else if (src?.model?.getMuzzleWorldPosition) {
      src.model.getMuzzleWorldPosition(_pos);
      _dir.copy(slot.fallbackDir);
      slot.lastMatrixSyncFrame = currentFrameId;
    } else {
      _pos.copy(slot.fallbackPos);
      _dir.copy(slot.fallbackDir);
    }

    if (_dir.lengthSq() < 1e-6) {
      _dir.set(0, 0, 1);
    }
    slot.worldPos.copy(_pos);
    slot.worldDir.copy(_dir);
    slot.group.position.copy(_pos);
    _qAlign.setFromUnitVectors(_zAxis, _dir);
    _qRoll.setFromAxisAngle(_zAxis, slot.roll);
    slot.group.quaternion.copy(_qAlign).multiply(_qRoll);

    const clampScale = Math.max(0.32, Math.min(1.45, barrelScale));
    const normRemain = slot.duration > 0 ? Math.max(0, Math.min(1, slot.timer / slot.duration)) : 0;
    // Rapid onset peak, then crisp flame contraction
    const shapeFade = Math.pow(normRemain, 0.72);
    const alphaFade = Math.pow(normRemain, 0.55);
    slot.alphaFade = alphaFade;
    const prof = slot.profile;
    const effScale = clampScale * slot.jitter;

    const curLen = prof.length * effScale * (0.48 + 0.58 * shapeFade);
    const curWidth = prof.width * effScale * (0.42 + 0.65 * shapeFade);
    slot.axialMesh.scale.set(curWidth, curWidth, curLen);
    slot.axialMat.color.setHex(prof.coreTint);
    slot.axialMat.opacity = Math.min(1, 0.96 * alphaFade);

    const curStar = prof.starSize * effScale * (0.45 + 0.62 * shapeFade);
    slot.starMesh.scale.set(curStar, curStar, 1);
    slot.starMat.color.setHex(prof.edgeTint);
    slot.starMat.opacity = Math.min(1, 0.92 * alphaFade);

    const showSide = prof.sideScale > 0 && graphicsTier !== 'low';
    slot.sideMesh.visible = showSide;
    if (showSide) {
      const curSide = prof.sideScale * effScale * (0.4 + 0.65 * shapeFade);
      slot.sideMesh.scale.set(curSide, curSide * 0.72, curSide * 0.72);
      slot.sideMat.color.setHex(prof.edgeTint);
      slot.sideMat.opacity = Math.min(0.88, 0.8 * alphaFade);
    }

    if (slot.isPlayerSlot) {
      if (graphicsTier === 'low') {
        muzzleLight.intensity = 0;
        muzzleLight.visible = false;
      } else {
        const tierMult = graphicsTier === 'medium' ? 0.72 : 1.0;
        muzzleLight.color.setHex(prof.edgeTint);
        muzzleLight.distance = prof.lightDistance;
        const nextIntensity = prof.lightIntensity * tierMult * alphaFade;
        muzzleLight.intensity = nextIntensity > 0.02 ? nextIntensity : 0;
        muzzleLight.position.set(
          _pos.x + _dir.x * 0.22,
          _pos.y + _dir.y * 0.22 + 0.08,
          _pos.z + _dir.z * 0.22
        );
        muzzleLight.visible = true;
      }
    }
  };

  // Fixed scratch selection arrays for zero-GC bot light prioritization (max 2 lights)
  const _bestBotSlots = [null, null];
  const _bestBotScores = [-1, -1];
  const _bestBotIntensities = [0, 0];

  const syncBotLights = () => {
    if (botLights.length === 0) return;
    if (graphicsTier === 'low') {
      clearBotLights();
      return;
    }

    const maxActive = graphicsTier === 'medium' ? 1 : Math.min(2, botLights.length);
    const tierScale = graphicsTier === 'medium' ? 0.28 : 0.42;

    _bestBotSlots[0] = null;
    _bestBotSlots[1] = null;
    _bestBotScores[0] = -1;
    _bestBotScores[1] = -1;
    _bestBotIntensities[0] = 0;
    _bestBotIntensities[1] = 0;

    for (let i = 0; i < botSlots.length; i += 1) {
      const slot = botSlots[i];
      if (!slot.active || slot.alphaFade <= 0.04) continue;

      let distFade = 1;
      if (hasFocusPos) {
        const dx = slot.worldPos.x - _focusPos.x;
        const dz = slot.worldPos.z - _focusPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > BOT_MUZZLE_LIGHT_RANGE_SQ) continue;
        const dist = Math.sqrt(dSq);
        distFade = dist <= 14 ? 1 : Math.max(0, 1 - (dist - 14) / (BOT_MUZZLE_LIGHT_RANGE - 14));
      }

      const intensity = slot.profile.lightIntensity * tierScale * slot.alphaFade * distFade;
      if (intensity <= 0.02) continue;

      const score = intensity * distFade;
      if (score > _bestBotScores[0]) {
        _bestBotScores[1] = _bestBotScores[0];
        _bestBotSlots[1] = _bestBotSlots[0];
        _bestBotIntensities[1] = _bestBotIntensities[0];
        _bestBotScores[0] = score;
        _bestBotSlots[0] = slot;
        _bestBotIntensities[0] = intensity;
      } else if (maxActive > 1 && score > _bestBotScores[1]) {
        _bestBotScores[1] = score;
        _bestBotSlots[1] = slot;
        _bestBotIntensities[1] = intensity;
      }
    }

    for (let i = 0; i < botLights.length; i += 1) {
      const light = botLights[i];
      const enabled = i < maxActive;
      const slot = enabled ? _bestBotSlots[i] : null;
      light.visible = enabled;
      if (!slot) {
        light.intensity = 0;
        continue;
      }
      light.color.setHex(slot.profile.edgeTint);
      light.distance = Math.max(3.5, slot.profile.lightDistance * 0.72);
      light.intensity = _bestBotIntensities[i];
      light.position.set(
        slot.worldPos.x + slot.worldDir.x * 0.2,
        slot.worldPos.y + slot.worldDir.y * 0.2 + 0.08,
        slot.worldPos.z + slot.worldDir.z * 0.2
      );
    }
  };

  const acquireBotSlot = (source) => {
    for (let i = 0; i < botSlots.length; i += 1) {
      if (botSlots[i].active && botSlots[i].source === source) {
        return botSlots[i];
      }
    }
    let oldest = botSlots[0];
    for (let i = 0; i < botSlots.length; i += 1) {
      if (!botSlots[i].active) return botSlots[i];
      if (botSlots[i].timer < oldest.timer) {
        oldest = botSlots[i];
      }
    }
    return oldest;
  };

  return {
    setGraphicsPreset(presetId) {
      graphicsTier = presetId === 'low' || presetId === 'high' ? presetId : 'medium';
      syncPresetLights();
      if (graphicsTier !== 'low') {
        syncBotLights();
      }
    },

    /** Sets listener/player world position for distance-culled nearby bot illumination. */
    setFocusPosition(pos) {
      if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
        _focusPos.set(pos.x, Number.isFinite(pos.y) ? pos.y : 0, pos.z);
        hasFocusPos = true;
      }
    },

    /**
     * Triggers a weapon-specific muzzle flash locked to `source`'s live barrel tip.
     * @param {string} weaponId
     * @param {object | null} source - Player or Bot instance with `model.getMuzzleWorldTransform`
     * @param {{ isPlayer?: boolean, fallbackPos?: THREE.Vector3, fallbackDir?: THREE.Vector3, yaw?: number, preSynced?: boolean }} [options]
     */
    trigger(weaponId, source, options = {}) {
      const isPlayer = Boolean(options.isPlayer || source?.isPlayer);
      if (!isPlayer && botSlots.length === 0) return;

      const slot = isPlayer ? playerSlot : acquireBotSlot(source);
      const prof = getMuzzleFlashProfile(weaponId);

      slot.profile = prof;
      slot.duration = prof.duration;
      slot.timer = prof.duration;
      slot.roll = Math.random() * Math.PI * 2;
      slot.jitter = 0.9 + Math.random() * 0.22;
      slot.source = source || null;

      if (options.fallbackPos) {
        slot.fallbackPos.copy(options.fallbackPos);
      } else {
        slot.fallbackPos.set(0, 0, 0);
      }
      if (options.fallbackDir) {
        slot.fallbackDir.copy(options.fallbackDir).normalize();
      } else if (Number.isFinite(options.yaw)) {
        slot.fallbackDir.set(Math.sin(options.yaw), 0, Math.cos(options.yaw));
      } else {
        slot.fallbackDir.set(0, 0, 1);
      }
      slot.fallbackScale = 1;

      slot.active = true;
      slot.justTriggered = true;
      slot.group.visible = true;
      syncSlotPoseAndVisuals(slot, Boolean(options.preSynced));
      if (!isPlayer) {
        syncBotLights();
      }
    },

    /** Immediately hides any active muzzle flash bound to `source` (on weapon switch, death, reload start, etc.). */
    hideForSource(source) {
      if (!source) return;
      let hidBot = false;
      for (let i = 0; i < allSlots.length; i += 1) {
        if (allSlots[i].active && allSlots[i].source === source) {
          if (!allSlots[i].isPlayerSlot) hidBot = true;
          deactivateSlot(allSlots[i]);
        }
      }
      if (hidBot) {
        syncBotLights();
      }
    },

    /** Synchronizes active muzzle flash transform to current post-animation / post-camera barrel world matrix. */
    syncSource(source, skipMatrixUpdate = false) {
      if (!source) return;
      let syncedBot = false;
      for (let i = 0; i < allSlots.length; i += 1) {
        if (allSlots[i].active && allSlots[i].source === source) {
          if (!allSlots[i].isPlayerSlot) syncedBot = true;
          syncSlotPoseAndVisuals(allSlots[i], skipMatrixUpdate);
        }
      }
      if (syncedBot) {
        syncBotLights();
      }
    },

    update(dt, focusPos = null) {
      if (focusPos && Number.isFinite(focusPos.x) && Number.isFinite(focusPos.z)) {
        _focusPos.set(focusPos.x, Number.isFinite(focusPos.y) ? focusPos.y : 0, focusPos.z);
        hasFocusPos = true;
      }

      for (let i = 0; i < allSlots.length; i += 1) {
        const slot = allSlots[i];
        if (!slot.active) continue;
        if (slot.justTriggered) {
          slot.justTriggered = false;
          continue;
        }
        slot.timer -= dt;
        if (slot.timer <= 0) {
          deactivateSlot(slot);
        } else {
          syncSlotPoseAndVisuals(slot, slot.lastMatrixSyncFrame === currentFrameId);
        }
      }
      syncBotLights();
      currentFrameId += 1;
    },

    getActiveCount() {
      let count = 0;
      for (let i = 0; i < allSlots.length; i += 1) {
        if (allSlots[i].active) count += 1;
      }
      return count;
    },

    isLightActive() {
      return muzzleLight.visible && muzzleLight.intensity > 0;
    },

    getActiveBotLightCount() {
      let count = 0;
      for (let i = 0; i < botLights.length; i += 1) {
        if (botLights[i].visible && botLights[i].intensity > 0) {
          count += 1;
        }
      }
      return count;
    },

    dispose() {
      for (let i = 0; i < allSlots.length; i += 1) {
        const slot = allSlots[i];
        deactivateSlot(slot);
        scene.remove(slot.group);
        slot.axialMat.dispose();
        slot.starMat.dispose();
        slot.sideMat.dispose();
      }
      clearBotLights();
      for (let i = 0; i < botLights.length; i += 1) {
        scene.remove(botLights[i]);
        botLights[i].dispose?.();
      }
      scene.remove(muzzleLight);
      muzzleLight.dispose?.();
      axialGeo.dispose();
      starGeo.dispose();
      sideGeo.dispose();
      axialTex.dispose();
      starTex.dispose();
    },
  };
}
