/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getToonMat } from './characters';
import {
  buildAllUniqueLandmarks,
  ExtraBuildingBuilder,
  WalkPlatform,
  WalkRamp,
} from './landmarks';

export const MAP_SIZE = 12000;
export const HALF_MAP = MAP_SIZE / 2;
export const ISLAND_RADIUS = 4450;

export interface IslandDef {
  name: string;
  cx: number;
  cz: number;
  r: number;
  biome: 'main' | 'snow' | 'desert' | 'meadow' | 'forest';
  main?: boolean;
  warmup?: boolean;
}

export const SPAWN_ISLAND: IslandDef = {
  name: 'Pulau Terpencil',
  cx: 5050,
  cz: -4950,
  r: 220,
  biome: 'meadow',
  warmup: true,
};

export const islands: IslandDef[] = [
  { name: 'Metro Island', cx: 0, cz: 0, r: ISLAND_RADIUS, biome: 'main', main: true },
  { name: 'Sunset Bay', cx: 0, cz: 5350, r: 600, biome: 'meadow' },
  SPAWN_ISLAND,
];

export interface ClimbableBuilding {
  x: number;
  z: number;
  w: number;
  d: number;
  doorW: number;
  yBase: number;
  entryBottomY: number;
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

export interface WindowOpening {
  x: number;
  z: number;
  w: number;
  axis: 'x' | 'z';
  floorY: number;
  sillTopY: number;
  ceilingY: number;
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
  major?: boolean;
}

export const POIS: PoiInfo[] = [
  { name: 'Metro City', x: 0, y: 92, z: 0, major: true },
  { name: 'Vault', x: -160, y: 82, z: -560 },
  { name: 'Old', x: 470, y: 88, z: -520 },
  { name: 'Redbrick', x: -420, y: 92, z: 540 },
  { name: 'Highland', x: -340, y: 135, z: -980 },
  { name: 'Cargo', x: 960, y: 84, z: -240 },
  { name: 'South', x: 210, y: 55, z: 680 },
  { name: 'North', x: 340, y: 138, z: -980 },
  { name: 'West', x: -960, y: 92, z: -260 },
  { name: 'Frostpeak', x: -1500, y: 130, z: -1250 },
  { name: 'Icefall', x: 1500, y: 120, z: -1250 },
  { name: 'Dune Town', x: 1900, y: 100, z: -500 },
  { name: 'Oasis', x: 1900, y: 100, z: 500 },
  { name: 'Pinehill', x: -1900, y: 110, z: -500 },
  { name: 'Lakeside', x: -1900, y: 100, z: 500 },
  { name: 'Farmlands', x: -1000, y: 90, z: 1680 },
  { name: 'Orchard', x: 1000, y: 90, z: 1680 },
  { name: 'Sunset Bay', x: 0, y: 90, z: 5350, major: true },
  { name: 'Bendungan', x: 2200, y: 105, z: -2840, major: true },
  { name: 'Airbase', x: 2600, y: 78, z: 1400, major: true },
  { name: 'Fort Ironhill', x: -2800, y: 125, z: -1100, major: true },
  { name: 'Lighthouse', x: -3100, y: 80, z: 3000, major: true },
  { name: 'Windfarm', x: 1500, y: 95, z: 3000, major: true },
  { name: 'Mount Ember', x: -2900, y: 205, z: -3000, major: true },
  { name: 'Mt. Everpeak', x: -700, y: 590, z: 2700, major: true },
  { name: 'Metro Downtown', x: 620, y: 155, z: 2850, major: true },
  { name: 'Military Base', x: -1700, y: 95, z: -2350, major: true },
  { name: 'Industrial', x: 650, y: 105, z: -3000, major: true },
  { name: 'Mall', x: -620, y: 95, z: 1330, major: true },
  { name: 'Cargo Harbor', x: 200, y: 95, z: -4150, major: true },
  { name: 'Hospital', x: 2300, y: 95, z: 3330, major: true },
  { name: 'Residential', x: -550, y: 85, z: -3050, major: true },
  { name: 'Northreach', x: 0, y: 100, z: -3700 },
  { name: 'Eastfork', x: 3650, y: 100, z: -500 },
  { name: 'Westvale', x: -3650, y: 100, z: 500 },
  { name: 'Southport', x: 0, y: 100, z: 3700 },
  { name: 'Highmoor', x: 2600, y: 100, z: -2600 },
  { name: 'Greenhaven', x: 2600, y: 100, z: 2600 },
  { name: 'Stonebridge', x: -2600, y: 100, z: 2600 },
  { name: 'Frostgate', x: -2600, y: 110, z: -2600 },
];

export function getIsland(x: number, z: number): IslandDef | null {
  for (let i = 0; i < islands.length; i++) {
    const s = islands[i];
    const dx = x - s.cx;
    const dz = z - s.cz;
    if (dx * dx + dz * dz <= s.r * s.r) return s;
  }
  return null;
}

// --- SUNGAI UTAMA, ANAK SUNGAI & DANAU ---
interface WaterSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  hw: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
interface WaterCircle {
  x: number;
  z: number;
  r: number;
}

const waterSegs: WaterSeg[] = [];
const waterCircles: WaterCircle[] = [];

function addRiver(pts: [number, number][], hw: number) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1])));
  const n = Math.max(6, Math.ceil(curve.getLength() / 55));
  const sm = curve.getPoints(n);
  for (let i = 0; i < sm.length - 1; i++) {
    const a = sm[i];
    const b = sm[i + 1];
    waterSegs.push({
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      hw,
      minX: Math.min(a.x, b.x) - hw - 60,
      maxX: Math.max(a.x, b.x) + hw + 60,
      minZ: Math.min(a.z, b.z) - hw - 60,
      maxZ: Math.max(a.z, b.z) + hw + 60,
    });
  }
}

function addLake(x: number, z: number, r: number) {
  waterCircles.push({ x, z, r });
}

addLake(-2300, -1800, 130);
addLake(1500, 2400, 150);
addLake(-1200, -3100, 140);
addRiver(
  [
    [2200, -2640],
    [2230, -2300],
    [2430, -1750],
    [2680, -1050],
    [2880, -420],
    [3000, 85],
  ],
  36
);
addRiver(
  [
    [-2300, -1800],
    [-2260, -1300],
    [-2160, -700],
    [-2060, -250],
    [-2000, 80],
  ],
  30
);
addRiver(
  [
    [1500, 2400],
    [1180, 2800],
    [920, 3300],
    [820, 3900],
    [760, 4420],
  ],
  34
);
addRiver(
  [
    [-1200, -3100],
    [-1000, -3500],
    [-880, -4000],
    [-800, -4420],
  ],
  28
);

function nearestWater(x: number, z: number): { e: number; d: number; hw: number } | null {
  let bestE = Infinity;
  let bestD = 0;
  let bestHw = 1;
  for (let i = 0; i < waterSegs.length; i++) {
    const s = waterSegs[i];
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
    const abx = s.bx - s.ax;
    const abz = s.bz - s.az;
    const l2 = abx * abx + abz * abz || 1;
    let t = ((x - s.ax) * abx + (z - s.az) * abz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - (s.ax + abx * t);
    const dz = z - (s.az + abz * t);
    const d = Math.sqrt(dx * dx + dz * dz);
    const e = d - s.hw;
    if (e < bestE) {
      bestE = e;
      bestD = d;
      bestHw = s.hw;
    }
  }
  for (let i = 0; i < waterCircles.length; i++) {
    const c = waterCircles[i];
    const d = Math.hypot(x - c.x, z - c.z);
    const e = d - c.r;
    if (e < bestE) {
      bestE = e;
      bestD = d;
      bestHw = c.r;
    }
  }
  return bestE < 60 ? { e: bestE, d: bestD, hw: bestHw } : null;
}

export function getRiverHalfWidth(x: number): number {
  const absX = Math.abs(x);
  if (absX < 460) return 0;
  if (absX < 680) {
    const t = (absX - 460) / 220;
    return Math.sin(t * (Math.PI / 2)) * 56;
  }
  return 56;
}

export function waterEdgeDist(x: number, z: number): number {
  let e = Infinity;
  if (x * x + z * z <= ISLAND_RADIUS * ISLAND_RADIUS) {
    const hw = getRiverHalfWidth(x);
    if (hw > 0) e = Math.abs(z - (Math.sin(x * 0.0025) * 75 + 15)) - hw;
  }
  const nw = nearestWater(x, z);
  if (nw && nw.e < e) e = nw.e;
  return e;
}

export function isRiver(x: number, z: number): boolean {
  if (x * x + z * z > ISLAND_RADIUS * ISLAND_RADIUS) return false;
  const hw = getRiverHalfWidth(x);
  if (hw > 1) {
    const riverCenterZ = Math.sin(x * 0.0025) * 75 + 15;
    if (Math.abs(z - riverCenterZ) < hw) return true;
  }
  const nw = nearestWater(x, z);
  return Boolean(nw && nw.e < 0);
}

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function biomeWarp(x: number, z: number, seed: number): number {
  return (
    Math.sin(x * 0.0041 + seed) * 0.5 +
    Math.sin(z * 0.0053 - seed * 1.3) * 0.3 +
    Math.sin((x + z) * 0.0113 + seed * 2.1) * 0.2 +
    Math.sin(x * 0.021 - z * 0.017 + seed) * 0.08 +
    Math.sin(x * 0.034 + z * 0.029 - seed) * 0.05
  );
}

export function getBiomeWeights(x: number, z: number) {
  const isl = getIsland(x, z);
  if (!isl) return { snow: 0, desert: 0, meadow: 0, forest: 1 };
  if (!isl.main) {
    return {
      snow: isl.biome === 'snow' ? 1 : 0,
      desert: isl.biome === 'desert' ? 1 : 0,
      meadow: isl.biome === 'meadow' ? 1 : 0,
      forest: isl.biome === 'forest' ? 1 : 0,
    };
  }
  const zs = z + 300 * biomeWarp(x, z, 1.0);
  const xs = x + 300 * biomeWarp(x, z, 2.0);
  const ms = z + 300 * biomeWarp(x, z, 3.0);
  const snow = 1 - smoothstep(-820, -560, zs);
  const meadow = smoothstep(900, 1150, ms);
  const desert = smoothstep(520, 780, xs);
  const rest = 1 - snow;
  return {
    snow,
    meadow: rest * meadow,
    desert: rest * (1 - meadow) * desert,
    forest: rest * (1 - meadow) * (1 - desert),
  };
}

export function getBiomeAt(x: number, z: number): string {
  if (!getIsland(x, z)) return 'sea';
  const w = getBiomeWeights(x, z);
  let best = 'forest';
  let bv = -1;
  for (const k of ['snow', 'desert', 'meadow', 'forest'] as const) {
    if (w[k] > bv) {
      bv = w[k];
      best = k;
    }
  }
  return best;
}

export const highlandPeaks: { x: number; z: number; r: number; h: number }[] = [
  { x: -340, z: -980, r: 360, h: 68 },
  { x: 340, z: -980, r: 360, h: 72 },
  { x: -160, z: -560, r: 280, h: 36 },
  { x: 470, z: -520, r: 300, h: 42 },
  { x: -420, z: 540, r: 340, h: 46 },
  { x: -960, z: -260, r: 300, h: 44 },
  { x: -920, z: 340, r: 290, h: 38 },
  { x: 960, z: -240, r: 310, h: 40 },
  { x: 840, z: 460, r: 280, h: 35 },
  // Outer island peaks
  { x: -1500, z: -1500, r: 500, h: 85 },
  { x: 1600, z: -1500, r: 450, h: 70 },
  { x: -1950, z: 300, r: 500, h: 75 },
  { x: -1500, z: 1500, r: 450, h: 60 },
  { x: 300, z: 1950, r: 480, h: 55 },
  { x: 1900, z: 1000, r: 450, h: 65 },
  { x: 2000, z: -300, r: 380, h: 50 },
  { x: -300, z: -2000, r: 420, h: 80 },
  { x: 1100, z: 1750, r: 350, h: 40 },
  // Giant world mountain ranges + Mount Ember + Mt. Everpeak
  { x: -2900, z: -3000, r: 560, h: 150 },
  { x: 1700, z: -3350, r: 380, h: 80 },
  { x: 2750, z: -3250, r: 380, h: 85 },
  { x: 2200, z: -3600, r: 380, h: 90 },
  { x: -3300, z: 1800, r: 450, h: 95 },
  { x: 3300, z: 2600, r: 380, h: 70 },
  { x: -1600, z: 3100, r: 450, h: 85 },
  { x: 3400, z: -1900, r: 420, h: 80 },
  { x: -2800, z: -1100, r: 260, h: 70 },
  { x: -700, z: 2700, r: 650, h: 520 },
];

export const lowValleys: { x: number; z: number; r: number; depth: number }[] = [
  { x: 210, z: 680, r: 320, depth: 11 },
  { x: -560, z: 160, r: 240, depth: 8 },
  { x: 560, z: -140, r: 240, depth: 8 },
  { x: 1200, z: 1100, r: 380, depth: 9 },
  { x: -1250, z: -900, r: 350, depth: 8 },
  { x: 0, z: -1500, r: 300, depth: 8 },
  { x: -1000, z: 1150, r: 350, depth: 9 },
  { x: 900, z: -1650, r: 300, depth: 8 },
  { x: -2050, z: -650, r: 300, depth: 8 },
  { x: 1400, z: -150, r: 260, depth: 7 },
  { x: -2900, z: -3000, r: 140, depth: 48 }, // Mount Ember crater
];

// Procedural hills & depressions across 12000m island
for (let i = 0; i < 360; i++) {
  const ang = i * 2.399963;
  const rr = Math.sqrt((i + 0.5) / 360) * 4350;
  if (rr < 800) continue;
  const hx = Math.cos(ang) * rr + Math.sin(i * 12.9898) * 110;
  const hz = Math.sin(ang) * rr + Math.cos(i * 78.233) * 110;
  if (Math.abs(hz - 15) < 190 && Math.abs(hx) > 400) continue;
  const f1 = 0.5 + 0.5 * Math.sin(i * 3.7);
  const f2 = 0.5 + 0.5 * Math.cos(i * 5.3);
  highlandPeaks.push({ x: hx, z: hz, r: 150 + f1 * 110, h: 14 + f2 * 20 });
}
for (let i = 0; i < 120; i++) {
  const ang = i * 2.399963 + 1.1;
  const rr = Math.sqrt((i + 0.5) / 120) * 4300;
  if (rr < 800) continue;
  const vx = Math.cos(ang) * rr;
  const vz = Math.sin(ang) * rr;
  if (Math.abs(vz - 15) < 190 && Math.abs(vx) > 400) continue;
  lowValleys.push({
    x: vx,
    z: vz,
    r: 170 + (0.5 + 0.5 * Math.sin(i * 2.9)) * 90,
    depth: 5 + (0.5 + 0.5 * Math.cos(i * 4.1)) * 4,
  });
}

// Relief for Sunset Bay
{
  const isl = islands[1];
  highlandPeaks.push({
    x: isl.cx + 0.2 * isl.r,
    z: isl.cz + 0.3 * isl.r,
    r: 0.45 * isl.r,
    h: 40,
  });
  lowValleys.push({
    x: isl.cx - 0.3 * isl.r,
    z: isl.cz - 0.1 * isl.r,
    r: 0.3 * isl.r,
    depth: 6,
  });
}

export function getHighlandInfluence(x: number, z: number): number {
  let boost = 0;
  for (let i = 0; i < highlandPeaks.length; i++) {
    const p = highlandPeaks[i];
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < p.r * p.r) {
      const dist = Math.sqrt(dx * dx + dz * dz);
      const factor = Math.cos((dist / p.r) * (Math.PI / 2));
      boost += Math.pow(factor, 1.25) * p.h;
    }
  }
  return boost;
}

// Terrain flattening/shaping zones for unique landmarks
type TerrainZone =
  | { type: 'bowl'; x: number; z: number; floor: number; rim: number; r1: number; r2: number; r3: number }
  | { type: 'rect'; x: number; z: number; hx: number; hz: number; h: number; blend: number }
  | { type: 'plateau'; x: number; z: number; r: number; h: number; blend: number };

const terrainZones: TerrainZone[] = [
  { type: 'bowl', x: 2200, z: -3100, floor: 36, rim: 56, r1: 200, r2: 260, r3: 400 },
  { type: 'rect', x: 2600, z: 1400, hx: 500, hz: 190, h: 20, blend: 150 },
  { type: 'plateau', x: -2800, z: -1100, r: 80, h: 78, blend: 140 },
  { type: 'plateau', x: 620, z: 2850, r: 350, h: 20, blend: 130 },
  { type: 'rect', x: -1700, z: -2350, hx: 330, hz: 260, h: 14, blend: 140 },
  { type: 'rect', x: 650, z: -3000, hx: 340, hz: 250, h: 20, blend: 140 },
  { type: 'plateau', x: -620, z: 1330, r: 260, h: 18, blend: 120 },
  { type: 'rect', x: 200, z: -4150, hx: 460, hz: 290, h: 12, blend: 90 },
  { type: 'plateau', x: 2300, z: 3330, r: 230, h: 20, blend: 110 },
  { type: 'rect', x: -550, z: -3050, hx: 330, hz: 230, h: 18, blend: 120 },
];

const siteRes: [number, number, number, number][] = [
  [620, 2850, 400, 380],
  [-1700, -2350, 350, 280],
  [650, -3000, 360, 270],
  [-620, 1330, 280, 280],
  [200, -4150, 480, 310],
  [2300, 3330, 250, 250],
  [-550, -3050, 350, 250],
];

function applyZones(x: number, z: number, h: number): number {
  for (let i = 0; i < terrainZones.length; i++) {
    const zn = terrainZones[i];
    if (zn.type === 'bowl') {
      const r = Math.hypot(x - zn.x, z - zn.z);
      if (r >= zn.r3) continue;
      if (r < zn.r1) h = zn.floor;
      else if (r < zn.r2) h = zn.floor + (zn.rim - zn.floor) * smoothstep(zn.r1, zn.r2, r);
      else h = zn.rim + (h - zn.rim) * smoothstep(zn.r2, zn.r3, r);
    } else if (zn.type === 'rect') {
      const dx = Math.max(Math.abs(x - zn.x) - zn.hx, 0);
      const dz = Math.max(Math.abs(z - zn.z) - zn.hz, 0);
      const dd = Math.hypot(dx, dz);
      if (dd >= zn.blend) continue;
      const t = smoothstep(0, zn.blend, dd);
      h = zn.h * (1 - t) + h * t;
    } else {
      const dd = Math.max(Math.hypot(x - zn.x, z - zn.z) - zn.r, 0);
      if (dd >= zn.blend) continue;
      const t = smoothstep(0, zn.blend, dd);
      h = zn.h * (1 - t) + h * t;
    }
  }
  return h;
}

export function isReservedSpot(x: number, z: number): boolean {
  if (Math.hypot(x - 2200, z + 3100) < 430) return true; // Bendungan & Waduk
  if (Math.abs(x - 2600) < 620 && Math.abs(z - 1400) < 260) return true; // Airbase
  if (Math.hypot(x + 2800, z + 1100) < 170) return true; // Fort Ironhill
  if (Math.hypot(x + 3100, z - 3000) < 100) return true; // Lighthouse
  if (Math.hypot(x - 1500, z - 3000) < 360) return true; // Windfarm
  if (Math.hypot(x + 2900, z + 3000) < 420) return true; // Mount Ember
  for (let i = 0; i < siteRes.length; i++) {
    const sr = siteRes[i];
    if (Math.abs(x - sr[0]) < sr[2] && Math.abs(z - sr[1]) < sr[3]) return true;
  }
  return false;
}

interface RoadDef {
  width: number;
  closed: boolean;
  dirt?: boolean;
  points: [number, number][];
}

function lerpPts(a: [number, number], b: [number, number], seg: number): [number, number][] {
  const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / seg));
  const out: [number, number][] = [];
  for (let i = 0; i < n + 1; i++) {
    out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  }
  return out;
}

function windTrail(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const n = Math.max(1, Math.round(len / 130));
    for (let j = 1; j <= n; j++) {
      const t = j / n;
      let x = a[0] + dx * t;
      let z = a[1] + dz * t;
      if (!(i === pts.length - 2 && j === n)) {
        const off =
          24 * (Math.sin(x * 0.011 + z * 0.007 + i) + 0.5 * Math.sin(x * 0.027 - z * 0.021));
        x += nx * off;
        z += nz * off;
      }
      out.push([x, z]);
    }
  }
  return out;
}

const roadDefinitions: RoadDef[] = [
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
  // Middle outer ring (~1950m)
  {
    width: 24,
    closed: true,
    points: [
      [0, -1950], [1000, -1680], [1500, -1250], [1900, -500], [1900, 500], [1500, 1250], [1000, 1680],
      [0, 1950], [-1000, 1680], [-1500, 1250], [-1900, 500], [-1900, -500], [-1500, -1250], [-1000, -1680],
    ],
  },
];

// Spokes inner <-> outer
(
  [
    [[0, -880], [0, -1950]],
    [[0, 860], [0, 1950]],
    [[740, -500], [1500, -1250]],
    [[720, 540], [1500, 1250]],
    [[-740, -500], [-1500, -1250]],
    [[-720, 540], [-1500, 1250]],
  ] as [[number, number], [number, number]][]
).forEach(([a, b]) => roadDefinitions.push({ width: 22, closed: false, points: lerpPts(a, b, 380) }));

// 26 winding dirt trails through forest & highlands
(
  [
    [[-340, -980], [-640, -1250], [-1000, -1500], [-1000, -1680]],
    [[340, -980], [640, -1250], [1000, -1500], [1000, -1680]],
    [[-720, 540], [-1100, 900], [-1250, 1300], [-1000, 1680]],
    [[720, 540], [1100, 900], [1250, 1300], [1000, 1680]],
    [[1900, -500], [1500, -600], [1100, -560], [740, -500]],
    [[1900, 500], [1500, 600], [1100, 580], [720, 540]],
    [[-1900, -500], [-1500, -620], [-1100, -580], [-740, -500]],
    [[-1900, 500], [-1500, 620], [-1100, 580], [-720, 540]],
    [[1900, -500], [2150, -700], [2100, -1100]],
    [[1900, 500], [2150, 800], [2050, 1200]],
    [[-1900, -500], [-2100, -800], [-1950, -1250]],
    [[-1900, 500], [-2150, 850], [-1950, 1250]],
    [[0, -1950], [-300, -2100], [-700, -2050]],
    [[1000, 1680], [1300, 1850], [1550, 1650]],
    [[-1000, 1680], [-1300, 1850], [-1550, 1650]],
    [[1000, -1680], [1400, -2200], [1700, -2650], [1900, -2700]],
    [[-1000, -1680], [-1100, -2200], [-1000, -2700], [-1400, -3400]],
    [[1000, 1680], [1500, 2000], [1800, 2400], [1400, 3400]],
    [[-1000, 1680], [-1600, 2100], [-2000, 2700], [-2600, 2600]],
    [[1900, 500], [2400, 800], [2800, 900]],
    [[-1900, 500], [-2400, 1000], [-3000, 1000], [-3400, 1400]],
    [[1900, -500], [2400, -900], [3000, -1000], [3400, -1400]],
    [[-1900, -500], [-2400, -1500], [-2800, -1800]],
    [[3650, -500], [3900, -900], [3700, -1500]],
    [[3650, 500], [3900, 900], [3700, 1300]],
    [[-3650, 500], [-3900, 900], [-3750, 1400]],
  ] as [number, number][][]
).forEach((pts) => roadDefinitions.push({ width: 16, closed: false, dirt: true, points: windTrail(pts) }));

// 3rd outer ring (~3700m) + outer spokes
roadDefinitions.push({
  width: 26,
  closed: true,
  points: [
    [0, -3700], [1400, -3400], [2600, -2600], [3400, -1400], [3650, -500], [3650, 500], [3400, 1400], [2600, 2600],
    [1400, 3400], [0, 3700], [-1400, 3400], [-2600, 2600], [-3400, 1400], [-3650, 500], [-3650, -500],
    [-3400, -1400], [-2600, -2600], [-1400, -3400],
  ],
});
(
  [
    [[0, -1950], [0, -3700]],
    [[0, 1950], [0, 3700]],
    [[1500, -1250], [2600, -2600]],
    [[1500, 1250], [2600, 2600]],
    [[-1500, -1250], [-2600, -2600]],
    [[-1500, 1250], [-2600, 2600]],
    [[1900, -500], [3650, -500]],
    [[1900, 500], [3650, 500]],
    [[-1900, -500], [-3650, -500]],
    [[-1900, 500], [-3650, 500]],
  ] as [[number, number], [number, number]][]
).forEach(([a, b]) => roadDefinitions.push({ width: 22, closed: false, points: lerpPts(a, b, 420) }));

// Unique landmark access roads
roadDefinitions.push({ width: 18, closed: false, points: [[2600, -2600], [2420, -2700], [2330, -2790]] }); // Bendungan
roadDefinitions.push({ width: 20, closed: false, points: [[3400, 1400], [3200, 1400], [3080, 1400]] }); // Airbase
roadDefinitions.push({ width: 20, closed: false, points: [[-2600, 2600], [-2850, 2800], [-3050, 2950]] }); // Lighthouse
roadDefinitions.push({ width: 18, closed: false, points: [[-2800, -500], [-2850, -800], [-2800, -1020]] }); // Fort Ironhill
roadDefinitions.push({ width: 18, closed: false, points: [[1400, 3400], [1450, 3200], [1500, 3050]] }); // Windfarm
roadDefinitions.push({ width: 14, closed: false, dirt: true, points: [[-2600, -2600], [-2750, -2750], [-2850, -2850]] }); // Mount Ember

// 7 major site access roads
(
  [
    [[0, 2900], [250, 2900], [420, 2900]],
    [[-2000, -1863], [-1850, -2000], [-1700, -2140]],
    [[0, -3000], [160, -3000], [320, -3000]],
    [[0, 1300], [-200, 1300], [-420, 1400], [-470, 1450]],
    [[0, -3700], [0, -3850], [0, -4010]],
    [[2069, 2954], [2120, 3150], [2160, 3330], [2260, 3410], [2300, 3420]],
    [[0, -3100], [-250, -3100], [-430, -3100]],
  ] as [number, number][][]
).forEach((pts) => roadDefinitions.push({ width: 20, closed: false, points: pts }));

// Sunset Bay cross roads & ocean bridge from main island (3700 -> 5020)
{
  const sunsetIsl = islands[1];
  const sbN: [number, number] = [0, sunsetIsl.cz - 330];
  const sbS: [number, number] = [0, sunsetIsl.cz + 330];
  roadDefinitions.push({ width: 22, closed: false, points: [sbN, [0, sunsetIsl.cz], sbS] });
  roadDefinitions.push({
    width: 22,
    closed: false,
    points: [[-330, sunsetIsl.cz], [0, sunsetIsl.cz], [330, sunsetIsl.cz]],
  });
  roadDefinitions.push({ width: 26, closed: false, points: lerpPts([0, 3700], sbN, 420) });
}

const roadCurves = roadDefinitions.map(
  (def) =>
    new THREE.CatmullRomCurve3(
      def.points.map((p) => new THREE.Vector3(p[0], 0, p[1])),
      def.closed,
      'catmullrom',
      0.35
    )
);

function getMainTerrainY0(x: number, z: number): number {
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
      const rf =
        distFromCenter > ISLAND_RADIUS - 150
          ? Math.pow(Math.max(0, (ISLAND_RADIUS - distFromCenter) / 150), 0.85)
          : 1;
      return Math.max(-3.5, (3.5 + Math.pow(bankT, 1.6) * 8) * rf);
    }
  }

  if (Math.abs(x) < 330 && Math.abs(z) < 300) {
    return 12.0;
  }

  let h = 13.0 + getHighlandInfluence(x, z);

  for (let i = 0; i < lowValleys.length; i++) {
    const v = lowValleys[i];
    const dx = x - v.x;
    const dz = z - v.z;
    if (dx * dx + dz * dz < v.r * v.r) {
      const dist = Math.sqrt(dx * dx + dz * dz);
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

function getMainTerrainY(x: number, z: number): number {
  const base = applyZones(x, z, getMainTerrainY0(x, z));
  const nw = nearestWater(x, z);
  if (!nw) return base;
  if (nw.e < 0) {
    const q = Math.min(1, nw.d / nw.hw);
    return Math.min(base, -4.2 * (1 - q * q));
  }
  if (nw.e < 55) {
    const t = smoothstep(0, 55, nw.e);
    return Math.min(base, 3.5 * (1 - t) + base * t);
  }
  return base;
}

function getGenericIslandY(isl: IslandDef, x: number, z: number): number {
  const dc = Math.hypot(x - isl.cx, z - isl.cz);
  if (isl.warmup) {
    const h = 11.5 + Math.sin(x * 0.015) * Math.cos(z * 0.015) * 0.8;
    if (dc > isl.r - 55) {
      const e = Math.max(0, (isl.r - dc) / 55);
      return Math.max(-3.5, h * Math.pow(e, 0.85));
    }
    return h;
  }

  let h = 11.0 + getHighlandInfluence(x, z);
  for (let i = 0; i < lowValleys.length; i++) {
    const v = lowValleys[i];
    const dist = Math.hypot(x - v.x, z - v.z);
    if (dist < v.r) h -= Math.cos((dist / v.r) * (Math.PI / 2)) * v.depth;
  }
  h +=
    Math.sin(x * 0.0045 + isl.cx * 0.002) * Math.cos(z * 0.0045 + isl.cz * 0.002) * 8 +
    Math.sin(x * 0.011 + z * 0.009) * 3.5;
  if (dc > isl.r - 150) {
    const e = (isl.r - dc) / 150;
    return Math.max(-3.5, h * Math.pow(e, 0.85));
  }
  return Math.max(3.0, h);
}

export function getRawTerrainY(x: number, z: number): number {
  const isl = getIsland(x, z);
  if (!isl) return -5;
  return isl.main ? getMainTerrainY(x, z) : getGenericIslandY(isl, x, z);
}

export function isWaterPoint(x: number, z: number): boolean {
  return isRiver(x, z) || getRawTerrainY(x, z) < 1.2;
}

interface RoadSample {
  x: number;
  z: number;
  y: number;
  halfW: number;
  bridge: boolean;
  dirt: boolean;
}

const roadSamples: RoadSample[] = [];
const roadSegments: [number, number][] = [];

roadCurves.forEach((curve, idx) => {
  const len = curve.getLength();
  const n = Math.max(240, Math.ceil(len / 5));
  const rawPts = curve.getSpacedPoints(n);
  const spacing = len / n;
  const rawHeights = rawPts.map((pt) => {
    if (isRiver(pt.x, pt.z)) return 7.8;
    const t = getRawTerrainY(pt.x, pt.z);
    return t < 1.2 ? 10.5 : t;
  });

  const WIN = Math.max(4, Math.round(55 / spacing));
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
      bridge: isWaterPoint(pt.x, pt.z),
      dirt: Boolean(roadDefinitions[idx].dirt),
    });
  });
  for (let i = 0; i < rawPts.length - 1; i++) {
    roadSegments.push([base + i, base + i + 1]);
  }
});

// 96x96 Spatial Grid over 12000x12000 for O(1) sampleRoad lookup
const ROAD_GRID_N = 96;
const ROAD_CELL_SIZE = MAP_SIZE / ROAD_GRID_N;
const roadSegGrid: number[][] = Array.from({ length: ROAD_GRID_N * ROAD_GRID_N }, () => []);

for (let sIdx = 0; sIdx < roadSegments.length; sIdx++) {
  const a = roadSamples[roadSegments[sIdx][0]];
  const b = roadSamples[roadSegments[sIdx][1]];
  const pad = 130;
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
    return { dist: 999, y: 0, halfW: 12, bridge: false, dirt: false };
  }

  let bestD = Infinity;
  let y = 0;
  let halfW = 12;
  let bridge = false;
  let dirt = false;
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
      dirt = a.dirt;
    }
  }
  return { dist: Math.sqrt(bestD), y, halfW, bridge, dirt };
}

export function getRoadSurfaceY(x: number, z: number): number {
  const r = sampleRoad(x, z);
  if (!isFinite(r.dist) || r.dist > 250) return getRawTerrainY(x, z) + 0.85;
  return r.y + (r.dirt ? 0.15 : 0.85);
}

const TERRAIN_GRID_N = 640;
let terrainHeightCache: Float32Array | null = null;

export function getExactTerrainSurfaceY(x: number, z: number): number {
  if (!terrainHeightCache) {
    return getTerrainY(x, z);
  }
  const segs = TERRAIN_GRID_N;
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

  // Matches chunk index pattern: (a, c, b) = (0,0)-(0,1)-(1,0) and (b, c, d) = (1,0)-(0,1)-(1,1)
  if (u + v <= 1) {
    return y00 + u * (y10 - y00) + v * (y01 - y00);
  }
  return y11 + (1 - u) * (y01 - y11) + (1 - v) * (y10 - y11);
}

export function getTerrainY(x: number, z: number): number {
  const baseY = getRawTerrainY(x, z);
  if (baseY <= -4.99) return -5;
  const r = sampleRoad(x, z);
  if (r.bridge || r.dist > 120) return baseY;

  const innerClear = r.dirt ? r.halfW + 10 : r.halfW + 6;
  const outerBlend = r.dirt ? 64 : 58;
  const depressedRoadY = r.y - (r.dirt ? 0.5 : 1.6);

  if (r.dist <= innerClear) return depressedRoadY;
  if (r.dist < outerBlend) {
    const t = (r.dist - innerClear) / (outerBlend - innerClear);
    const blend = t * t * (3 - 2 * t);
    return depressedRoadY * (1 - blend) + baseY * blend;
  }
  return baseY;
}

export function isNearRoad(x: number, z: number, buffer = 42): boolean {
  return sampleRoad(x, z).dist < buffer;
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
  let maxY = getExactTerrainSurfaceY(x, z);
  for (const [sx, sz] of samplePts) {
    maxY = Math.max(maxY, getExactTerrainSurfaceY(sx, sz));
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
  t.repeat.set(213, 213);
  return t;
}

function sampleGridH(hGrid: Float32Array, x: number, z: number): number {
  const cell = MAP_SIZE / TERRAIN_GRID_N;
  const gw = TERRAIN_GRID_N + 1;
  const gx = (x + HALF_MAP) / cell;
  const gz = (z + HALF_MAP) / cell;
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  if (i < 0 || j < 0 || i >= TERRAIN_GRID_N || j >= TERRAIN_GRID_N) return -5;
  const fx = gx - i;
  const fz = gz - j;
  const h00 = hGrid[j * gw + i];
  const h10 = hGrid[j * gw + i + 1];
  const h01 = hGrid[(j + 1) * gw + i];
  const h11 = hGrid[(j + 1) * gw + i + 1];
  return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
}

function getGroundColor(x: number, z: number, hGrid: Float32Array | null): [number, number, number] {
  const isl = getIsland(x, z);
  if (!isl) return [56, 189, 248];
  const h = hGrid ? sampleGridH(hGrid, x, z) : getRawTerrainY(x, z);
  const dc = Math.hypot(x - isl.cx, z - isl.cz);
  const w = getBiomeWeights(x, z);

  const n =
    0.5 +
    0.5 * Math.sin(x * 0.013 + Math.cos(z * 0.017) * 2.0) * Math.cos(z * 0.011 + x * 0.004);
  const n2 =
    0.5 + 0.5 * Math.sin(x * 0.031 - z * 0.027) * Math.cos(x * 0.019 + z * 0.023);

  const fC = [37 + n * 8, 94 + n * 12, 46 + n * 6];
  const mC = [62 + n * 12, 128 + n * 14, 58 + n * 8];
  const sC = [238 - n * 8, 243 - n * 5, 248];
  const dC = [229 - n * 10, 200 - n * 10, 92 - n * 6];
  let r = fC[0] * w.forest + mC[0] * w.meadow + sC[0] * w.snow + dC[0] * w.desert;
  let g = fC[1] * w.forest + mC[1] * w.meadow + sC[1] * w.snow + dC[1] * w.desert;
  let b = fC[2] * w.forest + mC[2] * w.meadow + sC[2] * w.snow + dC[2] * w.desert;

  const dirt = (1 - w.snow) * smoothstep(0.87, 0.94, n2) * 0.8;
  r += (156 - r) * dirt;
  g += (84 - g) * dirt;
  b += (36 - b) * dirt;

  if (h >= 0 && h < 9) {
    const k = 0.14 * (1 - h / 9);
    r *= 1 - k;
    g *= 1 - k;
    b *= 1 - k;
  }
  const hi = 0.16 * smoothstep(22, 46, h);
  r += (255 - r) * hi;
  g += (255 - g) * hi;
  b += (255 - b) * hi;

  // High mountain peaks: alpine stone -> eternal snow (Mt. Everpeak!)
  if (h > 110) {
    const kr = smoothstep(110, 220, h) * 0.85;
    r += (122 - r) * kr;
    g += (120 - g) * kr;
    b += (118 - b) * kr;
    const ks = smoothstep(300, 420, h);
    r += (248 - r) * ks;
    g += (250 - g) * ks;
    b += (252 - b) * ks;
  }

  // Mount Ember dark volcanic basalt slope
  const dv = Math.hypot(x + 2900, z + 3000);
  if (dv < 540) {
    const k = (1 - smoothstep(300, 540, dv)) * 0.9;
    r += (66 - r) * k;
    g += (60 - g) * k;
    b += (62 - b) * k;
  }

  const coastPad = isl.warmup ? 55 : 190;
  if (dc > isl.r - coastPad) {
    const sa = 1 - smoothstep(4.5, 7.8, h);
    r += (229 - r) * sa;
    g += (200 - g) * sa;
    b += (92 - b) * sa;
  }

  const we = waterEdgeDist(x, z);
  if (we < 40) {
    const sa = 1 - smoothstep(6, 40, we);
    r += (217 - r) * sa;
    g += (184 - g) * sa;
    b += (74 - b) * sa;
  }

  return [r, g, b];
}

export interface BuildingOccluder {
  x: number;
  z: number;
  group: THREE.Group;
}

export interface SpatialGrid<T> {
  n: number;
  cellSize: number;
  cells: T[][];
}

export interface CullGroup {
  grp: THREE.Group;
  cx: number;
  cz: number;
}

export interface BuiltMapResult {
  climbableBuildings: ClimbableBuilding[];
  placedBuildings: { x: number; z: number }[];
  wallColliders: WallBoxCollider[];
  windowOpenings: WindowOpening[];
  treeColliders: TreeCollider[];
  walkPlatforms: WalkPlatform[];
  walkRamps: WalkRamp[];
  cullGroups: CullGroup[];
  windRotors: THREE.Object3D[];
  radars: THREE.Object3D[];
  wallGrid: SpatialGrid<WallBoxCollider>;
  treeGrid: SpatialGrid<TreeCollider>;
  buildingGrid: SpatialGrid<ClimbableBuilding>;
  cameraOccluders: THREE.Object3D[];
  buildingOccluders: BuildingOccluder[];
  clouds: THREE.Object3D[];
  staticMinimapCanvas: HTMLCanvasElement;
  waterTexture: THREE.CanvasTexture;
}

function createSpatialGrid<T>(n = 96): SpatialGrid<T> {
  return {
    n,
    cellSize: MAP_SIZE / n,
    cells: Array.from({ length: n * n }, () => []),
  };
}

function insertIntoSpatialGrid<T>(
  grid: SpatialGrid<T>,
  item: T,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
) {
  const gx0 = Math.max(0, Math.floor((minX + HALF_MAP) / grid.cellSize));
  const gx1 = Math.min(grid.n - 1, Math.floor((maxX + HALF_MAP) / grid.cellSize));
  const gz0 = Math.max(0, Math.floor((minZ + HALF_MAP) / grid.cellSize));
  const gz1 = Math.min(grid.n - 1, Math.floor((maxZ + HALF_MAP) / grid.cellSize));
  for (let gz = gz0; gz <= gz1; gz++) {
    const row = gz * grid.n;
    for (let gx = gx0; gx <= gx1; gx++) {
      grid.cells[row + gx].push(item);
    }
  }
}

export function getSpatialCell<T>(grid: SpatialGrid<T>, x: number, z: number): T[] {
  const gx = Math.max(0, Math.min(grid.n - 1, Math.floor((x + HALF_MAP) / grid.cellSize)));
  const gz = Math.max(0, Math.min(grid.n - 1, Math.floor((z + HALF_MAP) / grid.cellSize)));
  return grid.cells[gz * grid.n + gx];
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

  // --- GLOBAL HEIGHTMAP (640x640, 18.75m cells) BUILT FIRST FOR EXACT GROUNDING ---
  const GRID_N = TERRAIN_GRID_N;
  const CELL = MAP_SIZE / GRID_N;
  const CHUNK_CELLS = 32;
  const CHUNKS_N = GRID_N / CHUNK_CELLS; // 20 x 20 chunks
  const GW = GRID_N + 1;
  const hGrid = new Float32Array(GW * GW);
  for (let j = 0; j <= GRID_N; j++) {
    const wz = -HALF_MAP + j * CELL;
    for (let i = 0; i <= GRID_N; i++) {
      hGrid[j * GW + i] = getTerrainY(-HALF_MAP + i * CELL, wz);
    }
  }
  terrainHeightCache = hGrid;

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(40000, 40000),
    new THREE.MeshLambertMaterial({ map: waterTex })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -2;
  freezeStatic(ocean);
  scene.add(ocean);

  // --- CHUNKED CARTOON HD TERRAIN MESHES ---
  const smallTexCanvas = document.createElement('canvas');
  smallTexCanvas.width = 64;
  smallTexCanvas.height = 64;
  const smallTexCtx = smallTexCanvas.getContext('2d')!;

  const buildChunkTexture = (ci: number, cj: number) => {
    const S = 64;
    const OUT = isSoftwareGl ? 64 : 128;
    const cw = CHUNK_CELLS * CELL;
    const x0 = -HALF_MAP + ci * cw;
    const z0 = -HALF_MAP + cj * cw;
    const img = smallTexCtx.createImageData(S, S);
    for (let py = 0; py < S; py++) {
      const wz = z0 + (py / (S - 1)) * cw;
      for (let px = 0; px < S; px++) {
        const col = getGroundColor(x0 + (px / (S - 1)) * cw, wz, hGrid);
        const o = (py * S + px) * 4;
        img.data[o] = col[0];
        img.data[o + 1] = col[1];
        img.data[o + 2] = col[2];
        img.data[o + 3] = 255;
      }
    }
    smallTexCtx.putImageData(img, 0, 0);
    const c = document.createElement('canvas');
    c.width = OUT;
    c.height = OUT;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(smallTexCanvas, 0, 0, OUT, OUT);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 1;
    return tex;
  };

  for (let cj = 0; cj < CHUNKS_N; cj++) {
    for (let ci = 0; ci < CHUNKS_N; ci++) {
      const gi0 = ci * CHUNK_CELLS;
      const gj0 = cj * CHUNK_CELLS;
      let land = false;
      for (let j = 0; j <= CHUNK_CELLS && !land; j++) {
        for (let i = 0; i <= CHUNK_CELLS; i++) {
          if (hGrid[(gj0 + j) * GW + gi0 + i] > -4.99) {
            land = true;
            break;
          }
        }
      }
      if (!land) continue;

      const V = CHUNK_CELLS + 1;
      const pos = new Float32Array(V * V * 3);
      const nor = new Float32Array(V * V * 3);
      const uv = new Float32Array(V * V * 2);
      for (let j = 0; j < V; j++) {
        for (let i = 0; i < V; i++) {
          const gi = gi0 + i;
          const gj = gj0 + j;
          const k = j * V + i;
          pos[k * 3] = -HALF_MAP + gi * CELL;
          pos[k * 3 + 1] = hGrid[gj * GW + gi];
          pos[k * 3 + 2] = -HALF_MAP + gj * CELL;
          const hl = hGrid[gj * GW + Math.max(0, gi - 1)];
          const hr = hGrid[gj * GW + Math.min(GRID_N, gi + 1)];
          const hd = hGrid[Math.max(0, gj - 1) * GW + gi];
          const hu = hGrid[Math.min(GRID_N, gj + 1) * GW + gi];
          const nx = hl - hr;
          const ny = 2 * CELL;
          const nz = hd - hu;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nor[k * 3] = nx / nl;
          nor[k * 3 + 1] = ny / nl;
          nor[k * 3 + 2] = nz / nl;
          uv[k * 2] = i / CHUNK_CELLS;
          uv[k * 2 + 1] = 1 - j / CHUNK_CELLS;
        }
      }
      const idx = new Uint16Array(CHUNK_CELLS * CHUNK_CELLS * 6);
      let q = 0;
      for (let j = 0; j < CHUNK_CELLS; j++) {
        for (let i = 0; i < CHUNK_CELLS; i++) {
          const a = j * V + i;
          const b = a + 1;
          const c = a + V;
          const d = c + 1;
          idx[q++] = a;
          idx[q++] = c;
          idx[q++] = b;
          idx[q++] = b;
          idx[q++] = c;
          idx[q++] = d;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      const mesh = new THREE.Mesh(geo, getToonMat(0xffffff, { map: buildChunkTexture(ci, cj) }));
      mesh.receiveShadow = true;
      freezeStatic(mesh);
      scene.add(mesh);
    }
  }

  // --- 3D ROADS, DIRT TRAILS & BRIDGES ---
  const roadMat = getToonMat(0x4b5563, { doubleSide: true });
  const roadSideMat = getToonMat(0x1e293b, { doubleSide: true });
  const curbMat = getToonMat(0xe5e7eb, { doubleSide: true });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
  const dirtMat = getToonMat(0xa68a5b, { doubleSide: true });
  const rutMat = getToonMat(0x6e5534, { doubleSide: true });
  const railMat = getToonMat(0xfacc15, { doubleSide: true });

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

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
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

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }

  function offsetPts(pts: { x: number; z: number }[], offset: number) {
    return pts.map((curr, i) => {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      return { x: curr.x + -tz * offset, z: curr.z + tx * offset };
    });
  }

  function createDashedLineGeometry(
    pts: { x: number; z: number }[],
    halfWidth: number,
    yOffset: number,
    stride: number,
    dashLen: number
  ) {
    const positions: number[] = [];
    const indices: number[] = [];
    let base = 0;
    for (let i = 0; i < pts.length - dashLen - 1; i += stride) {
      for (let j = 0; j <= dashLen; j++) {
        const k = i + j;
        const curr = pts[k];
        const prev = pts[Math.max(0, k - 1)];
        const next = pts[Math.min(pts.length - 1, k + 1)];
        let tx = next.x - prev.x;
        let tz = next.z - prev.z;
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        const nx = -tz;
        const nz = tx;
        const wy = getRoadSurfaceY(curr.x, curr.z) + yOffset;
        positions.push(curr.x - nx * halfWidth, wy, curr.z - nz * halfWidth);
        positions.push(curr.x + nx * halfWidth, wy, curr.z + nz * halfWidth);
      }
      for (let j = 0; j < dashLen; j++) {
        const b = base + j * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
      base += (dashLen + 1) * 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }

  const roadGeos: THREE.BufferGeometry[] = [];
  const dirtGeos: THREE.BufferGeometry[] = [];
  const rutGeos: THREE.BufferGeometry[] = [];
  const curbGeos: THREE.BufferGeometry[] = [];
  const dashGeos: THREE.BufferGeometry[] = [];
  const railGeos: THREE.BufferGeometry[] = [];
  const pierInstances: { x: number; z: number; y: number; angle: number; w: number }[] = [];

  const toNonIdx = (g: THREE.BufferGeometry) => {
    const res = g.index ? g.toNonIndexed() : g;
    if (g.index) g.dispose();
    return res;
  };

  roadCurves.forEach((curve, idx) => {
    const def = roadDefinitions[idx];
    const width = def.width;
    const steps = Math.max(180, Math.ceil(curve.getLength() / 8));
    const pts = curve.getPoints(steps);
    roadPaths.push(pts);

    const isDirt = Boolean(def.dirt);
    const body = create3DRoadBody(pts, width * 0.5, 0, 2.4);
    if (isDirt) {
      dirtGeos.push(toNonIdx(body));
      [-1, 1].forEach((sd) => {
        rutGeos.push(toNonIdx(createFlatStripGeometry(offsetPts(pts, sd * width * 0.24), 0.9, 0.07)));
      });
    } else {
      roadGeos.push(toNonIdx(body));
      curbGeos.push(toNonIdx(create3DRoadBody(offsetPts(pts, -(width * 0.5 + 0.65)), 0.75, 0.22, 2.5)));
      curbGeos.push(toNonIdx(create3DRoadBody(offsetPts(pts, width * 0.5 + 0.65), 0.75, 0.22, 2.5)));
      dashGeos.push(toNonIdx(createDashedLineGeometry(pts, 0.55, 0.16, 5, 3)));
    }

    const leftRail = offsetPts(pts, -(width * 0.5 + 0.5));
    const rightRail = offsetPts(pts, width * 0.5 + 0.5);
    const isBr = pts.map((p) => isWaterPoint(p.x, p.z));
    let i = 0;
    while (i < pts.length) {
      if (!isBr[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < pts.length && isBr[j + 1]) j++;
      const a = Math.max(0, i - 1);
      const b = Math.min(pts.length - 1, j + 1);
      if (b - a >= 2) {
        railGeos.push(toNonIdx(create3DRoadBody(leftRail.slice(a, b + 1), 0.55, 2.6, 2.7)));
        railGeos.push(toNonIdx(create3DRoadBody(rightRail.slice(a, b + 1), 0.55, 2.6, 2.7)));
        for (let k = a + 2; k <= b - 2; k += 10) {
          const p0 = pts[Math.max(0, k - 1)];
          const p1 = pts[Math.min(pts.length - 1, k + 1)];
          pierInstances.push({
            x: pts[k].x,
            z: pts[k].z,
            y: getRoadSurfaceY(pts[k].x, pts[k].z),
            angle: Math.atan2(p1.x - p0.x, p1.z - p0.z),
            w: width,
          });
        }
      }
      i = j + 1;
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
  addMergedStatic(dirtGeos, dirtMat, true);
  addMergedStatic(rutGeos, rutMat);
  addMergedStatic(curbGeos, curbMat);
  addMergedStatic(dashGeos, lineMat);
  addMergedStatic(railGeos, railMat);

  if (pierInstances.length > 0) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), roadSideMat, pierInstances.length);
    const dummy = new THREE.Object3D();
    pierInstances.forEach((p, n) => {
      const deckBottom = p.y - 2.4;
      const bottom = -7;
      const hgt = Math.max(1, deckBottom - bottom);
      dummy.position.set(p.x, bottom + hgt / 2, p.z);
      dummy.rotation.set(0, p.angle, 0);
      dummy.scale.set(p.w * 0.55, hgt, 3.4);
      dummy.updateMatrix();
      im.setMatrixAt(n, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.frustumCulled = false;
    scene.add(im);
  }

  // --- BUILDINGS & LANDMARKS STATE ---
  const cameraOccluders: THREE.Object3D[] = [];
  const buildingOccluders: BuildingOccluder[] = [];
  const climbableBuildings: ClimbableBuilding[] = [];
  const placedBuildings: { x: number; z: number }[] = [];
  const wallColliders: WallBoxCollider[] = [];
  const windowOpenings: WindowOpening[] = [];
  const walkPlatforms: WalkPlatform[] = [];
  const walkRamps: WalkRamp[] = [];
  const windRotors: THREE.Object3D[] = [];
  const radars: THREE.Object3D[] = [];

  function getMat(color: number, doubleSide = true) {
    return getToonMat(color, { doubleSide });
  }

  const floorMat = getMat(0x334155);
  const rampMat = getMat(0xfacc15);
  const doorLeafMat = getMat(0x7c4a1e);

  const bakeMesh = (mesh: THREE.Mesh) => {
    mesh.updateMatrix();
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(mesh.matrix);
    mesh.geometry.dispose();
    return g;
  };

  function buildVariedSideWall(
    group: THREE.Group,
    wx: number,
    curY: number,
    floorH: number,
    d: number,
    thick: number,
    wallMat: THREE.Material,
    frameMat: THREE.Material,
    styleIndex: number,
    worldBaseX: number,
    worldBaseY: number,
    worldBaseZ: number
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

      windowOpenings.push({
        x: worldBaseX + wx,
        z: worldBaseZ,
        w: winGap,
        axis: 'z',
        floorY: worldBaseY + curY,
        sillTopY: worldBaseY + curY + 2.3,
        ceilingY: worldBaseY + curY + floorH,
      });
    } else if (styleIndex === 1) {
      const winW = d * 0.22;
      const pillarW = (d - winW * 2) / 3;
      [-d / 2 + pillarW / 2, 0, d / 2 - pillarW / 2].forEach((pz) => {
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

        windowOpenings.push({
          x: worldBaseX + wx,
          z: worldBaseZ + wz,
          w: winW,
          axis: 'z',
          floorY: worldBaseY + curY,
          sillTopY: worldBaseY + curY + 2.6,
          ceilingY: worldBaseY + curY + floorH,
        });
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

      windowOpenings.push({
        x: worldBaseX + wx,
        z: worldBaseZ + d / 2 - 1.6 - (openD - 1.6) / 2,
        w: openD - 1.6,
        axis: 'z',
        floorY: worldBaseY + curY,
        sillTopY: worldBaseY + curY + 2.2,
        ceilingY: worldBaseY + curY + floorH,
      });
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

        windowOpenings.push({
          x: worldBaseX + wx,
          z: worldBaseZ + wz,
          w: winW,
          axis: 'z',
          floorY: worldBaseY + curY,
          sillTopY: worldBaseY + curY + 1.8,
          ceilingY: worldBaseY + curY + floorH,
        });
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
    windowStyle = 0,
    extra?: ExtraBuildingBuilder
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

    const foundation = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 24, d + 1.4), floorMat);
    foundation.position.y = -12.0;
    foundation.receiveShadow = true;
    group.add(foundation);

    const groundSlab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4), floorMat);
    groundSlab.position.y = 0.25;
    groundSlab.receiveShadow = true;
    group.add(groundSlab);

    const rampRun = 6.4;
    const frontSampleX = x;
    const frontSampleZ = z + d / 2 + rampRun;
    const roadAtDoor = sampleRoad(frontSampleX, frontSampleZ);
    const roadSurf =
      roadAtDoor.dist <= roadAtDoor.halfW + 3 ? getRoadSurfaceY(frontSampleX, frontSampleZ) : -999;
    const frontGroundY = Math.max(getExactTerrainSurfaceY(frontSampleX, frontSampleZ), roadSurf);
    const entryBottomLocalY = Math.min(0.15, frontGroundY - yBase - 0.15);
    const rampRise = Math.max(0.35, 0.5 - entryBottomLocalY);
    const entryRampLen = Math.hypot(rampRun, rampRise);
    const entryRampAngle = Math.atan2(rampRise, rampRun);

    const entryRamp = new THREE.Mesh(new THREE.BoxGeometry(doorW + 2.4, 0.6, entryRampLen), rampMat);
    entryRamp.position.set(0, (0.5 + entryBottomLocalY) * 0.5 - 0.25, d / 2 + rampRun * 0.5);
    entryRamp.rotation.x = entryRampAngle;
    group.add(entryRamp);

    const stepCount = 5;
    for (let s = 0; s < stepCount; s++) {
      const frac = (s + 0.5) / stepCount;
      const stepTopLocal = 0.4 - frac * rampRise;
      const stepBaseLocal = entryBottomLocalY - 4.0;
      const stepH = Math.max(0.5, stepTopLocal - stepBaseLocal);
      const stepMesh = new THREE.Mesh(
        new THREE.BoxGeometry(doorW + 2.6, stepH, rampRun / stepCount + 0.35),
        floorMat
      );
      stepMesh.position.set(0, stepBaseLocal + stepH * 0.5, d / 2 + frac * rampRun);
      group.add(stepMesh);
    }

    const totalWallH = floors * floorH;
    const minBuildingY = yBase + 0.5;
    const maxBuildingY = yBase + 0.5 + totalWallH;

    wallColliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z - d / 2 + thick,
      minY: minBuildingY,
      maxY: maxBuildingY,
    });
    wallColliders.push({
      minX: x - w / 2,
      maxX: x - w / 2 + thick,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      minY: minBuildingY,
      maxY: maxBuildingY,
    });
    wallColliders.push({
      minX: x + w / 2 - thick,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      minY: minBuildingY,
      maxY: maxBuildingY,
    });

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

    const mainSlabW = w * 0.64;
    const sideSlabW = w - mainSlabW - 1.6;
    const stairZoneD = d * 0.46;
    const zBot = d * 0.16;
    const zTop = zBot - stairZoneD;
    const frontLen = d / 2 - 0.8 - zBot;
    const backLen = zTop - (-d / 2 + 0.8);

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

        windowOpenings.push({
          x,
          z: z - d / 2 + thick / 2,
          w: bGap,
          axis: 'x',
          floorY: yBase + curY,
          sillTopY: yBase + curY + 3.0,
          ceilingY: yBase + curY + floorH,
        });
      }

      buildVariedSideWall(
        group,
        -w / 2 + thick / 2,
        curY,
        floorH,
        d,
        thick,
        wallMat,
        roofMat,
        windowStyle,
        x,
        yBase,
        z
      );
      buildVariedSideWall(
        group,
        w / 2 - thick / 2,
        curY,
        floorH,
        d,
        thick,
        wallMat,
        roofMat,
        windowStyle,
        x,
        yBase,
        z
      );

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

        // Door frame posts, open leaves & canopy awning
        [-1, 1].forEach((sd) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.8, doorH, thick + 0.8), roofMat);
          post.position.set(sd * (doorW / 2 + 0.2), curY + doorH / 2, d / 2 - thick / 2 + 0.2);
          group.add(post);

          const th = 1.75;
          const llen = doorW * 0.5;
          const hz0 = d / 2 - thick / 2;
          const ddx = -sd * Math.cos(th);
          const ddz = -Math.sin(th);
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(llen, doorH - 0.4, 0.35), doorLeafMat);
          leaf.position.set(
            (sd * doorW) / 2 + (ddx * llen) / 2,
            curY + (doorH - 0.4) / 2 + 0.2,
            hz0 + (ddz * llen) / 2
          );
          leaf.rotation.y = Math.atan2(-ddz, ddx);
          group.add(leaf);
        });
        const awn = new THREE.Mesh(new THREE.BoxGeometry(doorW + 3, 0.5, 3), roofMat);
        awn.position.set(0, curY + doorH + 0.5, d / 2 + 1.2);
        group.add(awn);
      } else {
        if (windowStyle === 0 || windowStyle === 2) {
          const balcony = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, thick), roofMat);
          balcony.position.set(0, curY + 1.2, d / 2 - thick / 2);
          group.add(balcony);

          windowOpenings.push({
            x,
            z: z + d / 2 - thick / 2,
            w: w - 2.4,
            axis: 'x',
            floorY: yBase + curY,
            sillTopY: yBase + curY + 2.4,
            ceilingY: yBase + curY + floorH,
          });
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

            windowOpenings.push({
              x: x + fx,
              z: z + d / 2 - thick / 2,
              w: fWinW,
              axis: 'x',
              floorY: yBase + curY,
              sillTopY: yBase + curY + 2.3,
              ceilingY: yBase + curY + floorH,
            });
          });
        }
      }

      const nextY = curY + floorH;
      const mainSlab = new THREE.Mesh(new THREE.BoxGeometry(mainSlabW, 0.8, d - 1.6), floorMat);
      mainSlab.position.set(-w / 2 + mainSlabW / 2 + 0.8, nextY, 0);
      group.add(mainSlab);

      const stairSideX = w / 2 - sideSlabW / 2 - 0.8;
      if (frontLen > 0.2) {
        const frontSideSlab = new THREE.Mesh(new THREE.BoxGeometry(sideSlabW, 0.8, frontLen), floorMat);
        frontSideSlab.position.set(stairSideX, nextY, (zBot + d / 2 - 0.8) * 0.5);
        group.add(frontSideSlab);
      }
      if (backLen > 0.2) {
        const backSideSlab = new THREE.Mesh(new THREE.BoxGeometry(sideSlabW, 0.8, backLen), floorMat);
        backSideSlab.position.set(stairSideX, nextY, (-d / 2 + 0.8 + zTop) * 0.5);
        group.add(backSideSlab);
      }

      const rampLen = Math.hypot(stairZoneD, floorH);
      const rampAngle = Math.atan2(floorH, stairZoneD);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(sideSlabW - 0.4, 0.55, rampLen), rampMat);
      ramp.position.set(stairSideX, curY + floorH / 2, (zBot + zTop) * 0.5);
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
    climbableBuildings.push({
      x,
      z,
      w,
      d,
      doorW,
      yBase,
      entryBottomY: yBase + entryBottomLocalY,
      floors,
      floorH,
    });

    if (extra) {
      extra({ x, z, yBase, w, d, floors, floorH, roofY });
    }
  }

  // --- ALL 13 UNIQUE LANDMARKS (Airbase, Military Base, Downtown, Mall, Harbor, Hospital, Residential, Dam, Fort, Lighthouse, Windfarm, Crater/Summit) ---
  buildAllUniqueLandmarks({
    scene,
    isSoftwareGl,
    getTerrainY: (lx, lz) => getExactTerrainSurfaceY(lx, lz),
    createClimbableBuilding,
    addBoxCollider: (minX, maxX, minZ, maxZ, minY, maxY) => {
      wallColliders.push({ minX, maxX, minZ, maxZ, minY, maxY });
    },
    addStaticMesh: (obj) => {
      freezeStatic(obj);
      scene.add(obj);
      cameraOccluders.push(obj);
    },
    walkPlatforms,
    walkRamps,
    windRotors,
    radars,
  });

  let roadOnlyMode = false;
  function canPlaceBuilding(x: number, z: number, minGap = 48): boolean {
    const isl = getIsland(x, z);
    if (!isl || isl.warmup || Math.hypot(x - isl.cx, z - isl.cz) > isl.r - 75) return false;
    if (isReservedSpot(x, z)) return false;
    if (roadOnlyMode) {
      if (getRawTerrainY(x, z) < 4.5) return false;
      if (sampleRoad(x, z).dist > 95) return false;
    }
    if (isRiver(x, z) || isNearRoad(x, z, 42)) return false;
    for (let i = 0; i < placedBuildings.length; i++) {
      const b = placedBuildings[i];
      if (Math.hypot(x - b.x, z - b.z) < minGap) return false;
    }
    placedBuildings.push({ x, z });
    return true;
  }

  // 1. METRO CITY
  const metroCoords: [number, number][] = [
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

  // 3. Roadside Towns, Villages & Sunset Bay
  roadOnlyMode = true;
  const palSets: Record<string, number[][]> = {
    snow: [[0xf8fafc, 0x38bdf8], [0xe0f2fe, 0x0369a1], [0x92400e, 0xf8fafc], [0xcbd5e1, 0x2563eb]],
    meadow: [[0xfef3c7, 0xdc2626], [0xbae6fd, 0x2563eb], [0xf8fafc, 0x16a34a], [0xfde68a, 0xd97706]],
    desert: [[0xfed7aa, 0xc2410c], [0xfef3c7, 0xb45309], [0xe2e8f0, 0x475569], [0xd97706, 0x78350f]],
    forest: [[0x92400e, 0xe0f2fe], [0x78350f, 0xbae6fd], [0xfde68a, 0xb45309], [0xf8fafc, 0x16a34a]],
  };
  const townCenters: [string, number, number][] = [
    ['Frostpeak', -1500, -1250],
    ['Icefall', 1500, -1250],
    ['Dune Town', 1900, -500],
    ['Oasis', 1900, 500],
    ['Pinehill', -1900, -500],
    ['Lakeside', -1900, 500],
    ['Farmlands', -1000, 1680],
    ['Orchard', 1000, 1680],
    ['Sunset Bay', 0, 5350],
    ['Northreach', 0, -3700],
    ['Eastfork', 3650, -500],
    ['Westvale', -3650, 500],
    ['Southport', 0, 3700],
    ['Highmoor', 2600, -2600],
    ['Greenhaven', 2600, 2600],
    ['Stonebridge', -2600, 2600],
    ['Frostgate', -2600, -2600],
  ];

  function hash2(x: number, z: number): number {
    const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    return v - Math.floor(v);
  }

  roadPaths.forEach((pts, ri) => {
    const width = roadDefinitions[ri].width;
    let acc = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      acc += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      const spacing = 44 + hash2(p.x * 0.1, p.z * 0.1) * 26;
      if (acc < spacing) continue;
      acc = 0;
      if (isWaterPoint(p.x, p.z) || getRawTerrainY(p.x, p.z) < 5) continue;

      let town = false;
      for (const tc of townCenters) {
        if (Math.hypot(p.x - tc[1], p.z - tc[2]) < 280) {
          town = true;
          break;
        }
      }
      const clump = 0.5 + 0.5 * Math.sin(p.x * 0.0042 + 1.3) * Math.cos(p.z * 0.0037 - 0.7);

      const prev = pts[i - 1];
      const next = pts[i + 1];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const nx = -tz;
      const nz = tx;

      [-1, 1].forEach((side) => {
        const r = hash2(p.x + side * 17.3, p.z - side * 9.1);
        if (!town && r > clump * clump * (roadDefinitions[ri].dirt ? 0.5 : 0.95)) return;
        const floors = town
          ? 2 + Math.floor(hash2(p.x * 1.7, p.z * 2.3) * 3)
          : 1 + (r < 0.5 ? 1 : 0);
        const w = town ? 28 + (floors % 2) * 4 : 20 + Math.floor(r * 3) * 2;
        const d = town ? 26 : 18;
        const off = Math.max(46, width * 0.5 + 34 + (town ? 8 : 2));
        const bx = p.x + nx * side * off;
        const bz = p.z + nz * side * off;
        if (!canPlaceBuilding(bx, bz, town ? 50 : 38)) return;
        const pal = palSets[getBiomeAt(bx, bz)] || palSets.forest;
        const pc = pal[Math.floor(hash2(bx, bz) * pal.length)];
        createClimbableBuilding(bx, bz, w, d, pc[0], pc[1], floors, Math.floor(hash2(bz, bx) * 4));
      });
    }
  });

  // --- CHUNKED CULLING GROUPS FOR HUGE INSTANCED PROPS ---
  const CULL_CELL = 800;
  const cullMap = new Map<number, CullGroup>();
  const cullGroups: CullGroup[] = [];

  function getCullGroup(x: number, z: number): CullGroup {
    const kx = Math.floor(x / CULL_CELL);
    const kz = Math.floor(z / CULL_CELL);
    const key = kx * 1000 + kz;
    let g = cullMap.get(key);
    if (!g) {
      const grp = new THREE.Group();
      scene.add(grp);
      g = { grp, cx: (kx + 0.5) * CULL_CELL, cz: (kz + 0.5) * CULL_CELL };
      cullMap.set(key, g);
      cullGroups.push(g);
    }
    return g;
  }

  function addInstancedChunked<T extends { x: number; z: number }>(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: T[],
    matFn: (item: T, m: THREE.Matrix4) => void,
    colorFn?: (item: T) => number
  ) {
    if (!items.length) return;
    const buckets = new Map<number, T[]>();
    for (let i = 0; i < items.length; i++) {
      const t = items[i];
      const k = Math.floor(t.x / CULL_CELL) * 1000 + Math.floor(t.z / CULL_CELL);
      let arr = buckets.get(k);
      if (!arr) {
        arr = [];
        buckets.set(k, arr);
      }
      arr.push(t);
    }
    const col = new THREE.Color();
    const m = new THREE.Matrix4();
    buckets.forEach((list) => {
      const g = getCullGroup(list[0].x, list[0].z);
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        matFn(t, m);
        im.setMatrixAt(i, m);
        if (colorFn) im.setColorAt(i, col.setHex(colorFn(t)));
      }
      im.instanceMatrix.needsUpdate = true;
      if (colorFn && im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.frustumCulled = false;
      g.grp.add(im);
    });
  }

  interface InstItem {
    x: number;
    y: number;
    z: number;
    sx?: number;
    sy?: number;
    sz?: number;
    rot?: number;
    c?: number;
  }

  const _propObj = new THREE.Object3D();
  function propMatrix(t: InstItem, m: THREE.Matrix4) {
    _propObj.position.set(t.x, t.y, t.z);
    _propObj.rotation.set(0, t.rot || 0, 0);
    _propObj.scale.set(t.sx || 1, t.sy || 1, t.sz || 1);
    _propObj.updateMatrix();
    m.copy(_propObj.matrix);
  }

  function addInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: InstItem[],
    getColor?: (t: InstItem) => number
  ) {
    addInstancedChunked(geo, mat, items, propMatrix, getColor);
  }

  // --- INSTANCED TREES, BUSHES, ROCKS, CAMPS & WATCHTOWERS (Toon HD Materials) ---
  const trunkMat = getToonMat(0x5c2d0c);
  const pineMat = getToonMat(0x0f766e);
  const snowCapMat = getToonMat(0xf8fafc);
  const cactusMat = getToonMat(0x15803d);
  const crownMat = getToonMat(0xffffff);

  const treeTemplates: Record<
    'pine' | 'cactus' | 'broad',
    { geo: THREE.BufferGeometry; mat: THREE.Material; p: [number, number, number]; rz?: number; tint?: boolean }[]
  > = {
    pine: [
      { geo: new THREE.CylinderGeometry(2.2, 3.6, 25.3, 6), mat: trunkMat, p: [0, 8.65, 0] },
      { geo: new THREE.ConeGeometry(15, 24, 7), mat: pineMat, p: [0, 16.4, 0] },
      { geo: new THREE.ConeGeometry(12, 20, 7), mat: pineMat, p: [0, 24.0, 0] },
      { geo: new THREE.ConeGeometry(8.5, 16, 7), mat: snowCapMat, p: [0, 30.9, 0] },
    ],
    cactus: [
      { geo: new THREE.CylinderGeometry(3.0, 3.4, 34.5, 7), mat: cactusMat, p: [0, 13.25, 0] },
      { geo: new THREE.CylinderGeometry(1.9, 1.9, 11, 6), mat: cactusMat, p: [4.2, 19, 0], rz: -Math.PI / 3 },
    ],
    broad: [
      { geo: new THREE.CylinderGeometry(2.2, 3.5, 20.7, 6), mat: trunkMat, p: [0, 6.35, 0] },
      { geo: new THREE.DodecahedronGeometry(15.5, 0), mat: crownMat, p: [0, 23.7, 0], tint: true },
      { geo: new THREE.DodecahedronGeometry(12.1, 0), mat: crownMat, p: [4.5, 29.7, 2.5], tint: true },
    ],
  };

  interface TreeInstItem {
    x: number;
    y: number;
    z: number;
    k: number;
    rot: number;
    col: number;
  }

  const treeInst: Record<'pine' | 'cactus' | 'broad', TreeInstItem[]> = {
    pine: [],
    cactus: [],
    broad: [],
  };
  const crownPalettes: Record<string, number[]> = {
    forest: [0x1b4d24, 0x166534, 0x14532d, 0x1f6b2d],
    meadow: [0x2f8f3a, 0x3fa34a, 0x4cb050, 0x2d7a36],
  };
  const treeColliders: TreeCollider[] = [];

  function isNearBuilding(x: number, z: number) {
    for (let i = 0; i < placedBuildings.length; i++) {
      const b = placedBuildings[i];
      if (Math.hypot(x - b.x, z - b.z) < 42) return true;
    }
    return false;
  }

  function spawnTree(x: number, z: number) {
    if (Math.abs(x) < 280 && Math.abs(z) < 270) return;
    const isl = getIsland(x, z);
    if (!isl) return;
    if (Math.hypot(x - isl.cx, z - isl.cz) > isl.r - (isl.warmup ? 28 : 70)) return;
    if (getRawTerrainY(x, z) < 4.2 || isReservedSpot(x, z)) return;
    if (isRiver(x, z) || isNearRoad(x, z, 38) || isNearBuilding(x, z)) return;

    const y = getExactTerrainSurfaceY(x, z);
    const bw = getBiomeWeights(x, z);
    let biome: 'snow' | 'desert' | 'meadow' | 'forest' = 'forest';
    let pick = Math.random();
    for (const key of ['snow', 'desert', 'meadow', 'forest'] as const) {
      pick -= bw[key];
      if (pick <= 0) {
        biome = key;
        break;
      }
    }
    const highlandBoost = isl.warmup ? 0 : getHighlandInfluence(x, z);
    const tallScale = highlandBoost > 20 ? 1.55 + Math.min(0.65, highlandBoost / 90) : 1.15;
    const k = (0.9 + (tallScale - 1.15) * 0.5) * (0.85 + Math.random() * 0.35);

    let type: 'pine' | 'cactus' | 'broad' = 'broad';
    if (biome === 'snow' || highlandBoost > 48) type = 'pine';
    else if (biome === 'desert') type = 'cactus';

    const pal = crownPalettes[biome] || crownPalettes.forest;
    treeInst[type].push({
      x,
      y: y - 3.5,
      z,
      k,
      rot: Math.random() * Math.PI * 2,
      col: pal[Math.floor(Math.random() * pal.length)],
    });
    treeColliders.push({ x, z, r: 3.4 * k });
  }

  islands.forEach((isl) => {
    if (isl.warmup) {
      for (let i = 0; i < 36; i++) {
        const angle = (i / 36) * Math.PI * 2 + (Math.random() - 0.5) * 0.1;
        const rad = 148 + Math.random() * 45;
        spawnTree(isl.cx + Math.cos(angle) * rad, isl.cz + Math.sin(angle) * rad);
      }
      return;
    }
    const attempts = isl.main ? (isSoftwareGl ? 6500 : 11000) : 450;
    const minR = isl.main ? 280 : 60;
    for (let i = 0; i < attempts; i++) {
      const angle = Math.random() * Math.PI * 2;
      const rad = minR + Math.sqrt(Math.random()) * (isl.r - minR - 80);
      spawnTree(isl.cx + Math.cos(angle) * rad, isl.cz + Math.sin(angle) * rad);
    }
  });

  highlandPeaks.forEach((peak) => {
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2 + peak.x * 0.01;
      const r = 45 + ((k * 37) % Math.max(80, peak.r - 85));
      spawnTree(peak.x + Math.cos(a) * r, peak.z + Math.sin(a) * r);
    }
  });

  {
    const tm = new THREE.Matrix4();
    const pm = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const qp = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const vs = new THREE.Vector3();
    const vp = new THREE.Vector3();
    const ones = new THREE.Vector3(1, 1, 1);

    (['pine', 'cactus', 'broad'] as const).forEach((type) => {
      const list = treeInst[type];
      if (!list.length) return;
      treeTemplates[type].forEach((part) => {
        addInstancedChunked(
          part.geo,
          part.mat,
          list,
          (t, m) => {
            tm.compose(
              v.set(t.x, t.y, t.z),
              q.setFromEuler(e.set(0, t.rot, 0)),
              vs.set(t.k, t.k, t.k)
            );
            pm.compose(
              vp.set(part.p[0], part.p[1], part.p[2]),
              qp.setFromEuler(e.set(0, 0, part.rz || 0)),
              ones
            );
            m.multiplyMatrices(tm, pm);
          },
          part.tint ? (t) => t.col : undefined
        );
      });
    });
  }

  // --- BUSHES, ROCKS, FOREST CAMPS & HILLTOP WATCHTOWERS ---
  function freeSpot(x: number, z: number, roadBuf: number): boolean {
    const isl = getIsland(x, z);
    if (!isl || isl.warmup || Math.hypot(x - isl.cx, z - isl.cz) > isl.r - 90) return false;
    if (getRawTerrainY(x, z) < 5 || isRiver(x, z) || isReservedSpot(x, z)) return false;
    if (isNearRoad(x, z, roadBuf) || isNearBuilding(x, z)) return false;
    return true;
  }

  const bushes: InstItem[] = [];
  const rocks: InstItem[] = [];
  const tents: InstItem[] = [];
  const fires: InstItem[] = [];
  const towerBase: InstItem[] = [];
  const towerDeck: InstItem[] = [];
  const towerRoof: InstItem[] = [];
  const mainIsl = islands[0];

  const bushAttempts = isSoftwareGl ? 6000 : 11000;
  for (let i = 0; i < bushAttempts; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 120 + Math.sqrt(Math.random()) * (mainIsl.r - 220);
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    if (Math.abs(x) < 280 && Math.abs(z) < 270) continue;
    if (!freeSpot(x, z, 22)) continue;
    if (getBiomeWeights(x, z).snow > 0.6 && Math.random() < 0.6) continue;
    const s = 0.7 + Math.random() * 0.9;
    bushes.push({
      x,
      y: getExactTerrainSurfaceY(x, z) + 1.5,
      z,
      sx: s * 4.5,
      sy: s * 3.2,
      sz: s * 4.5,
      rot: Math.random() * 6.28,
      c: Math.random(),
    });
  }

  const rockAttempts = isSoftwareGl ? 1800 : 3000;
  for (let i = 0; i < rockAttempts; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 150 + Math.sqrt(Math.random()) * (mainIsl.r - 250);
    const cx = Math.cos(a) * rad;
    const cz = Math.sin(a) * rad;
    if (Math.abs(cx) < 280 && Math.abs(cz) < 270) continue;
    const hb = getHighlandInfluence(cx, cz);
    const n = 1 + Math.floor(Math.random() * 3) + (hb > 25 ? 2 : 0);
    for (let k = 0; k < n; k++) {
      const x = cx + (Math.random() - 0.5) * 26;
      const z = cz + (Math.random() - 0.5) * 26;
      if (!freeSpot(x, z, 24)) continue;
      const s = (0.8 + Math.random() * 1.8) * (hb > 25 ? 1.5 : 1);
      rocks.push({
        x,
        y: getExactTerrainSurfaceY(x, z) + s * 1.2,
        z,
        sx: s * (0.9 + Math.random() * 0.5),
        sy: s * (0.6 + Math.random() * 0.4),
        sz: s * (0.9 + Math.random() * 0.5),
        rot: Math.random() * 6.28,
        c: Math.random(),
      });
      treeColliders.push({ x, z, r: s * 4.0 });
    }
  }

  const tentCols = [0xdc2626, 0x2563eb, 0xf59e0b, 0x16a34a, 0xa855f7];
  for (let i = 0, made = 0; i < 900 && made < 60; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 500 + Math.sqrt(Math.random()) * (mainIsl.r - 650);
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    if (!freeSpot(x, z, 70)) continue;
    if (getHighlandInfluence(x, z) > 30) continue;
    const y = getExactTerrainSurfaceY(x, z);
    fires.push({ x, y: y + 1, z });
    for (let k = 0; k < 3; k++) {
      const ta = k * 2.094 + Math.random();
      tents.push({
        x: x + Math.cos(ta) * 11,
        y: y + 3.6,
        z: z + Math.sin(ta) * 11,
        rot: Math.random() * 6.28,
        c: tentCols[Math.floor(Math.random() * tentCols.length)],
      });
    }
    placedBuildings.push({ x, z });
    made++;
  }

  for (let i = 0, made = 0; i < 2400 && made < 36; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 400 + Math.sqrt(Math.random()) * (mainIsl.r - 550);
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    if (getHighlandInfluence(x, z) < 22 || !freeSpot(x, z, 60)) continue;
    const y = getExactTerrainSurfaceY(x, z);
    towerBase.push({ x, y: y + 10, z, rot: 0 });
    towerDeck.push({ x, y: y + 21.5, z, rot: 0 });
    towerRoof.push({ x, y: y + 26, z, rot: Math.PI / 4 });
    placedBuildings.push({ x, z });
    treeColliders.push({ x, z, r: 4.5 });
    made++;
  }

  // Pulau Terpencil Warmup Props
  const warmupCrates: InstItem[] = [];
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2;
    const rad = 48 + (i % 3) * 32;
    const cx = SPAWN_ISLAND.cx + Math.cos(ang) * rad;
    const cz = SPAWN_ISLAND.cz + Math.sin(ang) * rad;
    const cy = getExactTerrainSurfaceY(cx, cz);
    warmupCrates.push({
      x: cx,
      y: cy + 2.2,
      z: cz,
      sx: 5.5,
      sy: 4.4,
      sz: 5.5,
      rot: ang,
      c: tentCols[i % tentCols.length],
    });
    treeColliders.push({ x: cx, z: cz, r: 3.6 });
  }
  addInstanced(
    new THREE.BoxGeometry(1, 1, 1),
    getToonMat(0xffffff),
    warmupCrates,
    (t) => t.c ?? 0xfacc15
  );

  // SODA MAYHEM – THE FIRST DROP: Low Poly Giant Soda Cans & Festival Pillars
  const sodaCanBodies: InstItem[] = [];
  const sodaCanRims: InstItem[] = [];
  const sodaCanStripes: InstItem[] = [];
  const sodaBannerPoles: InstItem[] = [];
  const sodaBannerFlags: InstItem[] = [];
  const sodaPalette = [0xef4444, 0x0ea5e9, 0x84cc16, 0xfacc15, 0xec4899];

  const pushSodaMonument = (sx: number, sz: number, scale: number, colIdx: number) => {
    const sy = getExactTerrainSurfaceY(sx, sz);
    const col = sodaPalette[colIdx % sodaPalette.length];
    const h = 6.2 * scale;
    sodaCanBodies.push({ x: sx, y: sy + h * 0.5, z: sz, sx: scale, sy: scale, sz: scale, c: col });
    sodaCanStripes.push({
      x: sx,
      y: sy + h * 0.52,
      z: sz,
      sx: scale * 1.02,
      sy: scale,
      sz: scale * 1.02,
      c: 0xffffff,
    });
    sodaCanRims.push({ x: sx, y: sy + 0.25 * scale, z: sz, sx: scale, sy: scale, sz: scale });
    sodaCanRims.push({ x: sx, y: sy + h - 0.2 * scale, z: sz, sx: scale, sy: scale, sz: scale });
    treeColliders.push({ x: sx, z: sz, r: 2.8 * scale });
  };

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.3;
    const rad = 72;
    const fx = SPAWN_ISLAND.cx + Math.cos(ang) * rad;
    const fz = SPAWN_ISLAND.cz + Math.sin(ang) * rad;
    pushSodaMonument(fx, fz, 1.35, i);

    const fy = getExactTerrainSurfaceY(fx, fz);
    sodaBannerPoles.push({ x: fx + 5.5, y: fy + 4.5, z: fz });
    sodaBannerFlags.push({
      x: fx + 5.5,
      y: fy + 7.6,
      z: fz,
      rot: ang,
      c: sodaPalette[(i + 2) % sodaPalette.length],
    });
  }

  const mainFestivalSpots: [number, number, number][] = [
    [-20, 66, 1.4],
    [22, 68, 1.5],
    [-46, -42, 1.35],
    [48, -40, 1.35],
    [-160, -520, 1.45],
    [470, -485, 1.4],
    [-420, 505, 1.45],
    [920, -240, 1.5],
    [1860, -500, 1.4],
    [1860, 500, 1.4],
    [-1860, 500, 1.4],
    [0, 5310, 1.5],
    [1100, 2850, 1.5],
    [-2100, -2350, 1.45],
    [2600, 1750, 1.5],
  ];
  mainFestivalSpots.forEach(([fx, fz, sc], idx) => {
    if (!isNearRoad(fx, fz, 14) && !isNearBuilding(fx, fz)) {
      pushSodaMonument(fx, fz, sc, idx);
      const fy = getExactTerrainSurfaceY(fx, fz);
      sodaBannerPoles.push({ x: fx + 5.2, y: fy + 4.5, z: fz + 2 });
      sodaBannerFlags.push({
        x: fx + 5.2,
        y: fy + 7.6,
        z: fz + 2,
        rot: idx * 0.8,
        c: sodaPalette[(idx + 1) % sodaPalette.length],
      });
    }
  });

  addInstanced(
    new THREE.CylinderGeometry(2.1, 2.1, 6.2, 12),
    getToonMat(0xffffff),
    sodaCanBodies,
    (t) => t.c ?? 0xef4444
  );
  addInstanced(new THREE.CylinderGeometry(2.14, 2.14, 1.8, 12), getToonMat(0xf8fafc), sodaCanStripes);
  addInstanced(new THREE.CylinderGeometry(2.2, 2.2, 0.5, 12), getToonMat(0xe2e8f0), sodaCanRims);
  addInstanced(new THREE.CylinderGeometry(0.28, 0.32, 9, 6), getToonMat(0xf8fafc), sodaBannerPoles);
  addInstanced(
    new THREE.BoxGeometry(3.6, 1.8, 0.25),
    getToonMat(0xffffff),
    sodaBannerFlags,
    (t) => t.c ?? 0xfacc15
  );

  const bushCols = [0x2f7a36, 0x3b8f3f, 0x1f6b2d, 0x4a9a45];
  const rockCols = [0x94a3b8, 0x78716c, 0x64748b, 0xa8a29e];
  addInstanced(
    new THREE.DodecahedronGeometry(1, 0),
    getToonMat(0xffffff),
    bushes,
    (t) => bushCols[Math.floor((t.c ?? 0) * bushCols.length)]
  );
  addInstanced(
    new THREE.DodecahedronGeometry(5, 0),
    getToonMat(0xffffff),
    rocks,
    (t) => rockCols[Math.floor((t.c ?? 0) * rockCols.length)]
  );
  addInstanced(
    new THREE.ConeGeometry(6.5, 7.2, 4),
    getToonMat(0xffffff),
    tents,
    (t) => t.c ?? 0xef4444
  );
  addInstanced(new THREE.CylinderGeometry(1.8, 2.4, 2, 7), new THREE.MeshBasicMaterial({ color: 0xf97316 }), fires);
  addInstanced(new THREE.BoxGeometry(3.2, 20, 3.2), getToonMat(0x7c4a1e), towerBase);
  addInstanced(new THREE.BoxGeometry(12, 1.6, 12), getToonMat(0x5c3a1a), towerDeck);
  addInstanced(new THREE.ConeGeometry(9.5, 7, 4), getToonMat(0xdc2626), towerRoof);

  // --- 3D CARTOON CLOUDS ---
  const clouds: THREE.Object3D[] = [];
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const basePuffGeo = new THREE.SphereGeometry(28, 8, 7);
  const cloudVariantGeos: THREE.BufferGeometry[] = [3, 4, 5].map((puffs, vIdx) => {
    const parts: THREE.BufferGeometry[] = [];
    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    for (let p = 0; p < puffs; p++) {
      const g = basePuffGeo.clone();
      const s = 0.85 + ((vIdx + p) % 4) * 0.16;
      pos.set((p - 1) * 28, ((vIdx + p) % 3) * 2.5, ((p % 2) - 0.5) * 14);
      scl.set(1.3 * s, 0.75 * s, 1.1 * s);
      m4.compose(pos, quat, scl);
      g.applyMatrix4(m4);
      parts.push(g);
    }
    const merged = mergeGeometries(parts, false) || basePuffGeo.clone();
    parts.forEach((g) => g.dispose());
    return merged;
  });
  basePuffGeo.dispose();

  const cloudCount = isSoftwareGl ? 60 : 96;
  for (let i = 0; i < cloudCount; i++) {
    const cloud = new THREE.Mesh(cloudVariantGeos[i % cloudVariantGeos.length], cloudMat);
    cloud.position.set(
      Math.sin(i * 12.7) * 0.5 * MAP_SIZE,
      275 + (i % 5) * 16,
      Math.cos(i * 7.3) * 0.5 * MAP_SIZE
    );
    scene.add(cloud);
    clouds.push(cloud);
  }

  // --- STATIC MINIMAP BASE CANVAS (512x512 for 12000x12000 world) ---
  const staticMinimapCanvas = document.createElement('canvas');
  staticMinimapCanvas.width = 512;
  staticMinimapCanvas.height = 512;
  const mCtx = staticMinimapCanvas.getContext('2d')!;
  const w = 512;
  const h = 512;
  const miniImg = mCtx.createImageData(w, h);
  for (let py = 0; py < h; py++) {
    const wz = ((py + 0.5) / h - 0.5) * MAP_SIZE;
    for (let px = 0; px < w; px++) {
      const wx = ((px + 0.5) / w - 0.5) * MAP_SIZE;
      let col = getGroundColor(wx, wz, hGrid);
      if (getIsland(wx, wz) && waterEdgeDist(wx, wz) < 0) {
        col = [56, 189, 248];
      }
      const o = (py * w + px) * 4;
      miniImg.data[o] = col[0];
      miniImg.data[o + 1] = col[1];
      miniImg.data[o + 2] = col[2];
      miniImg.data[o + 3] = 255;
    }
  }
  mCtx.putImageData(miniImg, 0, 0);

  mCtx.fillStyle = 'rgba(15, 23, 42, 0.58)';
  placedBuildings.forEach((b) => {
    const bx = (b.x / MAP_SIZE + 0.5) * w;
    const by = (b.z / MAP_SIZE + 0.5) * h;
    mCtx.fillRect(bx - 1.3, by - 1.3, 2.6, 2.6);
  });

  roadPaths.forEach((pts, ri) => {
    mCtx.strokeStyle = roadDefinitions[ri].dirt ? '#a38660' : '#4b5563';
    mCtx.lineWidth = roadDefinitions[ri].dirt ? 1.5 : 2.1;
    mCtx.beginPath();
    pts.forEach((p, idx) => {
      const mx = (p.x / MAP_SIZE + 0.5) * w;
      const my = (p.z / MAP_SIZE + 0.5) * h;
      if (idx === 0) mCtx.moveTo(mx, my);
      else mCtx.lineTo(mx, my);
    });
    mCtx.stroke();
  });

  // 8x8 Grid + Sector Labels
  mCtx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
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

  const wallGrid = createSpatialGrid<WallBoxCollider>(96);
  for (let i = 0; i < wallColliders.length; i++) {
    const wCol = wallColliders[i];
    insertIntoSpatialGrid(wallGrid, wCol, wCol.minX - 6, wCol.maxX + 6, wCol.minZ - 6, wCol.maxZ + 6);
  }

  const treeGrid = createSpatialGrid<TreeCollider>(96);
  for (let i = 0; i < treeColliders.length; i++) {
    const tc = treeColliders[i];
    const pad = tc.r + 6;
    insertIntoSpatialGrid(treeGrid, tc, tc.x - pad, tc.x + pad, tc.z - pad, tc.z + pad);
  }

  const buildingGrid = createSpatialGrid<ClimbableBuilding>(96);
  for (let i = 0; i < climbableBuildings.length; i++) {
    const b = climbableBuildings[i];
    insertIntoSpatialGrid(
      buildingGrid,
      b,
      b.x - b.w * 0.5 - 10,
      b.x + b.w * 0.5 + 10,
      b.z - b.d * 0.5 - 10,
      b.z + b.d * 0.5 + 14
    );
  }

  return {
    climbableBuildings,
    placedBuildings,
    wallColliders,
    windowOpenings,
    treeColliders,
    walkPlatforms,
    walkRamps,
    cullGroups,
    windRotors,
    radars,
    wallGrid,
    treeGrid,
    buildingGrid,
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
  eyeOffset = 0,
  buildingGrid?: SpatialGrid<ClimbableBuilding>,
  walkPlatforms?: WalkPlatform[],
  walkRamps?: WalkRamp[]
): number {
  const terrainSurfaceY = getExactTerrainSurfaceY(px, pz);
  const r = sampleRoad(px, pz);
  let roadSurfaceY = -999;
  const roadTop = r.y + (r.dirt ? 0.15 : 0.85);
  if (r.dist <= r.halfW + 0.6) {
    roadSurfaceY = roadTop;
  } else if (r.dist < r.halfW + 2.8) {
    // Smooth shoulder taper between road curb and terrain so stepping off curbs never drops abruptly
    const shoulderT = (r.dist - (r.halfW + 0.6)) / 2.2;
    const smoothT = shoulderT * shoulderT * (3 - 2 * shoulderT);
    roadSurfaceY = roadTop * (1 - smoothT) + terrainSurfaceY * smoothT;
  }

  const surfaceY = Math.max(terrainSurfaceY, roadSurfaceY);
  const groundY = Math.max(-0.5, surfaceY) + eyeOffset;

  let bestSupportY = -Infinity;
  const checkCandidate = (c: number) => {
    // Up to 2.95m vertical tolerance so fast sprinting/driving up stairs & ramps never slips underneath
    if (c <= py + 2.95 && c > bestSupportY) {
      bestSupportY = c;
    }
  };
  checkCandidate(groundY);

  // Landmark walkable platforms (skybridges, mall glass atrium upper floors, dam roadway, airport apron, etc.)
  if (walkPlatforms) {
    for (let i = 0; i < walkPlatforms.length; i++) {
      const pf = walkPlatforms[i];
      if (px >= pf.x0 - 0.5 && px <= pf.x1 + 0.5 && pz >= pf.z0 - 0.5 && pz <= pf.z1 + 0.5) {
        checkCandidate(pf.y + eyeOffset);
      }
    }
  }

  // Landmark walkable ramps (mall escalators, mall rooftop car ramp, industrial exterior metal stairs)
  if (walkRamps) {
    for (let i = 0; i < walkRamps.length; i++) {
      const rp = walkRamps[i];
      if (px >= rp.x0 - 0.6 && px <= rp.x1 + 0.6 && pz >= rp.z0 - 0.6 && pz <= rp.z1 + 0.6) {
        const span = rp.axis === 'x' ? rp.x1 - rp.x0 || 1 : rp.z1 - rp.z0 || 1;
        const pos = rp.axis === 'x' ? px - rp.x0 : pz - rp.z0;
        const t = Math.max(0, Math.min(1, pos / span));
        checkCandidate(rp.yStart + (rp.yEnd - rp.yStart) * t + eyeOffset);
      }
    }
  }

  const list = buildingGrid ? getSpatialCell(buildingGrid, px, pz) : climbableBuildings;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const dx = px - b.x;
    const dz = pz - b.z;

    if (Math.abs(dx) > b.w / 2 + 1.6 || dz < -b.d / 2 - 1.2 || dz > b.d / 2 + 6.8) {
      continue;
    }

    // 1. Exterior grounded front entrance ramp/staircase
    if (Math.abs(dx) <= b.doorW / 2 + 1.8 && dz >= b.d / 2 - 0.9 && dz <= b.d / 2 + 6.6) {
      const entryProgress = Math.max(0, Math.min(1, (b.d / 2 + 6.6 - dz) / 6.6));
      checkCandidate(b.entryBottomY + entryProgress * (b.yBase + 0.5 - b.entryBottomY) + eyeOffset);
    }

    // 2. Interior floors, overlapping landings, stairs & roof
    if (Math.abs(dx) <= b.w / 2 - 0.1 && Math.abs(dz) <= b.d / 2 - 0.1) {
      checkCandidate(b.yBase + 0.5 + eyeOffset);

      const mainSlabW = b.w * 0.64;
      const stairStartX = -b.w / 2 + mainSlabW + 0.8;
      const stairZoneD = b.d * 0.46;
      const zBot = b.d * 0.16;
      const zTop = zBot - stairZoneD;

      const isMainSlab = dx <= stairStartX + 0.85;
      const isFrontLanding = dz >= zBot - 0.85;
      const isBackLanding = dz <= zTop + 0.85;

      if (isMainSlab || isFrontLanding || isBackLanding) {
        for (let f = 1; f <= b.floors; f++) {
          checkCandidate(b.yBase + 0.5 + f * b.floorH + eyeOffset);
        }
      }

      if (dx > stairStartX - 0.9 && dz >= zTop - 0.9 && dz <= zBot + 0.9) {
        const rampT = Math.max(0, Math.min(1, (zBot - dz) / stairZoneD));
        for (let f = 0; f < b.floors; f++) {
          checkCandidate(b.yBase + 0.5 + (f + rampT) * b.floorH + eyeOffset);
        }
      }
    }
  }

  return bestSupportY === -Infinity ? groundY : bestSupportY;
}
