/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getToonMat } from './characters';

export const MAP_SIZE = 3200;
export const HALF_MAP = MAP_SIZE / 2;
export const ISLAND_RADIUS = 1340;

export interface ClimbableBuilding {
  x: number;
  z: number;
  w: number;
  d: number;
  yBase: number;
  floors: number;
  floorH: number;
}

export interface WallBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

export interface TreeCollider {
  x: number;
  z: number;
  r: number;
}

export interface PoiInfo {
  name: string;
  x: number;
  y: number;
  z: number;
}

export const POIS: PoiInfo[] = [
  { name: 'Metro City', x: 0, y: 82, z: 0 },
  { name: 'Residential Area', x: -160, y: 82, z: -560 },
  { name: 'Military Base', x: 470, y: 88, z: -520 },
  { name: 'Small Village', x: -420, y: 92, z: 540 },
  { name: 'Forest', x: -340, y: 135, z: -980 },
  { name: 'Industrial Zone', x: 960, y: 84, z: -240 },
  { name: 'Harbor', x: 1180, y: 14, z: 140 },
  { name: 'South Town', x: 210, y: 55, z: 680 },
  { name: 'North Forest', x: 340, y: 138, z: -980 },
  { name: 'West Village', x: -960, y: 92, z: -260 },
];

export function getRiverHalfWidth(x: number): number {
  const absX = Math.abs(x);
  if (absX < 460) return 0;
  if (absX < 680) {
    const t = (absX - 460) / 220;
    return Math.sin(t * (Math.PI / 2)) * 56;
  }
  return 56;
}

export function isRiver(x: number, z: number): boolean {
  const hw = getRiverHalfWidth(x);
  if (hw <= 1) return false;
  const riverCenterZ = Math.sin(x * 0.0025) * 75 + 15;
  return Math.abs(z - riverCenterZ) < hw;
}

export const highlandPeaks = [
  { x: -340, z: -980, r: 360, h: 68 },
  { x: 340, z: -980, r: 360, h: 72 },
  { x: -160, z: -560, r: 280, h: 36 },
  { x: 470, z: -520, r: 300, h: 42 },
  { x: -420, z: 540, r: 340, h: 46 },
  { x: -960, z: -260, r: 300, h: 44 },
  { x: -920, z: 340, r: 290, h: 38 },
  { x: 960, z: -240, r: 310, h: 40 },
  { x: 840, z: 460, r: 280, h: 35 },
];

export const lowValleys = [
  { x: 210, z: 680, r: 320, depth: 11 },
  { x: -560, z: 160, r: 240, depth: 8 },
  { x: 560, z: -140, r: 240, depth: 8 },
];

export function getHighlandInfluence(x: number, z: number): number {
  let boost = 0;
  for (const p of highlandPeaks) {
    const dist = Math.hypot(x - p.x, z - p.z);
    if (dist < p.r) {
      const factor = Math.cos((dist / p.r) * (Math.PI / 2));
      boost += Math.pow(factor, 1.25) * p.h;
    }
  }
  return boost;
}

const roadDefinitions = [
  {
    width: 24,
    closed: true,
    points: [
      [-740, -500], [-340, -980], [0, -880], [340, -980],
      [740, -500], [840, 0], [720, 540], [0, 860],
      [-720, 540], [-840, 0],
    ],
  },
  {
    width: 22,
    closed: false,
    points: [[-740, -500], [-300, -370], [0, -370], [300, -370], [740, -500]],
  },
  {
    width: 22,
    closed: false,
    points: [[-720, 540], [-300, 370], [0, 370], [300, 370], [720, 540]],
  },
  {
    width: 24,
    closed: false,
    points: [[0, -370], [0, 0], [0, 370]],
  },
];

const roadCurves = roadDefinitions.map(
  (def) =>
    new THREE.CatmullRomCurve3(
      def.points.map((p) => new THREE.Vector3(p[0], 0, p[1])),
      def.closed,
      'catmullrom',
      0.35
    )
);

export function getRawTerrainY(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);
  if (distFromCenter > ISLAND_RADIUS) return -5;

  const hw = getRiverHalfWidth(x);
  if (hw > 0) {
    const riverCenterZ = Math.sin(x * 0.0025) * 75 + 15;
    const distToRiverAxis = Math.abs(z - riverCenterZ);
    if (distToRiverAxis < hw + 55) {
      const bankT = Math.min(1, distToRiverAxis / (hw + 55));
      if (distToRiverAxis < hw) {
        return -4.2 * (1 - Math.pow(distToRiverAxis / hw, 2));
      }
      return 3.5 + Math.pow(bankT, 1.6) * 8;
    }
  }

  if (Math.abs(x) < 330 && Math.abs(z) < 300) {
    return 12.0;
  }

  let h = 13.0 + getHighlandInfluence(x, z);

  for (const v of lowValleys) {
    const dist = Math.hypot(x - v.x, z - v.z);
    if (dist < v.r) {
      const factor = Math.cos((dist / v.r) * (Math.PI / 2));
      h -= factor * v.depth;
    }
  }

  h +=
    Math.sin(x * 0.0045) * Math.cos(z * 0.0045) * 10 +
    Math.sin(x * 0.011 + z * 0.009) * 4;

  if (distFromCenter > ISLAND_RADIUS - 150) {
    const edgeRatio = (ISLAND_RADIUS - distFromCenter) / 150;
    return Math.max(-3.5, h * Math.pow(edgeRatio, 0.85));
  }

  return Math.max(3.0, h);
}

interface RoadSample {
  x: number;
  z: number;
  y: number;
  halfW: number;
  bridge: boolean;
}

const roadSamples: RoadSample[] = [];
const roadSegments: [number, number][] = [];

roadCurves.forEach((curve, idx) => {
  const rawPts = curve.getSpacedPoints(720);
  const rawHeights = rawPts.map((pt) =>
    isRiver(pt.x, pt.z) ? 7.8 : getRawTerrainY(pt.x, pt.z)
  );

  const WIN = 10;
  const smoothedHeights = rawHeights.map((_, i) => {
    let sum = 0;
    let count = 0;
    for (let k = -WIN; k <= WIN; k++) {
      const idx2 = roadDefinitions[idx].closed
        ? (i + k + rawHeights.length) % rawHeights.length
        : Math.max(0, Math.min(rawHeights.length - 1, i + k));
      sum += rawHeights[idx2];
      count++;
    }
    return sum / count;
  });

  const base = roadSamples.length;
  rawPts.forEach((pt, i) => {
    roadSamples.push({
      x: pt.x,
      z: pt.z,
      y: smoothedHeights[i],
      halfW: roadDefinitions[idx].width * 0.5,
      bridge: isRiver(pt.x, pt.z),
    });
  });
  for (let i = 0; i < rawPts.length - 1; i++) {
    roadSegments.push([base + i, base + i + 1]);
  }
});

// 32x32 Spatial Grid for O(1) sampleRoad lookup (400x speedup on getTerrainY)
const ROAD_GRID_N = 32;
const ROAD_CELL_SIZE = MAP_SIZE / ROAD_GRID_N;
const roadSegGrid: number[][] = Array.from({ length: ROAD_GRID_N * ROAD_GRID_N }, () => []);

for (let sIdx = 0; sIdx < roadSegments.length; sIdx++) {
  const a = roadSamples[roadSegments[sIdx][0]];
  const b = roadSamples[roadSegments[sIdx][1]];
  const pad = 64;
  const minX = Math.min(a.x, b.x) - pad;
  const maxX = Math.max(a.x, b.x) + pad;
  const minZ = Math.min(a.z, b.z) - pad;
  const maxZ = Math.max(a.z, b.z) + pad;

  const gx0 = Math.max(0, Math.floor((minX + HALF_MAP) / ROAD_CELL_SIZE));
  const gx1 = Math.min(ROAD_GRID_N - 1, Math.floor((maxX + HALF_MAP) / ROAD_CELL_SIZE));
  const gz0 = Math.max(0, Math.floor((minZ + HALF_MAP) / ROAD_CELL_SIZE));
  const gz1 = Math.min(ROAD_GRID_N - 1, Math.floor((maxZ + HALF_MAP) / ROAD_CELL_SIZE));

  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      roadSegGrid[gz * ROAD_GRID_N + gx].push(sIdx);
    }
  }
}

export function sampleRoad(x: number, z: number) {
  const gx = Math.max(0, Math.min(ROAD_GRID_N - 1, Math.floor((x + HALF_MAP) / ROAD_CELL_SIZE)));
  const gz = Math.max(0, Math.min(ROAD_GRID_N - 1, Math.floor((z + HALF_MAP) / ROAD_CELL_SIZE)));
  const cellSegs = roadSegGrid[gz * ROAD_GRID_N + gx];

  if (cellSegs.length === 0) {
    return { dist: 999, y: 0, halfW: 12, bridge: false };
  }

  let bestD = Infinity;
  let y = 0;
  let halfW = 12;
  let bridge = false;
  for (let i = 0; i < cellSegs.length; i++) {
    const seg = roadSegments[cellSegs[i]];
    const a = roadSamples[seg[0]];
    const b = roadSamples[seg[1]];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const l2 = abx * abx + abz * abz || 1;
    let t = ((x - a.x) * abx + (z - a.z) * abz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dd = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dd < bestD) {
      bestD = dd;
      y = a.y + (b.y - a.y) * t;
      halfW = a.halfW;
      bridge = a.bridge && b.bridge;
    }
  }
  return { dist: Math.sqrt(bestD), y, halfW, bridge };
}

export function getRoadSurfaceY(x: number, z: number): number {
  return sampleRoad(x, z).y + 0.85;
}

// Exact terrain mesh grid cache so characters & bots align 100% flush with rendered triangles
let terrainGridSegs = 200;
let terrainHeightCache: Float32Array | null = null;

export function getExactTerrainSurfaceY(x: number, z: number): number {
  if (!terrainHeightCache) {
    return getTerrainY(x, z);
  }
  const segs = terrainGridSegs;
  const cellSize = MAP_SIZE / segs;
  const gx = Math.max(0, Math.min(segs - 0.0001, (x + HALF_MAP) / cellSize));
  const gz = Math.max(0, Math.min(segs - 0.0001, (z + HALF_MAP) / cellSize));
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const u = gx - ix;
  const v = gz - iz;
  const stride = segs + 1;
  const y00 = terrainHeightCache[iz * stride + ix];
  const y10 = terrainHeightCache[iz * stride + ix + 1];
  const y01 = terrainHeightCache[(iz + 1) * stride + ix];
  const y11 = terrainHeightCache[(iz + 1) * stride + ix + 1];

  if (u + v <= 1) {
    return y00 + u * (y10 - y00) + v * (y01 - y00);
  }
  return y11 + (1 - u) * (y01 - y11) + (1 - v) * (y10 - y11);
}

export function getTerrainY(x: number, z: number): number {
  const baseY = getRawTerrainY(x, z);
  const r = sampleRoad(x, z);
  if (r.bridge) return baseY;

  const innerClear = r.halfW + 6;
  const outerBlend = 58;
  const depressedRoadY = r.y - 1.6;

  if (r.dist <= innerClear) {
    return depressedRoadY;
  } else if (r.dist < outerBlend) {
    const t = (r.dist - innerClear) / (outerBlend - innerClear);
    const blend = t * t * (3 - 2 * t);
    return depressedRoadY * (1 - blend) + baseY * blend;
  }
  return baseY;
}

export function isNearRoad(x: number, z: number, buffer = 42): boolean {
  for (let i = 0; i < roadSamples.length; i += 2) {
    if (Math.hypot(x - roadSamples[i].x, z - roadSamples[i].z) < buffer) return true;
  }
  return false;
}

export function getBuildingClearFloorY(x: number, z: number, w: number, d: number): number {
  const samplePts = [
    [x, z],
    [x - w * 0.45, z - d * 0.45],
    [x + w * 0.45, z - d * 0.45],
    [x - w * 0.45, z + d * 0.45],
    [x + w * 0.45, z + d * 0.45],
    [x, z + d * 0.5 + 3.5],
  ];
  let maxY = getTerrainY(x, z);
  for (const [sx, sz] of samplePts) {
    maxY = Math.max(maxY, getTerrainY(sx, sz));
  }
  return maxY + 0.6;
}

function buildSmoothWaterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#38bdf8');
  grad.addColorStop(0.5, '#22d3ee');
  grad.addColorStop(1, '#38bdf8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  for (let y = 24; y < 256; y += 36) {
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.quadraticCurveTo(75, y - 6, 130, y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(145, y + 16);
    ctx.quadraticCurveTo(200, y + 10, 240, y + 16);
    ctx.stroke();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(48, 48);
  return t;
}

function buildDarkGreenIslandCanvas(): HTMLCanvasElement {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#255e2e';
  ctx.fillRect(0, 0, size, size);

  const grassGrad = ctx.createRadialGradient(size * 0.48, size * 0.48, 80, size * 0.5, size * 0.5, 520);
  grassGrad.addColorStop(0, '#2f7339');
  grassGrad.addColorStop(0.65, '#245c2d');
  grassGrad.addColorStop(1, '#1b4722');
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#9c5221';
  const dirtSpots = [
    [355, 630, 130], [315, 705, 84], [465, 665, 74],
    [535, 310, 120], [610, 380, 78], [455, 370, 68],
  ];
  dirtSpots.forEach(([px, py, r]) => {
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 2; a += 0.25) {
      const rad = r * (0.82 + Math.sin(a * 3 + px) * 0.16);
      const x = px + Math.cos(a) * rad;
      const y = py + Math.sin(a) * rad;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  });

  ctx.fillStyle = '#d9b84a';
  [-1, 1].forEach((dir) => {
    ctx.beginPath();
    for (let wx = dir * 450; Math.abs(wx) <= 1320; wx += dir * 24) {
      const hw = getRiverHalfWidth(wx) + 22;
      const cz = Math.sin(wx * 0.0025) * 75 + 15;
      const px = (wx / MAP_SIZE + 0.5) * size;
      const py = ((cz - hw) / MAP_SIZE + 0.5) * size;
      if (wx === dir * 450) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let wx = dir * 1320; Math.abs(wx) >= 450; wx -= dir * 24) {
      const hw = getRiverHalfWidth(wx) + 22;
      const cz = Math.sin(wx * 0.0025) * 75 + 15;
      const px = (wx / MAP_SIZE + 0.5) * size;
      const py = ((cz + hw) / MAP_SIZE + 0.5) * size;
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  });

  ctx.fillStyle = '#f1f5f9';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(size, 0);
  ctx.lineTo(size, 265);
  for (let x = size; x >= 0; x -= 24) {
    ctx.lineTo(x, 255 + Math.sin(x * 0.022) * 18);
  }
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 12;
  ctx.stroke();

  ctx.fillStyle = '#e5c85c';
  ctx.beginPath();
  ctx.moveTo(735, 255);
  ctx.lineTo(size, 255);
  ctx.lineTo(size, size);
  ctx.lineTo(705, size);
  for (let y = size; y >= 255; y -= 24) {
    ctx.lineTo(725 + Math.sin(y * 0.022) * 20, y);
  }
  ctx.closePath();
  ctx.fill();

  for (let gx = 0; gx < size; gx += 4) {
    for (let gy = 0; gy < size; gy += 4) {
      const wx = (gx / size - 0.5) * MAP_SIZE;
      const wz = (gy / size - 0.5) * MAP_SIZE;
      const h = getRawTerrainY(wx, wz);
      if (h > 42) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(gx, gy, 4, 4);
      } else if (h > 25) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fillRect(gx, gy, 4, 4);
      } else if (h >= 0 && h < 9) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
        ctx.fillRect(gx, gy, 4, 4);
      }
    }
  }

  ctx.strokeStyle = '#dfbe4c';
  ctx.lineWidth = 30;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, (ISLAND_RADIUS / MAP_SIZE) * size - 12, 0, Math.PI * 2);
  ctx.stroke();

  return c;
}

export interface BuildingOccluder {
  x: number;
  z: number;
  group: THREE.Group;
}

export interface BuiltMapResult {
  climbableBuildings: ClimbableBuilding[];
  placedBuildings: { x: number; z: number }[];
  wallColliders: WallBoxCollider[];
  treeColliders: TreeCollider[];
  cameraOccluders: THREE.Object3D[];
  buildingOccluders: BuildingOccluder[];
  clouds: THREE.Group[];
  staticMinimapCanvas: HTMLCanvasElement;
  waterTexture: THREE.CanvasTexture;
}

function freezeStatic(obj: THREE.Object3D) {
  obj.updateMatrixWorld(true);
  obj.traverse((child) => {
    child.matrixAutoUpdate = false;
  });
}

export function buildOriginalBattleRoyaleMap(
  scene: THREE.Scene,
  isSoftwareGl: boolean
): BuiltMapResult {
  const waterTex = buildSmoothWaterTexture();
  const islandCanvas = buildDarkGreenIslandCanvas();
  const islandTex = new THREE.CanvasTexture(islandCanvas);
  islandTex.colorSpace = THREE.SRGBColorSpace;

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000),
    new THREE.MeshLambertMaterial({ map: waterTex })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -2;
  freezeStatic(ocean);
  scene.add(ocean);

  const segs = isSoftwareGl ? 160 : 200;
  terrainGridSegs = segs;
  terrainHeightCache = new Float32Array((segs + 1) * (segs + 1));

  const terrainGeo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;

  for (let i = 0; i < tPos.count; i++) {
    const vx = tPos.getX(i);
    const vz = tPos.getZ(i);
    const vy = getTerrainY(vx, vz);
    tPos.setY(i, vy);
    terrainHeightCache[i] = vy;
  }
  terrainGeo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(
    terrainGeo,
    getToonMat(0xffffff, { map: islandTex })
  );
  terrainMesh.receiveShadow = true;
  freezeStatic(terrainMesh);
  scene.add(terrainMesh);

  // --- 3D ROADS & BRIDGES ---
  const roadMat = new THREE.MeshLambertMaterial({ color: 0x4b5563, side: THREE.DoubleSide });
  const roadSideMat = new THREE.MeshLambertMaterial({ color: 0x1e293b, side: THREE.DoubleSide });
  const curbMat = new THREE.MeshLambertMaterial({ color: 0xe5e7eb, side: THREE.DoubleSide });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
  const bridgeRailMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });

  const roadPaths: THREE.Vector3[][] = [];

  function create3DRoadBody(
    centerPts: { x: number; z: number }[],
    halfWidth: number,
    topOffset: number,
    skirtDepth: number
  ) {
    const positions: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < centerPts.length; i++) {
      const curr = centerPts[i];
      const prev = centerPts[Math.max(0, i - 1)];
      const next = centerPts[Math.min(centerPts.length - 1, i + 1)];

      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;

      const nx = -tz;
      const nz = tx;

      const lx = curr.x - nx * halfWidth;
      const lz = curr.z - nz * halfWidth;
      const rx = curr.x + nx * halfWidth;
      const rz = curr.z + nz * halfWidth;

      const topY = getRoadSurfaceY(curr.x, curr.z) + topOffset;
      const botY = topY - skirtDepth;

      positions.push(lx, topY, lz, rx, topY, rz, lx, botY, lz, rx, botY, rz);

      if (i < centerPts.length - 1) {
        const b = i * 4;
        indices.push(b, b + 1, b + 4, b + 1, b + 5, b + 4);
        indices.push(b, b + 4, b + 2, b + 2, b + 4, b + 6);
        indices.push(b + 1, b + 3, b + 5, b + 3, b + 7, b + 5);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function createFlatStripGeometry(
    centerPts: { x: number; z: number }[],
    halfWidth: number,
    yOffset: number
  ) {
    const positions: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < centerPts.length; i++) {
      const curr = centerPts[i];
      const prev = centerPts[Math.max(0, i - 1)];
      const next = centerPts[Math.min(centerPts.length - 1, i + 1)];

      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;

      const nx = -tz;
      const nz = tx;

      const lx = curr.x - nx * halfWidth;
      const lz = curr.z - nz * halfWidth;
      const rx = curr.x + nx * halfWidth;
      const rz = curr.z + nz * halfWidth;

      const wy = getRoadSurfaceY(curr.x, curr.z) + yOffset;
      positions.push(lx, wy, lz, rx, wy, rz);

      if (i < centerPts.length - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  const cameraOccluders: THREE.Object3D[] = [];
  const buildingOccluders: BuildingOccluder[] = [];

  const roadGeos: THREE.BufferGeometry[] = [];
  const curbGeos: THREE.BufferGeometry[] = [];
  const dashGeos: THREE.BufferGeometry[] = [];
  const pierGeos: THREE.BufferGeometry[] = [];
  const railGeos: THREE.BufferGeometry[] = [];

  const bakeMesh = (mesh: THREE.Mesh) => {
    mesh.updateMatrix();
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(mesh.matrix);
    mesh.geometry.dispose();
    return g;
  };

  roadCurves.forEach((curve, idx) => {
    const width = roadDefinitions[idx].width;
    const steps = Math.max(180, Math.ceil(curve.getLength() / 8));
    const pts = curve.getPoints(steps);
    roadPaths.push(pts);

    const roadBodyGeo = create3DRoadBody(pts, width * 0.5, 0, 2.4);
    roadGeos.push(roadBodyGeo.index ? roadBodyGeo.toNonIndexed() : roadBodyGeo);
    if (roadBodyGeo.index) roadBodyGeo.dispose();

    const leftCurbPts: { x: number; z: number }[] = [];
    const rightCurbPts: { x: number; z: number }[] = [];
    for (let i = 0; i < pts.length; i++) {
      const curr = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const nx = -tz;
      const nz = tx;
      leftCurbPts.push({ x: curr.x - nx * (width * 0.5 + 0.65), z: curr.z - nz * (width * 0.5 + 0.65) });
      rightCurbPts.push({ x: curr.x + nx * (width * 0.5 + 0.65), z: curr.z + nz * (width * 0.5 + 0.65) });
    }
    const lcGeo = create3DRoadBody(leftCurbPts, 0.75, 0.22, 2.5);
    const rcGeo = create3DRoadBody(rightCurbPts, 0.75, 0.22, 2.5);
    curbGeos.push(lcGeo.index ? lcGeo.toNonIndexed() : lcGeo);
    curbGeos.push(rcGeo.index ? rcGeo.toNonIndexed() : rcGeo);
    if (lcGeo.index) lcGeo.dispose();
    if (rcGeo.index) rcGeo.dispose();

    for (let i = 0; i < pts.length - 3; i += 5) {
      const dashPts = [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]];
      const dGeo = createFlatStripGeometry(dashPts, 0.55, 0.16);
      dashGeos.push(dGeo.index ? dGeo.toNonIndexed() : dGeo);
      if (dGeo.index) dGeo.dispose();
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      if (isRiver(p1.x, p1.z) || isRiver(p2.x, p2.z)) {
        const mx = (p1.x + p2.x) / 2;
        const mz = (p1.z + p2.z) / 2;
        const len = Math.hypot(p2.x - p1.x, p2.z - p1.z) + 1.2;
        const angle = Math.atan2(p2.x - p1.x, p2.z - p1.z);
        const yBridge = getRoadSurfaceY(mx, mz);

        if (i % 10 === 0) {
          const deckBottom = yBridge - 2.4;
          const pierH = deckBottom + 4.6;
          const pier = new THREE.Mesh(new THREE.BoxGeometry(width * 0.55, pierH, 3.2), roadSideMat);
          pier.position.set(mx, deckBottom - pierH / 2, mz);
          pier.rotation.y = angle;
          pierGeos.push(bakeMesh(pier));
        }

        [-width * 0.5 - 0.5, width * 0.5 + 0.5].forEach((offset) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, len), bridgeRailMat);
          const perpX = Math.cos(angle) * offset;
          const perpZ = -Math.sin(angle) * offset;
          rail.position.set(mx + perpX, yBridge + 1.2, mz + perpZ);
          rail.rotation.y = angle;
          railGeos.push(bakeMesh(rail));
        });
      }
    }
  });

  const addMergedStatic = (geos: THREE.BufferGeometry[], mat: THREE.Material, receiveShadow = false) => {
    if (geos.length === 0) return;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = receiveShadow;
    freezeStatic(mesh);
    scene.add(mesh);
  };

  addMergedStatic(roadGeos, roadMat, true);
  addMergedStatic(curbGeos, curbMat);
  addMergedStatic(dashGeos, lineMat);
  addMergedStatic(pierGeos, roadSideMat);
  addMergedStatic(railGeos, bridgeRailMat);

  // --- BUILDINGS WITH FULL INTERIORS & WALL COLLIDERS ---
  const climbableBuildings: ClimbableBuilding[] = [];
  const placedBuildings: { x: number; z: number }[] = [];
  const wallColliders: WallBoxCollider[] = [];
  const matCache = new Map<string, THREE.MeshLambertMaterial>();

  function getMat(color: number, doubleSide = true) {
    return getToonMat(color, { doubleSide });
  }

  const floorMat = getMat(0x475569);
  const rampMat = getMat(0xfacc15);

  function buildVariedSideWall(
    group: THREE.Group,
    wx: number,
    curY: number,
    floorH: number,
    d: number,
    thick: number,
    wallMat: THREE.Material,
    frameMat: THREE.Material,
    styleIndex: number
  ) {
    if (styleIndex === 0) {
      const winGap = d * 0.44;
      const segD = (d - winGap) / 2;

      const s1 = new THREE.Mesh(new THREE.BoxGeometry(thick, floorH, segD), wallMat);
      s1.position.set(wx, curY + floorH / 2, -d / 2 + segD / 2);
      group.add(s1);

      const s2 = new THREE.Mesh(new THREE.BoxGeometry(thick, floorH, segD), wallMat);
      s2.position.set(wx, curY + floorH / 2, d / 2 - segD / 2);
      group.add(s2);

      const sill = new THREE.Mesh(new THREE.BoxGeometry(thick, 2.3, winGap), wallMat);
      sill.position.set(wx, curY + 1.15, 0);
      group.add(sill);

      const header = new THREE.Mesh(new THREE.BoxGeometry(thick + 0.35, 1.4, winGap + 0.6), frameMat);
      header.position.set(wx, curY + floorH - 0.7, 0);
      group.add(header);
    } else if (styleIndex === 1) {
      const winW = d * 0.22;
      const pillarW = (d - winW * 2) / 3;
      const positionsZ = [-d / 2 + pillarW / 2, 0, d / 2 - pillarW / 2];
      positionsZ.forEach((pz) => {
        const p = new THREE.Mesh(new THREE.BoxGeometry(thick, floorH, pillarW), wallMat);
        p.position.set(wx, curY + floorH / 2, pz);
        group.add(p);
      });

      const winCenters = [-d / 2 + pillarW + winW / 2, d / 2 - pillarW - winW / 2];
      winCenters.forEach((wz) => {
        const bot = new THREE.Mesh(new THREE.BoxGeometry(thick, 2.6, winW), wallMat);
        bot.position.set(wx, curY + 1.3, wz);
        group.add(bot);

        const top = new THREE.Mesh(new THREE.BoxGeometry(thick, 1.6, winW), frameMat);
        top.position.set(wx, curY + floorH - 0.8, wz);
        group.add(top);
      });
    } else if (styleIndex === 2) {
      const solidD = d * 0.52;
      const openD = d - solidD;

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(thick, floorH, solidD), wallMat);
      backWall.position.set(wx, curY + floorH / 2, -d / 2 + solidD / 2);
      group.add(backWall);

      const cornerCol = new THREE.Mesh(new THREE.BoxGeometry(thick + 0.25, floorH, 1.6), frameMat);
      cornerCol.position.set(wx, curY + floorH / 2, d / 2 - 0.8);
      group.add(cornerCol);

      const lowRail = new THREE.Mesh(new THREE.BoxGeometry(thick, 2.2, openD - 1.6), wallMat);
      lowRail.position.set(wx, curY + 1.1, d / 2 - 1.6 - (openD - 1.6) / 2);
      group.add(lowRail);

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(thick + 0.25, 1.3, openD), frameMat);
      lintel.position.set(wx, curY + floorH - 0.65, d / 2 - openD / 2);
      group.add(lintel);
    } else {
      const winW = d * 0.16;
      const colW = (d - winW * 3) / 4;
      for (let k = 0; k < 4; k++) {
        const cz = -d / 2 + colW / 2 + k * (colW + winW);
        const col = new THREE.Mesh(new THREE.BoxGeometry(thick, floorH, colW), wallMat);
        col.position.set(wx, curY + floorH / 2, cz);
        group.add(col);
      }
      for (let k = 0; k < 3; k++) {
        const wz = -d / 2 + colW + winW / 2 + k * (colW + winW);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(thick, 1.8, winW), frameMat);
        sill.position.set(wx, curY + 0.9, wz);
        group.add(sill);

        const top = new THREE.Mesh(new THREE.BoxGeometry(thick, 1.2, winW), wallMat);
        top.position.set(wx, curY + floorH - 0.6, wz);
        group.add(top);
      }
    }
  }

  function createClimbableBuilding(
    x: number,
    z: number,
    w: number,
    d: number,
    wallColor: number,
    accentColor: number,
    floors = 1,
    windowStyle = 0
  ) {
    if (isRiver(x, z)) return;
    const floorH = 8.5;
    const yBase = getBuildingClearFloorY(x, z, w, d);
    const group = new THREE.Group();
    const thick = 1.4;
    const doorW = Math.min(9.0, w * 0.38);
    const doorH = 7.2;

    const wallMat = getMat(wallColor);
    const roofMat = getMat(accentColor);

    const foundation = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 18, d + 1.4), floorMat);
    foundation.position.y = -9.0;
    foundation.receiveShadow = true;
    group.add(foundation);

    const groundSlab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4), floorMat);
    groundSlab.position.y = 0.25;
    groundSlab.receiveShadow = true;
    group.add(groundSlab);

    const entryRamp = new THREE.Mesh(new THREE.BoxGeometry(doorW + 2.4, 0.5, 5.2), rampMat);
    entryRamp.position.set(0, 0.2, d / 2 + 2.2);
    entryRamp.rotation.x = 0.1;
    group.add(entryRamp);

    const totalWallH = floors * floorH;
    const minBuildingY = yBase + 0.5;
    const maxBuildingY = yBase + 0.5 + totalWallH;

    // Register exterior wall colliders (leaving front ground doorway open!)
    // Back wall
    wallColliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z - d / 2 + thick,
      minY: minBuildingY,
      maxY: maxBuildingY,
    });
    // Left wall
    wallColliders.push({
      minX: x - w / 2,
      maxX: x - w / 2 + thick,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      minY: minBuildingY,
      maxY: maxBuildingY,
    });
    // Right wall
    wallColliders.push({
      minX: x + w / 2 - thick,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      minY: minBuildingY,
      maxY: maxBuildingY,
    });
    // Front wall split around doorway on ground floor + full front rail on upper floors
    const sideW = (w - doorW) / 2;
    wallColliders.push({
      minX: x - w / 2,
      maxX: x - doorW / 2,
      minZ: z + d / 2 - thick,
      maxZ: z + d / 2,
      minY: minBuildingY,
      maxY: maxBuildingY,
    });
    wallColliders.push({
      minX: x + doorW / 2,
      maxX: x + w / 2,
      minZ: z + d / 2 - thick,
      maxZ: z + d / 2,
      minY: minBuildingY,
      maxY: maxBuildingY,
    });
    if (floors > 1) {
      wallColliders.push({
        minX: x - doorW / 2,
        maxX: x + doorW / 2,
        minZ: z + d / 2 - thick,
        maxZ: z + d / 2,
        minY: minBuildingY + floorH,
        maxY: maxBuildingY,
      });
    }

    for (let f = 0; f < floors; f++) {
      const curY = 0.5 + f * floorH;

      if (windowStyle % 2 === 0) {
        const back = new THREE.Mesh(new THREE.BoxGeometry(w, floorH, thick), wallMat);
        back.position.set(0, curY + floorH / 2, -d / 2 + thick / 2);
        back.castShadow = !isSoftwareGl && f < 2;
        group.add(back);
      } else {
        const bGap = w * 0.32;
        const bSide = (w - bGap) / 2;
        const bL = new THREE.Mesh(new THREE.BoxGeometry(bSide, floorH, thick), wallMat);
        bL.position.set(-bGap / 2 - bSide / 2, curY + floorH / 2, -d / 2 + thick / 2);
        group.add(bL);

        const bR = new THREE.Mesh(new THREE.BoxGeometry(bSide, floorH, thick), wallMat);
        bR.position.set(bGap / 2 + bSide / 2, curY + floorH / 2, -d / 2 + thick / 2);
        group.add(bR);

        const bSill = new THREE.Mesh(new THREE.BoxGeometry(bGap, 3.0, thick), roofMat);
        bSill.position.set(0, curY + 1.5, -d / 2 + thick / 2);
        group.add(bSill);
      }

      buildVariedSideWall(group, -w / 2 + thick / 2, curY, floorH, d, thick, wallMat, roofMat, windowStyle);
      buildVariedSideWall(group, w / 2 - thick / 2, curY, floorH, d, thick, wallMat, roofMat, windowStyle);

      if (f === 0) {
        const frontL = new THREE.Mesh(new THREE.BoxGeometry(sideW, floorH, thick), wallMat);
        frontL.position.set(-doorW / 2 - sideW / 2, curY + floorH / 2, d / 2 - thick / 2);
        group.add(frontL);

        const frontR = new THREE.Mesh(new THREE.BoxGeometry(sideW, floorH, thick), wallMat);
        frontR.position.set(doorW / 2 + sideW / 2, curY + floorH / 2, d / 2 - thick / 2);
        group.add(frontR);

        const topDoor = new THREE.Mesh(new THREE.BoxGeometry(doorW, floorH - doorH, thick), roofMat);
        topDoor.position.set(0, curY + floorH - (floorH - doorH) / 2, d / 2 - thick / 2);
        group.add(topDoor);
      } else {
        if (windowStyle === 0 || windowStyle === 2) {
          const balcony = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, thick), roofMat);
          balcony.position.set(0, curY + 1.2, d / 2 - thick / 2);
          group.add(balcony);
        } else {
          const fWinW = w * 0.26;
          const fPilW = (w - fWinW * 2) / 3;
          [-w / 2 + fPilW / 2, 0, w / 2 - fPilW / 2].forEach((px) => {
            const fp = new THREE.Mesh(new THREE.BoxGeometry(fPilW, floorH, thick), wallMat);
            fp.position.set(px, curY + floorH / 2, d / 2 - thick / 2);
            group.add(fp);
          });
          [-w / 2 + fPilW + fWinW / 2, w / 2 - fPilW - fWinW / 2].forEach((fx) => {
            const fs = new THREE.Mesh(new THREE.BoxGeometry(fWinW, 2.3, thick), roofMat);
            fs.position.set(fx, curY + 1.15, d / 2 - thick / 2);
            group.add(fs);
          });
        }
      }

      const nextY = curY + floorH;
      const mainSlabW = w * 0.64;
      const mainSlab = new THREE.Mesh(new THREE.BoxGeometry(mainSlabW, 0.8, d - 1.6), floorMat);
      mainSlab.position.set(-w / 2 + mainSlabW / 2 + 0.8, nextY, 0);
      group.add(mainSlab);

      const sideSlabW = w - mainSlabW - 1.6;
      const frontSideSlab = new THREE.Mesh(new THREE.BoxGeometry(sideSlabW, 0.8, d * 0.42), floorMat);
      frontSideSlab.position.set(w / 2 - sideSlabW / 2 - 0.8, nextY, d * 0.26);
      group.add(frontSideSlab);

      const stairZoneD = d * 0.54;
      const rampLen = Math.hypot(stairZoneD, floorH);
      const rampAngle = Math.atan2(floorH, stairZoneD);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(sideSlabW - 0.6, 0.55, rampLen), rampMat);
      ramp.position.set(w / 2 - sideSlabW / 2 - 0.8, curY + floorH / 2, -d * 0.14);
      ramp.rotation.x = rampAngle;
      group.add(ramp);
    }

    const roofY = 0.5 + floors * floorH;
    const railH = 2.6;
    const rBack = new THREE.Mesh(new THREE.BoxGeometry(w + 1, railH, 1.2), roofMat);
    rBack.position.set(0, roofY + railH / 2, -d / 2);
    group.add(rBack);

    const rFront = rBack.clone();
    rFront.position.z = d / 2;
    group.add(rFront);

    const rLeft = new THREE.Mesh(new THREE.BoxGeometry(1.2, railH, d + 1), roofMat);
    rLeft.position.set(-w / 2, roofY + railH / 2, 0);
    group.add(rLeft);

    const rRight = rLeft.clone();
    rRight.position.x = w / 2;
    group.add(rRight);

    // Merge child meshes by material inside this building (~50 draw calls -> 4 draw calls)
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (let i = 0; i < group.children.length; i++) {
      const child = group.children[i] as THREE.Mesh;
      if (!child.isMesh) continue;
      const mat = child.material as THREE.Material;
      let list = buckets.get(mat);
      if (!list) {
        list = [];
        buckets.set(mat, list);
      }
      list.push(bakeMesh(child));
    }
    group.clear();
    buckets.forEach((geos, mat) => {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) return;
      const m = new THREE.Mesh(merged, mat);
      m.receiveShadow = mat === floorMat || mat === wallMat;
      m.castShadow = !isSoftwareGl && mat === wallMat;
      group.add(m);
    });

    group.position.set(x, yBase, z);
    freezeStatic(group);
    scene.add(group);

    cameraOccluders.push(group);
    buildingOccluders.push({ x, z, group });
    climbableBuildings.push({ x, z, w, d, yBase, floors, floorH });
  }

  function canPlaceBuilding(x: number, z: number, minGap = 48): boolean {
    if (Math.hypot(x, z) > ISLAND_RADIUS - 75) return false;
    if (isRiver(x, z) || isNearRoad(x, z, 42)) return false;
    for (const b of placedBuildings) {
      if (Math.hypot(x - b.x, z - b.z) < minGap) return false;
    }
    placedBuildings.push({ x, z });
    return true;
  }

  // 1. METRO CITY
  const metroCoords = [
    [-220, -210], [-145, -210], [-70, -210], [70, -210], [145, -210], [220, -210],
    [-220, -105], [-145, -105], [-70, -105], [70, -105], [145, -105], [220, -105],
    [-220, 105], [-145, 105], [-70, 105], [70, 105], [145, 105], [220, 105],
    [-220, 210], [-145, 210], [-70, 210], [70, 210], [145, 210], [220, 210],
  ];
  const metroPalettes = [
    [0xf8fafc, 0x2563eb], [0xe2e8f0, 0xf59e0b],
    [0xf1f5f9, 0x0284c7], [0xe0f2fe, 0x1d4ed8],
    [0xfef3c7, 0xd97706], [0xf8fafc, 0x0f766e],
  ];
  metroCoords.forEach(([mx, mz], idx) => {
    if (canPlaceBuilding(mx, mz, 56)) {
      const pal = metroPalettes[idx % metroPalettes.length];
      const winStyle = (idx * 3 + Math.floor(idx / 3)) % 4;
      createClimbableBuilding(mx, mz, 40, 36, pal[0], pal[1], 7, winStyle);
    }
  });

  // 2. Town Clusters
  function populateTownCluster(
    cx: number,
    cz: number,
    cols: number,
    rows: number,
    spacingX: number,
    spacingZ: number,
    palettes: number[][]
  ) {
    let count = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const jitterX = Math.sin(r * 7 + c * 3) * 8;
        const jitterZ = Math.cos(r * 5 + c * 11) * 8;
        const bx = cx + (c - (cols - 1) / 2) * spacingX + jitterX;
        const bz = cz + (r - (rows - 1) / 2) * spacingZ + jitterZ;

        if (canPlaceBuilding(bx, bz, 48)) {
          const floors = ((r * 3 + c * 5 + count) % 4) + 1;
          const pal = palettes[(r + c + count) % palettes.length];
          const winStyle = (r * 2 + c * 3 + count) % 4;
          const w = 28 + (floors % 2) * 4;
          const d = 26 + ((r + c) % 2) * 4;
          createClimbableBuilding(bx, bz, w, d, pal[0], pal[1], floors, winStyle);
          count++;
        }
      }
    }
  }

  populateTownCluster(-160, -560, 5, 4, 62, 58, [
    [0xf8fafc, 0x2563eb], [0xe0f2fe, 0x1d4ed8], [0xfef08a, 0xd97706], [0xf1f5f9, 0x0284c7],
  ]);
  populateTownCluster(470, -520, 5, 4, 62, 58, [
    [0xfed7aa, 0xc2410c], [0xfef3c7, 0xb45309], [0xf8fafc, 0xd97706], [0xe2e8f0, 0x475569],
  ]);
  populateTownCluster(-420, 540, 5, 5, 62, 58, [
    [0xdc2626, 0x7f1d1d], [0xb91c1c, 0xfacc15], [0xea580c, 0x7c2d12], [0xfca5a5, 0x991b1b],
  ]);
  populateTownCluster(-290, -960, 5, 3, 64, 58, [
    [0x92400e, 0xe0f2fe], [0x78350f, 0xbae6fd], [0xf8fafc, 0x38bdf8], [0xcbd5e1, 0x0284c7],
  ]);
  populateTownCluster(290, -960, 5, 3, 64, 58, [
    [0xcbd5e1, 0x38bdf8], [0xf8fafc, 0x2563eb], [0x92400e, 0xf8fafc], [0xe0f2fe, 0x0369a1],
  ]);
  populateTownCluster(960, -240, 4, 5, 66, 60, [
    [0x2563eb, 0xfacc15], [0xdc2626, 0xfde047], [0xd97706, 0x78350f], [0x0f766e, 0xfacc15],
  ]);
  populateTownCluster(210, 680, 5, 4, 62, 58, [
    [0xfef3c7, 0xdc2626], [0xbae6fd, 0x2563eb], [0xf8fafc, 0x16a34a], [0xfde68a, 0xd97706],
  ]);
  populateTownCluster(-940, -240, 4, 4, 64, 60, [
    [0xfde68a, 0xb45309], [0xf8fafc, 0x16a34a], [0xe0f2fe, 0x2563eb], [0xfef08a, 0xca8a04],
  ]);
  populateTownCluster(-940, 260, 4, 4, 64, 60, [
    [0xf8fafc, 0x16a34a], [0xfde68a, 0xb45309], [0xfed7aa, 0xea580c], [0xe2e8f0, 0x334155],
  ]);

  // --- CARTOON LOW POLY TREES & ENVIRONMENTAL PROPS (MERGED BY MATERIAL FOR 60FPS) ---
  const trunkMat = getToonMat(0x7c3f12);
  const leafDarkGreenMat = getToonMat(0x22c55e);
  const leafHighlandMat = getToonMat(0x16a34a);
  const pineSnowMat = getToonMat(0x0d9488);
  const snowCapMat = getToonMat(0xf8fafc);
  const cactusMat = getToonMat(0x22c55e);
  const grassTuftMat = getToonMat(0x4ade80, { doubleSide: true });
  const rockMat = getToonMat(0x94a3b8);
  const fenceWhiteMat = getToonMat(0xf8fafc);
  const fenceWoodMat = getToonMat(0xb45309);
  const lampPostMat = getToonMat(0x334155);
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const binMat = getToonMat(0x0284c7);
  const signRedMat = getToonMat(0xef4444);
  const propRedMat = getToonMat(0xef4444);
  const propBlueMat = getToonMat(0x2563eb);
  const propYellowMat = getToonMat(0xfacc15);
  const propOliveMat = getToonMat(0x4d7c0f);

  const treeColliders: TreeCollider[] = [];
  const treeBuckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  function addTreePart(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    wx: number,
    wy: number,
    wz: number,
    rz = 0,
    ry = 0
  ) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (rz !== 0) g.rotateZ(rz);
    if (ry !== 0) g.rotateY(ry);
    g.translate(wx, wy, wz);
    geo.dispose();
    let list = treeBuckets.get(mat);
    if (!list) {
      list = [];
      treeBuckets.set(mat, list);
    }
    list.push(g);
  }

  function isNearBuilding(x: number, z: number) {
    for (const b of placedBuildings) {
      if (Math.hypot(x - b.x, z - b.z) < 42) return true;
    }
    return false;
  }

  function spawnTree(x: number, z: number, idx = 0) {
    if (Math.abs(x) < 280 && Math.abs(z) < 270) return;
    if (
      Math.hypot(x, z) > ISLAND_RADIUS - 70 ||
      isRiver(x, z) ||
      isNearRoad(x, z, 38) ||
      isNearBuilding(x, z)
    )
      return;

    const y = getExactTerrainSurfaceY(x, z) - 1.2;
    const highlandBoost = getHighlandInfluence(x, z);
    const tallScale = highlandBoost > 20 ? 1.5 + Math.min(0.6, highlandBoost / 90) : 1.15;

    if (z < -680 || highlandBoost > 48) {
      const trunkH = 20 * tallScale;
      addTreePart(new THREE.CylinderGeometry(2.2, 3.4, trunkH, 7), trunkMat, x, y + trunkH / 2, z);
      addTreePart(new THREE.ConeGeometry(14, 22, 8), pineSnowMat, x, y + trunkH * 0.72, z);
      addTreePart(new THREE.ConeGeometry(11, 18, 8), pineSnowMat, x, y + trunkH * 1.02, z);
      addTreePart(new THREE.ConeGeometry(8, 14, 8), snowCapMat, x, y + trunkH * 1.28, z);
    } else if (x > 620 && z > -680) {
      const h = 26 * tallScale;
      addTreePart(new THREE.CylinderGeometry(2.8, 3.2, h, 8), cactusMat, x, y + h / 2, z);
      addTreePart(new THREE.CylinderGeometry(1.8, 1.8, 10, 8), cactusMat, x + 4.0, y + h * 0.6, z, -Math.PI / 3);
    } else if (idx % 3 === 0) {
      // Cartoon Lollipop Puff Tree
      const trunkH = 16 * tallScale;
      addTreePart(new THREE.CylinderGeometry(2.0, 3.2, trunkH, 7), trunkMat, x, y + trunkH / 2, z);
      addTreePart(
        new THREE.IcosahedronGeometry(12.5 * Math.min(1.3, tallScale), 1),
        leafDarkGreenMat,
        x,
        y + trunkH + 5,
        z
      );
    } else {
      const trunkH = 18 * tallScale;
      addTreePart(new THREE.CylinderGeometry(2.2, 3.5, trunkH, 7), trunkMat, x, y + trunkH / 2, z);
      addTreePart(
        new THREE.DodecahedronGeometry(13 * Math.min(1.3, tallScale), 1),
        highlandBoost > 15 ? leafHighlandMat : leafDarkGreenMat,
        x,
        y + trunkH + 4,
        z
      );
      addTreePart(
        new THREE.DodecahedronGeometry(9.8 * Math.min(1.25, tallScale), 1),
        leafDarkGreenMat,
        x + 4.5,
        y + trunkH + 10,
        z + 2.5
      );
    }

    treeColliders.push({ x, z, r: 3.8 });
  }

  for (let i = 0; i < 420; i++) {
    const angle = (i * 2.39996) % (Math.PI * 2);
    const rad = 280 + ((i * 31.7) % (ISLAND_RADIUS - 360));
    spawnTree(Math.cos(angle) * rad, Math.sin(angle) * rad, i);
  }

  highlandPeaks.forEach((peak, pIdx) => {
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2 + peak.x * 0.01;
      const r = 45 + ((k * 37) % Math.max(80, peak.r - 85));
      spawnTree(peak.x + Math.cos(a) * r, peak.z + Math.sin(a) * r, pIdx + k);
    }
  });

  // Low-Poly Rocks (Tactical Cover) & Cartoon Grass Tufts
  for (let i = 0; i < 95; i++) {
    const a = i * 1.618 * Math.PI * 2;
    const rad = 290 + ((i * 47.3) % (ISLAND_RADIUS - 360));
    const rx = Math.cos(a) * rad;
    const rz = Math.sin(a) * rad;
    if (isRiver(rx, rz) || isNearRoad(rx, rz, 34) || isNearBuilding(rx, rz)) continue;
    const ry = getExactTerrainSurfaceY(rx, rz);
    const scale = 2.8 + (i % 4) * 1.1;
    addTreePart(new THREE.DodecahedronGeometry(scale, 0), rockMat, rx, ry + scale * 0.45, rz, 0, i * 0.7);
    treeColliders.push({ x: rx, z: rz, r: scale * 0.85 });
  }

  for (let i = 0; i < 200; i++) {
    const a = i * 2.13 * Math.PI * 2;
    const rad = 160 + ((i * 29.1) % (ISLAND_RADIUS - 240));
    const gx = Math.cos(a) * rad;
    const gz = Math.sin(a) * rad;
    if (isRiver(gx, gz) || isNearRoad(gx, gz, 24) || isNearBuilding(gx, gz)) continue;
    const gy = getExactTerrainSurfaceY(gx, gz);
    addTreePart(new THREE.ConeGeometry(1.1, 2.8, 4), grassTuftMat, gx, gy + 1.1, gz, 0.15, i * 0.5);
    addTreePart(new THREE.ConeGeometry(0.9, 2.4, 4), grassTuftMat, gx + 1.2, gy + 0.9, gz + 0.8, -0.18, i * 1.1);
  }

  // Street Lamps, Road Signs & Trash Bins along main roads
  for (let i = 10; i < roadSamples.length; i += 44) {
    const s = roadSamples[i];
    if (s.bridge || Math.hypot(s.x, s.z) > ISLAND_RADIUS - 90) continue;
    const prev = roadSamples[Math.max(0, i - 1)];
    let tx = s.x - prev.x;
    let tz = s.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const side = (i / 44) % 2 === 0 ? 1 : -1;
    const ox = s.x + -tz * (s.halfW + 3.2) * side;
    const oz = s.z + tx * (s.halfW + 3.2) * side;
    const oy = getExactTerrainSurfaceY(ox, oz);

    // Cartoon Street Lamp
    addTreePart(new THREE.CylinderGeometry(0.32, 0.45, 11, 6), lampPostMat, ox, oy + 5.5, oz);
    addTreePart(new THREE.SphereGeometry(0.95, 7, 6), lampBulbMat, ox, oy + 11.4, oz);

    // Trash Bin next to every 2nd lamp
    if (i % 88 === 10) {
      addTreePart(new THREE.CylinderGeometry(0.85, 0.72, 2.2, 8), binMat, ox + tx * 2.6, oy + 1.1, oz + tz * 2.6);
    } else {
      // Cartoon Road Sign
      addTreePart(new THREE.CylinderGeometry(0.2, 0.2, 5.2, 6), lampPostMat, ox - tx * 3.0, oy + 2.6, oz - tz * 3.0);
      addTreePart(new THREE.BoxGeometry(2.2, 1.8, 0.3), signRedMat, ox - tx * 3.0, oy + 5.4, oz - tz * 3.0);
    }
  }

  // Area-Specific Landmarks (Industrial Containers, Military Barricades, Residential Fences, Harbor Pier!)
  // A) Industrial Zone (Cargo East ~960, -240): Colorful Low Poly Shipping Containers
  [
    { x: 910, z: -290, c: propRedMat, ry: 0.1 },
    { x: 995, z: -185, c: propBlueMat, ry: 1.57 },
    { x: 925, z: -155, c: propYellowMat, ry: 0 },
    { x: 1010, z: -280, c: propRedMat, ry: 0.4 },
  ].forEach((ct) => {
    const cy = getExactTerrainSurfaceY(ct.x, ct.z);
    addTreePart(new THREE.BoxGeometry(8, 7.5, 18), ct.c, ct.x, cy + 3.75, ct.z, 0, ct.ry);
    treeColliders.push({ x: ct.x, z: ct.z, r: 7.5 });
  });

  // B) Military Base (~470, -520): Olive Supply Crates & Barricades
  [
    { x: 430, z: -470 },
    { x: 515, z: -565 },
    { x: 455, z: -575 },
  ].forEach((m, idx) => {
    const my = getExactTerrainSurfaceY(m.x, m.z);
    addTreePart(new THREE.BoxGeometry(7, 4.5, 7), propOliveMat, m.x, my + 2.25, m.z, 0, idx * 0.4);
    treeColliders.push({ x: m.x, z: m.z, r: 4.5 });
  });

  // C) Residential Area (-160, -560) & Small Village (-420, 540): Cartoon White & Wood Fences + Decorative Parked Cars
  [
    { x: -195, z: -520, mat: fenceWhiteMat },
    { x: -120, z: -595, mat: fenceWhiteMat },
    { x: -385, z: 505, mat: fenceWoodMat },
    { x: -455, z: 575, mat: fenceWoodMat },
  ].forEach((fn) => {
    const fy = getExactTerrainSurfaceY(fn.x, fn.z);
    addTreePart(new THREE.BoxGeometry(16, 2.4, 0.8), fn.mat, fn.x, fy + 1.2, fn.z);
  });

  // Decorative Parked Cartoon Cars
  [
    { x: -25, z: -145, c: propRedMat, ry: 0.2 },
    { x: 38, z: 145, c: propBlueMat, ry: -0.4 },
    { x: -145, z: -510, c: propYellowMat, ry: 1.2 },
  ].forEach((dc) => {
    const dy = getExactTerrainSurfaceY(dc.x, dc.z);
    addTreePart(new THREE.BoxGeometry(5.6, 2.2, 11.5), dc.c, dc.x, dy + 1.6, dc.z, 0, dc.ry);
    addTreePart(new THREE.BoxGeometry(4.8, 1.8, 5.5), snowCapMat, dc.x, dy + 3.4, dc.z, 0, dc.ry);
    treeColliders.push({ x: dc.x, z: dc.z, r: 4.8 });
  });

  // D) Harbor (East Coast ~1240..1360, z ~140): Wooden Pier + Cargo Crates
  addTreePart(new THREE.BoxGeometry(140, 2.2, 24), fenceWoodMat, 1280, 3.2, 140);
  [1230, 1270, 1310, 1345].forEach((px, idx) => {
    addTreePart(new THREE.CylinderGeometry(1.3, 1.5, 10, 7), trunkMat, px, -1.0, 129);
    addTreePart(new THREE.CylinderGeometry(1.3, 1.5, 10, 7), trunkMat, px, -1.0, 151);
    if (idx % 2 === 0) {
      addTreePart(new THREE.BoxGeometry(6.5, 5.5, 11), idx === 0 ? propBlueMat : propYellowMat, px, 7.0, 140);
    }
  });

  treeBuckets.forEach((geos, mat) => {
    addMergedStatic(geos, mat);
  });

  // --- 3D CLOUDS ---
  const clouds: THREE.Group[] = [];
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const cloudGeo = new THREE.SphereGeometry(28, 10, 10);
  for (let i = 0; i < 28; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(cloudGeo, cloudMat);
      const s = 0.85 + ((i + p) % 4) * 0.16;
      puff.scale.set(1.3 * s, 0.75 * s, 1.1 * s);
      puff.position.set((p - 1) * 28, ((i + p) % 3) * 2.5, ((p % 2) - 0.5) * 14);
      cloud.add(puff);
    }
    cloud.position.set(
      Math.sin(i * 12.7) * 1250,
      250 + (i % 5) * 12,
      Math.cos(i * 7.3) * 1250
    );
    scene.add(cloud);
    clouds.push(cloud);
  }

  // --- STATIC MINIMAP BASE CANVAS (512x512 for crisp fullscreen tactical map) ---
  const staticMinimapCanvas = document.createElement('canvas');
  staticMinimapCanvas.width = 512;
  staticMinimapCanvas.height = 512;
  const mCtx = staticMinimapCanvas.getContext('2d')!;
  const w = 512;
  const h = 512;
  mCtx.fillStyle = '#38bdf8';
  mCtx.fillRect(0, 0, w, h);

  mCtx.save();
  mCtx.beginPath();
  mCtx.arc(w / 2, h / 2, (ISLAND_RADIUS / MAP_SIZE) * w, 0, Math.PI * 2);
  mCtx.clip();
  mCtx.drawImage(islandCanvas, 0, 0, w, h);

  mCtx.fillStyle = '#38bdf8';
  [-1, 1].forEach((dir) => {
    mCtx.beginPath();
    for (let wx = dir * 460; Math.abs(wx) <= HALF_MAP; wx += dir * 24) {
      const hw = getRiverHalfWidth(wx);
      const cz = Math.sin(wx * 0.0025) * 75 + 15;
      const mx = (wx / MAP_SIZE + 0.5) * w;
      const my = ((cz - hw) / MAP_SIZE + 0.5) * h;
      if (wx === dir * 460) mCtx.moveTo(mx, my);
      else mCtx.lineTo(mx, my);
    }
    for (let wx = dir * HALF_MAP; Math.abs(wx) >= 460; wx -= dir * 24) {
      const hw = getRiverHalfWidth(wx);
      const cz = Math.sin(wx * 0.0025) * 75 + 15;
      const mx = (wx / MAP_SIZE + 0.5) * w;
      const my = ((cz + hw) / MAP_SIZE + 0.5) * h;
      mCtx.lineTo(mx, my);
    }
    mCtx.closePath();
    mCtx.fill();
  });

  mCtx.fillStyle = 'rgba(15, 23, 42, 0.62)';
  placedBuildings.forEach((b) => {
    const bx = (b.x / MAP_SIZE + 0.5) * w;
    const by = (b.z / MAP_SIZE + 0.5) * h;
    mCtx.fillRect(bx - 2.5, by - 2.5, 5, 5);
  });

  mCtx.strokeStyle = '#4b5563';
  mCtx.lineWidth = 6;
  roadPaths.forEach((pts) => {
    mCtx.beginPath();
    pts.forEach((p, idx) => {
      const mx = (p.x / MAP_SIZE + 0.5) * w;
      const my = (p.z / MAP_SIZE + 0.5) * h;
      if (idx === 0) mCtx.moveTo(mx, my);
      else mCtx.lineTo(mx, my);
    });
    mCtx.stroke();
  });

  mCtx.fillStyle = '#facc15';
  const b1x = (-840 / MAP_SIZE + 0.5) * w;
  const b1y = (0 / MAP_SIZE + 0.5) * h;
  const b2x = (840 / MAP_SIZE + 0.5) * w;
  const b2y = (0 / MAP_SIZE + 0.5) * h;
  mCtx.fillRect(b1x - 6, b1y - 9, 12, 18);
  mCtx.fillRect(b2x - 6, b2y - 9, 12, 18);
  mCtx.restore();

  // 8x8 Grid + Sector Labels
  mCtx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  mCtx.lineWidth = 1.5;
  for (let i = 1; i < 8; i++) {
    const p = (i / 8) * w;
    mCtx.beginPath();
    mCtx.moveTo(p, 0);
    mCtx.lineTo(p, h);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(0, p);
    mCtx.lineTo(w, p);
    mCtx.stroke();
  }

  const gridCols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  mCtx.font = 'bold 12px sans-serif';
  mCtx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  mCtx.textAlign = 'center';
  mCtx.textBaseline = 'top';
  for (let i = 0; i < 8; i++) {
    mCtx.fillText(gridCols[i], ((i + 0.5) / 8) * w, 4);
  }
  mCtx.textAlign = 'left';
  mCtx.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) {
    mCtx.fillText(String(i + 1), 5, ((i + 0.5) / 8) * h);
  }

  return {
    climbableBuildings,
    placedBuildings,
    wallColliders,
    treeColliders,
    cameraOccluders,
    buildingOccluders,
    clouds,
    staticMinimapCanvas,
    waterTexture: waterTex,
  };
}

export function getWalkableFloorHeight(
  px: number,
  py: number,
  pz: number,
  climbableBuildings: ClimbableBuilding[],
  eyeOffset = 0
): number {
  const r = sampleRoad(px, pz);
  const roadSurfaceY = r.dist <= r.halfW + 1.8 ? r.y + 0.85 : -999;
  const terrainSurfaceY = getExactTerrainSurfaceY(px, pz);
  const surfaceY = Math.max(terrainSurfaceY, roadSurfaceY);
  const groundY = Math.max(-0.5, surfaceY) + eyeOffset;

  // Collect candidate walkable surfaces at the current (px, pz) position
  const candidates: number[] = [groundY];

  for (let i = 0; i < climbableBuildings.length; i++) {
    const b = climbableBuildings[i];
    const dx = px - b.x;
    const dz = pz - b.z;

    // Check if within building boundaries
    if (Math.abs(dx) > b.w / 2 + 1.4 || dz < -b.d / 2 - 1.2 || dz > b.d / 2 + 4.8) {
      continue;
    }

    // 1. Exterior front entrance ramp
    if (Math.abs(dx) <= 6.2 && dz >= b.d / 2 - 0.4 && dz <= b.d / 2 + 4.8) {
      const entryProgress = Math.max(0, Math.min(1, (b.d / 2 + 4.8 - dz) / 4.8));
      const entryRampY = surfaceY + entryProgress * (b.yBase + 0.5 - surfaceY) + eyeOffset;
      candidates.push(entryRampY);
    }

    // 2. Interior building floor surfaces
    if (Math.abs(dx) <= b.w / 2 + 0.6 && dz >= -b.d / 2 - 0.6 && dz <= b.d / 2 + 0.6) {
      // Ground floor slab is always present across the entire building
      const groundFloorY = b.yBase + 0.5 + eyeOffset;
      candidates.push(groundFloorY);

      const mainSlabW = b.w * 0.64;
      const stairStartX = -b.w / 2 + mainSlabW + 0.8;
      const isMainSlabArea = dx <= stairStartX + 0.35;

      if (isMainSlabArea) {
        // Main solid slab area: all floors and roof are present
        for (let f = 1; f <= b.floors; f++) {
          candidates.push(b.yBase + 0.5 + f * b.floorH + eyeOffset);
        }
      } else {
        // Stairwell opening area (right side)
        const stairZoneD = b.d * 0.54;
        const zBot = b.d * 0.13;
        const zTop = zBot - stairZoneD;

        // Front landing platform (in front of stairs)
        if (dz >= b.d * 0.05 - 0.4) {
          for (let f = 1; f <= b.floors; f++) {
            candidates.push(b.yBase + 0.5 + f * b.floorH + eyeOffset);
          }
        }

        // Back landing platform (behind stairs / top of ramp)
        if (dz <= zTop + 0.4) {
          for (let f = 1; f <= b.floors; f++) {
            candidates.push(b.yBase + 0.5 + f * b.floorH + eyeOffset);
          }
        }

        // Active stair ramp flights
        if (dz >= zTop - 0.6 && dz <= zBot + 0.6) {
          const rampT = Math.max(0, Math.min(1, (zBot - dz) / stairZoneD));
          for (let f = 0; f < b.floors; f++) {
            const rampY = b.yBase + 0.5 + (f + rampT) * b.floorH + eyeOffset;
            candidates.push(rampY);
          }
        }

        // Roof slab covers the entire building top
        const roofY = b.yBase + 0.5 + b.floors * b.floorH + eyeOffset;
        candidates.push(roofY);
      }
    }
  }

  // To prevent floating and allow walking down stairs smoothly:
  let bestSupportY = -Infinity;
  let closestDist = Infinity;
  let bestCandidate = groundY;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const diff = c - py;

    if (Math.abs(diff) < closestDist) {
      closestDist = Math.abs(diff);
      bestCandidate = c;
    }

    // Support candidate: must be beneath player or very close to player's height ([py - 2.5, py + 0.5])
    if (c <= py + 0.5 && c >= py - 2.5) {
      if (c > bestSupportY) {
        bestSupportY = c;
      }
    }
  }

  // If no support found below/at feet, use the closest candidate within 1.8m
  if (bestSupportY === -Infinity || Math.abs(bestSupportY - py) > 1.8) {
    return bestCandidate;
  }

  return bestSupportY;
}

