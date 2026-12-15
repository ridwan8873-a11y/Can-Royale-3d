/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type GamePhase =
  | 'lobby'
  | 'warmup'
  | 'plane'
  | 'parachute'
  | 'playing'
  | 'spectating'
  | 'victory'
  | 'gameover';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type GraphicsQuality = 'auto' | 'low' | 'high';

export type CharacterId =
  | 'soda_boy'
  | 'energy_can'
  | 'graffiti_can'
  | 'smoke_can'
  | 'fire_fighter'
  | 'pineapple_soldier';

export interface CharacterSpec {
  id: CharacterId;
  name: string;
  title: string;
  tagline: string;
  primaryColor: number;
  accentColor: number;
  badgeHex: string;
  accentHex: string;
  deathLabel: string;
}

export const CHARACTER_SPECS: Record<CharacterId, CharacterSpec> = {
  soda_boy: {
    id: 'soda_boy',
    name: 'Soda Boy',
    title: 'Kaleng Soda Segar',
    tagline: 'Lincah & bersemangat! Tutup meletup & soda menyembur saat tereliminasi.',
    primaryColor: 0xef4444,
    accentColor: 0xf8fafc,
    badgeHex: '#ef4444',
    accentHex: '#f8fafc',
    deathLabel: 'Fizz Spray & Pop Lid',
  },
  energy_can: {
    id: 'energy_can',
    name: 'Energy Can',
    title: 'Kaleng Energi Turbo',
    tagline: 'Penuh voltase tinggi dengan percikan listrik neon saat eliminasi.',
    primaryColor: 0x18181b,
    accentColor: 0x84cc16,
    badgeHex: '#84cc16',
    accentHex: '#22d3ee',
    deathLabel: 'Electric Volt Burst',
  },
  graffiti_can: {
    id: 'graffiti_can',
    name: 'Graffiti Can',
    title: 'Kaleng Cat Semprot',
    tagline: 'Seniman jalanan warna-warni dengan ledakan cat pelangi.',
    primaryColor: 0xec4899,
    accentColor: 0x06b6d4,
    badgeHex: '#ec4899',
    accentHex: '#facc15',
    deathLabel: 'Rainbow Paint Splat',
  },
  smoke_can: {
    id: 'smoke_can',
    name: 'Smoke Can',
    title: 'Tabung Asap Taktis',
    tagline: 'Ahli kamuflase dengan kepulan asap kartun yang ikonik.',
    primaryColor: 0x475569,
    accentColor: 0x2dd4bf,
    badgeHex: '#475569',
    accentHex: '#2dd4bf',
    deathLabel: 'Cartoon Smoke Cloud',
  },
  fire_fighter: {
    id: 'fire_fighter',
    name: 'Fire Fighter',
    title: 'Tabung Pemadam Api',
    tagline: 'Pahlawan pemberani lengkap dengan selang & semburan busa.',
    primaryColor: 0xdc2626,
    accentColor: 0xfacc15,
    badgeHex: '#dc2626',
    accentHex: '#facc15',
    deathLabel: 'Foam Extinguisher Blast',
  },
  pineapple_soldier: {
    id: 'pineapple_soldier',
    name: 'Pineapple Soldier',
    title: 'Granat Nanas Kartun',
    tagline: 'Komandan tangguh berbentuk granat nanas dengan ledakan komik.',
    primaryColor: 0x4d7c0f,
    accentColor: 0xf59e0b,
    badgeHex: '#65a30d',
    accentHex: '#f59e0b',
    deathLabel: 'Comic Blast Puff',
  },
};

export const ALL_CHARACTERS: CharacterId[] = [
  'soda_boy',
  'energy_can',
  'graffiti_can',
  'smoke_can',
  'fire_fighter',
  'pineapple_soldier',
];

export type WeaponId = 'm416' | 'akm' | 'ump45' | 'awm' | 's1897';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  category: string;
  damage: number;
  fireRateMs: number;
  recoil: number;
  magSize: number;
  reloadMs: number;
  range: number;
  spread: number;
  adsSpread: number;
  pellets: number;
  ammoType: string;
  color: number;
  accentHex: string;
  hasScope?: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  m416: {
    id: 'm416',
    name: 'M416 Tactical',
    shortName: 'M416',
    category: 'Assault Rifle',
    damage: 24,
    fireRateMs: 110,
    recoil: 0.008,
    magSize: 30,
    reloadMs: 1600,
    range: 440,
    spread: 0.024,
    adsSpread: 0.007,
    pellets: 1,
    ammoType: '5.56mm',
    color: 0x334155,
    accentHex: '#38bdf8',
  },
  akm: {
    id: 'akm',
    name: 'AKM Assault',
    shortName: 'AKM',
    category: 'Heavy Rifle',
    damage: 32,
    fireRateMs: 135,
    recoil: 0.014,
    magSize: 30,
    reloadMs: 1850,
    range: 400,
    spread: 0.032,
    adsSpread: 0.011,
    pellets: 1,
    ammoType: '7.62mm',
    color: 0xb45309,
    accentHex: '#f59e0b',
  },
  ump45: {
    id: 'ump45',
    name: 'UMP45 SMG',
    shortName: 'UMP45',
    category: 'Submachine',
    damage: 19,
    fireRateMs: 88,
    recoil: 0.006,
    magSize: 35,
    reloadMs: 1350,
    range: 270,
    spread: 0.026,
    adsSpread: 0.01,
    pellets: 1,
    ammoType: '.45 ACP',
    color: 0x1e293b,
    accentHex: '#22d3ee',
  },
  awm: {
    id: 'awm',
    name: 'AWM Sniper',
    shortName: 'AWM',
    category: 'Bolt Sniper',
    damage: 98,
    fireRateMs: 1080,
    recoil: 0.028,
    magSize: 5,
    reloadMs: 2400,
    range: 840,
    spread: 0.016,
    adsSpread: 0.001,
    pellets: 1,
    ammoType: '.300 Mag',
    color: 0x16a34a,
    accentHex: '#4ade80',
    hasScope: true,
  },
  s1897: {
    id: 's1897',
    name: 'S1897 Shotgun',
    shortName: 'S1897',
    category: 'Pump Shotgun',
    damage: 18,
    fireRateMs: 640,
    recoil: 0.022,
    magSize: 6,
    reloadMs: 1900,
    range: 115,
    spread: 0.075,
    adsSpread: 0.045,
    pellets: 6,
    ammoType: '12 Gauge',
    color: 0x78350f,
    accentHex: '#fb923c',
  },
};

export type VehicleType = 'sedan' | 'jeep' | 'pickup' | 'moto' | 'buggy';

export interface VehicleSpec {
  type: VehicleType;
  name: string;
  maxSpeed: number;
  accel: number;
  turnSpeed: number;
  maxHealth: number;
  color: number;
  accentColor: number;
  radius: number;
}

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  sedan: {
    type: 'sedan',
    name: 'Dacia Sedan',
    maxSpeed: 98,
    accel: 50,
    turnSpeed: 2.15,
    maxHealth: 1000,
    color: 0xfacc15,
    accentColor: 0x1e293b,
    radius: 7.5,
  },
  jeep: {
    type: 'jeep',
    name: 'UAZ Off-Road',
    maxSpeed: 86,
    accel: 46,
    turnSpeed: 1.95,
    maxHealth: 1400,
    color: 0x22c55e,
    accentColor: 0x14532d,
    radius: 8.2,
  },
  pickup: {
    type: 'pickup',
    name: 'Pickup Truck',
    maxSpeed: 90,
    accel: 44,
    turnSpeed: 1.85,
    maxHealth: 1300,
    color: 0x3b82f6,
    accentColor: 0x1e3a8a,
    radius: 8.4,
  },
  moto: {
    type: 'moto',
    name: 'Motor Trail',
    maxSpeed: 118,
    accel: 68,
    turnSpeed: 2.85,
    maxHealth: 550,
    color: 0xef4444,
    accentColor: 0xf8fafc,
    radius: 4.5,
  },
  buggy: {
    type: 'buggy',
    name: 'Desert Buggy',
    maxSpeed: 104,
    accel: 58,
    turnSpeed: 2.5,
    maxHealth: 780,
    color: 0xf97316,
    accentColor: 0x0f172a,
    radius: 6.5,
  },
};

export interface InventorySlot {
  weaponId: WeaponId;
  magAmmo: number;
  reserveAmmo: number;
}

export interface NearbyPrompt {
  type: 'loot' | 'vehicle';
  id: string;
  label: string;
  sublabel?: string;
}

export interface KillNotification {
  id: number;
  victimName: string;
  weaponName: string;
  totalKills: number;
}

export interface SquadHudMember {
  id: string;
  name: string;
  characterId: CharacterId;
  health: number;
  armor: number;
  alive: boolean;
  distance: number;
  kills: number;
  slotNumber: number;
  speaking: boolean;
  micOn: boolean;
}

export interface PlayerScreenMarker {
  id: string;
  name: string;
  characterId: CharacterId;
  isTeammate: boolean;
  slotNumber: number;
  xPct: number;
  yPct: number;
  onScreen: boolean;
  offscreenAngle: number;
  distance: number;
  health: number;
  alive: boolean;
  speaking: boolean;
  micOn: boolean;
}

export interface PoiScreenMarker {
  name: string;
  xPct: number;
  yPct: number;
  distance: number;
  major?: boolean;
}

export interface RoomRosterPlayer {
  id: string;
  name: string;
  characterId: CharacterId;
  isTeammate: boolean;
  alive: boolean;
  kills: number;
  distance: number;
  micOn: boolean;
  speaking: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  characterId: CharacterId;
  aliveCount: number;
  killCount: number;
  damageDealt: number;
  health: number;
  armor: number;
  helmet: number;
  medkits: number;
  activeSlot: 0 | 1;
  slots: [InventorySlot | null, InventorySlot | null];
  isReloading: boolean;
  isADS: boolean;
  isCrouch: boolean;
  isSprint: boolean;
  inVehicle: boolean;
  vehicleName: string;
  vehicleHealth: number;
  vehicleMaxHealth: number;
  vehicleSpeedKmh: number;
  sectorLabel: string;
  altitude: number;
  fallSpeedKmh: number;
  parachuteOpen: boolean;
  planeCanJump: boolean;
  planeCountdown: number;
  warmupCountdown: number;
  totalPlayers: number;
  canVaultWindow: boolean;
  zonePhase: number;
  zoneStateText: string;
  zoneCountdown: number;
  outsideZone: boolean;
  dangerZoneActive: boolean;
  inDangerZone: boolean;
  dangerZoneState: 'none' | 'warning' | 'active';
  dangerZoneCountdown: number;
  dangerZoneSector: string;
  airDropActive: boolean;
  airDropState: 'none' | 'falling' | 'landed';
  airDropSector: string;
  waypointSector: string;
  spectatingName: string;
  spectatingCharId: CharacterId;
  spectatingKills: number;
  matchTimeSec: number;
  placement: number;
  nearbyLoot: NearbyPrompt | null;
  nearbyVehicle: NearbyPrompt | null;
  hitMarker: 'none' | 'body' | 'kill';
  damageFlash: boolean;
  isMultiplayerMatch: boolean;
  roomId: string | null;
  humanCount: number;
  squadMembers: SquadHudMember[];
  playerMarkers: PlayerScreenMarker[];
  poiMarkers: PoiScreenMarker[];
  roomRoster: RoomRosterPlayer[];
}

export interface DamagePopup {
  id: number;
  xPct: number;
  yPct: number;
  damage: number;
  isKill: boolean;
}

export interface CareerStats {
  matches: number;
  wins: number;
  totalKills: number;
  bestDamage: number;
  bestPlacement: number;
  history: {
    id: number;
    date: string;
    characterId: CharacterId;
    placement: number;
    kills: number;
    damage: number;
  }[];
}
