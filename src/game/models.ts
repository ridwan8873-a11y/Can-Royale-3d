/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { getToonMat } from './characters';
import { VEHICLE_SPECS, VehicleType, WEAPONS, WeaponId } from './types';

export {
  animateCharacterRig,
  createCharacterRig,
  getToonMat,
  setRigWeaponColor,
  setRigWeaponSpec,
  type CharacterAnimState,
  type CharacterRig,
} from './characters';

export function createTransportPlane(): { group: THREE.Group; propellers: THREE.Group[] } {
  const group = new THREE.Group();
  const bodyMat = getToonMat(0x64748b);
  const bellyMat = getToonMat(0xcbd5e1);
  const accentMat = getToonMat(0xfacc15);
  const darkMat = getToonMat(0x0f172a);
  const glassMat = getToonMat(0x38bdf8, { emissive: 0x0284c7, emissiveIntensity: 0.25 });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 68, 16), bodyMat);
  fuselage.rotation.x = Math.PI / 2;
  group.add(fuselage);

  const belly = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.2, 60), bellyMat);
  belly.position.set(0, -6.2, 0);
  group.add(belly);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(7.2, 16, 16), bodyMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -42;
  group.add(nose);

  const noseCap = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), darkMat);
  noseCap.position.set(0, 0, -49.5);
  group.add(noseCap);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.8, 7.2), glassMat);
  cockpit.position.set(0, 3.6, -34);
  group.add(cockpit);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(14.8, 1.8, 58), accentMat);
  stripe.position.set(0, 0.8, 0);
  group.add(stripe);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(94, 1.8, 15), bodyMat);
  wing.position.set(0, 4.5, -4);
  group.add(wing);

  const wingStripeL = new THREE.Mesh(new THREE.BoxGeometry(12, 2.0, 15.2), accentMat);
  wingStripeL.position.set(-40, 4.5, -4);
  const wingStripeR = wingStripeL.clone();
  wingStripeR.position.x = 40;
  group.add(wingStripeL, wingStripeR);

  // Wingtip navigation lights
  const navRed = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  navRed.position.set(-47, 4.8, -4);
  const navGreen = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  navGreen.position.set(47, 4.8, -4);
  group.add(navRed, navGreen);

  const vTail = new THREE.Mesh(new THREE.BoxGeometry(1.8, 18, 12), accentMat);
  vTail.position.set(0, 11, 28);
  vTail.rotation.x = -0.25;
  group.add(vTail);

  const hTail = new THREE.Mesh(new THREE.BoxGeometry(34, 1.4, 8), bodyMat);
  hTail.position.set(0, 4.5, 30);
  group.add(hTail);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(2.4, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  beacon.position.set(0, -1, 35);
  group.add(beacon);

  const propellers: THREE.Group[] = [];
  [-32, -18, 18, 32].forEach((ex) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 9, 10), darkMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(ex, 3.2, -10);
    group.add(pod);

    const prop = new THREE.Group();
    prop.position.set(ex, 3.2, -15);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.0, 0.4), accentMat);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 8.5, 0.4), accentMat);
    prop.add(blade1, blade2);
    group.add(prop);
    propellers.push(prop);
  });

  return { group, propellers };
}

export interface VehicleModel {
  group: THREE.Group;
  wheels: THREE.Mesh[];
}

export function createVehicleModel(type: VehicleType): VehicleModel {
  const spec = VEHICLE_SPECS[type];
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];

  const bodyMat = getToonMat(spec.color);
  const accentMat = getToonMat(spec.accentColor);
  const glassMat = getToonMat(0x7dd3fc, { emissive: 0x0284c7, emissiveIntensity: 0.18 });
  const tireMat = getToonMat(0x0f172a);
  const rimMat = getToonMat(0xf8fafc);
  const chromeMat = getToonMat(0xcbd5e1);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  const makeWheel = (x: number, y: number, z: number, r = 1.65, w = 1.15) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, y, z);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.54, r * 0.54, w + 0.12, 10), rimMat);
    wheel.add(hub);
    group.add(wheel);
    wheels.push(wheel);
  };

  if (type === 'moto') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.8, 6.2), bodyMat);
    frame.position.set(0, 2.2, 0);
    group.add(frame);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 2.8), accentMat);
    seat.position.set(0, 3.2, 0.8);
    group.add(seat);

    const handlebar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 0.4), chromeMat);
    handlebar.position.set(0, 3.8, -2.0);
    group.add(handlebar);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.5), lightMat);
    hl.position.set(0, 3.1, -3.1);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.4, 0.4), tailMat);
    tl.position.set(0, 2.9, 3.1);
    group.add(hl, tl);

    makeWheel(0, 1.5, -2.4, 1.5, 0.85);
    makeWheel(0, 1.5, 2.4, 1.5, 0.95);
  } else if (type === 'buggy') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.4, 10.5), bodyMat);
    base.position.set(0, 2.1, 0);
    group.add(base);

    const cage = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.6, 5.8), accentMat);
    cage.position.set(0, 3.8, 0.5);
    group.add(cage);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.2, 3.2), accentMat);
    nose.position.set(0, 2.4, -3.8);
    group.add(nose);

    [-2.9, 2.9].forEach((wx) => {
      makeWheel(wx, 1.8, -3.5, 1.8, 1.3);
      makeWheel(wx, 1.8, 3.5, 1.9, 1.45);
    });
  } else if (type === 'pickup') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.0, 14.5), bodyMat);
    chassis.position.set(0, 2.6, 0);
    group.add(chassis);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.7, 5.5), bodyMat);
    cab.position.set(0, 4.7, -1.8);
    group.add(cab);

    const wind = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.8, 0.3), glassMat);
    wind.position.set(0, 4.8, -4.6);
    wind.rotation.x = -0.2;
    group.add(wind);

    const bed = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.8, 5.2), accentMat);
    bed.position.set(0, 3.5, 3.9);
    group.add(bed);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.8, 0.7), chromeMat);
    bumper.position.set(0, 1.8, -7.2);
    group.add(bumper);

    [-3.5, 3.5].forEach((wx) => {
      makeWheel(wx, 1.8, -4.4, 1.8, 1.25);
      makeWheel(wx, 1.8, 4.4, 1.8, 1.25);
    });
  } else if (type === 'jeep') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.6, 13.5), bodyMat);
    body.position.set(0, 2.9, 0);
    group.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.3, 2.5, 8.2), accentMat);
    roof.position.set(0, 5.2, 1.2);
    group.add(roof);

    const wind = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.8, 0.3), glassMat);
    wind.position.set(0, 5.1, -2.9);
    group.add(wind);

    const spare = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.9, 12), tireMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, 3.6, 7.0);
    group.add(spare);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.8, 0.7), chromeMat);
    bumper.position.set(0, 1.9, -6.8);
    group.add(bumper);

    [-3.6, 3.6].forEach((wx) => {
      makeWheel(wx, 1.9, -4.2, 1.9, 1.35);
      makeWheel(wx, 1.9, 4.2, 1.9, 1.35);
    });
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.1, 13.6), bodyMat);
    body.position.set(0, 2.4, 0);
    group.add(body);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.1, 6.6), accentMat);
    cabin.position.set(0, 4.3, 0.4);
    group.add(cabin);

    const wind = new THREE.Mesh(new THREE.BoxGeometry(5.1, 1.5, 0.3), glassMat);
    wind.position.set(0, 4.3, -2.9);
    wind.rotation.x = -0.35;
    group.add(wind);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.65, 0.6), chromeMat);
    bumper.position.set(0, 1.7, -6.8);
    group.add(bumper);

    [-3.3, 3.3].forEach((wx) => {
      makeWheel(wx, 1.6, -4.1, 1.6, 1.1);
      makeWheel(wx, 1.6, 4.1, 1.6, 1.1);
    });
  }

  if (type !== 'moto') {
    [-2.1, 2.1].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.4), lightMat);
      hl.position.set(lx, 2.7, -6.9);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 0.4), tailMat);
      tl.position.set(lx, 2.7, 6.85);
      group.add(hl, tl);
    });
  }

  return { group, wheels };
}

export type LootCategory = 'weapon' | 'ammo' | 'medkit' | 'armor' | 'helmet' | 'crate' | 'airdrop';

const lootGeos = {
  ring: new THREE.RingGeometry(1.3, 1.85, 12),
  wBody: new THREE.BoxGeometry(0.45, 0.6, 2.8),
  wAccent: new THREE.BoxGeometry(0.32, 0.35, 1.2),
  medBox: new THREE.BoxGeometry(1.6, 0.95, 1.35),
  medCross1: new THREE.BoxGeometry(0.95, 0.16, 0.32),
  medCross2: new THREE.BoxGeometry(0.32, 0.16, 0.95),
  armor: new THREE.BoxGeometry(1.5, 1.6, 0.8),
  helmet: new THREE.SphereGeometry(0.85, 10, 7),
  ammo: new THREE.BoxGeometry(1.2, 0.9, 0.85),
  crateBox: new THREE.BoxGeometry(2.1, 1.45, 1.65),
  crateBand: new THREE.BoxGeometry(2.22, 0.28, 1.75),
  dropCrate: new THREE.BoxGeometry(3.8, 3.4, 3.8),
  dropLid: new THREE.BoxGeometry(4.1, 0.6, 4.1),
  dropBeacon: new THREE.CylinderGeometry(0.45, 0.95, 95, 8, 1, true),
};

const lootRingMats = {
  weapon: new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
  medkit: new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }),
  gear: new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }),
  ammo: new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide }),
  crate: new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide }),
  airdrop: new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
};
const lootRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
const airdropBeaconMat = new THREE.MeshBasicMaterial({
  color: 0xfef08a,
  transparent: true,
  opacity: 0.22,
  side: THREE.DoubleSide,
  depthWrite: false,
});

export function createLootMesh(category: LootCategory, weaponId?: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const rMat =
    category === 'weapon'
      ? lootRingMats.weapon
      : category === 'medkit'
      ? lootRingMats.medkit
      : category === 'armor' || category === 'helmet'
      ? lootRingMats.gear
      : category === 'crate'
      ? lootRingMats.crate
      : category === 'airdrop'
      ? lootRingMats.airdrop
      : lootRingMats.ammo;

  const ring = new THREE.Mesh(lootGeos.ring, rMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.14;
  if (category === 'airdrop') ring.scale.setScalar(2.1);
  g.add(ring);

  const item = new THREE.Group();
  item.position.y = category === 'airdrop' ? 1.7 : category === 'crate' ? 0.85 : 1.25;
  g.add(item);

  if (category === 'weapon' && weaponId) {
    const spec = WEAPONS[weaponId];
    const body = new THREE.Mesh(lootGeos.wBody, getToonMat(spec.color));
    const accent = new THREE.Mesh(lootGeos.wAccent, getToonMat(0xfacc15));
    accent.position.set(0, 0.35, 0);
    item.add(body, accent);
  } else if (category === 'medkit') {
    const box = new THREE.Mesh(lootGeos.medBox, getToonMat(0xf8fafc));
    const cross1 = new THREE.Mesh(lootGeos.medCross1, lootRedMat);
    cross1.position.y = 0.5;
    const cross2 = new THREE.Mesh(lootGeos.medCross2, lootRedMat);
    cross2.position.y = 0.5;
    item.add(box, cross1, cross2);
  } else if (category === 'armor') {
    item.add(new THREE.Mesh(lootGeos.armor, getToonMat(0x0284c7)));
  } else if (category === 'helmet') {
    item.add(new THREE.Mesh(lootGeos.helmet, getToonMat(0x334155)));
  } else if (category === 'crate') {
    const box = new THREE.Mesh(lootGeos.crateBox, getToonMat(0xb45309));
    const band = new THREE.Mesh(lootGeos.crateBand, getToonMat(0xfacc15));
    band.position.y = 0.25;
    item.add(box, band);
  } else if (category === 'airdrop') {
    const box = new THREE.Mesh(lootGeos.dropCrate, getToonMat(0xdc2626));
    const lid = new THREE.Mesh(lootGeos.dropLid, getToonMat(0x2563eb));
    lid.position.y = 1.65;
    const beacon = new THREE.Mesh(lootGeos.dropBeacon, airdropBeaconMat);
    beacon.position.y = 48;
    item.add(box, lid, beacon);
  } else {
    item.add(new THREE.Mesh(lootGeos.ammo, getToonMat(0xf59e0b)));
  }

  return g;
}
