import * as THREE from 'three';

/**
 * On-screen perf helper: estimates where the triangles of a frame go.
 * Meshes tagged with `userData.perfGroup` (terrain, trees, rocks, grass, props, water) are grouped
 * by that tag, skinned meshes count as "chars", everything else is "other" (buildings, effects...).
 * The difference between renderer.info triangles and the main-pass estimate is the shadow pass.
 * Intended to be sampled every few seconds (it walks the whole scene graph).
 */
const _frustum = new THREE.Frustum();
const _projScreen = new THREE.Matrix4();

const LABELS = {
  terrain: 'ter',
  trees: 'tree',
  rocks: 'rock',
  grass: 'grass',
  props: 'prop',
  water: 'wat',
  chars: 'char',
  other: 'oth',
};

function meshTriangles(mesh) {
  const geo = mesh.geometry;
  if (!geo) return 0;
  let n = geo.index ? geo.index.count : geo.attributes.position ? geo.attributes.position.count : 0;
  const drawCount = geo.drawRange?.count;
  if (Number.isFinite(drawCount)) n = Math.min(n, drawCount);
  let tris = n / 3;
  if (mesh.isInstancedMesh) tris *= mesh.count;
  return tris;
}

/**
 * @param {THREE.Scene} scene
 * @param {THREE.Camera} camera
 * @param {{ calls: number, triangles: number }} stats renderer.info.render of the last frame
 * @returns {string} compact text, e.g. "ter 20k · tree 80k · char 60k · shadow 90k"
 */
export function describePerfBreakdown(scene, camera, stats) {
  camera.updateMatrixWorld();
  _projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_projScreen);

  /** @type {Record<string, number>} */
  const groups = {};
  let main = 0;
  scene.traverseVisible((obj) => {
    if (!obj.isMesh) return;
    if (obj.frustumCulled && !_frustum.intersectsObject(obj)) return;
    const tris = meshTriangles(obj);
    if (tris <= 0) return;
    const key = obj.isSkinnedMesh ? 'chars' : (obj.userData && obj.userData.perfGroup) || 'other';
    groups[key] = (groups[key] || 0) + tris;
    main += tris;
  });

  const parts = Object.keys(groups)
    .sort((a, b) => groups[b] - groups[a])
    .filter((k) => groups[k] >= 1000)
    .map((k) => `${LABELS[k] || k} ${Math.round(groups[k] / 1000)}k`);

  const shadow = Math.max(0, stats.triangles - main);
  if (shadow >= 2000) parts.push(`shadow ${Math.round(shadow / 1000)}k`);
  return parts.join(' · ');
}
