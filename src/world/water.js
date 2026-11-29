import * as THREE from 'three';
import { MAP_CONFIG, getActiveWorldProfile } from './mapData.js';
import { getTerrainHeight } from './terrain.js';

/**
 * Generates a compact heightmap lookup DataTexture covering the lake domain
 * so the water shader computes shallow turquoise banks, surf foam, and
 * shoreline feathering in 1 texture fetch.
 */
function buildShoreLookupTexture(wCfg) {
  const res = wCfg.lookupRes || 128;
  const minX = wCfg.minX;
  const minZ = wCfg.minZ;
  const spanX = wCfg.maxX - minX;
  const spanZ = wCfg.maxZ - minZ;

  const data = new Uint8Array(res * res * 4);
  for (let iz = 0; iz < res; iz += 1) {
    const z = minZ + (iz / (res - 1)) * spanZ;
    for (let ix = 0; ix < res; ix += 1) {
      const x = minX + (ix / (res - 1)) * spanX;
      const h = getTerrainHeight(x, z);

      // Encode [-5.0, 5.0] -> [0, 255]
      const norm = Math.max(0, Math.min(255, Math.round(((h + 5.0) / 10.0) * 255)));
      const idx = (iz * res + ix) * 4;
      data[idx] = norm;
      data[idx + 1] = norm;
      data[idx + 2] = norm;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Computes minimum terrain height within a chunk so completely dry inland chunks
 * emit 0 water meshes and 0 fragment overdraw.
 */
function sampleChunkMinTerrainHeight(minX, minZ, sizeX, sizeZ) {
  let minH = Infinity;
  const steps = 8;
  for (let iz = 0; iz <= steps; iz += 1) {
    const z = minZ + (iz / steps) * sizeZ;
    for (let ix = 0; ix <= steps; ix += 1) {
      const x = minX + (ix / steps) * sizeX;
      const h = getTerrainHeight(x, z);
      if (h < minH) minH = h;
    }
  }
  return minH;
}

/**
 * Profile-aware lake water & shoreline renderer for Tri-Zone Basin.
 *
 * @param {{ profile?: object | null }} [options]
 */
export function createWaterPlane(options = {}) {
  const profile = options?.profile || getActiveWorldProfile();
  const wCfg = profile?.waterConfig || {
    minX: -44,
    maxX: 40,
    minZ: -94,
    maxZ: -44,
    gridX: 2,
    gridZ: 1,
    lookupRes: 128,
  };

  const minX = wCfg.minX;
  const maxX = wCfg.maxX;
  const minZ = wCfg.minZ;
  const maxZ = wCfg.maxZ;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const gridX = wCfg.gridX || 2;
  const gridZ = wCfg.gridZ || 1;
  const chunkSizeX = spanX / gridX;
  const chunkSizeZ = spanZ / gridZ;
  const waterLevel = profile?.waterLevel ?? MAP_CONFIG.waterLevel;

  const heightTex = buildShoreLookupTexture(wCfg);

  const uniforms = {
    uTime: { value: 0 },
    uSimpleMode: { value: 0 },
    uHeightTex: { value: heightTex },
    uWaterBounds: { value: new THREE.Vector4(minX, minZ, spanX, spanZ) },
    uSunDir: { value: new THREE.Vector3(84, 112, 62).normalize() },
    uFogColor: { value: new THREE.Color(0xc2ddf0) },
    uFogNear: { value: 72 },
    uFogFar: { value: 185 },
  };

  const vertexShader = /* glsl */ `
    uniform float uTime;
    uniform float uSimpleMode;
    varying vec3 vWorldPos;
    varying float vViewZ;

    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      float w1 = sin((worldPos.x + worldPos.z * 0.72) * 0.085 + uTime * 1.15);
      float w2 = cos((worldPos.x * 0.55 - worldPos.z * 0.85) * 0.065 - uTime * 0.90);
      float wave = (w1 * 0.65 + w2 * 0.35) * (0.095 - uSimpleMode * 0.055);
      worldPos.y += wave * 0.55;

      vec4 mvPosition = viewMatrix * worldPos;
      vWorldPos = worldPos.xyz;
      vViewZ = -mvPosition.z;
      gl_Position = projectionMatrix * mvPosition;
    }
  `;

  const coastalMaterial = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSimpleMode;
      uniform sampler2D uHeightTex;
      uniform vec4 uWaterBounds;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;

      varying vec3 vWorldPos;
      varying float vViewZ;

      void main() {
        vec2 hUv = clamp((vWorldPos.xz - uWaterBounds.xy) / uWaterBounds.zw, 0.0, 1.0);
        float terrainH = texture2D(uHeightTex, hUv).r * 10.0 - 5.0;
        float waterDepth = max(0.0, -terrainH);

        // Lake water palette: translucent turquoise shallows -> rich teal -> deep basin blue
        vec3 shallowCol = vec3(0.18, 0.54, 0.55);
        vec3 midCol = vec3(0.08, 0.31, 0.44);
        vec3 deepCol = vec3(0.04, 0.15, 0.27);
        vec3 baseCol = mix(shallowCol, midCol, smoothstep(0.08, 1.35, waterDepth));
        baseCol = mix(baseCol, deepCol, smoothstep(1.25, 3.25, waterDepth));

        // Animated surface wave shimmer
        float rx = sin(vWorldPos.x * 0.21 + uTime * 1.18 + cos(vWorldPos.z * 0.08) * 1.4);
        float rz = cos(vWorldPos.z * 0.19 - uTime * 0.96 + sin(vWorldPos.x * 0.07) * 1.2);
        float ripple = rx * rz;
        baseCol += vec3(0.045, 0.075, 0.085) * smoothstep(0.15, 0.95, ripple) * (1.0 - uSimpleMode * 0.45);

        // Shoreline surf & secondary gentle wash
        float foamPhase = sin(uTime * 1.45 + (vWorldPos.x + vWorldPos.z) * 0.10) * 0.11;
        float innerFoam = 1.0 - smoothstep(0.02, 0.34, abs(terrainH + 0.07 - foamPhase));
        float outerWash = (1.0 - smoothstep(0.02, 0.24, abs(terrainH + 0.58 - foamPhase * 0.8))) * 0.42 * (1.0 - uSimpleMode);
        float foam = clamp(max(innerFoam, outerWash) * (0.72 + 0.28 * ripple), 0.0, 1.0);
        baseCol = mix(baseCol, vec3(0.86, 0.93, 0.95), foam * 0.72);

        if (uSimpleMode < 0.5) {
          vec3 waterView = normalize(cameraPosition - vWorldPos);
          vec3 waterNorm = normalize(vec3(rx * 0.075, 1.0, rz * 0.075));
          vec3 waterRefl = reflect(-waterView, waterNorm);
          float sunGlint = pow(max(dot(waterRefl, uSunDir), 0.0), 42.0) * 0.42;
          float fresnel = pow(1.0 - clamp(waterView.y, 0.0, 1.0), 3.0) * 0.24;
          baseCol += vec3(0.55, 0.78, 0.92) * fresnel;
          baseCol += vec3(1.0, 0.95, 0.84) * sunGlint * (1.0 - foam * 0.7);
        }

        // Feather smoothly at wet shoreline and ramp to opaque in deep water
        float edgeFeather = 1.0 - smoothstep(0.02, 0.30, terrainH);
        float alpha = mix(0.44, 1.0, smoothstep(0.02, 2.35, waterDepth));
        alpha = max(alpha, foam * 0.80) * edgeFeather;

        float fogFactor = clamp((vViewZ - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
        vec3 finalCol = mix(baseCol, uFogColor, fogFactor);

        gl_FragColor = vec4(finalCol, clamp(alpha, 0.0, 1.0));
      }
    `,
  });

  const group = new THREE.Group();

  const highChunkGeo = new THREE.PlaneGeometry(chunkSizeX, chunkSizeZ, 14, 14);
  highChunkGeo.rotateX(-Math.PI / 2);
  const lowChunkGeo = new THREE.PlaneGeometry(chunkSizeX, chunkSizeZ, 6, 6);
  lowChunkGeo.rotateX(-Math.PI / 2);

  /** @type {Array<{ mesh: THREE.Mesh, cx: number, cz: number, radius: number }>} */
  const coastalChunks = [];
  const chunkCullRadius = Math.max(chunkSizeX, chunkSizeZ) * 0.75;

  for (let cz = 0; cz < gridZ; cz += 1) {
    const cMinZ = minZ + cz * chunkSizeZ;
    const centerZ = cMinZ + chunkSizeZ * 0.5;
    for (let cx = 0; cx < gridX; cx += 1) {
      const cMinX = minX + cx * chunkSizeX;
      const centerX = cMinX + chunkSizeX * 0.5;
      const minH = sampleChunkMinTerrainHeight(cMinX, cMinZ, chunkSizeX, chunkSizeZ);
      if (minH > 0.75) continue;

      const mesh = new THREE.Mesh(highChunkGeo, coastalMaterial);
      mesh.userData.perfGroup = 'water';
      mesh.position.set(centerX, waterLevel, centerZ);
      mesh.renderOrder = 1;
      mesh.frustumCulled = true;
      group.add(mesh);

      coastalChunks.push({
        mesh,
        cx: centerX,
        cz: centerZ,
        radius: chunkCullRadius,
      });
    }
  }

  const _cullSphere = new THREE.Sphere();

  return {
    mesh: group,
    update(elapsedTime) {
      uniforms.uTime.value = elapsedTime;
    },
    updateVisibility(_px, _pz, _altitude = 0, frustum = null) {
      for (let i = 0; i < coastalChunks.length; i += 1) {
        const c = coastalChunks[i];
        c.mesh.visible =
          !frustum || frustum.intersectsSphere(_cullSphere.set(c.cx, waterLevel, c.cz, c.radius));
      }
    },
    setSimpleMode(simple) {
      uniforms.uSimpleMode.value = simple ? 1.0 : 0.0;
      const targetGeo = simple ? lowChunkGeo : highChunkGeo;
      for (let i = 0; i < coastalChunks.length; i += 1) {
        if (coastalChunks[i].mesh.geometry !== targetGeo) {
          coastalChunks[i].mesh.geometry = targetGeo;
        }
      }
    },
    syncLighting(sunDir) {
      if (sunDir) {
        uniforms.uSunDir.value.copy(sunDir).normalize();
      }
    },
    syncFog(near, far, color) {
      uniforms.uFogNear.value = near;
      uniforms.uFogFar.value = far;
      if (color) {
        uniforms.uFogColor.value.copy(color);
      }
    },
    dispose() {
      highChunkGeo.dispose();
      lowChunkGeo.dispose();
      coastalMaterial.dispose();
      heightTex.dispose();
      for (let i = 0; i < coastalChunks.length; i += 1) {
        group.remove(coastalChunks[i].mesh);
      }
    },
  };
}
