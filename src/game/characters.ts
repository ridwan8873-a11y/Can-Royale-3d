/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { CharacterId, CHARACTER_SPECS, WEAPONS, WeaponId } from './types';

export interface CharacterRig {
  characterId: CharacterId;
  skinId?: string;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  lidGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponGroup: THREE.Group;
  gunBody: THREE.Mesh;
  gunAccent: THREE.Mesh;
  gunScope: THREE.Mesh;
  gunBarrel: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  parachuteGroup: THREE.Group;
  fxExtras: THREE.Object3D[];
}

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'crouch'
  | 'jump'
  | 'vault'
  | 'falling'
  | 'landing'
  | 'freefall'
  | 'parachute'
  | 'vehicle'
  | 'emote'
  | 'emote_soda'
  | 'dead';

// Shared 5-band cel-shading gradient map for crisp Cartoon HD look
const toonGradientData = new Uint8Array([92, 145, 194, 232, 255]);
export const CARTOON_GRADIENT_MAP = new THREE.DataTexture(
  toonGradientData,
  5,
  1,
  THREE.RedFormat
);
CARTOON_GRADIENT_MAP.minFilter = THREE.NearestFilter;
CARTOON_GRADIENT_MAP.magFilter = THREE.NearestFilter;
CARTOON_GRADIENT_MAP.needsUpdate = true;

const toonMatCache = new Map<string, THREE.MeshToonMaterial>();
export function getToonMat(
  color: number,
  options?: {
    doubleSide?: boolean;
    emissive?: number;
    emissiveIntensity?: number;
    map?: THREE.Texture;
    vertexColors?: boolean;
  }
): THREE.MeshToonMaterial {
  const ds = Boolean(options?.doubleSide);
  const vc = Boolean(options?.vertexColors);
  const em = options?.emissive ?? 0x000000;
  const ei = options?.emissiveIntensity ?? 0;
  const hasMap = options?.map ? options.map.uuid : 'none';
  const key = `${color}_${ds}_${vc}_${em}_${ei}_${hasMap}`;
  let m = toonMatCache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({
      color,
      gradientMap: CARTOON_GRADIENT_MAP,
      side: ds ? THREE.DoubleSide : THREE.FrontSide,
      vertexColors: vc,
      emissive: em,
      emissiveIntensity: ei,
      map: options?.map ?? null,
    });
    toonMatCache.set(key, m);
  }
  return m;
}

function makeLabelTexture(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  draw(ctx, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SODA_TEX = makeLabelTexture((ctx, w, h) => {
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 74, w, 46);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 128, w, 16);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(w * 0.5, 97, 16, 0, Math.PI * 2);
  ctx.fill();
});

const ENERGY_TEX = makeLabelTexture((ctx, w, h) => {
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#84cc16';
  ctx.fillRect(0, 26, w, 18);
  ctx.fillRect(0, 210, w, 18);
  // Lightning stripes
  ctx.fillStyle = '#22d3ee';
  for (let x = 20; x < w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x + 18, 68);
    ctx.lineTo(x, 124);
    ctx.lineTo(x + 14, 124);
    ctx.lineTo(x + 4, 184);
    ctx.lineTo(x + 32, 114);
    ctx.lineTo(x + 16, 114);
    ctx.closePath();
    ctx.fill();
  }
});

const GRAFFITI_TEX = makeLabelTexture((ctx, w, h) => {
  ctx.fillStyle = '#ec4899';
  ctx.fillRect(0, 0, w, h);
  const blobs = [
    { x: 48, y: 80, r: 44, c: '#06b6d4' },
    { x: 140, y: 120, r: 52, c: '#facc15' },
    { x: 218, y: 74, r: 38, c: '#84cc16' },
    { x: 85, y: 195, r: 48, c: '#8b5cf6' },
    { x: 195, y: 190, r: 40, c: '#ffffff' },
  ];
  blobs.forEach((b) => {
    ctx.fillStyle = b.c;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(12, 145);
  ctx.quadraticCurveTo(96, 65, 168, 155);
  ctx.quadraticCurveTo(212, 200, 246, 110);
  ctx.stroke();
});

const SMOKE_TEX = makeLabelTexture((ctx, w, h) => {
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#2dd4bf';
  ctx.fillRect(0, 58, w, 28);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 174, w, 14);
  ctx.fillStyle = '#1e293b';
  for (let y = 104; y < 164; y += 22) {
    ctx.fillRect(0, y, w, 8);
  }
});

const FIRE_TEX = makeLabelTexture((ctx, w, h) => {
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 152, w, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 184, w, 10);
});

const PINEAPPLE_TEX = makeLabelTexture((ctx, w, h) => {
  ctx.fillStyle = '#4d7c0f';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#365314';
  ctx.lineWidth = 10;
  for (let i = -w; i < w * 2; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h, h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + h, 0);
    ctx.lineTo(i, h);
    ctx.stroke();
  }
});

// ============================================================================
// SODA MAYHEM – THE FIRST DROP EVENT 3D SKINS
// ============================================================================
export const SKIN_GOLDEN_SODA_TEX = makeLabelTexture((ctx, w, h) => {
  // 24K Shining Gold Base
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#ca8a04');
  grad.addColorStop(0.3, '#facc15');
  grad.addColorStop(0.5, '#fef08a');
  grad.addColorStop(0.7, '#facc15');
  grad.addColorStop(1, '#a16207');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Sparkling golden diagonal sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.moveTo(w * 0.2, 0);
  ctx.lineTo(w * 0.45, 0);
  ctx.lineTo(w * 0.25, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Royal Crown Crest
  ctx.fillStyle = '#78350f';
  ctx.fillRect(0, 105, w, 46);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★ GOLDEN SODA ★', w / 2, 136);

  // Specular Star Sparkles
  ctx.fillStyle = '#ffffff';
  [
    { x: 45, y: 55, r: 8 },
    { x: 210, y: 70, r: 10 },
    { x: 80, y: 195, r: 7 },
    { x: 190, y: 190, r: 9 },
  ].forEach((s) => {
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  });
});

export const SKIN_SODA_CLASSIC_TEX = makeLabelTexture((ctx, w, h) => {
  // Vintage Festival Soda Red & White
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(0, 50);
  ctx.bezierCurveTo(w * 0.5, 90, w * 0.5, 30, w, 70);
  ctx.lineTo(w, 180);
  ctx.bezierCurveTo(w * 0.5, 140, w * 0.5, 200, 0, 160);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#b91c1c';
  ctx.font = 'black 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SODA CLASSIC', w / 2, 125);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('MAYHEM FESTIVAL DROP', w / 2, 145);
});

export const SKIN_ENERGY_RUSH_TEX = makeLabelTexture((ctx, w, h) => {
  // Dark Cyber Volt
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, w, h);

  // Neon volt stripes
  ctx.fillStyle = '#84cc16';
  ctx.fillRect(0, 30, w, 20);
  ctx.fillRect(0, 205, w, 20);

  // High Voltage Lightning
  ctx.fillStyle = '#22d3ee';
  ctx.beginPath();
  ctx.moveTo(145, 60);
  ctx.lineTo(85, 130);
  ctx.lineTo(125, 130);
  ctx.lineTo(105, 195);
  ctx.lineTo(170, 115);
  ctx.lineTo(130, 115);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#84cc16';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ENERGY RUSH 250V', w / 2, 90);
});

export const SKIN_BLUE_RASPBERRY_TEX = makeLabelTexture((ctx, w, h) => {
  // Neon Blue Raspberry Gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0369a1');
  grad.addColorStop(0.5, '#0284c7');
  grad.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Bubbly Ice Fizz
  ctx.fillStyle = '#38bdf8';
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    ctx.arc((i * 47) % w, (i * 39 + 30) % (h - 40), 10 + (i % 8), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#f0f9ff';
  ctx.fillRect(0, 100, w, 50);
  ctx.fillStyle = '#0369a1';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('BLUE RASPBERRY', w / 2, 132);
});

export const SKIN_TOXIC_GREEN_TEX = makeLabelTexture((ctx, w, h) => {
  // Radioactive Lime
  ctx.fillStyle = '#4d7c0f';
  ctx.fillRect(0, 0, w, h);

  // Hazard diagonal stripes
  ctx.fillStyle = '#1e293b';
  for (let i = -w; i < w * 2; i += 36) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 18, 0);
    ctx.lineTo(i + 18 + h, h);
    ctx.lineTo(i + h, h);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#bef264';
  ctx.fillRect(0, 100, w, 52);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'black 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TOXIC GREEN FIZZ', w / 2, 134);
});

// Shared Geometries (low-poly cartoon silhouette, optimized memory)
const geo = {
  canBody: new THREE.CylinderGeometry(0.86, 0.86, 2.15, 14),
  canRim: new THREE.CylinderGeometry(0.89, 0.89, 0.16, 14),
  canLid: new THREE.CylinderGeometry(0.76, 0.84, 0.16, 14),
  pullTab: new THREE.TorusGeometry(0.18, 0.045, 6, 10),
  sprayDome: new THREE.SphereGeometry(0.85, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
  sprayNozzle: new THREE.CylinderGeometry(0.18, 0.22, 0.34, 10),
  extHorn: new THREE.ConeGeometry(0.22, 0.45, 8),
  grenadeBody: new THREE.DodecahedronGeometry(0.95, 1),
  grenadeNeck: new THREE.CylinderGeometry(0.32, 0.42, 0.38, 10),
  pinRing: new THREE.TorusGeometry(0.24, 0.05, 6, 12),
  sparkShard: new THREE.OctahedronGeometry(0.16, 0),
  puffSphere: new THREE.SphereGeometry(0.24, 8, 6),
  eyeWhite: new THREE.SphereGeometry(0.22, 10, 8),
  pupil: new THREE.SphereGeometry(0.11, 8, 6),
  catchlight: new THREE.SphereGeometry(0.045, 6, 5),
  brow: new THREE.BoxGeometry(0.32, 0.08, 0.08),
  mouth: new THREE.BoxGeometry(0.36, 0.11, 0.08),
  arm: new THREE.CapsuleGeometry(0.15, 0.72, 4, 8),
  glove: new THREE.SphereGeometry(0.2, 8, 6),
  leg: new THREE.CapsuleGeometry(0.17, 0.68, 4, 8),
  shoe: new THREE.BoxGeometry(0.4, 0.34, 0.66),
  shoeSole: new THREE.BoxGeometry(0.44, 0.12, 0.7),
  gunBody: new THREE.BoxGeometry(0.24, 0.34, 1.75),
  gunBarrel: new THREE.CylinderGeometry(0.065, 0.065, 1.05, 8),
  gunAccent: new THREE.BoxGeometry(0.2, 0.46, 0.36),
  gunScope: new THREE.CylinderGeometry(0.1, 0.1, 0.68, 8),
  flash: new THREE.ConeGeometry(0.36, 0.92, 6),
  chuteCanopy: new THREE.SphereGeometry(4.4, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.48),
  chuteCord: new THREE.CylinderGeometry(0.035, 0.035, 5.2, 4),
  chuteRing: new THREE.RingGeometry(1.5, 4.35, 14),
};

const flashMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 });
const stripeMat = new THREE.MeshBasicMaterial({
  color: 0x0f172a,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.22,
});
const cordMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

function addCartoonFace(
  parent: THREE.Group,
  y: number,
  zFront: number,
  mood: 'cheerful' | 'fierce' | 'cool' | 'mischief' | 'hero' | 'tough'
) {
  const whiteMat = getToonMat(0xffffff);
  const blackMat = getToonMat(0x0f172a);
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const tongueMat = getToonMat(0xf43f5e);

  [-0.27, 0.27].forEach((ex, idx) => {
    const eye = new THREE.Mesh(geo.eyeWhite, whiteMat);
    eye.position.set(ex, y, zFront);
    eye.scale.set(1, mood === 'mischief' ? 0.75 : 1.15, 0.65);
    parent.add(eye);

    const pupil = new THREE.Mesh(geo.pupil, blackMat);
    pupil.position.set(ex * 0.95, y - 0.01, zFront - 0.11);
    parent.add(pupil);

    const shine = new THREE.Mesh(geo.catchlight, shineMat);
    shine.position.set(ex * 0.95 + 0.04, y + 0.05, zFront - 0.17);
    parent.add(shine);

    // Expressive eyebrows
    const brow = new THREE.Mesh(geo.brow, blackMat);
    const tilt =
      mood === 'fierce' || mood === 'tough'
        ? idx === 0
          ? -0.28
          : 0.28
        : mood === 'cool'
        ? idx === 0
          ? 0.12
          : -0.05
        : idx === 0
        ? 0.18
        : -0.18;
    brow.position.set(ex, y + 0.26, zFront - 0.09);
    brow.rotation.z = tilt;
    parent.add(brow);
  });

  const mouth = new THREE.Mesh(geo.mouth, mood === 'cheerful' ? tongueMat : blackMat);
  mouth.position.set(0, y - 0.34, zFront - 0.08);
  if (mood === 'cool' || mood === 'mischief') {
    mouth.rotation.z = 0.14;
    mouth.scale.set(0.85, 0.6, 1);
  }
  parent.add(mouth);
}

export function createCharacterRig(options: {
  characterId?: CharacterId;
  isPlayer: boolean;
  chuteColor?: number;
  skinId?: string;
}): CharacterRig {
  const charId: CharacterId = options.characterId ?? 'soda_boy';
  const spec = CHARACTER_SPECS[charId];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Torso pivoted near hips (y = 1.45)
  const torso = new THREE.Group();
  torso.position.y = 1.45;
  bodyPivot.add(torso);

  const head = new THREE.Group();
  head.position.set(0, 2.25, 0);
  torso.add(head);

  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 2.2, 0);
  torso.add(lidGroup);

  const fxExtras: THREE.Object3D[] = [];
  const silverMat = getToonMat(0xe2e8f0);
  const darkMetalMat = getToonMat(0x1e293b);
  const brassMat = getToonMat(0xfacc15);
  const shoePrimaryMat = getToonMat(spec.primaryColor);
  const shoeAccentMat = getToonMat(spec.accentColor);
  const soleMat = getToonMat(0xffffff);
  const armMat = getToonMat(spec.accentColor);
  const gloveMat = getToonMat(0xffffff);

  // Event Skin Overrides ('default' preserves the chosen base hero silhouette)
  const skinId = options.skinId && options.skinId !== 'default' ? options.skinId : undefined;
  let customSkinTex: THREE.Texture | null = null;
  let customRimMat: THREE.MeshToonMaterial = silverMat;

  if (skinId === 'golden_soda') {
    customSkinTex = SKIN_GOLDEN_SODA_TEX;
    customRimMat = getToonMat(0xfacc15, { emissive: 0xca8a04, emissiveIntensity: 0.35 });
    // Dazzling golden crystal sparkles orbiting hero
    const goldSparkMat = getToonMat(0xfef08a, { emissive: 0xfacc15, emissiveIntensity: 0.85 });
    [0.4, 1.9, 3.5, 5.1].forEach((ang, idx) => {
      const sp = new THREE.Mesh(geo.sparkShard, goldSparkMat);
      sp.position.set(Math.cos(ang) * 1.15, 1.25 + (idx % 2) * 0.45, Math.sin(ang) * 1.15);
      torso.add(sp);
      fxExtras.push(sp);
    });
  } else if (skinId === 'soda_classic') {
    customSkinTex = SKIN_SODA_CLASSIC_TEX;
    customRimMat = silverMat;
  } else if (skinId === 'energy_rush') {
    customSkinTex = SKIN_ENERGY_RUSH_TEX;
    customRimMat = getToonMat(0x84cc16);
  } else if (skinId === 'blue_raspberry') {
    customSkinTex = SKIN_BLUE_RASPBERRY_TEX;
    customRimMat = getToonMat(0x38bdf8);
  } else if (skinId === 'toxic_green') {
    customSkinTex = SKIN_TOXIC_GREEN_TEX;
    customRimMat = getToonMat(0xa3e635);
  }

  // Build unique 3-12 part Living Object Torso & Top Silhouette
  if (charId === 'soda_boy' || customSkinTex) {
    const activeTex = customSkinTex || SODA_TEX;
    const body = new THREE.Mesh(geo.canBody, getToonMat(0xffffff, { map: activeTex }));
    body.position.y = 1.08;
    body.castShadow = options.isPlayer;
    torso.add(body);

    const botRim = new THREE.Mesh(geo.canRim, customRimMat);
    botRim.position.y = 0.08;
    torso.add(botRim);

    const topRim = new THREE.Mesh(geo.canRim, customRimMat);
    topRim.position.y = 2.15;
    lidGroup.position.set(0, 2.22, 0);
    const lid = new THREE.Mesh(geo.canLid, customRimMat);
    const tab = new THREE.Mesh(geo.pullTab, getToonMat(skinId === 'golden_soda' ? 0xfacc15 : 0xef4444));
    tab.rotation.x = Math.PI / 2;
    tab.position.set(0, 0.12, -0.15);
    lidGroup.add(lid, tab);
    torso.add(topRim);

    addCartoonFace(torso, 1.24, -0.84, 'cheerful');
  } else if (charId === 'energy_can') {
    const body = new THREE.Mesh(geo.canBody, getToonMat(0xffffff, { map: ENERGY_TEX }));
    body.position.y = 1.08;
    body.castShadow = options.isPlayer;
    torso.add(body);

    const botRim = new THREE.Mesh(geo.canRim, getToonMat(0x84cc16));
    botRim.position.y = 0.08;
    const topRim = new THREE.Mesh(geo.canRim, getToonMat(0x22d3ee));
    topRim.position.y = 2.15;
    torso.add(botRim, topRim);

    lidGroup.position.set(0, 2.22, 0);
    const lid = new THREE.Mesh(geo.canLid, darkMetalMat);
    const tab = new THREE.Mesh(geo.pullTab, getToonMat(0x84cc16));
    tab.rotation.x = Math.PI / 2;
    tab.position.set(0, 0.12, 0);
    lidGroup.add(lid, tab);

    // Floating cyan electric sparks
    const sparkMat = getToonMat(0x22d3ee, { emissive: 0x06b6d4, emissiveIntensity: 0.7 });
    [-1.08, 1.08].forEach((sx, idx) => {
      const sp = new THREE.Mesh(geo.sparkShard, sparkMat);
      sp.position.set(sx, 1.65 + idx * 0.25, 0.1);
      torso.add(sp);
      fxExtras.push(sp);
    });

    addCartoonFace(torso, 1.26, -0.84, 'fierce');
  } else if (charId === 'graffiti_can') {
    const body = new THREE.Mesh(geo.canBody, getToonMat(0xffffff, { map: GRAFFITI_TEX }));
    body.position.y = 1.08;
    body.castShadow = options.isPlayer;
    torso.add(body);

    const dome = new THREE.Mesh(geo.sprayDome, silverMat);
    dome.position.y = 2.12;
    torso.add(dome);

    lidGroup.position.set(0, 2.55, 0);
    const cap = new THREE.Mesh(geo.canLid, getToonMat(0xfacc15));
    cap.scale.set(0.45, 1.35, 0.45);
    const nozzle = new THREE.Mesh(geo.sprayNozzle, getToonMat(0x06b6d4));
    nozzle.position.y = 0.15;
    lidGroup.add(cap, nozzle);

    addCartoonFace(torso, 1.24, -0.84, 'cool');
  } else if (charId === 'smoke_can') {
    const body = new THREE.Mesh(geo.canBody, getToonMat(0xffffff, { map: SMOKE_TEX }));
    body.position.y = 1.08;
    body.castShadow = options.isPlayer;
    torso.add(body);

    const band = new THREE.Mesh(geo.canRim, getToonMat(0x2dd4bf));
    band.position.y = 2.14;
    torso.add(band);

    lidGroup.position.set(0, 2.25, 0);
    const cap = new THREE.Mesh(geo.grenadeNeck, darkMetalMat);
    const pin = new THREE.Mesh(geo.pinRing, brassMat);
    pin.position.set(-0.42, 0.08, -0.15);
    lidGroup.add(cap, pin);

    // Decorative cartoon smoke puffs
    const puffMat = getToonMat(0xe2e8f0);
    for (let i = 0; i < 2; i++) {
      const puff = new THREE.Mesh(geo.puffSphere, puffMat);
      puff.position.set((i === 0 ? -0.35 : 0.35), 2.58 + i * 0.25, 0.1);
      torso.add(puff);
      fxExtras.push(puff);
    }

    addCartoonFace(torso, 1.24, -0.84, 'mischief');
  } else if (charId === 'fire_fighter') {
    const body = new THREE.Mesh(geo.canBody, getToonMat(0xffffff, { map: FIRE_TEX }));
    body.position.y = 1.08;
    body.castShadow = options.isPlayer;
    torso.add(body);

    const dome = new THREE.Mesh(geo.sprayDome, getToonMat(0xdc2626));
    dome.position.y = 2.12;
    torso.add(dome);

    // Side rubber hose + horn nozzle
    const hoseMat = darkMetalMat;
    const hose = new THREE.Mesh(geo.arm, hoseMat);
    hose.position.set(0.86, 1.55, 0.25);
    hose.rotation.set(0.35, 0, -0.25);
    torso.add(hose);
    const horn = new THREE.Mesh(geo.extHorn, hoseMat);
    horn.position.set(0.95, 1.05, -0.05);
    horn.rotation.x = Math.PI * 0.45;
    torso.add(horn);

    // Pressure gauge dial
    const gauge = new THREE.Mesh(geo.eyeWhite, brassMat);
    gauge.position.set(0.45, 2.1, -0.58);
    gauge.scale.set(0.85, 0.85, 0.5);
    torso.add(gauge);

    lidGroup.position.set(0, 2.58, 0);
    const valve = new THREE.Mesh(geo.grenadeNeck, darkMetalMat);
    const handle = new THREE.Mesh(geo.mouth, brassMat);
    handle.position.set(0, 0.18, 0.2);
    handle.scale.set(1.8, 1.2, 1.6);
    lidGroup.add(valve, handle);

    addCartoonFace(torso, 1.24, -0.84, 'hero');
  } else {
    // PINEAPPLE SOLDIER
    const body = new THREE.Mesh(geo.grenadeBody, getToonMat(0xffffff, { map: PINEAPPLE_TEX }));
    body.position.y = 1.12;
    body.scale.set(0.98, 1.22, 0.98);
    body.castShadow = options.isPlayer;
    torso.add(body);

    const belt = new THREE.Mesh(geo.canRim, getToonMat(0x365314));
    belt.position.y = 1.02;
    belt.scale.set(1.06, 1.1, 1.06);
    torso.add(belt);

    lidGroup.position.set(0, 2.34, 0);
    const fuse = new THREE.Mesh(geo.grenadeNeck, darkMetalMat);
    const spoon = new THREE.Mesh(geo.arm, getToonMat(0xf59e0b));
    spoon.position.set(0.38, -0.35, 0);
    spoon.scale.set(0.75, 0.9, 0.75);
    spoon.rotation.z = -0.2;
    const pin = new THREE.Mesh(geo.pinRing, brassMat);
    pin.position.set(-0.36, 0.08, -0.15);
    lidGroup.add(fuse, spoon, pin);

    addCartoonFace(torso, 1.26, -0.92, 'tough');
  }

  // Arms + Cartoon Gloves
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.98, 1.38, 0);
  torso.add(leftArm);
  const lArmMesh = new THREE.Mesh(geo.arm, armMat);
  lArmMesh.position.y = -0.45;
  const lGlove = new THREE.Mesh(geo.glove, gloveMat);
  lGlove.position.y = -0.92;
  leftArm.add(lArmMesh, lGlove);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.98, 1.38, 0);
  torso.add(rightArm);
  const rArmMesh = new THREE.Mesh(geo.arm, armMat);
  rArmMesh.position.y = -0.45;
  const rGlove = new THREE.Mesh(geo.glove, gloveMat);
  rGlove.position.y = -0.92;
  rightArm.add(rArmMesh, rGlove);

  // Weapon attached to rightArm pointing cleanly forward (-Z) when arm aims forward
  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(-0.2, -0.96, -0.1);
  weaponGroup.rotation.set(-Math.PI / 2, 0, 0.14);
  rightArm.add(weaponGroup);

  const gunBody = new THREE.Mesh(geo.gunBody, getToonMat(WEAPONS.m416.color));
  weaponGroup.add(gunBody);

  const gunBarrel = new THREE.Mesh(geo.gunBarrel, darkMetalMat);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.04, -1.25);
  weaponGroup.add(gunBarrel);

  const gunAccent = new THREE.Mesh(geo.gunAccent, getToonMat(0xfacc15));
  gunAccent.position.set(0, -0.28, -0.15);
  gunAccent.rotation.x = 0.18;
  weaponGroup.add(gunAccent);

  const gunScope = new THREE.Mesh(geo.gunScope, getToonMat(0x38bdf8));
  gunScope.rotation.x = Math.PI / 2;
  gunScope.position.set(0, 0.25, -0.1);
  gunScope.visible = false;
  weaponGroup.add(gunScope);

  const muzzleFlash = new THREE.Mesh(geo.flash, flashMat);
  muzzleFlash.rotation.x = -Math.PI / 2;
  muzzleFlash.position.set(0, 0.04, -2.0);
  muzzleFlash.visible = false;
  weaponGroup.add(muzzleFlash);

  // Legs + Chunky Cartoon Sneakers (bottom sits cleanly at y = +0.02 above floor)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.36, 1.45, 0);
  bodyPivot.add(leftLeg);
  const lLegMesh = new THREE.Mesh(geo.leg, darkMetalMat);
  lLegMesh.position.y = -0.45;
  const lShoe = new THREE.Mesh(geo.shoe, shoePrimaryMat);
  lShoe.position.set(0, -1.16, -0.08);
  const lSole = new THREE.Mesh(geo.shoeSole, soleMat);
  lSole.position.set(0, -1.36, -0.08);
  leftLeg.add(lLegMesh, lShoe, lSole);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.36, 1.45, 0);
  bodyPivot.add(rightLeg);
  const rLegMesh = new THREE.Mesh(geo.leg, shoeAccentMat);
  rLegMesh.position.y = -0.45;
  const rShoe = new THREE.Mesh(geo.shoe, shoePrimaryMat);
  rShoe.position.set(0, -1.16, -0.08);
  const rSole = new THREE.Mesh(geo.shoeSole, soleMat);
  rSole.position.set(0, -1.36, -0.08);
  rightLeg.add(rLegMesh, rShoe, rSole);

  // Cartoon Parachute Canopy + Suspension Cords
  const parachuteGroup = new THREE.Group();
  parachuteGroup.position.set(0, 5.2, 0);
  parachuteGroup.visible = false;
  root.add(parachuteGroup);

  const canopy = new THREE.Mesh(
    geo.chuteCanopy,
    getToonMat(options.chuteColor ?? spec.primaryColor, { doubleSide: true })
  );
  canopy.position.y = 2.8;
  parachuteGroup.add(canopy);

  const canopyStripe = new THREE.Mesh(geo.chuteRing, stripeMat);
  canopyStripe.rotation.x = Math.PI / 2;
  canopyStripe.position.y = 2.85;
  parachuteGroup.add(canopyStripe);

  [
    [-2.8, 0, -2.0],
    [2.8, 0, -2.0],
    [-2.8, 0, 2.0],
    [2.8, 0, 2.0],
  ].forEach(([cx, , cz]) => {
    const cord = new THREE.Mesh(geo.chuteCord, cordMat);
    cord.position.set(cx * 0.48, 0.5, cz * 0.48);
    cord.lookAt(0, -2.6, 0);
    cord.rotateX(Math.PI / 2);
    parachuteGroup.add(cord);
  });

  return {
    characterId: charId,
    skinId,
    root,
    bodyPivot,
    torso,
    head,
    lidGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponGroup,
    gunBody,
    gunAccent,
    gunScope,
    gunBarrel,
    muzzleFlash,
    parachuteGroup,
    fxExtras,
  };
}

export function setRigWeaponSpec(rig: CharacterRig, weaponId: WeaponId) {
  const spec = WEAPONS[weaponId];
  rig.gunBody.material = getToonMat(spec.color);
  if (weaponId === 'awm') {
    rig.gunBody.scale.set(0.95, 1.0, 1.32);
    rig.gunBarrel.scale.set(0.9, 1.55, 0.9);
    rig.gunBarrel.position.z = -1.65;
    rig.muzzleFlash.position.z = -2.55;
    rig.gunScope.visible = true;
    rig.gunAccent.material = getToonMat(0x22c55e);
  } else if (weaponId === 's1897') {
    rig.gunBody.scale.set(1.15, 1.1, 1.08);
    rig.gunBarrel.scale.set(1.35, 1.05, 1.35);
    rig.gunBarrel.position.z = -1.2;
    rig.muzzleFlash.position.z = -1.95;
    rig.gunScope.visible = false;
    rig.gunAccent.material = getToonMat(0xf97316);
  } else if (weaponId === 'ump45') {
    rig.gunBody.scale.set(1.0, 0.95, 0.78);
    rig.gunBarrel.scale.set(1.0, 0.65, 1.0);
    rig.gunBarrel.position.z = -0.95;
    rig.muzzleFlash.position.z = -1.5;
    rig.gunScope.visible = false;
    rig.gunAccent.material = getToonMat(0x38bdf8);
  } else if (weaponId === 'akm') {
    rig.gunBody.scale.set(1.05, 1.05, 1.05);
    rig.gunBarrel.scale.set(1.0, 1.05, 1.0);
    rig.gunBarrel.position.z = -1.25;
    rig.muzzleFlash.position.z = -2.0;
    rig.gunScope.visible = false;
    rig.gunAccent.material = getToonMat(0xf59e0b);
  } else {
    rig.gunBody.scale.set(1, 1, 1);
    rig.gunBarrel.scale.set(1, 1, 1);
    rig.gunBarrel.position.z = -1.25;
    rig.muzzleFlash.position.z = -2.0;
    rig.gunScope.visible = true;
    rig.gunAccent.material = getToonMat(0xfacc15);
  }
}

export function setRigWeaponColor(rig: CharacterRig, color: number) {
  rig.gunBody.material = getToonMat(color);
}

export function animateCharacterRig(
  rig: CharacterRig,
  state: CharacterAnimState,
  time: number,
  options?: {
    recoil?: number;
    reloading?: boolean;
    aimPitch?: number;
    steer?: number;
    dive?: number;
    hasWeapon?: boolean;
    switchProgress?: number;
    hitTimer?: number;
    landingTimer?: number;
    deathProgress?: number;
    vaultProgress?: number;
  }
) {
  const recoil = options?.recoil ?? 0;
  const reloading = options?.reloading ?? false;
  const aimPitch = options?.aimPitch ?? 0;
  const steer = options?.steer ?? 0;
  const dive = options?.dive ?? 0;
  const hasWeapon = options?.hasWeapon ?? true;
  const switchProgress = options?.switchProgress ?? 0;
  const hitTimer = options?.hitTimer ?? 0;
  const landingTimer = options?.landingTimer ?? 0;
  const deathProgress = options?.deathProgress ?? 1;
  const vaultProgress = options?.vaultProgress ?? 0;

  // Animate unique floating character details (energy sparks / smoke puffs / golden soda crystals)
  for (let i = 0; i < rig.fxExtras.length; i++) {
    const ex = rig.fxExtras[i];
    if (rig.skinId === 'golden_soda') {
      const ang = time * 2.1 + (i * Math.PI * 2) / rig.fxExtras.length;
      ex.position.x = Math.cos(ang) * 1.2;
      ex.position.z = Math.sin(ang) * 1.2;
      ex.position.y = 1.35 + Math.sin(time * 4 + i) * 0.25;
      ex.rotation.y = time * 4 + i;
    } else if (rig.characterId === 'energy_can') {
      ex.rotation.y = time * 6 + i;
      ex.position.y = 1.6 + Math.sin(time * 8 + i * 2) * 0.16;
    } else if (rig.characterId === 'smoke_can') {
      ex.position.y = 2.55 + ((time * 0.6 + i * 0.5) % 0.65);
      const s = 0.8 + Math.sin(time * 4 + i) * 0.25;
      ex.scale.setScalar(s);
    }
  }

  // Unique death animation (squash, lid pop, fall)
  if (state === 'dead') {
    rig.parachuteGroup.visible = false;
    rig.weaponGroup.visible = false;
    const p = Math.min(1, Math.max(0, deathProgress));
    if (rig.characterId === 'soda_boy' || rig.skinId) {
      // Soda can dents & lid pops upward
      rig.bodyPivot.scale.set(1 + p * 0.24, Math.max(0.58, 1 - p * 0.42), 1 + p * 0.24);
      rig.lidGroup.position.y = 2.22 + Math.sin(Math.min(1, p * 1.4) * Math.PI) * 2.2 + p * 0.6;
      rig.lidGroup.rotation.z = p * 2.2;
      rig.bodyPivot.rotation.set(-p * (Math.PI * 0.46), 0, p * 0.18);
      rig.bodyPivot.position.y = 0.45 * p;
    } else {
      rig.lidGroup.position.y = rig.characterId === 'graffiti_can' || rig.characterId === 'fire_fighter' ? 2.55 : 2.25;
      rig.lidGroup.rotation.set(0, 0, 0);
      rig.bodyPivot.scale.set(1, 1 - p * 0.12, 1);
      rig.bodyPivot.rotation.set(-p * (Math.PI * 0.48), 0, 0);
      rig.bodyPivot.position.y = 0.55 * p;
    }
    return;
  }

  // Reset lid transform when alive
  rig.lidGroup.rotation.set(0, 0, 0);
  rig.lidGroup.position.y =
    rig.characterId === 'graffiti_can' || rig.characterId === 'fire_fighter'
      ? 2.55
      : rig.characterId === 'pineapple_soldier'
      ? 2.34
      : 2.22;

  if (state === 'freefall') {
    rig.parachuteGroup.visible = false;
    rig.weaponGroup.visible = false;
    rig.bodyPivot.scale.set(1, 1, 1);
    rig.bodyPivot.position.y = 1.6;
    rig.bodyPivot.rotation.set(-Math.PI * 0.42 - dive * 0.35, 0, -steer * 0.45);
    const flutter = Math.sin(time * 18) * 0.16;
    rig.leftArm.rotation.set(-0.3 + flutter, 0, -1.15);
    rig.rightArm.rotation.set(-0.3 - flutter, 0, 1.15);
    rig.leftLeg.rotation.set(0.35 + flutter, 0, -0.35);
    rig.rightLeg.rotation.set(0.35 - flutter, 0, 0.35);
    rig.torso.rotation.set(0, 0, 0);
    return;
  }

  if (state === 'parachute') {
    rig.parachuteGroup.visible = true;
    rig.weaponGroup.visible = false;
    rig.bodyPivot.scale.set(1, 1, 1);
    rig.parachuteGroup.rotation.set(dive * 0.18, 0, -steer * 0.25);
    rig.bodyPivot.position.y = 0;
    rig.bodyPivot.rotation.set(dive * 0.22, 0, -steer * 0.28);
    rig.leftArm.rotation.set(-2.5, 0, -0.35);
    rig.rightArm.rotation.set(-2.5, 0, 0.35);
    const sway = Math.sin(time * 3.5) * 0.15;
    rig.leftLeg.rotation.set(0.25 + sway, 0, 0);
    rig.rightLeg.rotation.set(0.25 - sway, 0, 0);
    rig.torso.rotation.set(0, 0, 0);
    return;
  }

  rig.parachuteGroup.visible = false;

  if (state === 'vehicle') {
    rig.weaponGroup.visible = false;
    rig.bodyPivot.scale.set(1, 1, 1);
    rig.bodyPivot.rotation.set(0, 0, 0);
    rig.bodyPivot.position.y = -0.65;
    rig.torso.rotation.set(0.12, 0, 0);
    rig.leftLeg.rotation.set(-1.35, 0, 0);
    rig.rightLeg.rotation.set(-1.35, 0, 0);
    rig.leftArm.rotation.set(1.15, 0, 0.2);
    rig.rightArm.rotation.set(1.15, 0, -0.2);
    return;
  }

  if (state === 'vault') {
    const vp = THREE.MathUtils.clamp(vaultProgress, 0, 1);
    const arc = Math.sin(vp * Math.PI);
    rig.weaponGroup.visible = hasWeapon;
    rig.bodyPivot.scale.set(0.94, 1.05, 0.94);
    rig.bodyPivot.position.y = arc * 0.42;
    rig.bodyPivot.rotation.set(0, 0, Math.sin(vp * Math.PI * 2) * 0.08);
    rig.torso.rotation.set(-0.22 - arc * 0.65, 0, 0);
    // Tuck knees upward & swing legs forward over the windowsill
    rig.leftLeg.rotation.set(-arc * 1.25 - (vp < 0.5 ? 0.3 : -0.25), 0, -0.14);
    rig.rightLeg.rotation.set(-arc * 1.1 + (vp < 0.5 ? 0.25 : -0.35), 0, 0.14);
    // Push hands down onto sill then swing forward
    rig.leftArm.rotation.set(1.25 - arc * 1.65, -0.2, -0.25);
    rig.rightArm.rotation.set(1.25 - arc * 1.65, 0.2, 0.25);
    return;
  }

  if (state === 'emote' || state === 'emote_soda') {
    const beat = time * (state === 'emote_soda' ? 9.5 : 7.5);
    const bounce = Math.abs(Math.sin(beat));
    rig.weaponGroup.visible = false;
    rig.bodyPivot.scale.set(1 + (1 - bounce) * 0.08, 0.94 + bounce * 0.12, 1 + (1 - bounce) * 0.08);
    rig.bodyPivot.position.y = bounce * 0.34;
    rig.bodyPivot.rotation.set(0, state === 'emote_soda' ? Math.sin(beat * 0.5) * 0.35 : 0, Math.sin(beat * 0.5) * 0.12);
    rig.torso.rotation.set(Math.sin(beat) * 0.14, Math.cos(beat * 0.5) * 0.25, 0);
    rig.leftArm.rotation.set(2.4 + Math.sin(beat) * 0.45, 0.2, -0.45);
    rig.rightArm.rotation.set(2.4 - Math.sin(beat) * 0.45, -0.2, 0.45);
    rig.leftLeg.rotation.set(Math.sin(beat) * 0.35, 0, -0.1);
    rig.rightLeg.rotation.set(-Math.sin(beat) * 0.35, 0, 0.1);
    if (state === 'emote_soda') {
      rig.lidGroup.position.y += bounce * 0.25;
      rig.lidGroup.rotation.z = Math.sin(beat) * 0.18;
    }
    return;
  }

  rig.weaponGroup.visible = hasWeapon;

  const isCrouch = state === 'crouch';
  let baseY = isCrouch ? -0.52 : 0;

  let legSwing = 0;
  let bob = 0;
  let waddle = 0;
  let scaleX = 1;
  let scaleY = 1;

  if (state === 'walk' || state === 'run' || state === 'sprint') {
    const freq = state === 'sprint' ? 13.5 : state === 'run' ? 10 : 7;
    const amp = state === 'sprint' ? 0.88 : state === 'run' ? 0.68 : 0.45;
    legSwing = Math.sin(time * freq) * amp;
    bob = Math.abs(Math.cos(time * freq)) * 0.18;
    waddle = Math.sin(time * freq) * (state === 'sprint' ? 0.08 : 0.05);
  } else if (state === 'jump') {
    legSwing = 0.42;
    scaleX = 0.94;
    scaleY = 1.08;
  } else if (state === 'falling') {
    legSwing = -0.3;
    scaleX = 0.95;
    scaleY = 1.06;
  } else if (state === 'landing' || landingTimer > 0) {
    const lt = Math.min(1, landingTimer / 0.18);
    scaleX = 1 + lt * 0.16;
    scaleY = 1 - lt * 0.14;
  } else {
    // Cheerful breathing idle squash
    const breathe = Math.sin(time * 2.6);
    bob = breathe * 0.04;
    scaleY = 1 + breathe * 0.025;
    scaleX = 1 - breathe * 0.015;
  }

  rig.bodyPivot.scale.set(scaleX, scaleY, scaleX);
  rig.bodyPivot.position.y = baseY + bob;
  rig.bodyPivot.rotation.set(0, 0, waddle);
  rig.leftLeg.rotation.set(legSwing + (isCrouch ? -0.45 : 0), 0, 0);
  rig.rightLeg.rotation.set(-legSwing + (isCrouch ? -0.45 : 0), 0, 0);

  const hitLean = hitTimer > 0 ? Math.sin((hitTimer / 0.2) * Math.PI) * 0.25 : 0;
  const forwardLean = (state === 'sprint' ? -0.18 : isCrouch ? -0.16 : 0) + hitLean;
  rig.torso.rotation.set(forwardLean, 0, 0);

  const switchDip = switchProgress > 0 ? Math.sin(switchProgress * Math.PI) * 0.65 : 0;

  if (!hasWeapon) {
    rig.rightArm.rotation.set(-legSwing * 0.85, 0, 0.12);
    rig.leftArm.rotation.set(legSwing * 0.85, 0, -0.12);
  } else if (reloading) {
    const reloadDip = Math.sin(time * 9) * 0.28;
    rig.rightArm.rotation.set(1.25 + reloadDip, 0.35, 0);
    rig.leftArm.rotation.set(1.38 - reloadDip, -0.45, 0);
  } else if (state === 'sprint') {
    rig.rightArm.rotation.set(1.22 + legSwing * 0.18 - switchDip, 0.52, 0);
    rig.leftArm.rotation.set(1.2 - legSwing * 0.22 - switchDip, -0.45, 0);
  } else {
    rig.rightArm.rotation.set(1.52 + aimPitch * 0.72 + recoil * 0.24 - switchDip, 0.14, 0);
    rig.leftArm.rotation.set(1.44 + aimPitch * 0.72 + recoil * 0.16 - switchDip, -0.44, 0);
  }
}
