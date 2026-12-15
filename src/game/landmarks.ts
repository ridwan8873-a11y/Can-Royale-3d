/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { getToonMat } from './characters';

export interface WalkPlatform {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
}

export interface WalkRamp {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  yStart: number; // height at z0 (if axis==='z') or x0 (if axis==='x')
  yEnd: number;   // height at z1 (if axis==='z') or x1 (if axis==='x')
  axis: 'x' | 'z';
}

export interface LandmarkBuildingSpec {
  x: number;
  z: number;
  yBase: number;
  w: number;
  d: number;
  floors: number;
  floorH: number;
  roofY: number;
}

export type ExtraBuildingBuilder = (spec: LandmarkBuildingSpec) => void;

export interface LandmarkBuildContext {
  scene: THREE.Scene;
  isSoftwareGl: boolean;
  getTerrainY: (x: number, z: number) => number;
  createClimbableBuilding: (
    x: number,
    z: number,
    w: number,
    d: number,
    wallColor: number,
    accentColor: number,
    floors?: number,
    windowStyle?: number,
    extra?: ExtraBuildingBuilder
  ) => void;
  addBoxCollider: (minX: number, maxX: number, minZ: number, maxZ: number, minY: number, maxY: number) => void;
  addStaticMesh: (mesh: THREE.Object3D) => void;
  walkPlatforms: WalkPlatform[];
  walkRamps: WalkRamp[];
  windRotors: THREE.Object3D[];
  radars: THREE.Object3D[];
}

class MB {
  private ox: number;
  private oy: number;
  private oz: number;
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  constructor(ox = 0, oy = 0, oz = 0) {
    this.ox = ox;
    this.oy = oy;
    this.oz = oz;
  }

  private hex(c: number): [number, number, number] {
    return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
  }

  quad(a: number[], b: number[], c: number[], d: number[], col: number) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const base = this.pos.length / 3;
    const rgb = this.hex(col);
    const pts = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      const p = pts[i];
      this.pos.push(this.ox + p[0], this.oy + p[1], this.oz + p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(rgb[0], rgb[1], rgb[2]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  tri(a: number[], b: number[], c: number[], col: number) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const base = this.pos.length / 3;
    const rgb = this.hex(col);
    const pts = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const p = pts[i];
      this.pos.push(this.ox + p[0], this.oy + p[1], this.oz + p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(rgb[0], rgb[1], rgb[2]);
    }
    this.idx.push(base, base + 1, base + 2);
  }

  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, col: number, ry = 0) {
    const hw = w / 2;
    const hd = d / 2;
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const y1 = y0 + h;
    const P = (sx: number, y: number, sz: number) => {
      const lx = sx * hw;
      const lz = sz * hd;
      return [cx + lx * c + lz * s, y, cz - lx * s + lz * c];
    };
    const a = P(-1, y0, -1);
    const b = P(1, y0, -1);
    const cc = P(1, y1, -1);
    const dd = P(-1, y1, -1);
    const e = P(-1, y0, 1);
    const f = P(1, y0, 1);
    const g = P(1, y1, 1);
    const hh = P(-1, y1, 1);
    this.quad(e, f, g, hh, col);
    this.quad(b, a, dd, cc, col);
    this.quad(f, b, cc, g, col);
    this.quad(a, e, hh, dd, col);
    this.quad(hh, g, cc, dd, col);
    this.quad(a, b, f, e, col);
  }

  cyl(cx: number, y0: number, cz: number, rb: number, rt: number, h: number, col: number, seg = 10) {
    for (let k = 0; k < seg; k++) {
      const a1 = (k / seg) * 6.2832;
      const a2 = ((k + 1) / seg) * 6.2832;
      const b1 = [cx + Math.cos(a1) * rb, y0, cz + Math.sin(a1) * rb];
      const b2 = [cx + Math.cos(a2) * rb, y0, cz + Math.sin(a2) * rb];
      if (rt > 0.01) {
        const t1 = [cx + Math.cos(a1) * rt, y0 + h, cz + Math.sin(a1) * rt];
        const t2 = [cx + Math.cos(a2) * rt, y0 + h, cz + Math.sin(a2) * rt];
        this.quad(b2, b1, t1, t2, col);
        this.tri([cx, y0 + h, cz], t2, t1, col);
      } else {
        this.tri(b2, b1, [cx, y0 + h, cz], col);
      }
    }
  }

  dome(cx: number, y0: number, cz: number, r: number, col: number, seg = 10) {
    const lat = [0, 0.6, 1.1, 1.5708];
    for (let i = 0; i < 3; i++) {
      const r1 = Math.cos(lat[i]) * r;
      const r2 = Math.cos(lat[i + 1]) * r;
      const h1 = Math.sin(lat[i]) * r;
      const h2 = Math.sin(lat[i + 1]) * r;
      for (let k = 0; k < seg; k++) {
        const a1 = (k / seg) * 6.2832;
        const a2 = ((k + 1) / seg) * 6.2832;
        const p1 = [cx + Math.cos(a1) * r1, y0 + h1, cz + Math.sin(a1) * r1];
        const p2 = [cx + Math.cos(a2) * r1, y0 + h1, cz + Math.sin(a2) * r1];
        const q1 = [cx + Math.cos(a1) * r2, y0 + h2, cz + Math.sin(a1) * r2];
        const q2 = [cx + Math.cos(a2) * r2, y0 + h2, cz + Math.sin(a2) * r2];
        if (i < 2) this.quad(p2, p1, q1, q2, col);
        else this.tri(p2, p1, [cx, y0 + h2, cz], col);
      }
    }
  }

  arch(cx: number, y0: number, cz: number, r: number, len: number, col: number, ry = 0, openFront = false) {
    const N = 8;
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const P = (lx: number, y: number, lz: number) => [cx + lx * c + lz * s, y, cz - lx * s + lz * c];
    for (let k = 0; k < N; k++) {
      const a1 = (Math.PI * k) / N;
      const a2 = (Math.PI * (k + 1)) / N;
      const x1 = Math.cos(a1) * r;
      const y1 = y0 + Math.sin(a1) * r;
      const x2 = Math.cos(a2) * r;
      const y2 = y0 + Math.sin(a2) * r;
      this.quad(P(x1, y1, -len / 2), P(x2, y2, -len / 2), P(x2, y2, len / 2), P(x1, y1, len / 2), col);
      if (!openFront) this.tri(P(0, y0, len / 2), P(x1, y1, len / 2), P(x2, y2, len / 2), col);
      this.tri(P(0, y0, -len / 2), P(x2, y2, -len / 2), P(x1, y1, -len / 2), col);
    }
  }

  prismX(cx: number, y0: number, cz: number, x0: number, x1: number, prof: [number, number][], col: number) {
    const n = prof.length;
    for (let i = 0; i < n; i++) {
      const a = prof[i];
      const b = prof[(i + 1) % n];
      this.quad(
        [cx + x0, y0 + a[1], cz + a[0]],
        [cx + x1, y0 + a[1], cz + a[0]],
        [cx + x1, y0 + b[1], cz + b[0]],
        [cx + x0, y0 + b[1], cz + b[0]],
        col
      );
    }
    for (let i = 1; i < n - 1; i++) {
      this.tri(
        [cx + x0, y0 + prof[0][1], cz + prof[0][0]],
        [cx + x0, y0 + prof[i][1], cz + prof[i][0]],
        [cx + x0, y0 + prof[i + 1][1], cz + prof[i + 1][0]],
        col
      );
      this.tri(
        [cx + x1, y0 + prof[0][1], cz + prof[0][0]],
        [cx + x1, y0 + prof[i + 1][1], cz + prof[i + 1][0]],
        [cx + x1, y0 + prof[i][1], cz + prof[i][0]],
        col
      );
    }
  }

  prismY(pts: number[][], y0: number, y1: number, col: number) {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], col);
    }
    for (let i = 1; i < n - 1; i++) {
      this.tri([pts[0][0], y1, pts[0][1]], [pts[i + 1][0], y1, pts[i + 1][1]], [pts[i][0], y1, pts[i][1]], col);
    }
  }

  vquad(x0: number, x1: number, y0: number, y1: number, z: number, col: number) {
    this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], col);
  }

  tube(p1: number[], p2: number[], rx: number, ry: number, seg: number, col: number, a0 = 0) {
    let dx = p2[0] - p1[0];
    let dy = p2[1] - p1[1];
    let dz = p2[2] - p1[2];
    const L = Math.hypot(dx, dy, dz) || 1;
    dx /= L;
    dy /= L;
    dz /= L;
    let ux = 0;
    let uy = 1;
    let uz = 0;
    if (Math.abs(dy) > 0.95) {
      ux = 1;
      uy = 0;
      uz = 0;
    }
    let Rx = dy * uz - dz * uy;
    let Ry = dz * ux - dx * uz;
    let Rz = dx * uy - dy * ux;
    const rl = Math.hypot(Rx, Ry, Rz) || 1;
    Rx /= rl;
    Ry /= rl;
    Rz /= rl;
    const Ux = Ry * dz - Rz * dy;
    const Uy = Rz * dx - Rx * dz;
    const Uz = Rx * dy - Ry * dx;
    const ring = (p: number[]) => {
      const o: number[][] = [];
      for (let k = 0; k < seg; k++) {
        const a = a0 + (k / seg) * 6.2832;
        const c = Math.cos(a) * rx;
        const s = Math.sin(a) * ry;
        o.push([p[0] + Rx * c + Ux * s, p[1] + Ry * c + Uy * s, p[2] + Rz * c + Uz * s]);
      }
      return o;
    };
    const A = ring(p1);
    const B = ring(p2);
    for (let k = 0; k < seg; k++) {
      const k2 = (k + 1) % seg;
      this.quad(A[k], A[k2], B[k2], B[k], col);
      this.tri(p1, A[k2], A[k], col);
      this.tri(p2, B[k], B[k2], col);
    }
  }

  pipe(p1: number[], p2: number[], r: number, col: number, seg = 8) {
    this.tube(p1, p2, r, r, seg, col, 0);
  }

  bar(p1: number[], p2: number[], w: number, t: number, col: number) {
    this.tube(p1, p2, w * 0.7071, t * 0.7071, 4, col, Math.PI / 4);
  }

  mesh(shadow: boolean, mat: THREE.Material): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1));
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }
}

export function buildAllUniqueLandmarks(ctx: LandmarkBuildContext) {
  const {
    scene,
    isSoftwareGl,
    getTerrainY,
    createClimbableBuilding,
    addBoxCollider,
    addStaticMesh,
    walkPlatforms,
    walkRamps,
    windRotors,
    radars,
  } = ctx;

  const vertexToonMat = getToonMat(0xffffff, { doubleSide: true, vertexColors: true });

  const addMB = (mb: MB, shadow: boolean) => {
    const m = mb.mesh(!isSoftwareGl && shadow, vertexToonMat);
    addStaticMesh(m);
    scene.add(m);
    return m;
  };

  const addBox = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), getToonMat(c));
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    m.castShadow = !isSoftwareGl;
    m.receiveShadow = true;
    addStaticMesh(m);
    scene.add(m);
    return m;
  };

  const addCyl = (rt: number, rb: number, h: number, c: number, x: number, y: number, z: number, seg = 14) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), getToonMat(c));
    m.position.set(x, y, z);
    m.castShadow = !isSoftwareGl;
    m.receiveShadow = true;
    addStaticMesh(m);
    scene.add(m);
    return m;
  };

  const addCone = (r: number, h: number, c: number, x: number, y: number, z: number, seg = 12, ry = 0) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), getToonMat(c));
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    m.castShadow = !isSoftwareGl;
    addStaticMesh(m);
    scene.add(m);
    return m;
  };

  const hollowBox = (
    mb: MB,
    cx: number,
    y0: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    wallCol: number,
    roofCol: number,
    doorW: number,
    doorH: number
  ) => {
    const t = 0.5;
    const hw = w / 2;
    const hd = d / 2;
    const sw = (w - doorW) / 2;
    mb.box(cx, y0, cz - hd + t / 2, w, h, t, wallCol);
    mb.box(cx - hw + t / 2, y0, cz, t, h, d, wallCol);
    mb.box(cx + hw - t / 2, y0, cz, t, h, d, wallCol);
    mb.box(cx - doorW / 2 - sw / 2, y0, cz + hd - t / 2, sw, h, t, wallCol);
    mb.box(cx + doorW / 2 + sw / 2, y0, cz + hd - t / 2, sw, h, t, wallCol);
    mb.box(cx, y0 + doorH, cz + hd - t / 2, doorW, h - doorH, t, wallCol);
    mb.box(cx, y0 + h, cz, w + 0.8, 0.6, d + 0.8, roofCol);
    mb.box(cx - doorW / 2 - 0.3, y0, cz + hd + doorW * 0.45, 0.3, doorH - 0.2, doorW * 0.9, 0x7c4a1e);
  };

  const hollowAdd = (
    cx: number,
    y0: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    wallC: number,
    roofC: number,
    doorW: number,
    doorH: number
  ) => {
    const t = 0.8;
    const hw = w / 2;
    const hd = d / 2;
    const sw = (w - doorW) / 2;
    addBox(w, h, t, wallC, cx, y0 + h / 2, cz - hd + t / 2);
    addBox(t, h, d, wallC, cx - hw + t / 2, y0 + h / 2, cz);
    addBox(t, h, d, wallC, cx + hw - t / 2, y0 + h / 2, cz);
    addBox(sw, h, t, wallC, cx - doorW / 2 - sw / 2, y0 + h / 2, cz + hd - t / 2);
    addBox(sw, h, t, wallC, cx + doorW / 2 + sw / 2, y0 + h / 2, cz + hd - t / 2);
    addBox(doorW, h - doorH, t, wallC, cx, y0 + doorH + (h - doorH) / 2, cz + hd - t / 2);
    addBox(w + 3, 2.4, d + 3, roofC, cx, y0 + h + 1.2, cz);
    addBox(0.5, doorH - 0.4, doorW * 0.9, 0x7c4a1e, cx - doorW / 2 - 0.4, y0 + (doorH - 0.4) / 2, cz + hd + doorW * 0.45);
    addBoxCollider(cx - hw, cx + hw, cz - hd, cz - hd + t, y0, y0 + h);
    addBoxCollider(cx - hw, cx - hw + t, cz - hd, cz + hd, y0, y0 + h);
    addBoxCollider(cx + hw - t, cx + hw, cz - hd, cz + hd, y0, y0 + h);
    addBoxCollider(cx - hw, cx - doorW / 2, cz + hd - t, cz + hd, y0, y0 + h);
    addBoxCollider(cx + doorW / 2, cx + hw, cz + hd - t, cz + hd, y0, y0 + h);
    walkPlatforms.push({ x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd, y: y0 + 0.1 });
  };

  const fenceSeg = (mb: MB, x1: number, z1: number, x2: number, z2: number, y0: number, col: number) => {
    const L = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.max(1, Math.round(L / 12));
    mb.bar([x1, y0 + 1.5, z1], [x2, y0 + 1.5, z2], 0.5, 0.4, col);
    mb.bar([x1, y0 + 3.6, z1], [x2, y0 + 3.6, z2], 0.5, 0.4, col);
    for (let i = 0; i <= n; i++) {
      mb.box(x1 + ((x2 - x1) * i) / n, y0, z1 + ((z2 - z1) * i) / n, 0.7, 4.3, 0.7, 0x4b5563);
    }
  };

  const addCar = (mb: MB, x: number, y0: number, z: number, col: number, ry: number) => {
    mb.box(x, y0 + 0.5, z, 8, 2.2, 4, col, ry);
    mb.box(x, y0 + 2.5, z, 4.4, 1.8, 3.4, 0xdbeafe, ry);
  };

  const metalStairs = (
    mb: MB,
    worldOx: number,
    worldOz: number,
    x: number,
    y0: number,
    z: number,
    dx: number,
    dz: number,
    hgt: number,
    w: number,
    col: number
  ) => {
    const steps = Math.round(hgt / 0.9);
    const run = 1.1;
    const yaw = Math.atan2(dx, dz);
    for (let i = 0; i < steps; i++) {
      mb.box(
        x + dx * run * (i + 0.5),
        y0 + (i + 1) * (hgt / steps) - 0.3,
        z + dz * run * (i + 0.5),
        w,
        0.4,
        run + 0.1,
        col,
        yaw
      );
    }
    const ex = x + dx * run * steps;
    const ez = z + dz * run * steps;
    [-1, 1].forEach((sd) => {
      const ox = -dz * sd * (w / 2);
      const oz = dx * sd * (w / 2);
      mb.bar([x + ox, y0 + 0.2, z + oz], [ex + ox, y0 + hgt, ez + oz], 0.3, 0.5, 0x374151);
      mb.bar([x + ox, y0 + 3.2, z + oz], [ex + ox, y0 + hgt + 3, ez + oz], 0.25, 0.25, 0xfacc15);
    });
    // Register walkable ramp so player can climb exterior industrial metal stairs cleanly
    const xMin = Math.min(x, ex) - w * 0.65;
    const xMax = Math.max(x, ex) + w * 0.65;
    const zMin = Math.min(z, ez) - 0.6;
    const zMax = Math.max(z, ez) + 0.6;
    walkRamps.push({
      x0: worldOx + xMin,
      x1: worldOx + xMax,
      z0: worldOz + (dz >= 0 ? zMin : zMax),
      z1: worldOz + (dz >= 0 ? zMax : zMin),
      yStart: y0,
      yEnd: y0 + hgt,
      axis: 'z',
    });
  };

  // ===== 1. BENDUNGAN & WADUK =====
  {
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(240, 48),
      getToonMat(0x38bdf8)
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(2200, 44, -3100);
    addStaticMesh(water);
    scene.add(water);
    const dz = -2838;
    addBox(220, 54, 26, 0xcbd5e1, 2200, 35, dz);
    addBox(226, 1.6, 30, 0x334155, 2200, 62.8, dz);
    for (let i = 0; i < 5; i++) addBox(14, 24, 4, 0x475569, 2200 + (i - 2) * 38, 50, dz + 15);
    addBox(8, 16, 8, 0xf1f5f9, 2095, 71, dz);
    addBox(8, 16, 8, 0xf1f5f9, 2305, 71, dz);
    addBoxCollider(2090, 2310, dz - 13, dz + 13, 8, 62);
    walkPlatforms.push({ x0: 2087, x1: 2313, z0: dz - 15, z1: dz + 15, y: 63.6 });
  }

  // ===== 2. AIRBASE =====
  {
    const cx = 2600;
    const cz = 1400;
    const y0 = 20;
    addBox(1000, 0.7, 64, 0x374151, cx, y0 + 0.35, cz);
    addBox(700, 0.6, 70, 0x4b5563, cx - 100, y0 + 0.3, cz - 85);
    walkPlatforms.push({ x0: cx - 500, x1: cx + 500, z0: cz - 125, z1: cz + 35, y: y0 + 0.7 });

    const dashGeo = new THREE.BoxGeometry(12, 0.2, 2);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const dashCount = 48;
    const dashIm = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dashCount; i++) {
      dummy.position.set(cx - 470 + i * 20, y0 + 0.85, cz);
      dummy.updateMatrix();
      dashIm.setMatrixAt(i, dummy.matrix);
    }
    dashIm.instanceMatrix.needsUpdate = true;
    dashIm.frustumCulled = false;
    scene.add(dashIm);

    for (let i = 0; i < 4; i++) {
      const hx = cx - 270 + i * 120;
      const hz = cz - 150;
      hollowAdd(hx, y0, hz, 80, 26, 60, 0xcbd5e1, 0x64748b, 56, 18);
    }
    addBox(10, 36, 10, 0xf1f5f9, cx + 400, y0 + 18, cz - 120);
    addBoxCollider(cx + 395, cx + 405, cz - 125, cz - 115, y0, y0 + 36);
    addBox(3.4, 5.6, 0.6, 0x7c4a1e, cx + 400, y0 + 2.8, cz - 114.8);
    addBox(20, 9, 20, 0x7dd3fc, cx + 400, y0 + 40.5, cz - 120);
    addBox(22, 2, 22, 0x334155, cx + 400, y0 + 46, cz - 120);
    [0xf8fafc, 0xfacc15, 0xef4444].forEach((col, i) => {
      const px = cx + 80 + i * 90;
      const pz = cz - 70;
      const body = addCyl(3.2, 3.2, 36, col, px, y0 + 4, pz, 10);
      body.rotation.z = Math.PI / 2;
      addBox(8, 0.8, 44, col, px - 2, y0 + 4, pz);
      addBox(1, 9, 0.8, col, px + 16, y0 + 8, pz);
      addBoxCollider(px - 18, px + 18, pz - 4, pz + 4, y0, y0 + 9);
    });
  }

  // ===== 3. FORT IRONHILL =====
  {
    const fx = -2800;
    const fz = -1100;
    const y0 = getTerrainY(fx, fz);
    const stone = 0x9ca3af;
    addBox(100, 14, 5, stone, fx, y0 + 7, fz - 50);
    addBox(5, 14, 100, stone, fx - 50, y0 + 7, fz);
    addBox(5, 14, 100, stone, fx + 50, y0 + 7, fz);
    addBox(41, 14, 5, stone, fx - 29.5, y0 + 7, fz + 50);
    addBox(41, 14, 5, stone, fx + 29.5, y0 + 7, fz + 50);
    addBoxCollider(fx - 50, fx + 50, fz - 52.5, fz - 47.5, y0, y0 + 14);
    addBoxCollider(fx - 52.5, fx - 47.5, fz - 50, fz + 50, y0, y0 + 14);
    addBoxCollider(fx + 47.5, fx + 52.5, fz - 50, fz + 50, y0, y0 + 14);
    addBoxCollider(fx - 50, fx - 9, fz + 47.5, fz + 52.5, y0, y0 + 14);
    addBoxCollider(fx + 9, fx + 50, fz + 47.5, fz + 52.5, y0, y0 + 14);

    [[-50, -50], [50, -50], [-50, 50], [50, 50]].forEach(([ox, oz]) => {
      addCyl(7, 8, 30, 0xd1d5db, fx + ox, y0 + 15, fz + oz, 12);
      addCone(9, 10, 0xb91c1c, fx + ox, y0 + 35, fz + oz, 12);
      addBoxCollider(fx + ox - 7.5, fx + ox + 7.5, fz + oz - 7.5, fz + oz + 7.5, y0, y0 + 30);
    });
    addBox(16, 34, 16, 0xd1d5db, fx, y0 + 17, fz);
    addBoxCollider(fx - 8, fx + 8, fz - 8, fz + 8, y0, y0 + 34);
    addBox(4.4, 7, 0.7, 0x3b2412, fx, y0 + 3.5, fz + 8.1);
    addBox(6, 1, 1, 0x6b7280, fx, y0 + 7.4, fz + 8.2);
    addCone(13, 12, 0xb91c1c, fx, y0 + 40, fz, 4, Math.PI / 4);
  }

  // ===== 4. LIGHTHOUSE =====
  {
    const lx = -3100;
    const lz = 3000;
    const y0 = Math.max(getTerrainY(lx, lz), 3);
    addCyl(13, 14, 4, 0x94a3b8, lx, y0 + 2, lz, 16);
    walkPlatforms.push({ x0: lx - 13, x1: lx + 13, z0: lz - 13, z1: lz + 13, y: y0 + 4 });
    addBox(3.6, 6, 0.8, 0x7c4a1e, lx, y0 + 7, lz + 7.4);
    addBox(5, 1, 1.2, 0xf8fafc, lx, y0 + 10.3, lz + 7.6);
    for (let i = 0; i < 4; i++) {
      addCyl(7.5 - i * 0.6, 8 - i * 0.6, 16, i % 2 ? 0xf8fafc : 0xdc2626, lx, y0 + 12 + i * 16, lz, 14);
    }
    addBoxCollider(lx - 8, lx + 8, lz - 8, lz + 8, y0 + 4, y0 + 76);
    addCyl(9, 9, 2, 0x334155, lx, y0 + 76, lz, 14);
    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(4, 4, 7, 12),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    lamp.position.set(lx, y0 + 80.5, lz);
    addStaticMesh(lamp);
    scene.add(lamp);
    addCone(6, 7, 0xdc2626, lx, y0 + 87.5, lz, 12);
  }

  // ===== 5. WINDFARM =====
  {
    const bladeGeo = new THREE.BoxGeometry(2, 34, 0.8);
    const bladeMat = getToonMat(0xffffff);
    for (let jx = 0; jx < 6; jx++) {
      for (let jz = 0; jz < 3; jz++) {
        const tx = 1500 + (jx - 2.5) * 150 + Math.sin(jz * 3 + jx) * 25;
        const tz = 3000 + (jz - 1) * 170 + Math.cos(jx * 2) * 25;
        const ty = getTerrainY(tx, tz);
        addCyl(2.2, 3.4, 70, 0xf8fafc, tx, ty + 35, tz, 10);
        addBox(6, 6, 12, 0xe2e8f0, tx, ty + 71, tz);
        addBoxCollider(tx - 3.4, tx + 3.4, tz - 3.4, tz + 3.4, ty, ty + 70);
        const rotor = new THREE.Group();
        rotor.position.set(tx, ty + 71, tz + 7);
        for (let b = 0; b < 3; b++) {
          const blade = new THREE.Mesh(bladeGeo, bladeMat);
          const holder = new THREE.Group();
          holder.rotation.z = b * 2.094;
          blade.position.y = 17;
          holder.add(blade);
          rotor.add(holder);
        }
        scene.add(rotor);
        windRotors.push(rotor);
      }
    }
  }

  // ===== 6. MT. EVERPEAK SUMMIT FLAG & MOUNT EMBER LAVA =====
  {
    const ex = -700;
    const ez = 2700;
    const ey = getTerrainY(ex, ez);
    addCyl(0.8, 0.8, 30, 0x78350f, ex, ey + 15, ez, 8);
    addBox(16, 9, 0.8, 0xdc2626, ex + 8, ey + 25, ez);
  }
  {
    const vx = -2900;
    const vz = -3000;
    const vy = getTerrainY(vx, vz);
    const lava = new THREE.Mesh(
      new THREE.CircleGeometry(62, 32),
      new THREE.MeshBasicMaterial({ color: 0xff5a1f })
    );
    lava.rotation.x = -Math.PI / 2;
    lava.position.set(vx, vy + 0.7, vz);
    addStaticMesh(lava);
    scene.add(lava);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(60, 82, 32),
      new THREE.MeshBasicMaterial({ color: 0xffb703 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(vx, vy + 0.5, vz);
    addStaticMesh(ring);
    scene.add(ring);
  }

  // ===== 7. METRO DOWNTOWN (8–12 Lantai Skyscrapers + Skybridges) =====
  {
    const cx = 620;
    const cz = 2850;
    const y0 = 20;
    const mb = new MB(cx, 0, cz);
    mb.box(0, y0, 0, 480, 0.4, 370, 0xcbd5e1);
    walkPlatforms.push({ x0: cx - 240, x1: cx + 240, z0: cz - 185, z1: cz + 185, y: y0 + 0.4 });
    const sy = y0 + 0.4;
    [-50, 50].forEach((zz) => mb.box(0, sy, zz, 450, 0.2, 34, 0x475569));
    [-90, 0, 90].forEach((xx) => mb.box(xx, sy, 0, 30, 0.2, 330, 0x475569));
    for (let x = -210; x <= 210; x += 24) {
      [-50, 50].forEach((zz) => mb.box(x, sy + 0.2, zz, 10, 0.1, 1.2, 0xfef08a));
    }
    for (let z = -150; z <= 150; z += 24) {
      [-90, 0, 90].forEach((xx) => mb.box(xx, sy + 0.2, z, 1.2, 0.1, 10, 0xfef08a));
    }
    [[-200, -160], [200, -160], [-200, 160], [200, 160], [0, -165], [0, 165]].forEach((p) => {
      mb.box(p[0], sy, p[1], 1.2, 5, 1.2, 0x7c4a1e);
      mb.dome(p[0], sy + 4, p[1], 4.5, 0x22c55e, 8);
    });
    const cols = [-135, -45, 45, 135];
    const rows = [-100, 0, 100];
    const floorsL = [10, 12, 9, 11, 12, 8, 12, 10, 9, 11, 8, 12];
    const pals = [
      [0x7dd3fc, 0x1d4ed8],
      [0x5eead4, 0x0f766e],
      [0xbae6fd, 0x0369a1],
      [0xf8fafc, 0xf59e0b],
      [0x93c5fd, 0x1e40af],
      [0xe0f2fe, 0x0891b2],
    ];
    const yb = y0 + 0.6;
    const roofExtra: ExtraBuildingBuilder = (c) => {
      const m = new MB(c.x, c.yBase, c.z);
      m.box(-8, c.roofY + 0.4, 6, 8, 3, 8, 0x94a3b8);
      m.box(10, c.roofY + 0.4, -6, 6, 2.2, 6, 0xcbd5e1);
      m.pipe([0, c.roofY + 0.4, 0], [0, c.roofY + 16, 0], 0.5, 0xef4444, 6);
      addMB(m, true);
    };
    rows.forEach((rz, ri) =>
      cols.forEach((cxo, ci) => {
        const n = ri * 4 + ci;
        const p = pals[(n * 5 + ri) % pals.length];
        createClimbableBuilding(
          cx + cxo,
          cz + rz,
          40,
          36,
          p[0],
          p[1],
          floorsL[n],
          n % 3 === 0 ? 3 : n % 4,
          roofExtra
        );
      })
    );
    rows.forEach((rz) =>
      [0, 1, 2].forEach((i) =>
        [4, 7].forEach((lv) => {
          const x1 = cols[i] + 20;
          const x2 = cols[i + 1] - 20;
          const xm = (x1 + x2) / 2;
          const len = x2 - x1 + 2;
          const ys = yb + 0.5 + lv * 8.5;
          mb.box(xm, ys - 0.4, rz, len, 0.8, 8, 0x64748b);
          mb.box(xm, ys + 4.1, rz, len, 0.6, 8.6, 0x64748b);
          [-4, 4].forEach((o) => mb.box(xm, ys + 0.4, rz + o, len, 3.7, 0.4, 0x7dd3fc));
          walkPlatforms.push({ x0: cx + x1 - 1, x1: cx + x2 + 1, z0: cz + rz - 4, z1: cz + rz + 4, y: ys });
        })
      )
    );
    [[-260, -105], [-260, 105], [260, -105], [260, 105]].forEach((p, i) => {
      createClimbableBuilding(
        cx + p[0],
        cz + p[1],
        50,
        30,
        i % 2 ? 0xfde68a : 0xfed7aa,
        i % 2 ? 0xd97706 : 0xc2410c,
        6,
        1
      );
    });
    addMB(mb, false);
  }

  // ===== 8. MILITARY BASE (Hangars, Radar, Watchtowers, Jets, Tanks) =====
  {
    const cx = -1700;
    const cz = -2350;
    const y0 = 14;
    const mb = new MB(cx, 0, cz);
    mb.box(0, y0, 0, 620, 0.3, 470, 0x7a7f55);
    mb.box(0, y0 + 0.3, -35, 470, 0.2, 60, 0x9ca3af);
    mb.box(0, y0 + 0.3, 200, 60, 0.2, 60, 0x6b7280);
    walkPlatforms.push({ x0: cx - 310, x1: cx + 310, z0: cz - 235, z1: cz + 235, y: y0 + 0.5 });

    fenceSeg(mb, -300, -225, -14, -225, y0, 0x9ca3af);
    fenceSeg(mb, 14, -225, 300, -225, y0, 0x9ca3af);
    fenceSeg(mb, -300, 225, -18, 225, y0, 0x9ca3af);
    fenceSeg(mb, 18, 225, 300, 225, y0, 0x9ca3af);
    fenceSeg(mb, -300, -225, -300, 225, y0, 0x9ca3af);
    fenceSeg(mb, 300, -225, 300, 225, y0, 0x9ca3af);
    [-26, 26].forEach((bx) => hollowBox(mb, bx, y0, 225, 7, 4.5, 7, 0xc9b97a, 0x4d5d2a, 2.6, 3.4));
    mb.box(-10, y0 + 1.6, 225, 14, 0.9, 0.9, 0xef4444);
    mb.box(10, y0 + 1.6, 225, 14, 0.9, 0.9, 0xf8fafc);
    mb.box(0, y0, 223, 2, 7, 1.2, 0x1f2937);
    mb.box(0, y0 + 7, 223, 14, 2.6, 0.6, 0x15803d);
    mb.box(-5, y0 + 1.6, -225, 8, 0.9, 0.9, 0xef4444);

    [[-290, -215], [290, -215], [-290, 215], [290, 215]].forEach((p) => {
      [[-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5]].forEach((o) =>
        mb.pipe([p[0] + o[0], y0, p[1] + o[1]], [p[0] + o[0] * 1.3, y0 + 22, p[1] + o[1] * 1.3], 0.6, 0x57534e, 6)
      );
      mb.bar([p[0] - 3.5, y0 + 8, p[1] - 3.5], [p[0] + 3.5, y0 + 14, p[1] - 3.5], 0.4, 0.4, 0x78716c);
      mb.bar([p[0] + 3.5, y0 + 8, p[1] + 3.5], [p[0] - 3.5, y0 + 14, p[1] + 3.5], 0.4, 0.4, 0x78716c);
      mb.box(p[0], y0 + 22, p[1], 12, 0.9, 12, 0x78716c);
      hollowBox(mb, p[0], y0 + 22.9, p[1], 9, 4.5, 9, 0x84923a, 0x4d5d2a, 2.2, 3.4);
      mb.cyl(p[0], y0 + 27.4, p[1], 8, 0.5, 4.5, 0x4d5d2a, 4);
    });

    [-150, 0, 150].forEach((hx) => {
      mb.box(hx, y0 + 0.3, -120, 52, 0.2, 96, 0x6b7280);
      mb.arch(hx, y0 + 0.5, -120, 24, 92, hx === 0 ? 0x94a3b8 : 0x84923a, 0, true);
      [-22, 22].forEach((o) => mb.box(hx + o, y0 + 0.5, -73.8, 4, 16, 0.6, 0x374151));
      mb.box(hx, y0 + 17.2, -73.2, 44, 1.2, 0.5, 0xfacc15);
      addBoxCollider(cx + hx - 25, cx + hx - 22, cz - 166, cz - 74, y0, y0 + 18);
      addBoxCollider(cx + hx + 22, cx + hx + 25, cz - 166, cz - 74, y0, y0 + 18);
    });
    const jet = (x: number, z: number, col: number) => {
      mb.pipe([x, y0 + 5, z - 14], [x, y0 + 5, z + 14], 2.2, col, 8);
      mb.bar([x - 13, y0 + 5, z + 2], [x + 13, y0 + 5, z + 2], 5, 0.5, col);
      mb.bar([x, y0 + 5, z - 13], [x, y0 + 11, z - 14], 0.5, 5, col);
      mb.bar([x - 5, y0 + 5, z - 12], [x + 5, y0 + 5, z - 12], 3, 0.4, col);
      mb.box(x, y0 + 0.5, z + 15, 1.2, 1.2, 1.2, 0xef4444);
    };
    jet(-150, -122, 0x94a3b8);
    jet(0, -122, 0x64748b);
    jet(150, -122, 0x94a3b8);
    jet(80, -42, 0x94a3b8);

    [30, 100, 170].forEach((zz) => createClimbableBuilding(cx - 215, cz + zz, 60, 20, 0xc9b97a, 0x4d5d2a, 2, 1));
    [40, 110, 180].forEach((zz) => createClimbableBuilding(cx + 205, cz + zz, 44, 30, 0x8d9b6a, 0x3f4a2b, 1, 2));

    [[-5, -5], [5, -5], [-5, 5], [5, 5]].forEach((o) =>
      mb.pipe([o[0], y0, 70 + o[1]], [o[0] * 0.45, y0 + 44, 70 + o[1] * 0.45], 0.7, 0xe5e7eb, 6)
    );
    [14, 28].forEach((h) => {
      mb.bar([-5 + (5 * h) / 44, y0 + h, 65 + (5 * h) / 44], [5 - (5 * h) / 44, y0 + h, 65 + (5 * h) / 44], 0.5, 0.5, 0xef4444);
      mb.bar([-5 + (5 * h) / 44, y0 + h, 75 - (5 * h) / 44], [5 - (5 * h) / 44, y0 + h, 75 - (5 * h) / 44], 0.5, 0.5, 0xef4444);
    });
    mb.box(0, y0 + 44, 70, 8, 1, 8, 0x94a3b8);

    const rm = new MB(0, 0, 0);
    rm.box(0, 0, 0, 1.4, 5, 1.4, 0x6b7280);
    rm.box(0, 4.5, 4, 30, 12, 1.4, 0xf8fafc);
    rm.box(0, 4.5, 3, 30, 1.2, 1.6, 0xef4444);
    rm.box(0, 4, -1, 2, 2, 8, 0x6b7280);
    rm.box(0, 2.5, -4, 5, 5, 4, 0xfacc15);
    const rmesh = rm.mesh(!isSoftwareGl, vertexToonMat);
    rmesh.position.set(cx, y0 + 45, cz + 70);
    scene.add(rmesh);
    radars.push(rmesh);

    const tank = (x: number, z: number, ry: number) => {
      mb.box(x, y0 + 0.4, z, 9, 2.4, 14, 0x6b7a3a, ry);
      mb.box(x, y0 + 0.2, z - 0.01, 11, 1.4, 14.5, 0x374151, ry);
      mb.box(x, y0 + 2.8, z, 5.5, 1.8, 6, 0x84923a, ry);
      const dx = Math.sin(ry);
      const dz = Math.cos(ry);
      mb.pipe([x, y0 + 3.6, z], [x + dx * 9, y0 + 3.6, z + dz * 9], 0.45, 0x374151, 6);
      addBoxCollider(cx + x - 5.5, cx + x + 5.5, cz + z - 7, cz + z + 7, y0, y0 + 5);
    };
    tank(120, 0, 0.3);
    tank(150, -10, 0.2);
    tank(180, 5, 0.4);
    [[100, 60], [100, 85], [100, 110], [100, 135]].forEach((p) => {
      mb.box(p[0], y0 + 0.9, p[1], 6, 3.2, 12, 0x6b7a3a);
      mb.box(p[0], y0 + 4.1, p[1] - 3, 6, 2.2, 5, 0x4d5d2a);
      addBoxCollider(cx + p[0] - 3, cx + p[0] + 3, cz + p[1] - 6, cz + p[1] + 6, y0, y0 + 6);
    });
    for (let i = 0; i < 8; i++) {
      mb.cyl(150 + (i % 4) * 4, y0 + 0.3, 90 + Math.floor(i / 4) * 4, 1.3, 1.3, 2.6, i % 2 ? 0xdc2626 : 0x15803d, 8);
    }
    mb.pipe([0, y0, 150], [0, y0 + 26, 150], 0.5, 0xe5e7eb, 6);
    mb.box(5, y0 + 20, 150, 9, 5.5, 0.4, 0x15803d);
    addMB(mb, true);
  }

  // ===== 9. INDUSTRIAL ZONE =====
  {
    const cx = 650;
    const cz = -3000;
    const y0 = 20;
    const mb = new MB(cx, 0, cz);
    mb.box(0, y0, 0, 640, 0.4, 480, 0x9ca3af);
    walkPlatforms.push({ x0: cx - 320, x1: cx + 320, z0: cz - 240, z1: cz + 240, y: y0 + 0.4 });

    const sawRoof: ExtraBuildingBuilder = (c) => {
      const m = new MB(c.x, c.yBase, c.z);
      const n = 5;
      const tw = c.d / n;
      for (let t = 0; t < n; t++) {
        const z0 = -c.d / 2 + t * tw;
        m.prismX(0, c.roofY + 0.4, 0, -c.w / 2 + 3, c.w / 2 - 3, [[z0, 0], [z0 + tw, 0], [z0 + tw, 7]], 0x78716c);
        m.vquad(-c.w / 2 + 3, c.w / 2 - 3, c.roofY + 0.4, c.roofY + 7.4, z0 + tw + 0.05, 0x7dd3fc);
      }
      addMB(m, true);
    };
    [-190, -90, 10].forEach((fx, i) =>
      createClimbableBuilding(cx + fx, cz - 120, 84, 56, i === 1 ? 0xc2410c : 0xb45309, 0x78716c, 2, 3, sawRoof)
    );
    const stairsExtra: ExtraBuildingBuilder = (c) => {
      const m = new MB(c.x, c.yBase, c.z);
      metalStairs(m, c.x, c.z, c.w / 2 + 1.5, 0.6, c.d / 2 - 4, 0, -1, c.roofY - 0.6, 3, 0x64748b);
      addMB(m, false);
    };
    [-190, -100, -10].forEach((wx, i) =>
      createClimbableBuilding(cx + wx, cz + 50, 64, 36, 0x64748b, i === 1 ? 0xf97316 : 0x0ea5e9, 1, 2, stairsExtra)
    );
    [150, 190, 230].forEach((x) => {
      for (let b = 0; b < 5; b++) {
        mb.cyl(x, y0 + 0.4 + b * 18, -150, 7 - (2.4 * b) / 5, 7 - (2.4 * (b + 1)) / 5, 18, b % 2 ? 0xf8fafc : 0xdc2626, 12);
      }
      mb.cyl(x, y0 + 90.4, -150, 4.7, 4.9, 1.4, 0x1f2937, 12);
      addBoxCollider(cx + x - 6.5, cx + x + 6.5, cz - 156.5, cz - 143.5, y0, y0 + 92);
    });
    mb.cyl(262, y0 + 0.4, -40, 20, 14, 50, 0xe5e7eb, 14);
    mb.cyl(262, y0 + 50.4, -40, 14, 13.4, 1.4, 0x374151, 14);
    addBoxCollider(cx + 244, cx + 280, cz - 58, cz - 22, y0, y0 + 52);

    const tankCols = [0xf8fafc, 0xe0f2fe, 0xfde68a];
    [[120, 0], [165, 0], [210, 0], [120, 45], [165, 45], [210, 45]].forEach((p, i) => {
      mb.cyl(p[0], y0 + 0.4, p[1], 14, 14, 22, tankCols[i % 3], 14);
      mb.dome(p[0], y0 + 22.4, p[1], 14, 0x94a3b8, 10);
      mb.bar([p[0] + 14, y0 + 0.4, p[1]], [p[0] + 14, y0 + 23, p[1]], 0.6, 0.6, 0x374151);
      addBoxCollider(cx + p[0] - 13.5, cx + p[0] + 13.5, cz + p[1] - 13.5, cz + p[1] + 13.5, y0, y0 + 30);
    });
    const supp = (x: number, z: number) => mb.box(x, y0 + 0.4, z, 1.4, 11.2, 1.4, 0x475569);
    mb.pipe([55, y0 + 12, 10], [235, y0 + 12, 10], 2.2, 0x0d9488, 10);
    [55, 100, 145, 190, 235].forEach((x) => supp(x, 10));
    mb.pipe([95, y0 + 14, 10], [95, y0 + 14, 60], 1.8, 0xf97316, 8);
    supp(95, 60);
    mb.pipe([140, y0 + 14, -148], [140, y0 + 14, 10], 2, 0x64748b, 8);
    [-120, -80, -40].forEach((z) => supp(140, z));
    mb.pipe([140, y0 + 12, -148], [190, y0 + 12, -148], 2, 0x64748b, 8);
    mb.pipe([-140, y0 + 15, -60], [100, y0 + 15, -60], 2.6, 0xf59e0b, 10);
    [-140, -90, -40, 10, 60, 100].forEach((x) => supp(x, -60));
    for (let i = 0; i < 6; i++) {
      mb.cyl(-250 + (i % 3) * 5, y0 + 0.4, 140 + Math.floor(i / 3) * 5, 1.4, 1.4, 2.8, i % 2 ? 0xf97316 : 0x3b82f6, 8);
    }
    mb.box(200, y0 + 0.4, 120, 14, 5, 6, 0xf97316);
    mb.box(215, y0 + 0.4, 120, 4, 6.5, 6, 0xfacc15);
    addMB(mb, true);
  }

  // ===== 10. SHOPPING MALL (3 Lantai + Atrium + Escalators + Rooftop Parking + Car Ramp) =====
  {
    const cx = -620;
    const cz = 1330;
    const y0 = 18;
    const mb = new MB(cx, 0, cz);
    const mz = -30;
    const w = 120;
    const d = 80;
    const yb = y0 + 0.6;
    mb.box(0, y0, 40, 330, 0.4, 320, 0xcbd5e1);
    mb.box(0, y0 + 0.4, 115, 300, 0.2, 150, 0x475569);
    walkPlatforms.push({ x0: cx - 165, x1: cx + 165, z0: cz - 120, z1: cz + 200, y: y0 + 0.5 });

    const carCols = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf8fafc, 0xa855f7, 0xf97316];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 18; c++) {
        const px = -127 + c * 15;
        const pz = 70 + r * 40 + (r === 2 ? 5 : 0);
        mb.box(px - 7.5, y0 + 0.6, pz, 0.5, 0.1, 14, 0xf8fafc);
        if ((c * 7 + r * 3) % 5 !== 0) addCar(mb, px, y0 + 0.6, pz + 2, carCols[(c + r) % 7], 1.5708);
      }
    }

    const mallExtra: ExtraBuildingBuilder = (c) => {
      const m = new MB(c.x, c.yBase, c.z);
      const shopCols = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xa855f7, 0xf97316];
      for (let f = 0; f < 3; f++) {
        const yf = f === 0 ? 0.5 : 0.9 + f * 8.5;
        for (let i = 0; i < 5; i++) {
          const sx = -52 + i * 13;
          const col = shopCols[(i + f) % 6];
          m.box(sx - 6.5, yf, -31, 0.6, 5.5, 16, 0xe5e7eb);
          m.box(sx - 3, yf, -22.8, 5, 5.5, 0.6, col);
          m.box(sx + 3.5, yf, -22.8, 5, 5.5, 0.6, col);
          m.box(sx, yf, -30, 8, 1.8, 2, col);
          m.box(sx, yf + 5.5, -22.7, 11, 0.8, 0.9, 0xf8fafc);
        }
      }
      for (let i = 0; i < 6; i++) m.box(-50 + i * 20, 5.5, c.d / 2 + 0.3, 14, 3, 0.8, shopCols[i]);
      for (let i = 0; i < 6; i++) m.box(-50 + i * 20, 14, c.d / 2 + 0.3, 14, 3, 0.8, shopCols[(i + 3) % 6]);
      const ry = c.roofY + 0.5;
      m.box(-14, ry - 0.1, 0, 74, 0.1, 62, 0x475569);
      for (let i = 0; i < 9; i++) {
        m.box(-47 + i * 8, ry, -14, 0.4, 0.05, 11, 0xf8fafc);
        m.box(-47 + i * 8, ry, 14, 0.4, 0.05, 11, 0xf8fafc);
      }
      for (let i = 0; i < 8; i++) {
        addCar(m, -43 + i * 8, ry, -14, carCols[i % 7], 1.5708);
        if (i % 3) addCar(m, -43 + i * 8, ry, 14, carCols[(i + 2) % 7], 1.5708);
      }
      [-44, 20].forEach((px) => {
        m.pipe([px, ry, -26], [px, ry + 9, -26], 0.3, 0x374151, 5);
        m.box(px, ry + 9, -26, 2.4, 0.5, 1, 0xfef08a);
      });
      // Rooftop car ramp
      m.bar([w / 2 + 8, 1, 38], [w / 2 + 8, c.roofY + 0.4, -34], 10, 0.8, 0x6b7280);
      m.bar([w / 2 + 3.2, 3.4, 38], [w / 2 + 3.2, c.roofY + 3, -34], 0.4, 0.4, 0xfacc15);
      m.bar([w / 2 + 12.8, 3.4, 38], [w / 2 + 12.8, c.roofY + 3, -34], 0.4, 0.4, 0xfacc15);
      walkRamps.push({
        x0: c.x + w / 2 + 3,
        x1: c.x + w / 2 + 13,
        z0: c.z + 38,
        z1: c.z - 34,
        yStart: c.yBase + 1,
        yEnd: c.yBase + c.roofY + 0.4,
        axis: 'z',
      });
      addMB(m, true);
    };
    createClimbableBuilding(cx, cz + mz, w, d, 0xfef3c7, 0xdc2626, 3, 1, mallExtra);

    const az = mz + d / 2 + 12;
    mb.box(0, y0 + 0.4, az, 52, 0.5, 24, 0xe2e8f0);
    mb.box(-16.5, y0 + 0.6, mz + d / 2 + 24, 19, 25, 0.4, 0x7dd3fc);
    mb.box(16.5, y0 + 0.6, mz + d / 2 + 24, 19, 25, 0.4, 0x7dd3fc);
    mb.box(0, y0 + 10.1, mz + d / 2 + 24, 14, 15.5, 0.4, 0x7dd3fc);
    [-7, 7].forEach((x) => mb.box(x, y0 + 0.6, mz + d / 2 + 24, 0.8, 9.6, 1, 0xdc2626));
    mb.box(0, y0 + 9.6, mz + d / 2 + 24, 15, 0.8, 1, 0xdc2626);
    [-1, 1].forEach((sd) => mb.box(sd * 9, y0 + 0.6, mz + d / 2 + 26, 0.3, 8.8, 5, 0xbae6fd));
    [-26, 26].forEach((x) => mb.box(x, y0 + 0.6, az, 0.4, 25, 24, 0x7dd3fc));
    [-26, -13, 13, 26].forEach((x) => mb.box(x, y0 + 0.6, mz + d / 2 + 24, 1.2, 25.5, 1.2, 0xdc2626));
    [1, 2].forEach((f) => {
      const ys = yb + 0.5 + f * 8.5;
      mb.box(-19, ys - 0.4, az, 14, 0.8, 24, 0xe2e8f0);
      mb.box(19, ys - 0.4, az, 14, 0.8, 24, 0xe2e8f0);
      mb.box(0, ys - 0.4, az + 10, 24, 0.8, 4, 0xe2e8f0);
      walkPlatforms.push({ x0: cx - 26, x1: cx + 26, z0: cz + mz + d / 2, z1: cz + mz + d / 2 + 24, y: ys });
    });
    [0, 1].forEach((f) => {
      const y1 = yb + 0.9 + f * 8.5;
      const y2 = yb + 0.9 + (f + 1) * 8.5;
      [-5, 5].forEach((ex) => {
        mb.bar([ex, y1, mz + d / 2 + 4], [ex, y2, mz + d / 2 + 18], 3.4, 0.8, 0x14b8a6);
        mb.bar([ex - 2, y1 + 3, mz + d / 2 + 4], [ex - 2, y2 + 3, mz + d / 2 + 18], 0.3, 0.3, 0xfacc15);
        mb.bar([ex + 2, y1 + 3, mz + d / 2 + 4], [ex + 2, y2 + 3, mz + d / 2 + 18], 0.3, 0.3, 0xfacc15);
        walkRamps.push({
          x0: cx + ex - 2,
          x1: cx + ex + 2,
          z0: cz + mz + d / 2 + 4,
          z1: cz + mz + d / 2 + 18,
          yStart: y1,
          yEnd: y2,
          axis: 'z',
        });
      });
    });
    mb.box(0, y0 + 25.6, az, 56, 1, 28, 0xdc2626);
    [0xfacc15, 0x22c55e, 0x3b82f6, 0xef4444].forEach((c, i) =>
      mb.box(-18 + i * 12, y0 + 26.6, mz + d / 2 + 12, 10, 4, 1.4, c)
    );
    addMB(mb, false);
  }

  // ===== 11. CARGO HARBOR (Quay, 3 Wooden Piers, 2 Container Ships, 3 Cranes) =====
  {
    const cx = 200;
    const cz = -4150;
    const y0 = 12;
    const mb = new MB(cx, 0, cz);
    const quayZ = -4425 - cz;
    mb.box(0, -2, (quayZ + 250) / 2, 920, y0 + 2.4, 250 - quayZ, 0x9ca3af);
    mb.box(0, y0 + 0.4, quayZ + 6, 920, 0.2, 14, 0x475569);
    walkPlatforms.push({ x0: cx - 460, x1: cx + 460, z0: cz + quayZ, z1: cz + 250, y: y0 + 0.6 });

    for (let i = 0; i < 24; i++) mb.cyl(-440 + i * 38, y0 + 0.4, quayZ + 1, 1, 1, 1.6, 0xfacc15, 6);
    for (let i = 0; i < 30; i++) mb.box(-440 + i * 30, y0 - 3, quayZ - 0.3, 2, 3.5, 0.8, 0x111827);
    const woodCols = [0x92400e, 0xa16207];
    const piers = [-120, 150, 420];
    piers.forEach((px, i) => {
      const pl = 170;
      mb.box(px, y0 - 2.4, quayZ - pl / 2, 26, 1.2, pl, woodCols[i % 2]);
      for (let k = 0; k < 10; k++) {
        [-11, 11].forEach((o) => mb.box(px + o, -7, quayZ - 8 - k * 16, 1.4, y0 + 5, 1.4, 0x713f12));
      }
      for (let k = 0; k < 8; k++) mb.box(px, y0 - 1.2, quayZ - 4 - k * 20, 26, 0.2, 0.6, 0x78350f);
      walkPlatforms.push({ x0: cx + px - 13, x1: cx + px + 13, z0: cz + quayZ - pl, z1: cz + quayZ, y: y0 - 1.2 });
    });

    const contCols = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0x06b6d4, 0xa855f7, 0xf8fafc];
    const ship = (sx: number, hullCol: number) => {
      const sz = quayZ - 120;
      const pts = [
        [-32, 100],
        [32, 100],
        [32, -60],
        [18, -100],
        [0, -114],
        [-18, -100],
        [-32, -60],
      ].map((p) => [sx + p[0], sz + p[1]]);
      mb.prismY(pts, -6, 4, hullCol);
      mb.prismY(
        pts.map((p) => [sx + (p[0] - sx) * 0.98, sz + (p[1] - sz) * 0.98]),
        4,
        12,
        0x1e3a8a
      );
      mb.box(sx, 12, sz + 4, 60, 0.6, 190, 0x9ca3af);
      walkPlatforms.push({ x0: cx + sx - 30, x1: cx + sx + 30, z0: cz + sz - 90, z1: cz + sz + 95, y: 12.6 });
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 9; c++) {
          for (let h = 0; h < 2 + ((r + c) % 2); h++) {
            mb.box(
              sx - 22.5 + r * 15,
              12.6 + h * 5.2,
              sz - 70 + c * 13 + 8,
              14,
              5,
              12,
              contCols[(r * 3 + c + h * 5) % 8]
            );
          }
        }
      }
      mb.box(sx, 12.6, sz + 86, 44, 24, 18, 0xf8fafc);
      mb.box(sx, 28, sz + 86, 46, 1, 20, 0xdc2626);
      mb.box(sx, 21, sz + 76.8, 40, 3, 0.4, 0x7dd3fc);
      mb.cyl(sx + 14, 36.6, sz + 90, 4.5, 3.8, 10, 0xdc2626, 10);
      mb.cyl(sx + 14, 44, sz + 90, 3.8, 3.8, 2, 0x111827, 10);
    };
    ship(15, 0x991b1b);
    ship(285, 0x0f766e);

    const crane = (kx: number, col: number) => {
      const zb = quayZ - 3;
      const za = quayZ - 30;
      const top = y0 + 46;
      [[kx - 17, zb], [kx + 17, zb], [kx - 17, za], [kx + 17, za]].forEach((p) =>
        mb.box(p[0], y0 + 0.4, p[1], 3, 46, 3, col)
      );
      [zb, za].forEach((zz) => mb.box(kx, top, zz, 40, 4, 3, col));
      mb.box(kx, top - 0.5, (zb + za) / 2, 4, 4, za - zb - 3, col);
      mb.bar([kx - 5, top + 3, zb + 12], [kx - 5, top + 3, quayZ - 175], 3, 3.4, col);
      mb.bar([kx + 5, top + 3, zb + 12], [kx + 5, top + 3, quayZ - 175], 3, 3.4, col);
      mb.bar([kx, top + 18, (zb + za) / 2], [kx, top + 3, quayZ - 100], 0.6, 0.6, 0x374151);
      mb.bar([kx, top + 18, (zb + za) / 2], [kx, top + 3, zb + 12], 0.6, 0.6, 0x374151);
      mb.box(kx, top + 18, (zb + za) / 2, 5, 10, 5, col);
      mb.box(kx, top - 4, quayZ - 70, 9, 4, 7, 0xf8fafc);
      mb.box(kx, top - 10, quayZ - 70, 0.4, 6, 0.4, 0x374151);
      mb.box(kx, top - 15, quayZ - 70, 12, 2.4, 5, contCols[(kx / 10 | 0) & 7]);
    };
    crane(15, 0xf97316);
    crane(285, 0xf97316);
    crane(400, 0xfacc15);

    [
      [-200, -4300], [-70, -4300], [60, -4300], [190, -4300], [320, -4300], [450, -4300],
      [-70, -4195], [60, -4195], [190, -4195], [320, -4195],
    ].forEach((b, bi) => {
      for (let c = 0; c < 3; c++) {
        for (let r = 0; r < 6; r++) {
          const hh = 1 + ((c * 2 + r + bi) % 4);
          for (let h = 0; h < hh; h++) {
            const lx = b[0] - cx + c * 16 - 16;
            const lz = b[1] - cz + r * 9 - 22;
            mb.box(lx, y0 + 0.4 + h * 5.2, lz, 14.5, 5, 7.6, contCols[(c * 3 + r * 5 + h + bi) % 8]);
          }
          addBoxCollider(
            b[0] + c * 16 - 23.25,
            b[0] + c * 16 - 8.75,
            b[1] + r * 9 - 25.8,
            b[1] + r * 9 - 18.2,
            y0,
            y0 + hh * 5.2
          );
        }
      }
    });

    [[-150, -4045], [150, -4045], [440, -4045]].forEach((p, i) =>
      createClimbableBuilding(p[0], p[1], 90, 44, i === 1 ? 0xfde68a : 0x94a3b8, i === 1 ? 0xd97706 : 0x0ea5e9, 1, 2)
    );
    const towerExtra: ExtraBuildingBuilder = (c) => {
      const m = new MB(c.x, c.yBase, c.z);
      m.box(0, c.roofY + 0.4, 0, 26, 8, 26, 0x7dd3fc);
      m.box(0, c.roofY + 8.4, 0, 30, 1.2, 30, 0xdc2626);
      m.pipe([0, c.roofY + 9.6, 0], [0, c.roofY + 22, 0], 0.4, 0xe5e7eb, 6);
      m.box(0, c.roofY + 0.4, 0, 27, 1, 27, 0xf8fafc);
      addMB(m, true);
    };
    createClimbableBuilding(590, -4120, 16, 16, 0xf8fafc, 0xdc2626, 4, 1, towerExtra);

    for (let i = 0; i < 4; i++) {
      mb.box(-180 + i * 70, y0 + 0.6, quayZ + 24 + (i % 2) * 6, 6, 3, 8, 0x1e3a8a);
      mb.box(-180 + i * 70, y0 + 0.6, quayZ + 17 + (i % 2) * 6, 7, 2, 9, contCols[i + 2]);
    }
    [[-60, -40], [210, -50]].forEach((b, i) => {
      mb.prismY(
        [
          [b[0] - 4, quayZ - 4 + b[1]],
          [b[0] + 4, quayZ - 4 + b[1]],
          [b[0] + 3, quayZ - 22 + b[1]],
          [b[0], quayZ - 28 + b[1]],
          [b[0] - 3, quayZ - 22 + b[1]],
        ],
        -2.6,
        0.4,
        i ? 0xf97316 : 0xfacc15
      );
    });
    addMB(mb, true);
  }

  // ===== 12. HOSPITAL (4 Lantai + IGD + Helipad + Ambulance Bay + Clinics) =====
  {
    const cx = 2300;
    const cz = 3330;
    const y0 = 20;
    const mb = new MB(cx, 0, cz);
    mb.box(0, y0, 0, 330, 0.4, 330, 0xd1fae5);
    mb.box(0, y0 + 0.4, 80, 150, 0.2, 60, 0x475569);
    walkPlatforms.push({ x0: cx - 165, x1: cx + 165, z0: cz - 165, z1: cz + 165, y: y0 + 0.5 });

    for (let i = 0; i < 7; i++) {
      const ax = -54 + i * 18;
      mb.box(ax - 9, y0 + 0.6, 80, 0.4, 0.1, 18, 0xf8fafc);
      if (i < 6) {
        mb.box(ax, y0 + 0.6, 80, 7, 6, 14, 0xf8fafc);
        mb.box(ax, y0 + 2, 80, 7.2, 1.4, 14.2, 0xdc2626);
        mb.box(ax, y0 + 6.6, 76, 3.5, 0.9, 1, 0x3b82f6);
        mb.box(ax, y0 + 6.6, 84, 3.5, 0.9, 1, 0xef4444);
        mb.box(ax + 3.62, y0 + 3.2, 80, 0.2, 3, 0.9, 0xdc2626);
        mb.box(ax + 3.62, y0 + 3.2, 80, 0.2, 0.9, 3, 0xdc2626);
        addBoxCollider(cx + ax - 3.6, cx + ax + 3.6, cz + 73, cz + 87, y0, y0 + 7);
      }
    }
    for (let i = 0; i < 10; i++) {
      mb.box(-130 + i * 29, y0 + 0.4, 160, 12, 1.2, 4, 0x16a34a);
      mb.dome(-130 + i * 29, y0 + 1, 160, 3.2, 0x22c55e, 7);
    }
    const hospExtra: ExtraBuildingBuilder = (c) => {
      const m = new MB(c.x, c.yBase, c.z);
      [-14, 14].forEach((sx) => m.box(sx, 0.5, c.d / 2 + 8, 0.8, 10, 16, 0xdc2626));
      [-9, 9].forEach((sx) => m.box(sx, 0.5, c.d / 2 + 16, 1, 8.6, 1, 0xf8fafc));
      m.box(0, 8.6, c.d / 2 + 16, 19, 1, 1, 0xf8fafc);
      m.box(0, 10.5, c.d / 2 + 8, 32, 1.2, 20, 0xb91c1c);
      m.box(0, 11.7, c.d / 2 + 16, 22, 3.6, 0.6, 0xf8fafc);
      m.box(0, 12.2, c.d / 2 + 16.4, 10, 2.4, 0.3, 0xdc2626);
      m.box(0, 12.2, c.d / 2 + 16.4, 2.4, 10, 0.3, 0xdc2626);
      m.box(-26, 24, c.d / 2 + 0.6, 4, 14, 0.5, 0xdc2626);
      m.box(-26, 29, c.d / 2 + 0.6, 14, 4, 0.5, 0xdc2626);
      const hy = c.roofY + 0.5;
      const hx = -13.6;
      m.cyl(hx, hy, 0, 17, 17, 0.5, 0x4b5563, 20);
      m.cyl(hx, hy + 0.5, 0, 14.5, 14.5, 0.2, 0xfacc15, 20);
      m.cyl(hx, hy + 0.7, 0, 13, 13, 0.2, 0x374151, 20);
      m.box(hx - 4.5, hy + 0.9, 0, 2.2, 0.15, 12, 0xf8fafc);
      m.box(hx + 4.5, hy + 0.9, 0, 2.2, 0.15, 12, 0xf8fafc);
      m.box(hx, hy + 0.9, 0, 9, 0.15, 2.2, 0xf8fafc);
      for (let f = 0; f < 4; f++) {
        const yf = f === 0 ? 0.5 : 0.9 + f * 8.5;
        for (let i = 0; i < 4; i++) {
          const rx = -33 + i * 12;
          [-1, 1].forEach((sd) => {
            m.box(rx - 2.9, yf, sd * 5, 6.2, 5.6, 0.5, 0xf1f5f9);
            m.box(rx + 2.9, yf, sd * 5, 6.2, 5.6, 0.5, 0xf1f5f9);
            m.box(rx - 6, yf, sd * 12, 0.5, 5.6, 14, 0xe0f2fe);
            m.box(rx + 1, yf, sd * 16, 4.5, 1.2, 2.4, 0xf8fafc);
            m.box(rx + 1, yf + 1.2, sd * 16 - 0.8, 1.6, 0.4, 0.8, 0x3b82f6);
            m.box(rx - 3.5, yf, sd * 8, 0.9, 2.4, 3, 0x14b8a6);
          });
        }
        m.box(-8, yf + 0.05, 0, 54, 0.1, 9, 0xbbf7d0);
      }
      addMB(m, true);
    };
    createClimbableBuilding(cx, cz - 20, 80, 44, 0xf8fafc, 0x38bdf8, 4, 3, hospExtra);
    const clinicExtra: ExtraBuildingBuilder = (c) => {
      const m = new MB(c.x, c.yBase, c.z);
      m.box(0, 12, c.d / 2 + 0.5, 2.6, 8, 0.4, 0xdc2626);
      m.box(0, 14.8, c.d / 2 + 0.5, 8, 2.6, 0.4, 0xdc2626);
      addMB(m, false);
    };
    createClimbableBuilding(cx - 95, cz - 10, 30, 30, 0xf0fdf4, 0xdc2626, 2, 0, clinicExtra);
    createClimbableBuilding(cx + 95, cz - 10, 30, 30, 0xf0fdf4, 0xdc2626, 2, 2, clinicExtra);
    addMB(mb, false);
  }

  // ===== 13. RESIDENTIAL DISTRICT (Houses, Garages, Gardens, Playgrounds, Apartments) =====
  {
    const cx = -550;
    const cz = -3100;
    const y0 = 18;
    const mb = new MB(cx, 0, cz);
    mb.box(0, y0, 50, 640, 0.3, 440, 0x86efac);
    walkPlatforms.push({ x0: cx - 320, x1: cx + 320, z0: cz - 170, z1: cz + 270, y: y0 + 0.4 });
    [0, 140].forEach((zz) => {
      mb.box(0, y0 + 0.3, zz, 620, 0.2, 18, 0x475569);
      for (let x = -290; x <= 290; x += 22) mb.box(x, y0 + 0.5, zz, 9, 0.1, 1, 0xfef08a);
    });
    [-300, 300].forEach((xx) => mb.box(xx, y0 + 0.3, 70, 18, 0.2, 160, 0x475569));
    mb.box(0, y0 + 0.3, -45, 620, 0.2, 4, 0xe5e7eb);
    mb.box(0, y0 + 0.3, 105, 620, 0.2, 4, 0xe5e7eb);
    const houseCols = [
      [0xfde68a, 0xdc2626],
      [0xbae6fd, 0x2563eb],
      [0xfecaca, 0x7c3aed],
      [0xbbf7d0, 0xea580c],
      [0xfed7aa, 0x0d9488],
      [0xe9d5ff, 0xdb2777],
    ];
    const flowerCols = [0xef4444, 0xfacc15, 0xf472b6, 0xa855f7, 0xf97316];
    const xs = [-250, -188, -126, -64, -2, 60, 122, 184, 246];
    const garage = (gx: number, gz: number, col: number) => {
      hollowBox(mb, gx, y0 + 0.3, gz, 12, 6, 16, col, 0x6b7280, 7, 4.8);
      mb.box(gx, y0 + 5.1, gz + 8.2, 7.4, 0.5, 0.4, 0x94a3b8);
    };
    const garden = (gx: number, gz: number, fl: number) => {
      mb.box(gx, y0 + 0.3, gz, 30, 0.2, 30, 0x4ade80);
      fenceSeg(mb, gx - 15, gz - 15, gx + 15, gz - 15, y0 + 0.3, 0xf8fafc);
      fenceSeg(mb, gx - 15, gz - 15, gx - 15, gz + 15, y0 + 0.3, 0xf8fafc);
      fenceSeg(mb, gx + 15, gz - 15, gx + 15, gz + 15, y0 + 0.3, 0xf8fafc);
      for (let r = 0; r < 3; r++) mb.box(gx - 4, y0 + 0.5, gz - 8 + r * 5, 16, 0.5, 2.2, 0x78350f);
      for (let k = 0; k < 8; k++) {
        mb.box(gx - 11 + (k % 4) * 5, y0 + 0.9, gz - 8 + Math.floor(k / 4) * 10, 1.4, 1.4, 1.4, flowerCols[(k + fl) % 5]);
      }
      mb.box(gx + 10, y0 + 0.3, gz + 8, 1, 5, 1, 0x7c4a1e);
      mb.dome(gx + 10, y0 + 4.5, gz + 8, 4.5, 0x16a34a, 8);
    };
    xs.forEach((hx, i) => {
      const p = houseCols[i % 6];
      const p2 = houseCols[(i + 2) % 6];
      createClimbableBuilding(cx + hx, cz - 85, 24, 22, p[0], p[1], 2, i % 4);
      garage(hx + 22, -85, 0xe5e7eb);
      garden(hx + 4, -122, i);
      createClimbableBuilding(cx + hx, cz + 105, 24, 22, p2[0], p2[1], 2, (i + 1) % 4);
      garage(hx + 22, 105, 0xf1f5f9);
      garden(hx + 4, 68, i + 2);
    });
    const aptWalls = [0xfecdd3, 0xbfdbfe, 0xfef08a, 0xbbf7d0, 0xddd6fe];
    const aptRoofs = [0xbe123c, 0x1d4ed8, 0xca8a04, 0x15803d, 0x6d28d9];
    [-210, -110, -10, 90, 190].forEach((ax, i) =>
      createClimbableBuilding(cx + ax, cz + 190, 36, 28, aptWalls[i], aptRoofs[i], 4, i % 4)
    );
    [-120, 120].forEach((px) => {
      mb.box(px, y0 + 0.3, 30, 60, 0.2, 40, 0xfde68a);
      mb.box(px - 14, y0 + 0.5, 38, 14, 1, 14, 0xf5deb3);
      fenceSeg(mb, px - 21, 31, px - 7, 31, y0 + 0.5, 0x92400e);
      [-8, 8].forEach((o) => mb.bar([px + 6 + o, y0 + 0.3, 20], [px + 6 + o * 0.3, y0 + 9, 20], 0.5, 0.5, 0xef4444));
      mb.pipe([px - 2, y0 + 9, 20], [px + 14, y0 + 9, 20], 0.4, 0xfacc15, 6);
      [2, 10].forEach((o) => {
        mb.pipe([px + o, y0 + 9, 20], [px + o, y0 + 3, 20], 0.15, 0x374151, 4);
        mb.box(px + o, y0 + 2.4, 20, 2.2, 0.4, 1.4, 0x3b82f6);
      });
      mb.box(px + 20, y0 + 0.3, 36, 4, 7, 4, 0x3b82f6);
      mb.bar([px + 20, y0 + 7, 36], [px + 20, y0 + 0.8, 46], 2.6, 0.5, 0xfacc15);
      mb.bar([px - 6, y0 + 1.6, 40], [px + 6, y0 + 1.6, 40], 1.2, 0.3, 0x22c55e);
      mb.box(px, y0 + 0.3, 40, 0.8, 1.3, 0.8, 0x374151);
      mb.box(px + 10, y0 + 0.3, 22, 7, 1.4, 7, 0xa855f7);
    });
    for (let x = -280; x <= 280; x += 40) {
      mb.box(x, y0 + 0.3, -38, 1, 5, 1, 0x7c4a1e);
      mb.dome(x, y0 + 4.6, -38, 4, 0x22c55e, 7);
    }
    addMB(mb, false);
  }
}
