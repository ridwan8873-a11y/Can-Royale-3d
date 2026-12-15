/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { SoundEngine } from './audio';
import {
  buildOriginalBattleRoyaleMap,
  BuiltMapResult,
  getExactTerrainSurfaceY,
  getIsland,
  getRoadSurfaceY,
  getSpatialCell,
  getTerrainY,
  getWalkableFloorHeight,
  HALF_MAP,
  ISLAND_RADIUS,
  isReservedSpot,
  isWaterPoint,
  MAP_SIZE,
  POIS,
  sampleRoad,
  SPAWN_ISLAND,
  WindowOpening,
} from './mapData';
import {
  animateCharacterRig,
  CharacterAnimState,
  CharacterRig,
  createCharacterRig,
  createLootMesh,
  createTransportPlane,
  createVehicleModel,
  getToonMat,
  LootCategory,
  setRigWeaponSpec,
  VehicleModel,
} from './models';
import {
  ALL_CHARACTERS,
  CharacterId,
  CHARACTER_SPECS,
  DamagePopup,
  Difficulty,
  GamePhase,
  GraphicsQuality,
  HudSnapshot,
  InventorySlot,
  KillNotification,
  PlayerScreenMarker,
  PoiScreenMarker,
  RoomRosterPlayer,
  SquadHudMember,
  VEHICLE_SPECS,
  VehicleType,
  WEAPONS,
  WeaponId,
} from './types';
import type {
  MatchJoinedEvent,
  RemoteShootEvent,
  RoomDamagedEvent,
  RoomEliminatedEvent,
  RoomPlayerSnapshot,
  RoomSnapshotEvent,
} from '../net/MultiplayerClient';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface LobbySquadActor {
  id: string;
  name: string;
  characterId: CharacterId;
  isLeader: boolean;
  speaking: boolean;
  slotIdx: number;
  rig: CharacterRig;
  nameplate: THREE.Sprite;
}

interface RemotePlayerActor {
  id: string;
  name: string;
  characterId: CharacterId;
  partyId: string | null;
  slotNumber: number;
  rig: CharacterRig;
  nameplate: THREE.Sprite;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  yaw: number;
  targetYaw: number;
  anim: CharacterAnimState;
  weaponId: WeaponId;
  phase: string;
  alive: boolean;
  health: number;
  armor: number;
  kills: number;
  inVehicle: boolean;
  parachuteOpen: boolean;
  micOn: boolean;
  speaking: boolean;
  hitTimer: number;
  muzzleTimer: number;
}

interface BotActor {
  id: number;
  name: string;
  characterId: CharacterId;
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: number;
  armor: number;
  alive: boolean;
  kills: number;
  hasWeapon: boolean;
  weaponId: WeaponId;
  state: 'in_plane' | 'freefall' | 'parachute' | 'looting' | 'combat' | 'roam';
  jumpDelay: number;
  targetX: number;
  targetZ: number;
  targetLootId: string | null;
  lootSearchTimer: number;
  shootCooldown: number;
  strafeDir: number;
  hitTimer: number;
  deathAnimTimer: number;
  crateDropped: boolean;
}

interface VehicleActor {
  id: string;
  type: VehicleType;
  model: VehicleModel;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  health: number;
  maxHealth: number;
  occupiedByPlayer: boolean;
}

interface LootActor {
  id: string;
  category: LootCategory;
  weaponId?: WeaponId;
  amount: number;
  x: number;
  y: number;
  z: number;
  mesh: THREE.Group;
  collected: boolean;
  falling?: boolean;
  targetY?: number;
}

interface TracerFX {
  line: THREE.Line;
  posAttr: THREE.BufferAttribute;
  active: boolean;
  life: number;
}

interface ExplosionFX {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

interface PooledParticle {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
}

interface ZonePhaseConfig {
  waitSec: number;
  shrinkSec: number;
  radius: number;
  dps: number;
}

const ZONE_PHASES: ZonePhaseConfig[] = [
  { waitSec: 110, shrinkSec: 90, radius: 3550, dps: 1.0 },
  { waitSec: 85, shrinkSec: 75, radius: 2250, dps: 2.0 },
  { waitSec: 75, shrinkSec: 65, radius: 1300, dps: 4.0 },
  { waitSec: 65, shrinkSec: 55, radius: 660, dps: 6.5 },
  { waitSec: 55, shrinkSec: 45, radius: 270, dps: 10.0 },
  { waitSec: 45, shrinkSec: 40, radius: 60, dps: 15.0 },
];

const TOTAL_BOTS = 120;
const TOTAL_PLAYERS = TOTAL_BOTS + 1;
const WARMUP_DURATION_SEC = 30;
const ALL_WEAPONS: WeaponId[] = ['m416', 'akm', 'ump45', 'awm', 's1897'];
const GRID_COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

// Pre-allocated math helpers (Zero GC in render loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vMuzzle = new THREE.Vector3();
const _v2 = new THREE.Vector2();
const _rayDir = new THREE.Vector3();
const _perp = new THREE.Vector3();

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onKillFeed: (msg: string) => void;
  onDamagePopup?: (popup: DamagePopup) => void;
  onKillNotification?: (notif: KillNotification) => void;
  onMatchEnd?: (result: {
    placement: number;
    kills: number;
    damage: number;
    survivedSeconds: number;
    characterId: CharacterId;
  }) => void;
  onNetworkState?: (state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    anim: string;
    weaponId: string;
    phase: string;
    health: number;
    inVehicle: boolean;
    parachuteOpen: boolean;
  }) => void;
  onNetworkShoot?: (shoot: {
    originX: number;
    originY: number;
    originZ: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    weaponId: string;
  }) => void;
  onNetworkHit?: (hit: { targetId: string; damage: number; weaponId: string }) => void;
}

export class BattleRoyaleEngine {
  private container: HTMLElement;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private fullMapCanvas: HTMLCanvasElement | null = null;
  private callbacks: EngineCallbacks;
  public sound = new SoundEngine();

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private mapData: BuiltMapResult;

  private rafId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private elapsedTime = 0;
  private hudSyncTimer = 0;
  private frameCount = 0;
  private damagePopupSeq = 0;
  private killNotifSeq = 0;

  // Dynamic FPS Governor & Culling Budgets
  private autoPerfTier: 0 | 1 | 2 = 0;
  private fpsWindowElapsed = 0;
  private fpsWindowFrames = 0;
  private lastPerfEvalMs = 0;
  private botVisDist = 360;
  private lootVisDist = 115;
  private vehVisDist = 340;
  private activeBotCount = TOTAL_BOTS;

  // Game & Match State
  private phase: GamePhase = 'lobby';
  private difficulty: Difficulty = 'normal';
  private graphicsQuality: GraphicsQuality = 'auto';
  private sensitivity = 1.0;
  private aimSensitivity = 0.85;
  private matchTimeSec = 0;
  private warmupTimer = WARMUP_DURATION_SEC;
  private damageDealt = 0;
  private killCount = 0;
  private placement = TOTAL_PLAYERS;
  private sunLight: THREE.DirectionalLight;
  private lastShadowX = 99999;
  private lastShadowZ = 99999;

  // Player & Character State
  private selectedCharacterId: CharacterId = 'soda_boy';
  private activeSkin: string = 'default';
  private playerRig: CharacterRig;
  private playerX = 0;
  private playerY = 12.6;
  private playerZ = 40;
  private playerVelY = 0;
  private playerYaw = 0;
  private isGrounded = true;
  private wasGrounded = true;
  private landingTimer = 0;
  private switchTimer = 0;
  private isVaulting = false;
  private vaultProgress = 0;
  private readonly vaultDuration = 0.46;
  private vaultStart = new THREE.Vector3();
  private vaultEnd = new THREE.Vector3();
  private vaultPeakY = 0;
  private health = 100;
  private armor = 0;
  private helmet = 0;
  private medkits = 2;
  private activeSlot: 0 | 1 = 0;
  private slots: [InventorySlot | null, InventorySlot | null] = [
    { weaponId: 'm416', magAmmo: 30, reserveAmmo: 90 },
    null,
  ];
  private starterWeapon: WeaponId = 'm416';
  private isADS = false;
  private isCrouch = false;
  private isSprint = false;
  private isFiring = false;
  private isReloading = false;
  private reloadTimer = 0;
  private lastShotMs = 0;
  private recoilAmount = 0;
  private muzzleTimer = 0;
  private hitMarker: 'none' | 'body' | 'kill' = 'none';
  private hitMarkerTimer = 0;
  private damageFlashTimer = 0;
  private currentAnimState: CharacterAnimState = 'idle';

  // Multiplayer Room & Lobby Squad Sync State
  private isMultiplayerMatch = false;
  private localPlayerId: string | null = null;
  private localPartyId: string | null = null;
  private currentRoomId: string | null = null;
  private matchRng: () => number = Math.random;
  private networkSyncTimer = 0;
  private remotePlayers = new Map<string, RemotePlayerActor>();
  private partyMemberIds = new Set<string>();
  private lobbySquadActors = new Map<string, LobbySquadActor>();
  private voicePeerStates = new Map<string, { micOn: boolean; speaking: boolean }>();

  // Spectating state
  private spectateBotIdx = 0;

  // Camera State
  private camYaw = 0;
  private camPitch = -0.22;
  private currentCamDist = 11.5;

  // Input State
  public joyX = 0;
  public joyY = 0;
  private keys: Record<string, boolean> = {};
  private gasInput = false;
  private brakeInput = false;
  private steerInput = 0;

  // Plane & Parachute
  private planeGroup: THREE.Group;
  private planePropellers: THREE.Group[];
  private planeStart = new THREE.Vector3(-4200, 760, -1800);
  private planeEnd = new THREE.Vector3(4200, 760, 1800);
  private planeProgress = 0;
  private planeDuration = 46;
  private flightActive = false;
  private lastPlaneAngle = -999;
  private parachuteOpen = false;
  private fallSpeed = 0;

  // Map Waypoint Pin
  private waypointActive = false;
  private waypointX = 0;
  private waypointZ = 0;

  // Actors, Air Drop & Pooled FX
  private bots: BotActor[] = [];
  private vehicles: VehicleActor[] = [];
  private currentVehicle: VehicleActor | null = null;
  private loots: LootActor[] = [];
  private lootGrid: LootActor[][] = Array.from({ length: 64 * 64 }, () => []);
  private activeAirDrop: LootActor | null = null;
  private airDropSpawnTimer = 24;
  private tracerPool: TracerFX[] = [];
  private tracerCursor = 0;
  private explosions: ExplosionFX[] = [];
  private sharedExplosionGeo = new THREE.SphereGeometry(1, 10, 8);
  private particlePool: PooledParticle[] = [];

  // Safe Zone & Danger Zone
  private zonePhaseIdx = 0;
  private zoneWaitTimer = ZONE_PHASES[0].waitSec;
  private zoneShrinking = false;
  private zoneShrinkProgress = 0;
  private curZoneX = 0;
  private curZoneZ = 600;
  private curZoneR = 5380;
  private startZoneX = 0;
  private startZoneZ = 600;
  private startZoneR = 5380;
  private targetZoneX = 0;
  private targetZoneZ = 0;
  private targetZoneR = ZONE_PHASES[0].radius;
  private finalZoneX = 0;
  private finalZoneZ = 0;
  private lastFinalZoneX = 99999;
  private lastFinalZoneZ = 99999;
  private zoneWallMesh: THREE.Mesh;
  private zoneWallMat: THREE.ShaderMaterial;
  private zoneDamageTick = 0;

  private dangerZoneActive = false;
  private dangerZoneWarning = false;
  private dangerZoneTimer = 25;
  private dangerX = 0;
  private dangerZ = 0;
  private dangerR = 190;
  private dangerShellTimer = 0;
  private dangerZoneWallMesh: THREE.Mesh;
  private dangerZoneRingMesh: THREE.Mesh;

  private supplyFlybyTimer = 0;
  private supplyFlybyDuration = 8.5;
  private supplyFlybyStart = new THREE.Vector3();
  private supplyFlybyEnd = new THREE.Vector3();

  // Lobby Pedestal & Free Fire Holographic Stage Lighting
  private lobbyPedestal: THREE.Group;
  private lobbyRingInner!: THREE.Mesh;
  private lobbyRingOuter!: THREE.Mesh;
  private lobbyEmbers!: THREE.Points;
  private lobbySpotlight!: THREE.SpotLight;
  private lobbyRimLight!: THREE.PointLight;

  // Raycasters, Spatial Occluder & Frustum Culling Cache
  private camRaycaster = new THREE.Raycaster();
  private shootRaycaster = new THREE.Raycaster();
  private nearbyCamOccluders: THREE.Object3D[] = [];
  private nearbyShootOccluders: THREE.Object3D[] = [];
  private lastOccluderCacheX = 99999;
  private lastOccluderCacheZ = 99999;
  private cullFrustum = new THREE.Frustum();
  private cullProjMatrix = new THREE.Matrix4();
  private cullSphere = new THREE.Sphere(new THREE.Vector3(), 880);

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.isMobileDevice = (() => {
      try {
        return (
          /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
          Boolean(window.matchMedia?.('(pointer: coarse)').matches)
        );
      } catch {
        return false;
      }
    })();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x67e8f9);
    this.scene.fog = new THREE.Fog(0x7dd3fc, 3000, 9000);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.5, 9800);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobileDevice,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Bright Cartoon Daylight Rig
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x166534, 0.92);
    this.scene.add(hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.2);
    this.sunLight.position.set(160, 220, 110);
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.bias = -0.0005;
    const d = 160;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.far = 950;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.applyRenderProfile();

    // Build 12000x12000 island upgraded with Cartoon HD lighting, 40 POIs, and 13 landmarks
    this.mapData = buildOriginalBattleRoyaleMap(this.scene, this.isSoftwareGl);

    // Free Fire High-Tech Battle Arena Holographic Podium
    this.lobbyPedestal = new THREE.Group();
    const basePodium = new THREE.Mesh(
      new THREE.CylinderGeometry(5.4, 6.2, 0.9, 32),
      getToonMat(0x0f172a)
    );
    const goldRim = new THREE.Mesh(
      new THREE.CylinderGeometry(5.5, 5.5, 0.22, 32),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.8 })
    );
    goldRim.position.y = 0.45;

    const topDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(5.2, 5.2, 0.08, 32),
      getToonMat(0x020617)
    );
    topDeck.position.y = 0.52;

    // Inner rotating glowing cyan energy ring
    this.lobbyRingInner = new THREE.Mesh(
      new THREE.RingGeometry(2.8, 3.25, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.lobbyRingInner.rotation.x = -Math.PI / 2;
    this.lobbyRingInner.position.y = 0.57;

    // Outer rotating glowing amber energy ring
    this.lobbyRingOuter = new THREE.Mesh(
      new THREE.RingGeometry(4.3, 4.65, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
      })
    );
    this.lobbyRingOuter.rotation.x = -Math.PI / 2;
    this.lobbyRingOuter.position.y = 0.57;

    // Center holographic battle emblem ring
    const centerEmblem = new THREE.Mesh(
      new THREE.RingGeometry(1.0, 1.35, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    centerEmblem.rotation.x = -Math.PI / 2;
    centerEmblem.position.y = 0.58;

    this.lobbyPedestal.add(basePodium, goldRim, topDeck, this.lobbyRingInner, this.lobbyRingOuter, centerEmblem);

    // 4 Corner Holographic Projector Beacons with vertical upward translucent light beams
    const pylonGeom = new THREE.CylinderGeometry(0.18, 0.25, 0.7, 8);
    const pylonMat = getToonMat(0x334155);
    const beamGeom = new THREE.CylinderGeometry(0.14, 0.45, 5.0, 12, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const beaconAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    beaconAngles.forEach((angle) => {
      const px = Math.cos(angle) * 4.9;
      const pz = Math.sin(angle) * 4.9;
      const pylon = new THREE.Mesh(pylonGeom, pylonMat);
      pylon.position.set(px, 0.7, pz);

      const beaconLight = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      beaconLight.position.set(px, 1.05, pz);

      const beam = new THREE.Mesh(beamGeom, beamMat);
      beam.position.set(px, 3.5, pz);

      this.lobbyPedestal.add(pylon, beaconLight, beam);
    });

    // Floating Ember Spark Particles around Hero Character
    const emberCount = 36;
    const emberPositions = new Float32Array(emberCount * 3);
    for (let i = 0; i < emberCount; i++) {
      const rad = 0.6 + Math.random() * 3.6;
      const ang = Math.random() * Math.PI * 2;
      emberPositions[i * 3 + 0] = Math.cos(ang) * rad;
      emberPositions[i * 3 + 1] = 0.6 + Math.random() * 3.2;
      emberPositions[i * 3 + 2] = Math.sin(ang) * rad;
    }
    const emberGeom = new THREE.BufferGeometry();
    emberGeom.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0xfbbf24,
      size: 0.16,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.lobbyEmbers = new THREE.Points(emberGeom, emberMat);
    this.lobbyPedestal.add(this.lobbyEmbers);

    const lobbyRoadY = getRoadSurfaceY(0, 40);
    this.lobbyPedestal.position.set(0, lobbyRoadY + 0.1, 40);
    this.scene.add(this.lobbyPedestal);

    // Hero Character Studio Lighting (Spotlight + Cyan Rim Backlight)
    this.lobbySpotlight = new THREE.SpotLight(0xffedd5, 2.8, 30, Math.PI / 4.2, 0.4, 1.2);
    this.lobbySpotlight.position.set(0, lobbyRoadY + 7.5, 46.5);
    this.lobbySpotlight.target.position.set(0, lobbyRoadY + 1.2, 40);
    this.scene.add(this.lobbySpotlight);
    this.scene.add(this.lobbySpotlight.target);

    this.lobbyRimLight = new THREE.PointLight(0x38bdf8, 2.2, 14);
    this.lobbyRimLight.position.set(0, lobbyRoadY + 2.5, 36.0);
    this.scene.add(this.lobbyRimLight);

    // Player Character Rig
    this.playerRig = createCharacterRig({
      characterId: this.selectedCharacterId,
      isPlayer: true,
      chuteColor: 0xfacc15,
      skinId: this.activeSkin === 'default' ? undefined : this.activeSkin,
    });
    setRigWeaponSpec(this.playerRig, this.starterWeapon);
    this.scene.add(this.playerRig.root);
    this.setupLobbyPosition();

    // Transport Plane
    const planeRes = createTransportPlane();
    this.planeGroup = planeRes.group;
    this.planePropellers = planeRes.propellers;
    this.planeGroup.visible = false;
    this.scene.add(this.planeGroup);

    // 3D Safe Zone Wall Cylinder: Vivid electric blue ("biru jreng") + animated vertical lightning shader
    this.zoneWallMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.92 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uOpacity;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
            mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          float angle = vUv.x * 6.2831853;
          vec2 pCoord = vec2(cos(angle), sin(angle));

          float waveA = noise(pCoord * 6.5 + vec2(0.0, vUv.y * 9.0 - uTime * 2.1));
          float waveB = noise(pCoord * 15.0 + vec2(uTime * 0.85, vUv.y * 16.0 + uTime * 2.7));
          float plasma = 0.55 * waveA + 0.45 * waveB;

          float boltSum = 0.0;
          for (int i = 0; i < 4; i++) {
            float fi = float(i);
            float phaseT = uTime * (2.5 + fi * 0.65) + fi * 11.3;
            float timeBucket = floor(phaseT);
            float fracT = fract(phaseT);
            float centerAng = fract(sin(timeBucket * 91.7 + fi * 31.3) * 43758.5453) * 6.2831853;
            float dAng = atan(sin(angle - centerAng), cos(angle - centerAng));
            float jag = (noise(vec2(vUv.y * 20.0, timeBucket + fi * 7.1)) - 0.5) * 0.09
                      + (noise(vec2(vUv.y * 44.0, timeBucket * 1.9)) - 0.5) * 0.038;
            float dist = abs(dAng - jag);
            float flash = smoothstep(0.0, 0.18, fracT) * (1.0 - smoothstep(0.32, 0.92, fracT));
            float bolt = exp(-dist * 120.0) * (0.4 + 0.95 * flash);
            float halo = exp(-dist * 24.0) * 0.42 * (0.35 + 0.65 * flash);
            boltSum += bolt + halo;
          }

          float arcY = fract(vUv.y * 5.0 - uTime * 0.9);
          float arcLine = exp(-abs(arcY - 0.5 + (waveB - 0.5) * 0.24) * 26.0) * 0.48;

          vec3 electricBlue = vec3(0.0, 0.38, 1.0);
          vec3 vividCyanBlue = vec3(0.04, 0.78, 1.0);
          vec3 lightningWhite = vec3(0.86, 0.98, 1.0);

          vec3 col = mix(electricBlue, vividCyanBlue, plasma);
          col = mix(col, lightningWhite, clamp(boltSum * 0.92 + arcLine * 0.5, 0.0, 1.0));

          float edgeFade = smoothstep(0.0, 0.05, vUv.y) * (1.0 - smoothstep(0.85, 1.0, vUv.y));
          float alpha = clamp((0.42 + plasma * 0.28 + boltSum * 0.85 + arcLine * 0.35) * uOpacity * edgeFade, 0.0, 0.96);

          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.zoneWallMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1100, 64, 1, true),
      this.zoneWallMat
    );
    this.zoneWallMesh.visible = false;
    this.scene.add(this.zoneWallMesh);

    // 3D Red Danger Zone Wall & Pulsing Ground Perimeter Ring (Vibrant glowing neon red/magenta)
    this.dangerZoneWallMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 350, 36, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff0055,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.dangerZoneWallMesh.visible = false;
    this.scene.add(this.dangerZoneWallMesh);

    this.dangerZoneRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff3366,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.dangerZoneRingMesh.rotation.x = -Math.PI / 2;
    this.dangerZoneRingMesh.visible = false;
    this.scene.add(this.dangerZoneRingMesh);

    this.initParticlePool();
    this.initTracerPool();
    this.spawnVehicles();
    this.spawnWorldLoot();
    this.initBots();
    this.updateWorldCulling(true);
    this.refreshNearbyOccluders(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindKeyboard();
    this.setupLobbyPosition();
    this.startLoop();
  }

  private initTracerPool() {
    for (let i = 0; i < 32; i++) {
      const positions = new Float32Array(6);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      const mat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.scene.add(line);
      this.tracerPool.push({ line, posAttr, active: false, life: 0 });
    }
  }

  private initParticlePool() {
    const pGeo = new THREE.DodecahedronGeometry(0.45, 0);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const mesh = new THREE.Mesh(pGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particlePool.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 16,
        age: 0,
        maxAge: 0.7,
        startScale: 1,
        endScale: 0.1,
      });
    }
  }

  private emitPooledParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: number,
    startScale: number,
    endScale: number,
    maxAge: number,
    gravity = 18
  ) {
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p.active) {
        p.active = true;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.gravity = gravity;
        p.age = 0;
        p.maxAge = maxAge;
        p.startScale = startScale;
        p.endScale = endScale;
        (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
        p.mesh.position.set(x, y, z);
        p.mesh.scale.setScalar(startScale);
        p.mesh.visible = true;
        return;
      }
    }
  }

  private spawnUniqueDeathFX(charId: CharacterId, x: number, y: number, z: number) {
    if (charId === 'soda_boy') {
      // Fizzy white & red soda fountain spray
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        this.emitPooledParticle(
          x,
          y + 2.4,
          z,
          Math.cos(a) * (4 + Math.random() * 4),
          12 + Math.random() * 9,
          Math.sin(a) * (4 + Math.random() * 4),
          i % 2 === 0 ? 0xffffff : 0xef4444,
          0.95,
          0.15,
          0.75,
          24
        );
      }
    } else if (charId === 'energy_can') {
      // Electric cyan & neon lime volt sparks
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        this.emitPooledParticle(
          x,
          y + 2.0,
          z,
          Math.cos(a) * 14,
          4 + Math.random() * 7,
          Math.sin(a) * 14,
          i % 2 === 0 ? 0x22d3ee : 0x84cc16,
          1.1,
          0.05,
          0.5,
          6
        );
      }
    } else if (charId === 'graffiti_can') {
      // Rainbow paint burst
      const paintColors = [0xec4899, 0x06b6d4, 0xfacc15, 0x84cc16, 0x8b5cf6];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        this.emitPooledParticle(
          x,
          y + 2.1,
          z,
          Math.cos(a) * (7 + Math.random() * 5),
          8 + Math.random() * 6,
          Math.sin(a) * (7 + Math.random() * 5),
          paintColors[i % paintColors.length],
          1.25,
          0.25,
          0.7,
          20
        );
      }
    } else if (charId === 'smoke_can') {
      // Expanding cartoon smoke clouds
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        this.emitPooledParticle(
          x + Math.cos(a) * 0.8,
          y + 1.8,
          z + Math.sin(a) * 0.8,
          Math.cos(a) * 3.5,
          5 + Math.random() * 4,
          Math.sin(a) * 3.5,
          i % 2 === 0 ? 0xcbd5e1 : 0x5eead4,
          1.2,
          2.6,
          0.95,
          -1.5
        );
      }
    } else if (charId === 'fire_fighter') {
      // Creamy white extinguisher foam blast
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        this.emitPooledParticle(
          x,
          y + 2.2,
          z,
          Math.cos(a) * 9,
          7 + Math.random() * 5,
          Math.sin(a) * 9,
          i % 3 === 0 ? 0xe0f2fe : 0xffffff,
          1.15,
          1.9,
          0.75,
          12
        );
      }
    } else {
      // Pineapple Soldier comic blast puff
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        this.emitPooledParticle(
          x,
          y + 2.0,
          z,
          Math.cos(a) * 11,
          9 + Math.random() * 6,
          Math.sin(a) * 11,
          i % 2 === 0 ? 0xf97316 : 0xfacc15,
          1.35,
          0.3,
          0.68,
          14
        );
      }
    }
  }

  private spawnImpactSparks(x: number, y: number, z: number, isEnemy: boolean) {
    const color = isEnemy ? 0xf87171 : 0xfef08a;
    for (let i = 0; i < 3; i++) {
      this.emitPooledParticle(
        x,
        y,
        z,
        (Math.random() - 0.5) * 9,
        3 + Math.random() * 5,
        (Math.random() - 0.5) * 9,
        color,
        0.55,
        0.05,
        0.25,
        18
      );
    }
  }

  private refreshNearbyOccluders(force = false) {
    const moved = Math.hypot(
      this.playerX - this.lastOccluderCacheX,
      this.playerZ - this.lastOccluderCacheZ
    );
    if (!force && moved < 14) return;
    this.lastOccluderCacheX = this.playerX;
    this.lastOccluderCacheZ = this.playerZ;

    this.nearbyCamOccluders.length = 0;
    this.nearbyShootOccluders.length = 0;
    const bList = this.mapData.buildingOccluders;
    for (let i = 0; i < bList.length; i++) {
      const b = bList[i];
      const d = Math.hypot(b.x - this.playerX, b.z - this.playerZ);
      if (d < 130) {
        this.nearbyCamOccluders.push(b.group);
      }
      if (d < 360) {
        this.nearbyShootOccluders.push(b.group);
      }
    }

    if (
      force ||
      Math.abs(this.playerX - this.lastShadowX) > 16 ||
      Math.abs(this.playerZ - this.lastShadowZ) > 16
    ) {
      const sx = Math.round(this.playerX / 16) * 16;
      const sz = Math.round(this.playerZ / 16) * 16;
      this.lastShadowX = sx;
      this.lastShadowZ = sz;
      this.sunLight.target.position.set(sx, this.playerY, sz);
      this.sunLight.position.set(sx + 160, this.playerY + 220, sz + 110);
      this.sunLight.target.updateMatrixWorld();
    }
  }

  public setMinimapCanvas(canvas: HTMLCanvasElement | null) {
    this.minimapCanvas = canvas;
    if (canvas) this.drawMinimap();
  }

  public setFullMapCanvas(canvas: HTMLCanvasElement | null) {
    this.fullMapCanvas = canvas;
    if (canvas) this.drawMinimap();
  }

  public setMapWaypoint(normX: number, normY: number) {
    const nx = THREE.MathUtils.clamp(normX, 0.02, 0.98);
    const ny = THREE.MathUtils.clamp(normY, 0.02, 0.98);
    this.waypointX = (nx - 0.5) * MAP_SIZE;
    this.waypointZ = (ny - 0.5) * MAP_SIZE;
    this.waypointActive = true;
    this.sound.playPickup();
    this.drawMinimap();
    this.pushHudSnapshot();
  }

  public clearMapWaypoint() {
    this.waypointActive = false;
    this.drawMinimap();
    this.pushHudSnapshot();
  }

  private mabarRelation: 'team' | 'enemy' = 'team';

  public setMabarRelation(relation: 'team' | 'enemy') {
    this.mabarRelation = relation;
    let slotCounter = 2;
    this.remotePlayers.forEach((rp) => {
      if (this.isTeammateActor(rp)) {
        rp.slotNumber = slotCounter++;
      } else {
        rp.slotNumber = 0;
      }
      this.refreshRemoteNameplate(rp);
    });
  }

  private isTeammateActor(rp: RemotePlayerActor): boolean {
    if (this.mabarRelation === 'enemy') return false;
    if (this.partyMemberIds.has(rp.id)) return true;
    if (this.localPartyId && rp.partyId && rp.partyId === this.localPartyId) return true;
    return false;
  }

  public setPartyMemberIds(ids: string[], partyId: string | null = null) {
    this.localPartyId = partyId;
    const nextSet = new Set(ids);
    const changed =
      nextSet.size !== this.partyMemberIds.size || ids.some((id) => !this.partyMemberIds.has(id));
    this.partyMemberIds = nextSet;
    if (changed) {
      let slotCounter = 2;
      this.remotePlayers.forEach((rp) => {
        if (this.isTeammateActor(rp)) {
          rp.slotNumber = slotCounter++;
        } else {
          rp.slotNumber = 0;
        }
        this.refreshRemoteNameplate(rp);
      });
    }
  }

  public setVoicePeerStates(states: Record<string, { micOn: boolean; speaking: boolean }>) {
    this.voicePeerStates.clear();
    Object.entries(states).forEach(([pid, st]) => {
      this.voicePeerStates.set(pid, { micOn: st.micOn, speaking: st.speaking });
    });

    this.lobbySquadActors.forEach((actor) => {
      const st = this.voicePeerStates.get(actor.id);
      const nextSpeaking = Boolean(st?.speaking);
      if (actor.speaking !== nextSpeaking) {
        actor.speaking = nextSpeaking;
        const mat = actor.nameplate.material as THREE.SpriteMaterial;
        if (mat.map) mat.map.dispose();
        mat.map = this.createRemoteNameplateTexture(
          actor.name,
          true,
          actor.speaking,
          actor.slotIdx + 2,
          actor.isLeader
        );
        mat.needsUpdate = true;
      }
    });

    this.remotePlayers.forEach((rp) => {
      const st = this.voicePeerStates.get(rp.id);
      if (st) {
        const changed = rp.speaking !== st.speaking || rp.micOn !== st.micOn;
        rp.micOn = st.micOn;
        rp.speaking = st.speaking;
        if (changed) this.refreshRemoteNameplate(rp);
      }
    });
  }

  public setLobbySquadMembers(
    members: { id: string; name: string; characterId: CharacterId; isLeader: boolean; speaking?: boolean }[],
    selfId: string | null
  ) {
    if (selfId) this.localPlayerId = selfId;
    const teammates = members.filter((m) => m.id !== (selfId || this.localPlayerId)).slice(0, 3);
    const keepIds = new Set(teammates.map((m) => m.id));

    for (const [id, actor] of this.lobbySquadActors.entries()) {
      if (!keepIds.has(id)) {
        this.scene.remove(actor.rig.root);
        const mat = actor.nameplate.material as THREE.SpriteMaterial;
        if (mat.map) mat.map.dispose();
        mat.dispose();
        this.lobbySquadActors.delete(id);
      }
    }

    const offsets = [
      { dx: -3.5, dz: -1.4, yaw: 0.18 },
      { dx: 3.5, dz: -1.4, yaw: -0.18 },
      { dx: -6.4, dz: -3.1, yaw: 0.28 },
    ];
    const roadY = getRoadSurfaceY(0, 40) + 0.55;

    teammates.forEach((m, idx) => {
      const off = offsets[idx] || offsets[0];
      const vState = this.voicePeerStates.get(m.id);
      const speaking = Boolean(m.speaking || vState?.speaking);
      let actor = this.lobbySquadActors.get(m.id);
      if (actor && actor.characterId !== m.characterId) {
        this.scene.remove(actor.rig.root);
        const mat = actor.nameplate.material as THREE.SpriteMaterial;
        if (mat.map) mat.map.dispose();
        mat.dispose();
        this.lobbySquadActors.delete(m.id);
        actor = undefined;
      }

      if (!actor) {
        const rig = createCharacterRig({
          characterId: m.characterId,
          isPlayer: false,
          chuteColor: 0x34d399,
        });
        setRigWeaponSpec(rig, 'm416');
        rig.root.position.set(off.dx, roadY, 40 + off.dz);
        rig.root.rotation.set(0, off.yaw, 0);
        rig.root.visible = this.phase === 'lobby';
        this.scene.add(rig.root);

        const tex = this.createRemoteNameplateTexture(m.name, true, speaking, idx + 2, m.isLeader);
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
        const sprite = new THREE.Sprite(mat);
        sprite.scale.set(4.8, 1.15, 1);
        sprite.position.set(0, 4.7, 0);
        sprite.renderOrder = 999;
        rig.root.add(sprite);

        this.lobbySquadActors.set(m.id, {
          id: m.id,
          name: m.name,
          characterId: m.characterId,
          isLeader: m.isLeader,
          speaking,
          slotIdx: idx,
          rig,
          nameplate: sprite,
        });
      } else {
        const changed =
          actor.name !== m.name ||
          actor.isLeader !== m.isLeader ||
          actor.speaking !== speaking ||
          actor.slotIdx !== idx;
        actor.name = m.name;
        actor.isLeader = m.isLeader;
        actor.speaking = speaking;
        actor.slotIdx = idx;
        actor.rig.root.position.set(off.dx, roadY, 40 + off.dz);
        actor.rig.root.rotation.set(0, off.yaw, 0);
        actor.rig.root.visible = this.phase === 'lobby';
        if (changed) {
          const mat = actor.nameplate.material as THREE.SpriteMaterial;
          if (mat.map) mat.map.dispose();
          mat.map = this.createRemoteNameplateTexture(m.name, true, speaking, idx + 2, m.isLeader);
          mat.needsUpdate = true;
        }
      }
    });
  }

  public startMultiplayerMatch(event: MatchJoinedEvent, selfPlayerId: string) {
    this.isMultiplayerMatch = true;
    this.localPlayerId = selfPlayerId;
    this.currentRoomId = event.roomId;
    this.matchRng = mulberry32(event.seed || 1);
    this.clearRemotePlayers();
    this.startMatchInternal(event.warmupRemainingSec);
    this.syncRemotePlayersFromList(event.players);
    if (event.phase === 'plane') {
      this.launchPlaneAfterWarmup();
      this.planeProgress = Math.max(0, Math.min(0.95, event.planeProgress || 0));
    }
    this.callbacks.onKillFeed(`Room Online ${event.roomId.slice(-6)} · ${event.players.length} Pemain Asli + ${TOTAL_BOTS} Bot!`);
    this.pushHudSnapshot();
  }

  public onServerRoomPhase(phase: 'warmup' | 'plane' | 'playing' | 'ended') {
    if (!this.isMultiplayerMatch) return;
    if (phase === 'plane' && this.phase === 'warmup') {
      this.launchPlaneAfterWarmup();
    }
  }

  public applyMultiplayerSnapshot(snapshot: RoomSnapshotEvent) {
    if (!this.isMultiplayerMatch) return;
    if (this.currentRoomId && snapshot.roomId !== this.currentRoomId) return;
    if (this.phase === 'warmup' && snapshot.phase === 'warmup') {
      this.warmupTimer = Math.max(0, snapshot.warmupRemainingSec);
    }
    if (snapshot.phase === 'plane' && this.phase === 'warmup') {
      this.launchPlaneAfterWarmup();
    }
    this.syncRemotePlayersFromList(snapshot.players);
  }

  public spawnRemoteTracer(ev: RemoteShootEvent) {
    if (!this.isMultiplayerMatch || ev.shooterId === this.localPlayerId) return;
    const from = _vC.set(ev.originX, ev.originY, ev.originZ);
    const to = _vD.set(
      ev.originX + ev.dirX * 220,
      ev.originY + ev.dirY * 220,
      ev.originZ + ev.dirZ * 220
    );
    this.spawnTracer(from, to, 0xfda4af);
    const rp = this.remotePlayers.get(ev.shooterId);
    if (rp) {
      rp.muzzleTimer = 0.06;
      rp.rig.muzzleFlash.visible = true;
    }
    const dist = Math.hypot(ev.originX - this.playerX, ev.originZ - this.playerZ);
    if (dist < 420) {
      const vol = Math.max(0.06, 1 - dist / 420);
      const weaponId = WEAPONS[ev.weaponId as WeaponId] ? (ev.weaponId as WeaponId) : 'm416';
      this.sound.playShoot(weaponId, vol);
    }
  }

  public applyAuthoritativeDamage(ev: RoomDamagedEvent) {
    if (!this.isMultiplayerMatch || ev.targetId !== this.localPlayerId) return;
    if (this.phase !== 'playing') return;
    this.health = Math.max(0, ev.health);
    this.armor = Math.max(0, ev.armor);
    this.damageFlashTimer = 0.28;
    this.sound.playHitMarker(false);
    if (this.health <= 0) {
      this.handleLocalEliminated(ev.attackerName || 'Enemy Player');
    }
  }

  public handleRemoteElimination(ev: RoomEliminatedEvent) {
    if (!this.isMultiplayerMatch) return;
    const wSpec = WEAPONS[ev.weaponId as WeaponId];
    const wLabel = wSpec ? wSpec.shortName : ev.weaponId;
    if (ev.targetId === this.localPlayerId) {
      if (this.phase === 'playing' || this.phase === 'parachute') {
        this.handleLocalEliminated(`${ev.attackerName} (${wLabel})`);
      }
      return;
    }

    const rp = this.remotePlayers.get(ev.targetId);
    if (rp && rp.alive) {
      rp.alive = false;
      rp.health = 0;
      rp.nameplate.visible = false;
      if (rp.rig.root.visible) {
        this.spawnUniqueDeathFX(rp.characterId, rp.x, rp.y, rp.z);
      }
      animateCharacterRig(rp.rig, 'dead', this.elapsedTime, { deathProgress: 1 });
    }

    if (ev.attackerId === this.localPlayerId) {
      this.killCount++;
      this.hitMarker = 'kill';
      this.hitMarkerTimer = 0.38;
      this.sound.playHitMarker(true);
      this.callbacks.onKillNotification?.({
        id: ++this.killNotifSeq,
        victimName: ev.targetName,
        weaponName: wLabel,
        totalKills: this.killCount,
      });
    }
    this.callbacks.onKillFeed(`${ev.attackerName} eliminated ${ev.targetName} (${wLabel})`);
    this.checkMultiplayerVictory();
  }

  private createRemoteNameplateTexture(
    name: string,
    isTeammate: boolean,
    speaking = false,
    slotNumber = 0,
    isLeader = false
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 92;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 384, 92);
      ctx.fillStyle = isTeammate ? 'rgba(6, 78, 59, 0.90)' : 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = speaking ? '#a7f3d0' : isTeammate ? '#34d399' : '#fb923c';
      ctx.lineWidth = speaking ? 5 : 3.5;
      ctx.beginPath();
      ctx.roundRect(14, 14, 356, 64, 16);
      ctx.fill();
      ctx.stroke();

      const badge = isTeammate
        ? isLeader
          ? '★ TIM'
          : slotNumber > 0
            ? `[${slotNumber}]`
            : 'TIM'
        : 'PLAYER';
      const speakerTag = speaking ? ' 🔊' : '';
      const label = `${badge} ${name}${speakerTag}`.slice(0, 24);

      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.95)';
      ctx.strokeText(label, 192, 47);
      ctx.fillStyle = isTeammate ? '#ecfdf5' : '#fef3c7';
      ctx.fillText(label, 192, 47);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private refreshRemoteNameplate(rp: RemotePlayerActor) {
    const mat = rp.nameplate.material as THREE.SpriteMaterial;
    if (mat.map) mat.map.dispose();
    const isTeam = this.isTeammateActor(rp);
    mat.map = this.createRemoteNameplateTexture(rp.name, isTeam, rp.speaking, rp.slotNumber);
    mat.depthTest = !isTeam && this.phase !== 'warmup';
    mat.needsUpdate = true;
    rp.nameplate.renderOrder = isTeam ? 999 : 500;
  }

  private syncRemotePlayersFromList(list: RoomPlayerSnapshot[]) {
    const activeIds = new Set<string>();
    let teamSlotCounter = 2;
    for (const snap of list) {
      if (snap.id === this.localPlayerId) {
        if (snap.partyId) this.localPartyId = snap.partyId;
        continue;
      }
      activeIds.add(snap.id);
      const validWeapon: WeaponId = WEAPONS[snap.weaponId as WeaponId] ? (snap.weaponId as WeaponId) : 'm416';
      const voice = this.voicePeerStates.get(snap.id);
      const micOn = Boolean(snap.micOn || voice?.micOn);
      const speaking = Boolean(snap.speaking || voice?.speaking);
      const isTeam =
        this.partyMemberIds.has(snap.id) ||
        Boolean(this.localPartyId && snap.partyId && snap.partyId === this.localPartyId);
      const slotNum = isTeam ? teamSlotCounter++ : 0;

      let rp = this.remotePlayers.get(snap.id);
      if (!rp) {
        const rig = createCharacterRig({
          characterId: snap.characterId,
          isPlayer: false,
          chuteColor: isTeam ? 0x34d399 : 0xf97316,
          skinId: snap.activeSkin && snap.activeSkin !== 'default' ? snap.activeSkin : undefined,
        });
        setRigWeaponSpec(rig, validWeapon);
        rig.root.position.set(snap.x, snap.y, snap.z);
        rig.root.rotation.y = snap.yaw;
        this.scene.add(rig.root);

        const tex = this.createRemoteNameplateTexture(snap.name, isTeam, speaking, slotNum);
        const mat = new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthTest: !isTeam && this.phase !== 'warmup',
        });
        const sprite = new THREE.Sprite(mat);
        sprite.scale.set(6.4, 1.55, 1);
        sprite.position.set(0, 5.1, 0);
        sprite.renderOrder = isTeam ? 999 : 500;
        rig.root.add(sprite);

        rp = {
          id: snap.id,
          name: snap.name,
          characterId: snap.characterId,
          partyId: snap.partyId || null,
          slotNumber: slotNum,
          rig,
          nameplate: sprite,
          x: snap.x,
          y: snap.y,
          z: snap.z,
          targetX: snap.x,
          targetY: snap.y,
          targetZ: snap.z,
          yaw: snap.yaw,
          targetYaw: snap.yaw,
          anim: (snap.anim as CharacterAnimState) || 'idle',
          weaponId: validWeapon,
          phase: snap.phase,
          alive: snap.alive,
          health: snap.health,
          armor: snap.armor,
          kills: snap.kills,
          inVehicle: snap.inVehicle,
          parachuteOpen: snap.parachuteOpen,
          micOn,
          speaking,
          hitTimer: 0,
          muzzleTimer: 0,
        };
        this.remotePlayers.set(snap.id, rp);
      } else {
        const nextPartyId = snap.partyId ?? rp.partyId;
        const needsRefresh =
          rp.name !== snap.name ||
          rp.speaking !== speaking ||
          rp.partyId !== nextPartyId ||
          rp.slotNumber !== slotNum;

        rp.name = snap.name;
        rp.partyId = nextPartyId;
        rp.slotNumber = slotNum;
        rp.micOn = micOn;
        rp.speaking = speaking;
        if (needsRefresh) {
          this.refreshRemoteNameplate(rp);
        }
        if (rp.weaponId !== validWeapon) {
          rp.weaponId = validWeapon;
          setRigWeaponSpec(rp.rig, validWeapon);
        }
        rp.targetX = snap.x;
        rp.targetY = snap.y;
        rp.targetZ = snap.z;
        rp.targetYaw = snap.yaw;
        rp.anim = (snap.anim as CharacterAnimState) || 'idle';
        rp.phase = snap.phase;
        rp.alive = snap.alive;
        rp.health = snap.health;
        rp.armor = snap.armor;
        rp.kills = snap.kills;
        rp.inVehicle = snap.inVehicle;
        rp.parachuteOpen = snap.parachuteOpen;
      }
    }

    // Remove players who left the room
    for (const [id, rp] of this.remotePlayers.entries()) {
      if (!activeIds.has(id)) {
        this.disposeRemotePlayerActor(rp);
        this.remotePlayers.delete(id);
      }
    }
  }

  private disposeRemotePlayerActor(rp: RemotePlayerActor) {
    this.scene.remove(rp.rig.root);
    const mat = rp.nameplate.material as THREE.SpriteMaterial;
    if (mat.map) mat.map.dispose();
    mat.dispose();
  }

  private clearRemotePlayers() {
    this.remotePlayers.forEach((rp) => this.disposeRemotePlayerActor(rp));
    this.remotePlayers.clear();
  }

  private updateRemotePlayers(dt: number) {
    if (!this.isMultiplayerMatch) return;
    const blend = 1 - Math.exp(-16 * dt);
    this.remotePlayers.forEach((rp) => {
      if (rp.muzzleTimer > 0) {
        rp.muzzleTimer -= dt;
        if (rp.muzzleTimer <= 0) rp.rig.muzzleFlash.visible = false;
      }
      if (rp.hitTimer > 0) rp.hitTimer = Math.max(0, rp.hitTimer - dt);

      const shouldShow =
        rp.alive && rp.phase !== 'plane' && rp.phase !== 'lobby' && rp.phase !== 'gameover';
      if (rp.rig.root.visible !== shouldShow) {
        rp.rig.root.visible = shouldShow;
      }
      if (!shouldShow) return;

      // Smoothly interpolate position & shortest-path yaw
      if (Math.hypot(rp.targetX - rp.x, rp.targetZ - rp.z) > 85) {
        rp.x = rp.targetX;
        rp.y = rp.targetY;
        rp.z = rp.targetZ;
      } else {
        rp.x = THREE.MathUtils.lerp(rp.x, rp.targetX, blend);
        rp.y = THREE.MathUtils.lerp(rp.y, rp.targetY, blend);
        rp.z = THREE.MathUtils.lerp(rp.z, rp.targetZ, blend);
      }
      let dyaw = rp.targetYaw - rp.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      rp.yaw += dyaw * blend;

      rp.rig.root.position.set(rp.x, rp.y, rp.z);
      rp.rig.root.rotation.y = rp.yaw;
      rp.rig.parachuteGroup.visible = rp.phase === 'parachute' && rp.parachuteOpen;

      const dist = Math.hypot(rp.x - this.playerX, rp.z - this.playerZ);
      const isTeam = this.isTeammateActor(rp);
      const scaleFactor = THREE.MathUtils.clamp(dist * 0.045, 4.8, 13.5);
      rp.nameplate.scale.set(scaleFactor * 1.45, scaleFactor * 0.35, 1);
      rp.nameplate.position.set(0, 4.9 + Math.min(2.2, dist * 0.012), 0);
      rp.nameplate.visible = isTeam ? dist < 480 : dist < 240;

      animateCharacterRig(rp.rig, rp.anim, this.elapsedTime, {
        hasWeapon: rp.phase === 'playing',
        hitTimer: rp.hitTimer,
      });
    });
  }

  private checkMultiplayerVictory() {
    if (!this.isMultiplayerMatch || this.phase !== 'playing') return;
    if (this.bots.some((b) => b.alive)) return;
    for (const rp of this.remotePlayers.values()) {
      if (rp.alive && !this.isTeammateActor(rp) && rp.phase !== 'lobby') {
        return;
      }
    }
    this.placement = 1;
    this.phase = 'victory';
    this.sound.playVictory();
    this.callbacks.onMatchEnd?.({
      placement: 1,
      kills: this.killCount,
      damage: this.damageDealt,
      survivedSeconds: Math.round(this.matchTimeSec),
      characterId: this.selectedCharacterId,
    });
    this.pushHudSnapshot();
  }

  public setSensitivity(val: number) {
    this.sensitivity = val;
  }

  public setAimSensitivity(val: number) {
    this.aimSensitivity = val;
  }

  public setDifficulty(diff: Difficulty) {
    this.difficulty = diff;
  }

  public setGraphicsQuality(quality: GraphicsQuality) {
    this.graphicsQuality = quality;
    this.autoPerfTier = 0;
    this.fpsWindowElapsed = 0;
    this.fpsWindowFrames = 0;
    this.applyRenderProfile();
  }

  private applyRenderProfile() {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    let targetPixelRatio = 1;
    let enableShadows = false;
    let farDist = 6400;
    let fogNear = 2400;
    let fogFar = 6000;

    if (this.isSoftwareGl) {
      targetPixelRatio = 1;
      enableShadows = false;
      farDist = 4800;
      fogNear = 1800;
      fogFar = 4500;
      this.botVisDist = 200;
      this.lootVisDist = 80;
      this.vehVisDist = 240;
    } else if (this.graphicsQuality === 'low') {
      targetPixelRatio = this.isMobileDevice && dpr >= 2 ? 0.9 : 1;
      enableShadows = false;
      farDist = 4200;
      fogNear = 1500;
      fogFar = 3900;
      this.botVisDist = 180;
      this.lootVisDist = 75;
      this.vehVisDist = 220;
    } else if (this.graphicsQuality === 'high') {
      targetPixelRatio = Math.min(dpr, this.isMobileDevice ? 1.5 : 2);
      enableShadows = true;
      farDist = 10500;
      fogNear = 3200;
      fogFar = 9400;
      this.botVisDist = 420;
      this.lootVisDist = 145;
      this.vehVisDist = 480;
    } else if (this.isMobileDevice) {
      // Balanced mobile auto profile with dynamic FPS governor tiers
      if (this.autoPerfTier === 0) {
        targetPixelRatio = Math.min(dpr, 1.15);
        enableShadows = false;
        farDist = 6400;
        fogNear = 2300;
        fogFar = 6000;
        this.botVisDist = 280;
        this.lootVisDist = 100;
        this.vehVisDist = 320;
      } else if (this.autoPerfTier === 1) {
        targetPixelRatio = Math.min(dpr, 0.95);
        enableShadows = false;
        farDist = 4500;
        fogNear = 1700;
        fogFar = 4200;
        this.botVisDist = 210;
        this.lootVisDist = 80;
        this.vehVisDist = 240;
      } else {
        targetPixelRatio = dpr >= 2 ? 0.82 : 0.9;
        enableShadows = false;
        farDist = 3200;
        fogNear = 1200;
        fogFar = 3000;
        this.botVisDist = 160;
        this.lootVisDist = 60;
        this.vehVisDist = 190;
      }
    } else {
      // Desktop / laptop auto profile with automatic fallback if running on weak iGPU
      if (this.autoPerfTier === 0) {
        targetPixelRatio = Math.min(dpr, 1.5);
        enableShadows = true;
        farDist = 9600;
        fogNear = 3000;
        fogFar = 8600;
        this.botVisDist = 390;
        this.lootVisDist = 135;
        this.vehVisDist = 440;
      } else if (this.autoPerfTier === 1) {
        targetPixelRatio = 1;
        enableShadows = false;
        farDist = 6200;
        fogNear = 2300;
        fogFar = 5800;
        this.botVisDist = 260;
        this.lootVisDist = 95;
        this.vehVisDist = 300;
      } else {
        targetPixelRatio = 0.85;
        enableShadows = false;
        farDist = 4000;
        fogNear = 1500;
        fogFar = 3800;
        this.botVisDist = 180;
        this.lootVisDist = 65;
        this.vehVisDist = 210;
      }
    }

    this.renderer.setPixelRatio(targetPixelRatio);
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    if (this.camera.far !== farDist) {
      this.camera.far = farDist;
      this.camera.updateProjectionMatrix();
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = fogNear;
      this.scene.fog.far = fogFar;
    }
  }

  private evaluateAutoPerformance(rawDt: number) {
    if (this.graphicsQuality !== 'auto' || this.isSoftwareGl || this.autoPerfTier >= 2) return;
    if (this.phase !== 'warmup' && this.phase !== 'parachute' && this.phase !== 'playing') return;
    if (rawDt <= 0 || rawDt > 0.14) {
      // Ignore tab switches / OS pauses
      this.fpsWindowElapsed = 0;
      this.fpsWindowFrames = 0;
      return;
    }

    this.fpsWindowElapsed += rawDt;
    this.fpsWindowFrames++;
    if (this.fpsWindowElapsed < 1.6) return;

    const avgFps = this.fpsWindowFrames / this.fpsWindowElapsed;
    this.fpsWindowElapsed = 0;
    this.fpsWindowFrames = 0;

    const now = performance.now();
    if (now - this.lastPerfEvalMs < 2200) return;

    if (this.autoPerfTier === 0 && avgFps < 38) {
      this.autoPerfTier = 1;
      this.lastPerfEvalMs = now;
      this.applyRenderProfile();
      this.updateWorldCulling(true);
    } else if (this.autoPerfTier === 1 && avgFps < 29) {
      this.autoPerfTier = 2;
      this.lastPerfEvalMs = now;
      this.applyRenderProfile();
      this.updateWorldCulling(true);
    }
  }

  private getLootCellCoords(x: number, z: number): { gx: number; gz: number } {
    const cellSize = MAP_SIZE / 64;
    return {
      gx: Math.max(0, Math.min(63, Math.floor((x + HALF_MAP) / cellSize))),
      gz: Math.max(0, Math.min(63, Math.floor((z + HALF_MAP) / cellSize))),
    };
  }

  private addLootToGrid(loot: LootActor) {
    const { gx, gz } = this.getLootCellCoords(loot.x, loot.z);
    this.lootGrid[gz * 64 + gx].push(loot);
  }

  private rebuildLootGrid() {
    for (let i = 0; i < this.lootGrid.length; i++) {
      this.lootGrid[i].length = 0;
    }
    for (let i = 0; i < this.loots.length; i++) {
      const l = this.loots[i];
      if (!l.collected) {
        this.addLootToGrid(l);
      }
    }
  }

  private updateWorldCulling(force = false) {
    // Chunked prop distance + frustum culling across 12000x12000 world
    const cullGroups = this.mapData.cullGroups;
    if (this.phase === 'lobby') {
      for (let i = 0; i < cullGroups.length; i++) {
        const cg = cullGroups[i];
        const dx = cg.cx;
        const dz = cg.cz - 40;
        const vis = dx * dx + dz * dz < 1650 * 1650;
        if (cg.grp.visible !== vis) cg.grp.visible = vis;
      }
      for (let i = 0; i < this.vehicles.length; i++) {
        if (this.vehicles[i].model.group.visible) this.vehicles[i].model.group.visible = false;
      }
      for (let i = 0; i < this.loots.length; i++) {
        if (this.loots[i].mesh.visible) this.loots[i].mesh.visible = false;
      }
      for (let i = 0; i < this.bots.length; i++) {
        if (this.bots[i].rig.root.visible) this.bots[i].rig.root.visible = false;
      }
      return;
    }

    const refX = this.phase === 'plane' ? this.planeGroup.position.x : this.playerX;
    const refZ = this.phase === 'plane' ? this.planeGroup.position.z : this.playerZ;

    this.camera.updateMatrixWorld();
    this.cullProjMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.cullFrustum.setFromProjectionMatrix(this.cullProjMatrix);
    const maxPropDist =
      this.phase === 'plane' || this.phase === 'parachute'
        ? Math.min(this.camera.far + 600, 6800)
        : Math.min(this.camera.far + 350, 4400);
    const maxPropSq = maxPropDist * maxPropDist;
    for (let i = 0; i < cullGroups.length; i++) {
      const cg = cullGroups[i];
      const dx = cg.cx - refX;
      const dz = cg.cz - refZ;
      let vis = dx * dx + dz * dz < maxPropSq;
      if (vis) {
        this.cullSphere.center.set(cg.cx, 150, cg.cz);
        vis = this.cullFrustum.intersectsSphere(this.cullSphere);
      }
      if (cg.grp.visible !== vis) cg.grp.visible = vis;
    }

    const vehMaxSq = this.vehVisDist * this.vehVisDist;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.health <= 0) {
        if (v.model.group.visible) v.model.group.visible = false;
        continue;
      }
      if (this.currentVehicle === v) {
        if (!v.model.group.visible) v.model.group.visible = true;
        continue;
      }
      const dx = v.x - refX;
      const dz = v.z - refZ;
      const vis = dx * dx + dz * dz < vehMaxSq;
      if (v.model.group.visible !== vis) v.model.group.visible = vis;
    }

    const allowWorldLoot = this.phase === 'playing' || this.phase === 'parachute' || this.phase === 'spectating';
    if (!allowWorldLoot) {
      if (force) {
        for (let i = 0; i < this.loots.length; i++) {
          if (this.loots[i].mesh.visible) this.loots[i].mesh.visible = false;
        }
      }
      return;
    }

    const lootMaxSq = this.lootVisDist * this.lootVisDist;
    for (let i = 0; i < this.loots.length; i++) {
      const l = this.loots[i];
      if (l.collected) {
        if (l.mesh.visible) l.mesh.visible = false;
        continue;
      }
      if (l.category === 'airdrop') {
        if (!l.mesh.visible) l.mesh.visible = true;
        continue;
      }
      const dx = l.x - refX;
      const dz = l.z - refZ;
      const vis = dx * dx + dz * dz < lootMaxSq;
      if (l.mesh.visible !== vis) l.mesh.visible = vis;
    }
  }

  private rebuildPlayerRig() {
    const wasVisible = this.playerRig.root.visible;
    const oldPos = this.playerRig.root.position.clone();
    const oldRot = this.playerRig.root.rotation.clone();
    this.scene.remove(this.playerRig.root);

    this.playerRig = createCharacterRig({
      characterId: this.selectedCharacterId,
      isPlayer: true,
      chuteColor: CHARACTER_SPECS[this.selectedCharacterId].primaryColor,
      skinId: this.activeSkin === 'default' ? undefined : this.activeSkin,
    });
    const activeW = this.slots[this.activeSlot]?.weaponId ?? this.starterWeapon;
    setRigWeaponSpec(this.playerRig, activeW);
    this.playerRig.root.visible = wasVisible;
    this.playerRig.root.position.copy(oldPos);
    this.playerRig.root.rotation.copy(oldRot);
    this.scene.add(this.playerRig.root);
    this.pushHudSnapshot();
  }

  public setCharacter(charId: CharacterId) {
    if (this.selectedCharacterId === charId) return;
    this.selectedCharacterId = charId;
    this.rebuildPlayerRig();
  }

  public setActiveSkin(skinId: string) {
    const next = skinId || 'default';
    if (this.activeSkin === next) return;
    this.activeSkin = next;
    this.rebuildPlayerRig();
  }

  public setStarterWeapon(wId: WeaponId) {
    this.starterWeapon = wId;
    if (this.phase === 'lobby') {
      this.slots[0] = {
        weaponId: wId,
        magAmmo: WEAPONS[wId].magSize,
        reserveAmmo: WEAPONS[wId].magSize * 3,
      };
      setRigWeaponSpec(this.playerRig, wId);
    }
  }

  public setSoundEnabled(enabled: boolean) {
    this.sound.enabled = enabled;
    if (!enabled) {
      this.sound.stopMenuMusic();
    } else if (this.phase === 'lobby' && this.sound.musicEnabled) {
      this.sound.startMenuMusic();
    }
  }

  public setMusicEnabled(enabled: boolean) {
    this.sound.musicEnabled = enabled;
    if (!enabled) {
      this.sound.stopMenuMusic();
    } else if (this.phase === 'lobby' && this.sound.enabled) {
      this.sound.startMenuMusic();
    }
  }

  public unlockAudioInLobby() {
    this.sound.unlock();
    if (this.phase === 'lobby' && this.sound.enabled && this.sound.musicEnabled) {
      this.sound.startMenuMusic();
    }
  }

  public resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public addLookDelta(dx: number, dy: number) {
    const sens = this.isADS ? 0.0024 * this.aimSensitivity : 0.0042 * this.sensitivity;
    this.camYaw -= dx * sens;
    this.camPitch = Math.max(-1.25, Math.min(0.95, this.camPitch - dy * sens));
  }

  public setJoystick(jx: number, jy: number) {
    this.joyX = jx;
    this.joyY = jy;
  }

  private nitroInput = false;
  private activeEmote: string | null = null;
  private emoteTimer = 0;

  public setNitroInput(nitro: boolean) {
    this.nitroInput = nitro;
  }

  public triggerEmote(emoteId: string) {
    this.activeEmote = emoteId;
    this.emoteTimer = 3.5;
    this.callbacks.onKillFeed(`Kamu menggunakan Emote: ${emoteId.toUpperCase()}! 🕺`);
  }

  public setVehicleInputs(gas: boolean, brake: boolean, steer: number) {
    this.gasInput = gas;
    this.brakeInput = brake;
    this.steerInput = steer;
  }

  private hasScopeWeapon(): boolean {
    const slot = this.slots[this.activeSlot];
    return Boolean(slot && WEAPONS[slot.weaponId].hasScope);
  }

  public toggleADS(force?: boolean) {
    if (!this.hasScopeWeapon()) {
      this.isADS = false;
      return;
    }
    this.isADS = force !== undefined ? force : !this.isADS;
  }

  public toggleCrouch() {
    if ((this.phase !== 'playing' && this.phase !== 'warmup') || this.currentVehicle) return;
    this.isCrouch = !this.isCrouch;
    if (this.isCrouch) this.isSprint = false;
  }

  public toggleSprint() {
    if ((this.phase !== 'playing' && this.phase !== 'warmup') || this.currentVehicle) return;
    this.isSprint = !this.isSprint;
    if (this.isSprint) this.isCrouch = false;
  }

  private findVaultableWindow(): { win: WindowOpening; endX: number; endZ: number } | null {
    if (this.phase !== 'playing' || this.currentVehicle || this.isVaulting) return null;
    const windows = this.mapData.windowOpenings;
    const lookX = -Math.sin(this.camYaw);
    const lookZ = -Math.cos(this.camYaw);

    let bestDist = 4.9;
    let bestResult: { win: WindowOpening; endX: number; endZ: number } | null = null;

    for (let i = 0; i < windows.length; i++) {
      const win = windows[i];
      if (this.playerY < win.floorY - 1.2 || this.playerY > win.sillTopY + 1.5) continue;

      if (win.axis === 'x') {
        const along = Math.abs(this.playerX - win.x);
        if (along > win.w * 0.5 - 0.5) continue;
        const perpSigned = this.playerZ - win.z;
        const perpDist = Math.abs(perpSigned);
        if (perpDist > bestDist || perpDist < 0.35) continue;
        const dirSign = perpSigned > 0 ? -1 : 1;
        if (lookZ * dirSign < 0.35) continue;
        bestDist = perpDist;
        const endX = THREE.MathUtils.clamp(
          this.playerX,
          win.x - win.w * 0.5 + 1.0,
          win.x + win.w * 0.5 - 1.0
        );
        const endZ = win.z + dirSign * 3.1;
        bestResult = { win, endX, endZ };
      } else {
        const along = Math.abs(this.playerZ - win.z);
        if (along > win.w * 0.5 - 0.5) continue;
        const perpSigned = this.playerX - win.x;
        const perpDist = Math.abs(perpSigned);
        if (perpDist > bestDist || perpDist < 0.35) continue;
        const dirSign = perpSigned > 0 ? -1 : 1;
        if (lookX * dirSign < 0.35) continue;
        bestDist = perpDist;
        const endX = win.x + dirSign * 3.1;
        const endZ = THREE.MathUtils.clamp(
          this.playerZ,
          win.z - win.w * 0.5 + 1.0,
          win.z + win.w * 0.5 - 1.0
        );
        bestResult = { win, endX, endZ };
      }
    }

    return bestResult;
  }

  public jump() {
    if (this.phase === 'plane') {
      this.jumpFromPlane();
      return;
    }
    if (this.phase === 'parachute' && !this.parachuteOpen) {
      this.openParachute();
      return;
    }
    if ((this.phase === 'playing' || this.phase === 'warmup') && !this.currentVehicle && this.isGrounded && !this.isVaulting) {
      const vaultTarget = this.phase === 'playing' ? this.findVaultableWindow() : null;
      if (vaultTarget) {
        this.isCrouch = false;
        this.isVaulting = true;
        this.vaultProgress = 0;
        this.isGrounded = false;
        this.vaultStart.set(this.playerX, this.playerY, this.playerZ);
        this.vaultEnd.set(
          vaultTarget.endX,
          this.getSafeCharacterGroundY(vaultTarget.endX, vaultTarget.win.floorY + 1.2, vaultTarget.endZ),
          vaultTarget.endZ
        );
        this.vaultPeakY = vaultTarget.win.sillTopY + 0.65;
        this.sound.playFootstep(true);
        return;
      }
      this.isCrouch = false;
      this.playerVelY = 17.5;
      this.isGrounded = false;
    }
  }

  public setFiring(active: boolean) {
    this.sound.unlock();
    this.isFiring = active;
  }

  public startReload() {
    if (this.phase !== 'playing' || this.isReloading || this.currentVehicle) return;
    const slot = this.slots[this.activeSlot];
    if (!slot) return;
    const spec = WEAPONS[slot.weaponId];
    if (slot.magAmmo >= spec.magSize || slot.reserveAmmo <= 0) return;

    this.isReloading = true;
    this.reloadTimer = spec.reloadMs / 1000;
    this.sound.playReload();
  }

  public switchWeaponSlot(slotIdx?: 0 | 1) {
    if (this.phase !== 'playing') return;
    const target = slotIdx !== undefined ? slotIdx : this.activeSlot === 0 ? 1 : 0;
    const nextSlot = this.slots[target];
    if (nextSlot && target !== this.activeSlot) {
      this.activeSlot = target;
      this.isReloading = false;
      this.reloadTimer = 0;
      this.isADS = false;
      this.switchTimer = 0.28;
      setRigWeaponSpec(this.playerRig, nextSlot.weaponId);
      this.sound.playWeaponSwitch();
    }
  }

  public useMedkit() {
    if (this.phase !== 'playing' || this.medkits <= 0 || this.health >= 100) return;
    this.medkits--;
    this.health = Math.min(100, this.health + 55);
    this.sound.playPickup();
  }

  public interact() {
    if (this.phase !== 'playing') return;
    if (this.currentVehicle) {
      this.exitVehicle();
      return;
    }

    const nearVeh = this.findNearestVehicle();
    if (nearVeh && Math.hypot(nearVeh.x - this.playerX, nearVeh.z - this.playerZ) < 11) {
      this.enterVehicle(nearVeh);
      return;
    }

    const nearLoot = this.findNearestLoot();
    if (nearLoot) {
      this.collectLoot(nearLoot);
    }
  }

  public startMatch() {
    this.isMultiplayerMatch = false;
    this.localPlayerId = null;
    this.currentRoomId = null;
    this.matchRng = Math.random;
    this.clearRemotePlayers();
    this.startMatchInternal(WARMUP_DURATION_SEC);
    this.callbacks.onKillFeed(`Pulau Terpencil: ${TOTAL_PLAYERS} pemain bersiap naik pesawat (30 detik)...`);
    this.pushHudSnapshot();
  }

  private startMatchInternal(warmupSec: number) {
    this.sound.unlock();
    this.sound.stopMenuMusic();
    this.phase = 'warmup';
    this.warmupTimer = Math.max(0, warmupSec);
    this.matchTimeSec = 0;
    this.killCount = 0;
    this.damageDealt = 0;
    this.placement = TOTAL_PLAYERS;
    this.health = 100;
    this.armor = 0;
    this.helmet = 0;
    this.medkits = 1;
    this.isReloading = false;
    this.isADS = false;
    this.isCrouch = false;
    this.isSprint = false;
    this.isVaulting = false;
    this.vaultProgress = 0;
    this.switchTimer = 0;
    this.landingTimer = 0;
    this.currentVehicle = null;
    this.activeSlot = 0;
    this.slots = [
      {
        weaponId: this.starterWeapon,
        magAmmo: WEAPONS[this.starterWeapon].magSize,
        reserveAmmo: WEAPONS[this.starterWeapon].magSize * 2,
      },
      null,
    ];
    setRigWeaponSpec(this.playerRig, this.starterWeapon);

    this.lobbyPedestal.visible = false;
    if (this.lobbySpotlight) this.lobbySpotlight.visible = false;
    if (this.lobbyRimLight) this.lobbyRimLight.visible = false;
    this.lobbySquadActors.forEach((a) => {
      a.rig.root.visible = false;
    });
    this.waypointActive = false;
    this.flightActive = false;
    this.planeGroup.visible = false;

    // Spawn player on Pulau Terpencil for warmup
    const startAngle = Math.random() * Math.PI * 2;
    const startRad = 18 + Math.random() * 48;
    this.playerX = SPAWN_ISLAND.cx + Math.cos(startAngle) * startRad;
    this.playerZ = SPAWN_ISLAND.cz + Math.sin(startAngle) * startRad;
    this.playerY = this.getSafeCharacterGroundY(this.playerX, 30, this.playerZ);
    this.playerVelY = 0;
    this.isGrounded = true;
    this.wasGrounded = true;
    this.playerYaw = Math.random() * Math.PI * 2;
    this.camYaw = this.playerYaw;
    this.camPitch = -0.18;
    this.playerRig.root.visible = true;
    this.playerRig.parachuteGroup.visible = false;
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);

    // Initialize Safe Zone covering ALL of Sunset Bay (z=5950) & 12x12 Metro Island first
    this.pickRandomFinalZoneAnchor();
    this.zonePhaseIdx = 0;
    this.zoneWaitTimer = ZONE_PHASES[0].waitSec;
    this.zoneShrinking = false;
    this.zoneShrinkProgress = 0;
    this.curZoneX = 0;
    this.curZoneZ = 600;
    this.curZoneR = 5380;
    this.startZoneX = 0;
    this.startZoneZ = 600;
    this.startZoneR = 5380;
    const firstTarget = this.computeNextSafeZoneTarget(
      this.curZoneX,
      this.curZoneZ,
      this.curZoneR,
      ZONE_PHASES[0].radius,
      false
    );
    this.targetZoneX = firstTarget.x;
    this.targetZoneZ = firstTarget.z;
    this.targetZoneR = ZONE_PHASES[0].radius;
    this.zoneWallMesh.visible = false;

    // Reset Danger Zone & Air Drop
    this.dangerZoneActive = false;
    this.dangerZoneWarning = false;
    this.dangerZoneTimer = 42;
    this.dangerZoneWallMesh.visible = false;
    this.dangerZoneRingMesh.visible = false;
    this.supplyFlybyTimer = 0;
    this.airDropSpawnTimer = 55;
    if (this.activeAirDrop) {
      this.scene.remove(this.activeAirDrop.mesh);
      this.activeAirDrop = null;
    }

    this.resetVehicles();
    this.resetLoots();
    this.resetBotsForWarmup();
    this.updateWorldCulling(true);
    this.refreshNearbyOccluders(true);
  }

  private launchPlaneAfterWarmup() {
    this.phase = 'plane';
    this.warmupTimer = 0;
    this.isVaulting = false;
    this.isCrouch = false;
    this.isSprint = false;
    this.isGrounded = true;

    const rng = this.matchRng;
    // Randomize (or deterministically seed in multiplayer) flight heading & corridor across 12000x12000 map
    let angle = rng() * Math.PI * 2;
    if (!this.isMultiplayerMatch && this.lastPlaneAngle !== -999) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const diff = Math.abs(
          Math.atan2(Math.sin(angle - this.lastPlaneAngle), Math.cos(angle - this.lastPlaneAngle))
        );
        if (diff >= 0.72) break;
        angle = rng() * Math.PI * 2;
      }
    }
    this.lastPlaneAngle = angle;

    const perpOffset = (rng() - 0.5) * 4200;
    const halfDist = Math.sqrt(Math.max(3200 * 3200, 4800 * 4800 - perpOffset * perpOffset));
    // Fly well above Mt. Everpeak (~560m) for grand panoramic view of all 40 POIs
    const alt = 740 + rng() * 80;
    this.planeDuration = this.isMultiplayerMatch ? 48 : 44 + rng() * 10;

    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    this.planeStart.set(
      -cosA * halfDist - sinA * perpOffset,
      alt,
      -sinA * halfDist + cosA * perpOffset
    );
    this.planeEnd.set(
      cosA * halfDist - sinA * perpOffset,
      alt,
      sinA * halfDist + cosA * perpOffset
    );
    this.planeProgress = 0;
    this.flightActive = true;
    this.planeGroup.visible = true;
    this.planeGroup.position.copy(this.planeStart);
    this.playerRig.root.visible = false;
    this.zoneWallMesh.visible = true;

    this.camYaw = Math.atan2(this.planeStart.x - this.planeEnd.x, this.planeStart.z - this.planeEnd.z);
    this.camPitch = -0.36;

    this.resetBotsForPlane();
    const totalHumansAndBots = TOTAL_BOTS + 1 + this.remotePlayers.size;
    this.callbacks.onKillFeed(`Pesawat C-130 berangkat di ketinggian ${Math.round(alt)}m dengan ${totalHumansAndBots} survivor!`);
    this.pushHudSnapshot();
  }

  public jumpFromPlane() {
    if (this.phase !== 'plane') return;
    this.phase = 'parachute';
    this.parachuteOpen = false;
    this.fallSpeed = 34;
    this.playerX = this.planeGroup.position.x;
    this.playerY = this.planeGroup.position.y - 8;
    this.playerZ = this.planeGroup.position.z;
    this.playerRig.root.visible = true;
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.sound.playParachuteOpen();
    this.pushHudSnapshot();
  }

  public openParachute() {
    if (this.phase !== 'parachute' || this.parachuteOpen) return;
    this.parachuteOpen = true;
    this.sound.playParachuteOpen();
    this.pushHudSnapshot();
  }

  public startSpectating() {
    if (this.phase !== 'gameover') return;
    const alive = this.bots.filter((b) => b.alive);
    if (alive.length === 0) return;
    this.phase = 'spectating';
    this.spectateBotIdx = this.bots.findIndex((b) => b.alive);
    this.pushHudSnapshot();
  }

  public cycleSpectator(dir: 1 | -1) {
    if (this.phase !== 'spectating') return;
    const total = this.bots.length;
    for (let step = 1; step <= total; step++) {
      const idx = (this.spectateBotIdx + dir * step + total) % total;
      if (this.bots[idx].alive) {
        this.spectateBotIdx = idx;
        this.pushHudSnapshot();
        return;
      }
    }
  }

  public returnToLobby() {
    this.isMultiplayerMatch = false;
    this.currentRoomId = null;
    this.matchRng = Math.random;
    this.clearRemotePlayers();
    this.phase = 'lobby';
    this.currentVehicle = null;
    this.flightActive = false;
    this.isVaulting = false;
    this.warmupTimer = WARMUP_DURATION_SEC;
    this.planeGroup.visible = false;
    this.zoneWallMesh.visible = false;
    this.dangerZoneWallMesh.visible = false;
    this.dangerZoneRingMesh.visible = false;
    this.supplyFlybyTimer = 0;
    this.lobbyPedestal.visible = true;
    if (this.lobbySpotlight) this.lobbySpotlight.visible = true;
    if (this.lobbyRimLight) this.lobbyRimLight.visible = true;
    this.setupLobbyPosition();
    this.updateWorldCulling(true);
    if (this.sound.enabled && this.sound.musicEnabled) {
      this.sound.startMenuMusic();
    }
    this.pushHudSnapshot();
  }

  private setupLobbyPosition() {
    this.playerX = 0;
    this.playerZ = 40;
    const roadSurfaceY = getRoadSurfaceY(0, 40);
    if (this.lobbyPedestal) {
      this.lobbyPedestal.position.set(0, roadSurfaceY + 0.1, 40);
    }
    if (this.lobbySpotlight) {
      this.lobbySpotlight.position.set(0, roadSurfaceY + 7.5, 46.5);
      this.lobbySpotlight.target.position.set(0, roadSurfaceY + 1.2, 40);
    }
    if (this.lobbyRimLight) {
      this.lobbyRimLight.position.set(0, roadSurfaceY + 2.5, 36.0);
    }
    this.playerY = roadSurfaceY + 0.55;
    this.playerYaw = 0;
    this.playerRig.root.visible = true;
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.set(0, 0, 0);
    this.lobbySquadActors.forEach((a) => {
      a.rig.root.visible = true;
    });
    this.camYaw = Math.PI + 0.22;
    this.camPitch = -0.13;
    this.currentCamDist = this.lobbySquadActors.size > 0 ? 11.2 : 8.4;
  }

  private spawnVehicles() {
    const placements: { type: VehicleType; x: number; z: number }[] = [
      // Inner Metro City & Inner Ring
      { type: 'sedan', x: 35, z: -260 },
      { type: 'jeep', x: -35, z: 260 },
      { type: 'pickup', x: -290, z: -370 },
      { type: 'moto', x: 290, z: -370 },
      { type: 'buggy', x: 0, z: -850 },
      { type: 'jeep', x: -720, z: -480 },
      { type: 'sedan', x: 720, z: -480 },
      { type: 'pickup', x: 820, z: 15 },
      { type: 'moto', x: -820, z: 15 },
      { type: 'buggy', x: 700, z: 520 },
      { type: 'sedan', x: -700, z: 520 },
      { type: 'jeep', x: 0, z: 830 },
      { type: 'pickup', x: -340, z: -940 },
      { type: 'buggy', x: 340, z: -940 },
      { type: 'moto', x: 210, z: 620 },
      { type: 'sedan', x: -420, z: 480 },
      // Middle Ring & Biomes
      { type: 'jeep', x: -1480, z: -1230 },
      { type: 'pickup', x: 1480, z: -1230 },
      { type: 'buggy', x: 1860, z: -470 },
      { type: 'sedan', x: 1860, z: 480 },
      { type: 'moto', x: -1860, z: -470 },
      { type: 'jeep', x: -1860, z: 480 },
      { type: 'pickup', x: -980, z: 1650 },
      { type: 'sedan', x: 980, z: 1650 },
      { type: 'moto', x: 0, z: 1920 },
      // Outer Ring & 13 Major Landmarks across 12000x12000 World
      { type: 'buggy', x: 14, z: 5050 }, // Sunset Bay entrance
      { type: 'jeep', x: 65, z: 5310 }, // Sunset Bay boardwalk
      { type: 'sedan', x: 620, z: 2600 }, // Metro Downtown
      { type: 'moto', x: -620, z: 1490 }, // Shopping Mall parking
      { type: 'pickup', x: 2290, z: 3320 }, // Hospital
      { type: 'jeep', x: 2680, z: 1480 }, // Airbase
      { type: 'buggy', x: 1510, z: 2860 }, // Windfarm
      { type: 'moto', x: -2920, z: 2880 }, // Lighthouse
      { type: 'jeep', x: -2680, z: -1020 }, // Fort Ironhill
      { type: 'pickup', x: -1680, z: -2040 }, // Military Base
      { type: 'sedan', x: 640, z: -2790 }, // Industrial Zone
      { type: 'pickup', x: -550, z: -2960 }, // Residential
      { type: 'buggy', x: 2180, z: -2740 }, // Bendungan
      { type: 'moto', x: 200, z: -3950 }, // Cargo Harbor
      { type: 'jeep', x: 3560, z: -80 }, // Eastfork
      { type: 'sedan', x: -3560, z: -80 }, // Westvale
      { type: 'buggy', x: 100, z: 3680 }, // Southport
    ];

    placements.forEach((p, idx) => {
      const spec = VEHICLE_SPECS[p.type];
      const model = createVehicleModel(p.type);
      const refY = Math.max(getExactTerrainSurfaceY(p.x, p.z), getRoadSurfaceY(p.x, p.z)) + 1.5;
      const y = getWalkableFloorHeight(
        p.x,
        refY,
        p.z,
        this.mapData.climbableBuildings,
        0,
        this.mapData.buildingGrid,
        this.mapData.walkPlatforms,
        this.mapData.walkRamps
      );
      model.group.position.set(p.x, y, p.z);
      model.group.rotation.y = (idx * 1.1) % (Math.PI * 2);
      this.scene.add(model.group);
      this.vehicles.push({
        id: `veh_${idx}`,
        type: p.type,
        model,
        x: p.x,
        y,
        z: p.z,
        yaw: model.group.rotation.y,
        speed: 0,
        health: spec.maxHealth,
        maxHealth: spec.maxHealth,
        occupiedByPlayer: false,
      });
    });
  }

  private resetVehicles() {
    this.vehicles.forEach((v) => {
      v.health = v.maxHealth;
      v.speed = 0;
      v.occupiedByPlayer = false;
      v.model.group.visible = false;
    });
  }

  private spawnWorldLoot() {
    const buildings = this.mapData.climbableBuildings;
    let idCounter = 0;

    const addLoot = (
      category: LootCategory,
      x: number,
      y: number,
      z: number,
      amount: number,
      weaponId?: WeaponId
    ) => {
      const mesh = createLootMesh(category, weaponId);
      mesh.position.set(x, y, z);
      mesh.visible = false;
      this.scene.add(mesh);
      const item: LootActor = {
        id: `loot_${idCounter++}`,
        category,
        weaponId,
        amount,
        x,
        y,
        z,
        mesh,
        collected: false,
      };
      this.loots.push(item);
      this.addLootToGrid(item);
    };

    buildings.forEach((b, idx) => {
      const wx = b.x - b.w * 0.18;
      const wz = b.z - b.d * 0.1;
      const wy = b.yBase + 0.6;
      const wId = ALL_WEAPONS[idx % ALL_WEAPONS.length];
      addLoot('weapon', wx, wy, wz, WEAPONS[wId].magSize * 2, wId);

      const sx = b.x - b.w * 0.2;
      const sz = b.z + b.d * 0.18;
      const roll = idx % 4;
      if (roll === 0) addLoot('medkit', sx, wy, sz, 1);
      else if (roll === 1) addLoot('armor', sx, wy, sz, 65);
      else if (roll === 2) addLoot('helmet', sx, wy, sz, 65);
      else addLoot('ammo', sx, wy, sz, 45);

      if (b.floors >= 2) {
        const upFloor = b.floors >= 5 ? 2 : 1;
        const uy = b.yBase + 0.6 + upFloor * b.floorH;
        const ux = b.x - b.w * 0.14;
        const uz = b.z - b.d * 0.05;
        if (idx % 2 === 0) {
          const rareWeapon = ALL_WEAPONS[(idx + 2) % ALL_WEAPONS.length];
          addLoot('weapon', ux, uy, uz, WEAPONS[rareWeapon].magSize * 2, rareWeapon);
        } else {
          addLoot(idx % 3 === 0 ? 'armor' : 'medkit', ux, uy, uz, idx % 3 === 0 ? 85 : 1);
        }
      }
    });
  }

  private resetLoots() {
    // Remove dynamic death crates & keep world loots
    for (let i = this.loots.length - 1; i >= 0; i--) {
      const l = this.loots[i];
      if (l.category === 'crate' || l.category === 'airdrop') {
        this.scene.remove(l.mesh);
        this.loots.splice(i, 1);
      } else {
        l.collected = false;
        l.mesh.visible = false;
      }
    }
    this.rebuildLootGrid();
  }

  private initBots() {
    for (let i = 0; i < TOTAL_BOTS; i++) {
      const charId = ALL_CHARACTERS[i % ALL_CHARACTERS.length];
      const rig = createCharacterRig({
        characterId: charId,
        isPlayer: false,
        chuteColor: i % 2 === 0 ? 0x38bdf8 : CHARACTER_SPECS[charId].primaryColor,
      });
      rig.root.visible = false;
      this.scene.add(rig.root);

      const startW = ALL_WEAPONS[i % ALL_WEAPONS.length];
      setRigWeaponSpec(rig, startW);

      this.bots.push({
        id: i,
        name: `${CHARACTER_SPECS[charId].name.split(' ')[0]}_${String(i + 2).padStart(3, '0')}`,
        characterId: charId,
        rig,
        x: 0,
        y: 760,
        z: 0,
        yaw: Math.random() * Math.PI * 2,
        health: 100,
        armor: 0,
        alive: true,
        kills: 0,
        hasWeapon: false,
        weaponId: startW,
        state: 'in_plane',
        jumpDelay: 0.04 + (i / TOTAL_BOTS) * 0.86,
        targetX: 0,
        targetZ: 0,
        targetLootId: null,
        lootSearchTimer: 0,
        shootCooldown: 0.5 + Math.random(),
        strafeDir: i % 2 === 0 ? 1 : -1,
        hitTimer: 0,
        deathAnimTimer: 0,
        crateDropped: false,
      });
    }
  }

  private resetBotsForWarmup() {
    this.activeBotCount = TOTAL_BOTS;
    this.bots.forEach((b, i) => {
      b.alive = true;
      b.health = 100;
      b.armor = 0;
      b.kills = 0;
      b.hasWeapon = false;
      b.state = 'roam';
      b.jumpDelay = 0.04 + (i / TOTAL_BOTS) * 0.86;
      b.targetLootId = null;
      b.lootSearchTimer = 0;
      b.deathAnimTimer = 0;
      b.crateDropped = false;
      const ang = (i / TOTAL_BOTS) * Math.PI * 2 + Math.random() * 0.4;
      const rad = 18 + Math.sqrt(Math.random()) * 145;
      b.x = SPAWN_ISLAND.cx + Math.cos(ang) * rad;
      b.z = SPAWN_ISLAND.cz + Math.sin(ang) * rad;
      b.y = this.getSafeCharacterGroundY(b.x, 30, b.z);
      b.yaw = Math.random() * Math.PI * 2;
      const tAng = Math.random() * Math.PI * 2;
      const tRad = 15 + Math.random() * 145;
      b.targetX = SPAWN_ISLAND.cx + Math.cos(tAng) * tRad;
      b.targetZ = SPAWN_ISLAND.cz + Math.sin(tAng) * tRad;
      b.rig.root.visible = false;
      b.rig.parachuteGroup.visible = false;
      b.rig.bodyPivot.rotation.set(0, 0, 0);
      b.rig.bodyPivot.scale.set(1, 1, 1);
      b.rig.root.position.set(b.x, b.y, b.z);
      b.rig.root.rotation.y = b.yaw;
    });
  }

  private resetBotsForPlane() {
    this.activeBotCount = TOTAL_BOTS;
    this.bots.forEach((b, i) => {
      b.alive = true;
      b.health = 100;
      b.armor = 0;
      b.kills = 0;
      b.hasWeapon = false;
      b.state = 'in_plane';
      b.jumpDelay = 0.04 + (i / TOTAL_BOTS) * 0.86;
      b.targetLootId = null;
      b.lootSearchTimer = 0;
      b.deathAnimTimer = 0;
      b.crateDropped = false;
      b.rig.root.visible = false;
      b.rig.parachuteGroup.visible = false;
      b.rig.bodyPivot.rotation.set(0, 0, 0);
      b.rig.bodyPivot.scale.set(1, 1, 1);
      const poi = POIS[i % POIS.length];
      b.targetX = poi.x + (Math.random() - 0.5) * 260;
      b.targetZ = poi.z + (Math.random() - 0.5) * 260;
      b.shootCooldown = 0.5 + Math.random();
    });
  }

  private bindKeyboard() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys[e.code] = true;
    if (e.code === 'Space') this.jump();
    if (e.code === 'KeyR') this.startReload();
    if (e.code === 'KeyF') this.interact();
    if (e.code === 'KeyC') this.toggleCrouch();
    if (e.code === 'Digit1') this.switchWeaponSlot(0);
    if (e.code === 'Digit2') this.switchWeaponSlot(1);
    if (e.code === 'KeyH') this.useMedkit();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  /**
   * Computes exact ground/road/bridge/platform/ramp/floor Y for a character without snagging
   * on curbs, door sills, staircases, or sloped terrain triangles.
   */
  private getSafeCharacterGroundY(x: number, curY: number, z: number): number {
    const centerH = getWalkableFloorHeight(
      x,
      curY,
      z,
      this.mapData.climbableBuildings,
      0,
      this.mapData.buildingGrid,
      this.mapData.walkPlatforms,
      this.mapData.walkRamps
    );
    // Avoid rim-cushion snagging on roads, landmarks, elevated slabs, or inside/on entrance ramps of buildings
    const r = sampleRoad(x, z);
    if (r.dist <= r.halfW + 2.8) {
      return Math.max(-0.5, centerH);
    }
    const exactTerrainY = getExactTerrainSurfaceY(x, z);
    if (centerH > exactTerrainY + 0.25) {
      return Math.max(-0.5, centerH);
    }
    const bList = getSpatialCell(this.mapData.buildingGrid, x, z);
    for (let i = 0; i < bList.length; i++) {
      const b = bList[i];
      if (Math.abs(x - b.x) <= b.w * 0.5 + 1.6 && z >= b.z - b.d * 0.5 - 1.2 && z <= b.z + b.d * 0.5 + 6.8) {
        return Math.max(-0.5, centerH);
      }
    }
    const pad = 0.42;
    const n = getExactTerrainSurfaceY(x, z - pad);
    const s = getExactTerrainSurfaceY(x, z + pad);
    const e = getExactTerrainSurfaceY(x + pad, z);
    const w = getExactTerrainSurfaceY(x - pad, z);
    const maxRim = Math.max(n, s, e, w);
    const rimOrCenter = maxRim > centerH && maxRim - centerH < 1.15 ? maxRim : centerH;
    return Math.max(-0.5, rimOrCenter);
  }

  private resolveHorizontalCollision(x: number, y: number, z: number, radius: number): { x: number; z: number } {
    let nx = x;
    let nz = z;

    const walls = getSpatialCell(this.mapData.wallGrid, nx, nz);
    const r2 = radius * radius;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (
        y + 3.2 < w.minY ||
        y + 0.5 > w.maxY ||
        nx < w.minX - radius ||
        nx > w.maxX + radius ||
        nz < w.minZ - radius ||
        nz > w.maxZ + radius
      ) {
        continue;
      }
      const closestX = Math.max(w.minX, Math.min(nx, w.maxX));
      const closestZ = Math.max(w.minZ, Math.min(nz, w.maxZ));
      const dx = nx - closestX;
      const dz = nz - closestZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < r2) {
        const d = Math.sqrt(d2) || 0.001;
        const push = radius - d;
        nx += (dx / d) * push;
        nz += (dz / d) * push;
      }
    }

    const trees = getSpatialCell(this.mapData.treeGrid, nx, nz);
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const dx = nx - t.x;
      if (dx > 12 || dx < -12) continue;
      const dz = nz - t.z;
      if (dz > 12 || dz < -12) continue;
      const minD = radius + t.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2) || 0.001;
        const push = minD - d;
        nx += (dx / d) * push;
        nz += (dz / d) * push;
      }
    }

    if (this.phase === 'warmup') {
      const dx = nx - SPAWN_ISLAND.cx;
      const dz = nz - SPAWN_ISLAND.cz;
      const dWarm = Math.hypot(dx, dz);
      const maxR = SPAWN_ISLAND.r - 18;
      if (dWarm > maxR && dWarm > 0.001) {
        nx = SPAWN_ISLAND.cx + (dx / dWarm) * maxR;
        nz = SPAWN_ISLAND.cz + (dz / dWarm) * maxR;
      }
    } else {
      const mapLimit = HALF_MAP - 80;
      nx = Math.max(-mapLimit, Math.min(mapLimit, nx));
      nz = Math.max(-mapLimit, Math.min(mapLimit, nz));

      const isl = getIsland(nx, nz);
      const onBridge = sampleRoad(nx, nz).dist <= 22;
      if (!isl && !onBridge) {
        const dSunset = Math.hypot(nx, nz - 5350);
        const dMain = Math.hypot(nx, nz);
        if (dSunset < 700) {
          if (dSunset > 640) {
            nx *= 640 / dSunset;
            nz = 5350 + ((nz - 5350) * 640) / dSunset;
          }
        } else if (dMain > ISLAND_RADIUS + 40) {
          const s = (ISLAND_RADIUS + 40) / dMain;
          nx *= s;
          nz *= s;
        }
      }
    }

    return { x: nx, z: nz };
  }

  private enterVehicle(veh: VehicleActor) {
    this.currentVehicle = veh;
    veh.occupiedByPlayer = true;
    this.isADS = false;
    this.isCrouch = false;
    this.isReloading = false;
    this.sound.playPickup();
  }

  private exitVehicle() {
    if (!this.currentVehicle) return;
    const veh = this.currentVehicle;
    veh.occupiedByPlayer = false;
    this.currentVehicle = null;
    this.playerX = veh.x + Math.cos(veh.yaw) * 6.5;
    this.playerZ = veh.z - Math.sin(veh.yaw) * 6.5;
    this.playerY = this.getSafeCharacterGroundY(this.playerX, veh.y + 3, this.playerZ);
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.gasInput = false;
    this.brakeInput = false;
    this.steerInput = 0;
  }

  private findNearestVehicle(): VehicleActor | null {
    let best: VehicleActor | null = null;
    let bestD = 12;
    for (const v of this.vehicles) {
      if (v.health <= 0) continue;
      const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private findNearestLoot(): LootActor | null {
    let best: LootActor | null = null;
    let bestD = 9.5;
    const { gx, gz } = this.getLootCellCoords(this.playerX, this.playerZ);
    for (let oz = -1; oz <= 1; oz++) {
      const nz = gz + oz;
      if (nz < 0 || nz >= 64) continue;
      const row = nz * 64;
      for (let ox = -1; ox <= 1; ox++) {
        const nx = gx + ox;
        if (nx < 0 || nx >= 64) continue;
        const cell = this.lootGrid[row + nx];
        for (let i = 0; i < cell.length; i++) {
          const l = cell[i];
          if (l.collected || l.falling) continue;
          if (Math.abs(l.x - this.playerX) > 10 || Math.abs(l.z - this.playerZ) > 10) continue;
          if (Math.abs(l.y - this.playerY) > 4.5) continue;
          const d = Math.hypot(l.x - this.playerX, l.z - this.playerZ);
          if (d < bestD) {
            bestD = d;
            best = l;
          }
        }
      }
    }
    return best;
  }

  private checkAutoLoot() {
    const { gx, gz } = this.getLootCellCoords(this.playerX, this.playerZ);
    for (let oz = -1; oz <= 1; oz++) {
      const nz = gz + oz;
      if (nz < 0 || nz >= 64) continue;
      const row = nz * 64;
      for (let ox = -1; ox <= 1; ox++) {
        const nx = gx + ox;
        if (nx < 0 || nx >= 64) continue;
        const cell = this.lootGrid[row + nx];
        for (let i = 0; i < cell.length; i++) {
          const l = cell[i];
          if (l.collected || l.falling || l.category === 'weapon' || l.category === 'airdrop') continue;
          if (Math.abs(l.x - this.playerX) > 3.2 || Math.abs(l.z - this.playerZ) > 3.2) continue;
          if (Math.abs(l.y - this.playerY) > 3.2) continue;
          if (Math.hypot(l.x - this.playerX, l.z - this.playerZ) < 2.9) {
            if (l.category === 'armor' && this.armor >= l.amount) continue;
            if (l.category === 'helmet' && this.helmet >= l.amount) continue;
            this.collectLoot(l);
          }
        }
      }
    }
  }

  private collectLoot(loot: LootActor) {
    loot.collected = true;
    loot.mesh.visible = false;
    if (this.activeAirDrop && this.activeAirDrop.id === loot.id) {
      this.activeAirDrop = null;
    }
    this.sound.playPickup();

    if (loot.category === 'medkit') {
      this.medkits += loot.amount;
    } else if (loot.category === 'crate') {
      this.medkits += 1;
      this.armor = Math.min(100, Math.max(this.armor, 65));
      const slot = this.slots[this.activeSlot];
      if (slot) slot.reserveAmmo += 30;
    } else if (loot.category === 'airdrop') {
      this.medkits += 2;
      this.armor = 100;
      this.helmet = 100;
      const awmSlot: InventorySlot = {
        weaponId: 'awm',
        magAmmo: WEAPONS.awm.magSize,
        reserveAmmo: WEAPONS.awm.magSize * 4,
      };
      if (!this.slots[1]) {
        this.slots[1] = awmSlot;
        this.activeSlot = 1;
      } else {
        this.slots[this.activeSlot] = awmSlot;
      }
      setRigWeaponSpec(this.playerRig, 'awm');
      this.isADS = false;
      this.switchTimer = 0.28;
      this.callbacks.onKillFeed('You secured the Supply Air Drop (AWM + Armor Lv.3)!');
    } else if (loot.category === 'armor') {
      this.armor = Math.min(100, Math.max(this.armor, loot.amount));
    } else if (loot.category === 'helmet') {
      this.helmet = Math.min(100, Math.max(this.helmet, loot.amount));
    } else if (loot.category === 'ammo') {
      const slot = this.slots[this.activeSlot];
      if (slot) slot.reserveAmmo += loot.amount;
    } else if (loot.category === 'weapon' && loot.weaponId) {
      const spec = WEAPONS[loot.weaponId];
      const newSlot: InventorySlot = {
        weaponId: loot.weaponId,
        magAmmo: spec.magSize,
        reserveAmmo: spec.magSize * 2,
      };
      if (!this.slots[1]) {
        this.slots[1] = newSlot;
        this.activeSlot = 1;
      } else {
        this.slots[this.activeSlot] = newSlot;
      }
      setRigWeaponSpec(this.playerRig, loot.weaponId);
      this.isADS = false;
      this.switchTimer = 0.28;
      this.isReloading = false;
    }
  }

  private tryShootPlayerWeapon() {
    if (this.phase !== 'playing' || !this.isFiring || this.isReloading || this.currentVehicle) return;
    const slot = this.slots[this.activeSlot];
    if (!slot) return;
    if (slot.magAmmo <= 0) {
      this.startReload();
      return;
    }

    const now = performance.now();
    const spec = WEAPONS[slot.weaponId];
    if (now - this.lastShotMs < spec.fireRateMs) return;
    this.lastShotMs = now;

    slot.magAmmo--;
    this.recoilAmount = Math.min(1, this.recoilAmount + 0.48);
    this.muzzleTimer = 0.06;
    this.playerRig.muzzleFlash.visible = true;
    this.sound.playShoot(slot.weaponId, 1);

    this.playerRig.muzzleFlash.getWorldPosition(_vMuzzle);

    const spread = this.isADS ? spec.adsSpread : spec.spread;
    const pelletHits = new Map<number, { bot: BotActor; dmg: number; killed: boolean }>();
    const remotePelletHits = new Map<string, { rp: RemotePlayerActor; dmg: number }>();

    for (let p = 0; p < spec.pellets; p++) {
      _v2.set((Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread * 2);
      this.shootRaycaster.setFromCamera(_v2, this.camera);
      this.shootRaycaster.far = spec.range;

      const envHits =
        this.nearbyShootOccluders.length > 0
          ? this.shootRaycaster.intersectObjects(this.nearbyShootOccluders, true)
          : [];
      let maxHitDist = envHits.length > 0 ? envHits[0].distance : spec.range;

      const ro = this.shootRaycaster.ray.origin;
      const rd = this.shootRaycaster.ray.direction;
      for (let stepD = 18; stepD < maxHitDist; stepD += 22) {
        const sx = ro.x + rd.x * stepD;
        const sy = ro.y + rd.y * stepD;
        const sz = ro.z + rd.z * stepD;
        if (sy <= getExactTerrainSurfaceY(sx, sz)) {
          maxHitDist = stepD;
          break;
        }
      }

      if (p === 0 && this.isMultiplayerMatch && this.callbacks.onNetworkShoot) {
        this.callbacks.onNetworkShoot({
          originX: _vMuzzle.x,
          originY: _vMuzzle.y,
          originZ: _vMuzzle.z,
          dirX: rd.x,
          dirY: rd.y,
          dirZ: rd.z,
          weaponId: slot.weaponId,
        });
      }

      const hitPoint = _vB.copy(ro).addScaledVector(rd, maxHitDist);

      let hitBot: BotActor | null = null;
      let hitRemote: RemotePlayerActor | null = null;

      for (let i = 0; i < this.bots.length; i++) {
        const b = this.bots[i];
        if (!b.alive) continue;
        _vA.set(b.x, b.y + 2.3, b.z);
        const distToRay = this.shootRaycaster.ray.distanceToPoint(_vA);
        const distFromCam = _vA.distanceTo(ro);
        if (distToRay < 2.25 && distFromCam < maxHitDist) {
          maxHitDist = distFromCam;
          hitBot = b;
          hitRemote = null;
          hitPoint.copy(_vA);
        }
      }

      if (this.isMultiplayerMatch) {
        this.remotePlayers.forEach((rp) => {
          if (!rp.alive || rp.phase !== 'playing' || this.isTeammateActor(rp)) return;
          _vA.set(rp.x, rp.y + 2.3, rp.z);
          const distToRay = this.shootRaycaster.ray.distanceToPoint(_vA);
          const distFromCam = _vA.distanceTo(ro);
          if (distToRay < 2.35 && distFromCam < maxHitDist) {
            maxHitDist = distFromCam;
            hitRemote = rp;
            hitBot = null;
            hitPoint.copy(_vA);
          }
        });
      }

      if (hitRemote) {
        const chosenRemote = hitRemote as RemotePlayerActor;
        const rawDmg = spec.damage;
        const estDmg = Math.round(rawDmg * (chosenRemote.armor > 0 ? 0.68 : 1));
        chosenRemote.hitTimer = 0.2;
        this.damageDealt += estDmg;

        if (p === 0) {
          this.spawnImpactSparks(hitPoint.x, hitPoint.y, hitPoint.z, true);
        }

        this.hitMarker = 'body';
        this.hitMarkerTimer = 0.18;
        this.sound.playHitMarker(false);

        const prevRemote = remotePelletHits.get(chosenRemote.id);
        if (prevRemote) {
          prevRemote.dmg += rawDmg;
        } else {
          remotePelletHits.set(chosenRemote.id, { rp: chosenRemote, dmg: rawDmg });
        }
      } else if (hitBot) {
        const dmg = Math.round(spec.damage * (hitBot.armor > 0 ? 0.78 : 1));
        hitBot.armor = Math.max(0, hitBot.armor - dmg * 0.4);
        hitBot.health -= dmg;
        hitBot.hitTimer = 0.2;
        this.damageDealt += dmg;

        if (p === 0) {
          this.spawnImpactSparks(hitPoint.x, hitPoint.y, hitPoint.z, true);
        }

        const prevEntry = pelletHits.get(hitBot.id);
        let killedNow = false;

        if (hitBot.health <= 0) {
          this.eliminateBot(hitBot, `You (${spec.shortName})`, true);
          killedNow = true;
          this.killCount++;
          this.hitMarker = 'kill';
          this.hitMarkerTimer = 0.35;
          this.sound.playHitMarker(true);
          this.callbacks.onKillFeed(`You eliminated ${hitBot.name} (${spec.shortName})`);
          if (this.callbacks.onKillNotification) {
            this.callbacks.onKillNotification({
              id: ++this.killNotifSeq,
              victimName: hitBot.name,
              weaponName: spec.shortName,
              totalKills: this.killCount,
            });
          }
        } else {
          this.hitMarker = 'body';
          this.hitMarkerTimer = 0.18;
          this.sound.playHitMarker(false);
        }

        if (prevEntry) {
          prevEntry.dmg += dmg;
          prevEntry.killed = prevEntry.killed || killedNow;
        } else {
          pelletHits.set(hitBot.id, { bot: hitBot, dmg, killed: killedNow });
        }
      } else if (maxHitDist < spec.range && p === 0) {
        this.spawnImpactSparks(hitPoint.x, hitPoint.y, hitPoint.z, false);
      }

      this.spawnTracer(_vMuzzle, hitPoint, 0xfef08a);
    }

    if (remotePelletHits.size > 0) {
      this.camera.updateMatrixWorld();
      remotePelletHits.forEach(({ rp, dmg }) => {
        this.callbacks.onNetworkHit?.({
          targetId: rp.id,
          damage: dmg,
          weaponId: slot.weaponId,
        });
        if (this.callbacks.onDamagePopup) {
          _vA.set(rp.x, rp.y + 3.8, rp.z).project(this.camera);
          if (_vA.z < 1) {
            const xPct = Math.max(8, Math.min(92, (_vA.x * 0.5 + 0.5) * 100 + (Math.random() - 0.5) * 3));
            const yPct = Math.max(10, Math.min(85, (-_vA.y * 0.5 + 0.5) * 100));
            this.callbacks.onDamagePopup!({
              id: ++this.damagePopupSeq,
              xPct,
              yPct,
              damage: Math.round(dmg * (rp.armor > 0 ? 0.68 : 1)),
              isKill: false,
            });
          }
        }
      });
    }

    if (pelletHits.size > 0 && this.callbacks.onDamagePopup) {
      this.camera.updateMatrixWorld();
      pelletHits.forEach(({ bot, dmg, killed }) => {
        _vA.set(bot.x, bot.y + 3.8, bot.z).project(this.camera);
        if (_vA.z < 1) {
          const xPct = Math.max(8, Math.min(92, (_vA.x * 0.5 + 0.5) * 100 + (Math.random() - 0.5) * 3));
          const yPct = Math.max(10, Math.min(85, (-_vA.y * 0.5 + 0.5) * 100));
          this.callbacks.onDamagePopup!({
            id: ++this.damagePopupSeq,
            xPct,
            yPct,
            damage: dmg,
            isKill: killed,
          });
        }
      });
    }

    this.camPitch = Math.min(0.95, this.camPitch + spec.recoil);
  }

  private eliminateBot(bot: BotActor, _source: string, triggerFX = true) {
    if (!bot.alive) return;
    bot.alive = false;
    this.activeBotCount = Math.max(0, this.activeBotCount - 1);
    bot.deathAnimTimer = 0.85;
    bot.crateDropped = false;
    if (triggerFX && bot.rig.root.visible) {
      this.spawnUniqueDeathFX(bot.characterId, bot.x, bot.y, bot.z);
    }
    animateCharacterRig(bot.rig, 'dead', this.elapsedTime, { deathProgress: 0.3 });
  }

  private dropBotCrate(bot: BotActor) {
    if (bot.crateDropped) return;
    bot.crateDropped = true;
    const y = this.getSafeCharacterGroundY(bot.x, bot.y, bot.z);
    const mesh = createLootMesh('crate');
    mesh.position.set(bot.x, y + 0.1, bot.z);
    const distSq = (bot.x - this.playerX) ** 2 + (bot.z - this.playerZ) ** 2;
    mesh.visible = distSq < this.lootVisDist * this.lootVisDist;
    this.scene.add(mesh);
    const crate: LootActor = {
      id: `crate_${bot.id}_${Date.now()}`,
      category: 'crate',
      amount: 1,
      x: bot.x,
      y,
      z: bot.z,
      mesh,
      collected: false,
    };
    this.loots.push(crate);
    this.addLootToGrid(crate);
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3, color: number) {
    if (this.tracerPool.length === 0) return;
    const tr = this.tracerPool[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracerPool.length;
    tr.posAttr.setXYZ(0, from.x, from.y, from.z);
    tr.posAttr.setXYZ(1, to.x, to.y, to.z);
    tr.posAttr.needsUpdate = true;
    (tr.line.material as THREE.LineBasicMaterial).color.setHex(color);
    tr.line.visible = true;
    tr.active = true;
    tr.life = 0.07;
  }

  private spawnExplosion(x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(
      this.sharedExplosionGeo,
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
    );
    mesh.position.set(x, y + 2, z);
    this.scene.add(mesh);
    this.explosions.push({ mesh, age: 0, maxAge: 0.65 });

    const distToPlayer = Math.hypot(x - this.playerX, z - this.playerZ);
    const vol = Math.max(0.08, 1 - distToPlayer / 650);
    this.sound.playExplosion(vol);

    if (this.phase === 'playing' && distToPlayer < 38) {
      const dmg = Math.round((1 - distToPlayer / 38) * 65);
      this.applyDamageToPlayer(dmg, 'Danger Zone Artillery');
    }

    for (const b of this.bots) {
      if (!b.alive) continue;
      if (Math.hypot(x - b.x, z - b.z) < 38) {
        b.health -= 75;
        if (b.health <= 0) {
          this.eliminateBot(b, 'Red Zone', true);
          this.callbacks.onKillFeed(`${b.name} eliminated by Red Zone`);
        }
      }
    }
  }

  private applyDamageToPlayer(rawDmg: number, source: string) {
    if (this.phase !== 'playing') return;
    const mitigated = this.armor > 0 ? Math.round(rawDmg * 0.68) : rawDmg;
    this.armor = Math.max(0, this.armor - rawDmg * 0.35);
    this.health = Math.max(0, this.health - mitigated);
    this.damageFlashTimer = 0.25;

    if (this.health <= 0) {
      this.handleLocalEliminated(source);
    }
  }

  private handleLocalEliminated(source: string) {
    if (this.phase === 'gameover' || this.phase === 'victory' || this.phase === 'lobby') return;
    const aliveBots = this.activeBotCount;
    let aliveHumans = 0;
    this.remotePlayers.forEach((rp) => {
      if (rp.alive && rp.phase !== 'lobby') aliveHumans++;
    });
    this.placement = aliveBots + aliveHumans + 1;
    this.health = 0;
    this.phase = 'gameover';
    this.spawnUniqueDeathFX(this.selectedCharacterId, this.playerX, this.playerY, this.playerZ);
    animateCharacterRig(this.playerRig, 'dead', this.elapsedTime, { deathProgress: 1 });
    this.callbacks.onKillFeed(`You were eliminated by ${source}`);
    this.callbacks.onMatchEnd?.({
      placement: this.placement,
      kills: this.killCount,
      damage: this.damageDealt,
      survivedSeconds: Math.round(this.matchTimeSec),
      characterId: this.selectedCharacterId,
    });
    this.pushHudSnapshot();
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(0.05, rawDt);
      this.elapsedTime += dt;
      this.frameCount++;
      this.zoneWallMat.uniforms.uTime.value = this.elapsedTime;

      this.evaluateAutoPerformance(rawDt);
      this.updateWaterAndClouds(dt);

      if (this.phase === 'lobby') {
        this.updateLobby(dt);
      } else if (this.phase === 'warmup') {
        this.updateWarmupPhase(dt);
        this.updateBotsWarmup(dt);
      } else if (this.phase === 'plane') {
        this.updatePlanePhase(dt);
        this.updateBots(dt);
      } else if (this.phase === 'parachute') {
        this.updateParachutePhase(dt);
        this.updateBots(dt);
        this.updateSafeZone(dt);
      } else if (this.phase === 'playing' || this.phase === 'spectating') {
        this.matchTimeSec += dt;
        if (this.flightActive) {
          this.advanceTransportPlane(dt, false);
        }
        if (this.phase === 'playing') {
          this.updatePlayingPhase(dt);
          this.updateVehicles(dt);
        } else {
          this.updateSpectatingPhase(dt);
        }
        this.updateBots(dt);
        this.updateSafeZone(dt);
        this.updateDangerZone(dt);
        this.updateAirDrop(dt);
      }

      if (this.phase !== 'lobby' && this.frameCount % 6 === 0) {
        this.updateWorldCulling(false);
      }

      if (this.isMultiplayerMatch && this.phase !== 'lobby') {
        this.updateRemotePlayers(dt);
        this.networkSyncTimer += dt;
        if (this.networkSyncTimer >= 0.055 && this.callbacks.onNetworkState) {
          this.networkSyncTimer = 0;
          const activeWeaponId = this.slots[this.activeSlot]?.weaponId || this.starterWeapon;
          this.callbacks.onNetworkState({
            x: this.phase === 'plane' ? this.planeGroup.position.x : this.playerX,
            y: this.phase === 'plane' ? this.planeGroup.position.y : this.playerY,
            z: this.phase === 'plane' ? this.planeGroup.position.z : this.playerZ,
            yaw: this.playerYaw,
            pitch: this.camPitch,
            anim: this.currentAnimState,
            weaponId: activeWeaponId,
            phase: this.phase,
            health: Math.round(this.health),
            inVehicle: Boolean(this.currentVehicle),
            parachuteOpen: this.parachuteOpen,
          });
        }
      }

      this.updateFX(dt);
      if (this.phase !== 'lobby' && this.frameCount % (this.fullMapCanvas ? 4 : 8) === 0) {
        this.drawMinimap();
      }
      this.renderer.render(this.scene, this.camera);

      if (this.phase !== 'lobby') {
        this.hudSyncTimer += dt;
        if (this.hudSyncTimer >= 0.1) {
          this.hudSyncTimer = 0;
          this.pushHudSnapshot();
        }
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private updateWaterAndClouds(dt: number) {
    this.mapData.waterTexture.offset.x += dt * 0.015;
    this.mapData.waterTexture.offset.y += dt * 0.008;
    const cloudLimit = HALF_MAP + 500;
    for (const c of this.mapData.clouds) {
      c.position.x += dt * 6;
      if (c.position.x > cloudLimit) c.position.x = -cloudLimit;
    }
    if (this.phase !== 'lobby') {
      const rotors = this.mapData.windRotors;
      for (let i = 0; i < rotors.length; i++) {
        rotors[i].rotation.z += dt * 1.8;
      }
      const radars = this.mapData.radars;
      for (let i = 0; i < radars.length; i++) {
        radars[i].rotation.y += dt * 1.4;
      }
    }
  }

  private updateLobby(dt: number) {
    if (this.emoteTimer > 0) this.emoteTimer = Math.max(0, this.emoteTimer - dt);
    this.playerYaw = Math.sin(this.elapsedTime * 0.45) * 0.28;
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    const lobbyAnim: CharacterAnimState =
      this.emoteTimer > 0
        ? this.activeEmote === 'soda_toast'
          ? 'emote_soda'
          : 'emote'
        : 'idle';
    animateCharacterRig(this.playerRig, lobbyAnim, this.elapsedTime);

    // Free Fire Holographic Podium Animation: counter-rotating energy rings
    if (this.lobbyRingInner) this.lobbyRingInner.rotation.z += dt * 0.45;
    if (this.lobbyRingOuter) this.lobbyRingOuter.rotation.z -= dt * 0.32;

    // Upward floating ambient spark embers around hero
    if (this.lobbyEmbers) {
      const posAttr = this.lobbyEmbers.geometry.getAttribute('position') as THREE.BufferAttribute;
      if (posAttr) {
        for (let i = 0; i < posAttr.count; i++) {
          let py = posAttr.getY(i) + dt * 0.85;
          if (py > 3.8) {
            py = 0.5;
            const rad = 0.5 + Math.random() * 3.6;
            const ang = Math.random() * Math.PI * 2;
            posAttr.setX(i, Math.cos(ang) * rad);
            posAttr.setZ(i, Math.sin(ang) * rad);
          }
          posAttr.setY(i, py);
        }
        posAttr.needsUpdate = true;
      }
    }

    this.lobbySquadActors.forEach((actor) => {
      actor.rig.root.visible = true;
      animateCharacterRig(actor.rig, 'idle', this.elapsedTime + actor.slotIdx * 0.8);
    });

    const hasSquad = this.lobbySquadActors.size > 0;
    const camDist = hasSquad ? 11.4 : 8.4;
    const tx = this.playerX + Math.sin(this.camYaw) * Math.cos(this.camPitch) * camDist;
    const ty = this.playerY + (hasSquad ? 2.1 : 1.8) + Math.sin(this.camPitch) * -camDist * 0.5;
    const tz = this.playerZ + Math.cos(this.camYaw) * Math.cos(this.camPitch) * camDist;
    this.camera.position.lerp(_vA.set(tx, ty, tz), 1 - Math.exp(-8 * dt));
    this.camera.lookAt(this.playerX, this.playerY + 1.35, this.playerZ);
  }

  private updateWarmupPhase(dt: number) {
    this.warmupTimer -= dt;
    if (this.warmupTimer <= 0) {
      this.launchPlaneAfterWarmup();
      return;
    }

    if (this.landingTimer > 0) this.landingTimer = Math.max(0, this.landingTimer - dt);

    let forward = -this.joyY;
    let strafe = this.joyX;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) forward += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) forward -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) strafe += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) strafe -= 1;

    const mag = Math.hypot(forward, strafe);
    if (mag > 1) {
      forward /= mag;
      strafe /= mag;
    }

    const speed = this.isCrouch ? 12 : 33;
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const nextX = this.playerX + (-sinY * forward + cosY * strafe) * speed * dt;
    const nextZ = this.playerZ + (-cosY * forward - sinY * strafe) * speed * dt;
    const resolved = this.resolveHorizontalCollision(nextX, this.playerY, nextZ, 1.35);
    this.playerX = resolved.x;
    this.playerZ = resolved.z;

    const floorY = this.getSafeCharacterGroundY(this.playerX, this.playerY, this.playerZ);
    this.wasGrounded = this.isGrounded;
    if (!this.isGrounded || this.playerY > floorY + 3.4) {
      this.playerVelY -= 42 * dt;
      this.playerY += this.playerVelY * dt;
      if (this.playerY <= floorY) {
        this.playerY = floorY;
        this.playerVelY = 0;
        this.isGrounded = true;
        if (!this.wasGrounded) this.landingTimer = 0.18;
      }
    } else {
      this.playerY = THREE.MathUtils.damp(this.playerY, floorY, 28, dt);
      this.isGrounded = true;
    }

    this.playerYaw = this.camYaw;
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;

    let animState: CharacterAnimState = 'idle';
    if (!this.isGrounded) animState = this.playerVelY < -2 ? 'falling' : 'jump';
    else if (this.landingTimer > 0.08 && mag < 0.15) animState = 'landing';
    else if (this.isCrouch) animState = 'crouch';
    else if (mag > 0.15) {
      const sprintingMove = mag > 0.35;
      animState = sprintingMove ? 'sprint' : 'walk';
      this.sound.playFootstep(sprintingMove);
    }

    this.currentAnimState = animState;
    animateCharacterRig(this.playerRig, animState, this.elapsedTime, {
      aimPitch: this.camPitch,
      landingTimer: this.landingTimer,
    });
    this.updateTPSCameraWithCollision(dt, false);
  }

  private advanceTransportPlane(dt: number, playHum: boolean) {
    if (!this.flightActive) return;
    this.planeProgress += dt / this.planeDuration;
    for (const prop of this.planePropellers) {
      prop.rotation.z += dt * 28;
    }
    if (this.planeProgress < 1.12) {
      this.planeGroup.visible = true;
      this.planeGroup.position.lerpVectors(this.planeStart, this.planeEnd, Math.min(1.12, this.planeProgress));
      const dir = _vA.subVectors(this.planeEnd, this.planeStart).normalize();
      this.planeGroup.rotation.y = Math.atan2(-dir.x, -dir.z);
      this.planeGroup.position.y = this.planeStart.y + Math.sin(this.elapsedTime * 1.4) * 1.8;
      if (playHum || this.planeGroup.position.distanceTo(this.camera.position) < 620) {
        this.sound.playPlaneHum();
      }
    } else {
      this.flightActive = false;
      this.planeGroup.visible = false;
    }
  }

  private updatePlanePhase(dt: number) {
    this.advanceTransportPlane(dt, true);

    if (this.planeProgress >= 0.96) {
      this.jumpFromPlane();
      return;
    }

    const camDist = 115;
    const cx = this.planeGroup.position.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * camDist;
    const cy = this.planeGroup.position.y + 22 - Math.sin(this.camPitch) * camDist * 0.65;
    const cz = this.planeGroup.position.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * camDist;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.planeGroup.position);
  }

  private updateParachutePhase(dt: number) {
    this.matchTimeSec += dt;

    // Keep the C-130 flying onward so remaining bots can all jump out sequentially
    if (this.flightActive) {
      this.advanceTransportPlane(dt, false);
    }

    let forward = -this.joyY;
    let strafe = this.joyX;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) forward += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) forward -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) strafe += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) strafe -= 1;

    const groundTarget = this.getSafeCharacterGroundY(this.playerX, this.playerY, this.playerZ);
    const alt = this.playerY - groundTarget;

    if (!this.parachuteOpen && alt <= 125) {
      this.openParachute();
    }

    const horizSpeed = this.parachuteOpen ? 56 : 78;
    const targetFall = this.parachuteOpen ? 28 : 88 + Math.max(0, forward) * 28;
    this.fallSpeed = THREE.MathUtils.damp(this.fallSpeed, targetFall, 4, dt);

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    this.playerX += (-sinY * (forward + (this.parachuteOpen ? 0.35 : 0.15)) + cosY * strafe) * horizSpeed * dt;
    this.playerZ += (-cosY * (forward + (this.parachuteOpen ? 0.35 : 0.15)) - sinY * strafe) * horizSpeed * dt;
    this.playerY -= this.fallSpeed * dt;

    const mapLimit = HALF_MAP - 120;
    this.playerX = Math.max(-mapLimit, Math.min(mapLimit, this.playerX));
    this.playerZ = Math.max(-mapLimit, Math.min(mapLimit, this.playerZ));

    this.playerYaw = this.camYaw;
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.currentAnimState = this.parachuteOpen ? 'parachute' : 'freefall';
    animateCharacterRig(this.playerRig, this.currentAnimState, this.elapsedTime, {
      steer: strafe,
      dive: forward,
    });

    const targetFov = this.parachuteOpen ? 62 : 74;
    if (Math.abs(this.camera.fov - targetFov) > 0.2) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    const camDist = this.parachuteOpen ? 18 : 14;
    const cx = this.playerX + Math.sin(this.camYaw) * Math.cos(this.camPitch) * camDist;
    const cy = this.playerY + 5.5 - Math.sin(this.camPitch) * camDist * 0.7;
    const cz = this.playerZ + Math.cos(this.camYaw) * Math.cos(this.camPitch) * camDist;
    this.camera.position.lerp(_vA.set(cx, Math.max(groundTarget + 3, cy), cz), 1 - Math.exp(-12 * dt));
    this.camera.lookAt(this.playerX, this.playerY + 2.5, this.playerZ);

    if (this.playerY <= groundTarget + 0.4) {
      this.playerY = groundTarget;
      this.parachuteOpen = false;
      this.phase = 'playing';
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      this.isGrounded = true;
      this.wasGrounded = true;
      this.landingTimer = 0.18;
      this.refreshNearbyOccluders(true);
    }
  }

  private updateSpectatingPhase(dt: number) {
    let targetBot = this.bots[this.spectateBotIdx];
    if (!targetBot || !targetBot.alive) {
      const nextIdx = this.bots.findIndex((b) => b.alive);
      if (nextIdx === -1) return;
      this.spectateBotIdx = nextIdx;
      targetBot = this.bots[nextIdx];
    }

    this.playerX = targetBot.x;
    this.playerY = targetBot.y;
    this.playerZ = targetBot.z;
    this.refreshNearbyOccluders();
    this.updateTPSCameraWithCollision(dt, false);
  }

  private updatePlayingPhase(dt: number) {
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.playerRig.muzzleFlash.visible = false;
    }
    this.recoilAmount = THREE.MathUtils.damp(this.recoilAmount, 0, 14, dt);
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    }
    if (this.damageFlashTimer > 0) this.damageFlashTimer -= dt;
    if (this.landingTimer > 0) this.landingTimer = Math.max(0, this.landingTimer - dt);
    if (this.switchTimer > 0) this.switchTimer = Math.max(0, this.switchTimer - dt);

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        const slot = this.slots[this.activeSlot];
        if (slot) {
          const spec = WEAPONS[slot.weaponId];
          const needed = spec.magSize - slot.magAmmo;
          const transfer = Math.min(needed, slot.reserveAmmo);
          slot.magAmmo += transfer;
          slot.reserveAmmo -= transfer;
        }
      }
    }

    this.refreshNearbyOccluders();

    const { gx, gz } = this.getLootCellCoords(this.playerX, this.playerZ);
    for (let oz = -1; oz <= 1; oz++) {
      const nz = gz + oz;
      if (nz < 0 || nz >= 64) continue;
      const row = nz * 64;
      for (let ox = -1; ox <= 1; ox++) {
        const nx = gx + ox;
        if (nx < 0 || nx >= 64) continue;
        const cell = this.lootGrid[row + nx];
        for (let i = 0; i < cell.length; i++) {
          const l = cell[i];
          if (l.collected || !l.mesh.visible) continue;
          if (Math.abs(l.x - this.playerX) < 85 && Math.abs(l.z - this.playerZ) < 85 && l.mesh.children[1]) {
            l.mesh.children[1].rotation.y += dt * 1.8;
          }
        }
      }
    }

    if (this.currentVehicle) {
      const veh = this.currentVehicle;
      this.playerX = veh.x;
      this.playerY = veh.y + 1.8;
      this.playerZ = veh.z;
      this.playerRig.root.position.set(veh.x, veh.y + 1.5, veh.z);
      this.playerRig.root.rotation.y = veh.yaw;
      animateCharacterRig(this.playerRig, 'vehicle', this.elapsedTime);
      this.updateTPSCameraWithCollision(dt, true);
      return;
    }

    if (this.isVaulting) {
      this.vaultProgress += dt / this.vaultDuration;
      const p = Math.min(1, this.vaultProgress);
      this.playerX = THREE.MathUtils.lerp(this.vaultStart.x, this.vaultEnd.x, p);
      this.playerZ = THREE.MathUtils.lerp(this.vaultStart.z, this.vaultEnd.z, p);
      const baseLineY = THREE.MathUtils.lerp(this.vaultStart.y, this.vaultEnd.y, p);
      const liftH = Math.max(2.2, this.vaultPeakY - Math.min(this.vaultStart.y, this.vaultEnd.y));
      this.playerY = baseLineY + Math.sin(p * Math.PI) * liftH;

      this.playerYaw = Math.atan2(-(this.vaultEnd.x - this.vaultStart.x), -(this.vaultEnd.z - this.vaultStart.z));
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.y = this.playerYaw;
      animateCharacterRig(this.playerRig, 'vault', this.elapsedTime, {
        vaultProgress: p,
        aimPitch: this.camPitch,
      });

      if (p >= 1) {
        this.isVaulting = false;
        this.vaultProgress = 0;
        this.playerY = this.getSafeCharacterGroundY(this.playerX, this.vaultEnd.y + 1.0, this.playerZ);
        this.playerVelY = 0;
        this.isGrounded = true;
        this.landingTimer = 0.16;
      }

      this.updateTPSCameraWithCollision(dt, false);
      return;
    }

    let forward = -this.joyY;
    let strafe = this.joyX;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) forward += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) forward -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) strafe += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) strafe -= 1;

    const mag = Math.hypot(forward, strafe);
    if (mag > 1) {
      forward /= mag;
      strafe /= mag;
    }

    const speed = this.isCrouch ? 12 : this.isADS ? 14 : 33;
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);

    const nextX = this.playerX + (-sinY * forward + cosY * strafe) * speed * dt;
    const nextZ = this.playerZ + (-cosY * forward - sinY * strafe) * speed * dt;

    const resolved = this.resolveHorizontalCollision(nextX, this.playerY, nextZ, 1.35);
    this.playerX = resolved.x;
    this.playerZ = resolved.z;

    const floorY = this.getSafeCharacterGroundY(this.playerX, this.playerY, this.playerZ);

    this.wasGrounded = this.isGrounded;
    if (!this.isGrounded || this.playerY > floorY + 3.4) {
      this.playerVelY -= 42 * dt;
      this.playerY += this.playerVelY * dt;
      if (this.playerY <= floorY) {
        this.playerY = floorY;
        this.playerVelY = 0;
        this.isGrounded = true;
        if (!this.wasGrounded) this.landingTimer = 0.18;
      }
    } else {
      this.playerY = THREE.MathUtils.damp(this.playerY, floorY, 28, dt);
      this.isGrounded = true;
    }

    this.checkAutoLoot();

    this.playerYaw = this.camYaw;
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;

    if (this.emoteTimer > 0) {
      if (mag > 0.15 || this.isFiring || !this.isGrounded) {
        this.emoteTimer = 0;
      } else {
        this.emoteTimer = Math.max(0, this.emoteTimer - dt);
      }
    }

    let animState: CharacterAnimState = 'idle';
    if (!this.isGrounded) animState = this.playerVelY < -2 ? 'falling' : 'jump';
    else if (this.landingTimer > 0.08 && mag < 0.15) animState = 'landing';
    else if (this.isCrouch) animState = 'crouch';
    else if (mag > 0.15) {
      const sprintingMove = !this.isADS && mag > 0.35;
      animState = sprintingMove ? 'sprint' : 'walk';
      this.sound.playFootstep(sprintingMove);
    } else if (this.emoteTimer > 0) {
      animState = this.activeEmote === 'soda_toast' ? 'emote_soda' : 'emote';
    }

    this.currentAnimState = animState;
    animateCharacterRig(this.playerRig, animState, this.elapsedTime, {
      recoil: this.recoilAmount,
      reloading: this.isReloading,
      aimPitch: this.camPitch,
      switchProgress: this.switchTimer > 0 ? this.switchTimer / 0.28 : 0,
      hitTimer: this.damageFlashTimer,
      landingTimer: this.landingTimer,
    });

    if (this.isFiring || this.isADS) {
      this.applySubtleAimAssist(dt);
    }

    this.tryShootPlayerWeapon();
    this.updateTPSCameraWithCollision(dt, false);
  }

  private applySubtleAimAssist(dt: number) {
    const eyeH = this.isCrouch ? 2.4 : 3.4;
    const shoulderRight = this.isADS ? 1.15 : 1.55;
    const cosY = Math.cos(this.camYaw);
    const sinY = Math.sin(this.camYaw);
    const pivotX = this.playerX + cosY * shoulderRight;
    const pivotY = this.playerY + eyeH;
    const pivotZ = this.playerZ - sinY * shoulderRight;

    let bestScore = 0.15;
    let bestDeltaYaw = 0;
    let bestDeltaPitch = 0;
    let bestBot: BotActor | null = null;
    let bestDist = 0;

    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive) continue;
      const dx = b.x - pivotX;
      const dz = b.z - pivotZ;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist > 135 || horizDist < 2.5) continue;

      const dy = b.y + 2.5 - pivotY;
      const desiredYaw = Math.atan2(-dx, -dz);
      let deltaYaw = desiredYaw - this.camYaw;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

      const desiredPitch = Math.atan2(dy, horizDist);
      const deltaPitch = desiredPitch - this.camPitch;
      const angErr = Math.hypot(deltaYaw, deltaPitch);

      if (angErr < bestScore) {
        bestScore = angErr;
        bestDeltaYaw = deltaYaw;
        bestDeltaPitch = deltaPitch;
        bestBot = b;
        bestDist = Math.hypot(dx, dy, dz);
      }
    }

    if (bestBot) {
      _vC.set(pivotX, pivotY, pivotZ);
      _vD.set(bestBot.x, bestBot.y + 2.5, bestBot.z);
      _rayDir.subVectors(_vD, _vC).normalize();
      this.camRaycaster.set(_vC, _rayDir);
      this.camRaycaster.near = 0.2;
      this.camRaycaster.far = bestDist;
      const blocked =
        this.nearbyCamOccluders.length > 0 &&
        this.camRaycaster.intersectObjects(this.nearbyCamOccluders, true).length > 0;
      if (!blocked) {
        const pull = Math.min(1, (this.isFiring ? 6.5 : 3.2) * dt);
        this.camYaw += bestDeltaYaw * pull;
        this.camPitch = Math.max(-1.25, Math.min(0.95, this.camPitch + bestDeltaPitch * pull));
      }
    }
  }

  private updateTPSCameraWithCollision(dt: number, inVehicle: boolean) {
    const targetFov = this.isADS ? 38 : inVehicle ? 66 : 60;
    if (Math.abs(this.camera.fov - targetFov) > 0.15) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 12, dt);
      this.camera.updateProjectionMatrix();
    }

    const eyeH = inVehicle ? 4.8 : this.isCrouch ? 2.4 : 3.4;
    const shoulderRight = inVehicle ? 0 : this.isADS ? 1.15 : 1.55;
    const idealDist = inVehicle ? 25 : this.isADS ? 4.8 : 11.5;

    const cosY = Math.cos(this.camYaw);
    const sinY = Math.sin(this.camYaw);

    const pivotX = this.playerX + cosY * shoulderRight;
    const pivotY = this.playerY + eyeH;
    const pivotZ = this.playerZ - sinY * shoulderRight;

    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    _rayDir.set(sinY * cosP, -sinP, cosY * cosP).normalize();

    let closestDist = idealDist;
    if (this.nearbyCamOccluders.length > 0) {
      const probes = [0, -0.55, 0.55];
      _perp.set(cosY, 0, -sinY);

      for (let p = 0; p < probes.length; p++) {
        _vB.set(
          this.playerX + _perp.x * (shoulderRight * 0.5 + probes[p]),
          pivotY,
          this.playerZ + _perp.z * (shoulderRight * 0.5 + probes[p])
        );
        this.camRaycaster.set(_vB, _rayDir);
        this.camRaycaster.near = 0.2;
        this.camRaycaster.far = idealDist + 1.0;

        const hits = this.camRaycaster.intersectObjects(this.nearbyCamOccluders, true);
        if (hits.length > 0) {
          const safeDist = Math.max(1.45, hits[0].distance - 0.9);
          if (safeDist < closestDist) closestDist = safeDist;
        }
      }
    }

    const dampSpeed = closestDist < this.currentCamDist ? 26 : 8;
    this.currentCamDist = THREE.MathUtils.damp(this.currentCamDist, closestDist, dampSpeed, dt);

    const camX = pivotX + _rayDir.x * this.currentCamDist;
    let camY = pivotY + _rayDir.y * this.currentCamDist;
    const camZ = pivotZ + _rayDir.z * this.currentCamDist;

    const terrainFloor = getExactTerrainSurfaceY(camX, camZ) + 1.1;
    if (camY < terrainFloor) camY = terrainFloor;

    this.camera.position.set(camX, camY, camZ);

    const lookDist = 45;
    this.camera.lookAt(
      pivotX - _rayDir.x * lookDist,
      pivotY - _rayDir.y * lookDist,
      pivotZ - _rayDir.z * lookDist
    );
  }

  private updateVehicles(dt: number) {
    if (!this.currentVehicle) return;
    const veh = this.currentVehicle;
    const spec = VEHICLE_SPECS[veh.type];

    let throttle = this.gasInput || this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0;
    const brake = this.brakeInput || this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0;
    let steer = this.steerInput;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) steer -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) steer += 1;

    if (Math.abs(this.joyY) > 0.2 && throttle === 0 && brake === 0) {
      throttle = -this.joyY;
    }
    if (Math.abs(this.joyX) > 0.15 && steer === 0) {
      steer = this.joyX;
    }

    const maxSpd = this.nitroInput ? spec.maxSpeed * 1.55 : spec.maxSpeed;
    const accel = this.nitroInput ? spec.accel * 1.6 : spec.accel;

    if (throttle > 0) {
      veh.speed += accel * throttle * dt;
    } else if (brake > 0) {
      veh.speed -= accel * 1.15 * dt;
    } else {
      veh.speed = THREE.MathUtils.damp(veh.speed, 0, 2.2, dt);
    }

    veh.speed = Math.max(-spec.maxSpeed * 0.4, Math.min(maxSpd, veh.speed));

    if (this.nitroInput && Math.abs(veh.speed) > 5) {
      this.emitPooledParticle(
        veh.x - Math.sin(veh.yaw) * 3,
        veh.y + 0.8,
        veh.z - Math.cos(veh.yaw) * 3,
        (Math.random() - 0.5) * 6,
        2 + Math.random() * 4,
        (Math.random() - 0.5) * 6,
        0xf97316,
        0.8,
        0.1,
        0.4,
        8
      );
    }

    if (Math.abs(veh.speed) > 1.5) {
      const dirSign = veh.speed >= 0 ? 1 : -1;
      veh.yaw -= steer * spec.turnSpeed * dirSign * Math.min(1, Math.abs(veh.speed) / 25) * dt;
      this.sound.playVehicleEngine(Math.abs(veh.speed) / spec.maxSpeed);
    }

    const nextX = veh.x - Math.sin(veh.yaw) * veh.speed * dt;
    const nextZ = veh.z - Math.cos(veh.yaw) * veh.speed * dt;
    const res = this.resolveHorizontalCollision(nextX, veh.y, nextZ, spec.radius * 0.6);

    if (Math.hypot(res.x - nextX, res.z - nextZ) > 0.3 && Math.abs(veh.speed) > 25) {
      veh.health = Math.max(0, veh.health - Math.abs(veh.speed) * 1.2);
      veh.speed *= -0.25;
      if (veh.health <= 0) {
        this.spawnExplosion(veh.x, veh.y, veh.z);
        veh.model.group.visible = false;
        this.exitVehicle();
        return;
      }
    }

    veh.x = res.x;
    veh.z = res.z;
    veh.y = getWalkableFloorHeight(
      veh.x,
      veh.y,
      veh.z,
      this.mapData.climbableBuildings,
      0,
      this.mapData.buildingGrid,
      this.mapData.walkPlatforms,
      this.mapData.walkRamps
    );
    veh.model.group.position.set(veh.x, veh.y, veh.z);
    veh.model.group.rotation.y = veh.yaw;

    const spin = veh.speed * dt * 0.7;
    for (const w of veh.model.wheels) {
      w.rotation.x -= spin;
    }
  }

  private botCollectNearbyLoot(b: BotActor) {
    const { gx, gz } = this.getLootCellCoords(b.x, b.z);
    for (let oz = -1; oz <= 1; oz++) {
      const nz = gz + oz;
      if (nz < 0 || nz >= 64) continue;
      const row = nz * 64;
      for (let ox = -1; ox <= 1; ox++) {
        const nx = gx + ox;
        if (nx < 0 || nx >= 64) continue;
        const cell = this.lootGrid[row + nx];
        for (let i = 0; i < cell.length; i++) {
          const l = cell[i];
          if (l.collected || l.falling) continue;
          if (Math.abs(l.x - b.x) > 4.8 || Math.abs(l.z - b.z) > 4.8 || Math.abs(l.y - b.y) > 4.5) continue;

          if (l.category === 'weapon' && l.weaponId && !b.hasWeapon) {
            l.collected = true;
            l.mesh.visible = false;
            b.hasWeapon = true;
            b.weaponId = l.weaponId;
            b.state = 'roam';
            b.targetLootId = null;
            setRigWeaponSpec(b.rig, l.weaponId);
            return;
          } else if (l.category === 'armor' && b.armor < l.amount) {
            l.collected = true;
            l.mesh.visible = false;
            b.armor = l.amount;
          } else if (l.category === 'medkit' && b.health < 85) {
            l.collected = true;
            l.mesh.visible = false;
            b.health = Math.min(100, b.health + 45);
          }
        }
      }
    }
  }

  private findNearestWeaponForBot(b: BotActor): LootActor | null {
    let best: LootActor | null = null;
    let bestD = 320;
    const { gx, gz } = this.getLootCellCoords(b.x, b.z);
    for (let oz = -2; oz <= 2; oz++) {
      const nz = gz + oz;
      if (nz < 0 || nz >= 64) continue;
      const row = nz * 64;
      for (let ox = -2; ox <= 2; ox++) {
        const nx = gx + ox;
        if (nx < 0 || nx >= 64) continue;
        const cell = this.lootGrid[row + nx];
        for (let i = 0; i < cell.length; i++) {
          const l = cell[i];
          if (l.collected || l.category !== 'weapon') continue;
          if (Math.abs(l.x - b.x) > bestD || Math.abs(l.z - b.z) > bestD) continue;
          const floorPenalty = Math.abs(l.y - b.y) > 5 ? 90 : 0;
          const d = Math.hypot(l.x - b.x, l.z - b.z) + floorPenalty;
          if (d < bestD) {
            bestD = d;
            best = l;
          }
        }
      }
    }
    return best;
  }

  private updateBotsWarmup(dt: number) {
    const maxWarmVis = Math.min(this.botVisDist, this.autoPerfTier > 0 ? 110 : 165);
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive) continue;

      const distPlayer = Math.hypot(b.x - this.playerX, b.z - this.playerZ);
      const isVisible = distPlayer < maxWarmVis;
      if (b.rig.root.visible !== isVisible) b.rig.root.visible = isVisible;
      if (distPlayer > 65 && (this.frameCount + i) % 3 !== 0) continue;
      const stepDt = distPlayer > 65 ? Math.min(0.15, dt * 3) : dt;

      const dx = b.targetX - b.x;
      const dz = b.targetZ - b.z;
      const d = Math.hypot(dx, dz);
      if (d < 8) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 16 + Math.sqrt(Math.random()) * 145;
        b.targetX = SPAWN_ISLAND.cx + Math.cos(ang) * rad;
        b.targetZ = SPAWN_ISLAND.cz + Math.sin(ang) * rad;
      } else {
        b.yaw = Math.atan2(-dx, -dz);
        const moved = this.resolveHorizontalCollision(
          b.x + (dx / d) * 14 * stepDt,
          b.y,
          b.z + (dz / d) * 14 * stepDt,
          1.25
        );
        b.x = moved.x;
        b.z = moved.z;
      }

      const groundY = this.getSafeCharacterGroundY(b.x, b.y, b.z);
      const hop = Math.max(0, Math.sin(this.elapsedTime * 2.5 + i * 1.7)) * (i % 5 === 0 ? 1.6 : 0);
      b.y = THREE.MathUtils.damp(b.y, groundY + hop, 20, stepDt);
      if (isVisible) {
        b.rig.root.position.set(b.x, b.y, b.z);
        b.rig.root.rotation.y = b.yaw;
        animateCharacterRig(b.rig, hop > 0.4 ? 'jump' : 'run', this.elapsedTime + i, {
          hasWeapon: false,
        });
      }
    }
  }

  private updateBots(dt: number) {
    const diffAccuracy = this.difficulty === 'hard' ? 0.34 : this.difficulty === 'normal' ? 0.2 : 0.1;
    const diffSpeed = this.difficulty === 'hard' ? 21 : this.difficulty === 'normal' ? 17 : 14;
    const animMaxDist = Math.min(180, this.botVisDist);

    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];

      // Handle unique death animation countdown -> drop Loot Box at end!
      if (!b.alive) {
        if (b.deathAnimTimer > 0) {
          b.deathAnimTimer -= dt;
          if (b.rig.root.visible) {
            const progress = 1 - Math.max(0, b.deathAnimTimer / 0.85);
            b.y = this.getSafeCharacterGroundY(b.x, b.y, b.z);
            b.rig.root.position.set(b.x, b.y, b.z);
            animateCharacterRig(b.rig, 'dead', this.elapsedTime, { deathProgress: progress });
          }
          if (b.deathAnimTimer <= 0) {
            this.dropBotCrate(b);
          }
        }
        continue;
      }

      if (b.state === 'in_plane') {
        if (this.flightActive && this.planeProgress >= b.jumpDelay) {
          b.state = 'freefall';
          b.x = this.planeGroup.position.x + (Math.random() - 0.5) * 20;
          b.y = this.planeGroup.position.y - 6;
          b.z = this.planeGroup.position.z + (Math.random() - 0.5) * 20;
        } else if (!this.flightActive) {
          // Plane already finished its entire route across the island; deploy any stragglers near end path
          b.state = 'freefall';
          b.x = this.planeEnd.x + (Math.random() - 0.5) * 40;
          b.y = this.planeEnd.y - 8;
          b.z = this.planeEnd.z + (Math.random() - 0.5) * 40;
        }
        continue;
      }

      if (b.state === 'freefall' || b.state === 'parachute') {
        const gY = this.getSafeCharacterGroundY(b.x, b.y, b.z);
        if (b.state === 'freefall' && b.y - gY < 125) {
          b.state = 'parachute';
        }
        const fallSpd = b.state === 'parachute' ? 28 : 82;
        const dx = b.targetX - b.x;
        const dz = b.targetZ - b.z;
        const d = Math.hypot(dx, dz) || 1;
        b.x += (dx / d) * 42 * dt;
        b.z += (dz / d) * 42 * dt;
        b.y -= fallSpd * dt;
        b.yaw = Math.atan2(-dx, -dz);

        const distAir = Math.hypot(b.x - this.playerX, b.z - this.playerZ);
        const airVisible = this.phase !== 'plane' && distAir < this.botVisDist;
        if (b.rig.root.visible !== airVisible) b.rig.root.visible = airVisible;
        if (airVisible) {
          b.rig.root.position.set(b.x, b.y, b.z);
          b.rig.root.rotation.y = b.yaw;
          animateCharacterRig(b.rig, b.state, this.elapsedTime);
        }

        if (b.y <= gY + 0.3) {
          b.y = gY;
          b.state = 'looting';
          b.lootSearchTimer = 0;
          b.targetLootId = null;
        }
        continue;
      }

      const distPlayer = Math.hypot(b.x - this.playerX, b.z - this.playerZ);
      const isVisible = distPlayer < this.botVisDist;
      if (b.rig.root.visible !== isVisible) b.rig.root.visible = isVisible;

      let stepDt = dt;
      if (distPlayer > 240) {
        if ((this.frameCount + i) % 8 !== 0) continue;
        stepDt = Math.min(0.24, dt * 8);
      } else if (distPlayer > 110) {
        if ((this.frameCount + i) % 3 !== 0) continue;
        stepDt = Math.min(0.15, dt * 3);
      }

      if (b.hitTimer > 0) b.hitTimer -= stepDt;

      const distZone = Math.hypot(b.x - this.curZoneX, b.z - this.curZoneZ);
      if (distZone > this.curZoneR) {
        b.health -= ZONE_PHASES[this.zonePhaseIdx].dps * stepDt;
        if (b.health <= 0) {
          this.eliminateBot(b, 'Safe Zone', isVisible);
          this.callbacks.onKillFeed(`${b.name} eliminated outside Safe Zone`);
          continue;
        }
        b.targetX = this.curZoneX + (Math.random() - 0.5) * this.curZoneR * 0.4;
        b.targetZ = this.curZoneZ + (Math.random() - 0.5) * this.curZoneR * 0.4;
      }

      this.botCollectNearbyLoot(b);

      let engaging = false;
      if (!b.hasWeapon) {
        b.lootSearchTimer += stepDt;
        let targetLoot = b.targetLootId
          ? this.loots.find((l) => l.id === b.targetLootId && !l.collected)
          : null;
        if (!targetLoot) {
          targetLoot = this.findNearestWeaponForBot(b);
          if (targetLoot) {
            b.targetLootId = targetLoot.id;
            b.targetX = targetLoot.x;
            b.targetZ = targetLoot.z;
          } else {
            const poi = POIS[(i + Math.floor(b.lootSearchTimer)) % POIS.length];
            b.targetX = poi.x;
            b.targetZ = poi.z;
          }
        }

        const dx = b.targetX - b.x;
        const dz = b.targetZ - b.z;
        const d = Math.hypot(dx, dz) || 1;
        b.yaw = Math.atan2(-dx, -dz);
        const moveSpd = diffSpeed * 1.18;
        const moved = this.resolveHorizontalCollision(
          b.x + (dx / d) * moveSpd * stepDt,
          b.y,
          b.z + (dz / d) * moveSpd * stepDt,
          1.25
        );
        b.x = moved.x;
        b.z = moved.z;

        if (b.lootSearchTimer > 18) {
          b.hasWeapon = true;
          b.weaponId = 'ump45';
          b.state = 'roam';
          setRigWeaponSpec(b.rig, 'ump45');
        }
      } else if (this.phase === 'playing' && distPlayer < 165 && Math.abs(b.y - this.playerY) < 28) {
        engaging = true;
        const dx = this.playerX - b.x;
        const dz = this.playerZ - b.z;
        b.yaw = Math.atan2(-dx, -dz);

        const sx = Math.cos(b.yaw) * b.strafeDir;
        const sz = -Math.sin(b.yaw) * b.strafeDir;
        const moved = this.resolveHorizontalCollision(
          b.x + sx * 9 * stepDt,
          b.y,
          b.z + sz * 9 * stepDt,
          1.3
        );
        b.x = moved.x;
        b.z = moved.z;

        b.shootCooldown -= stepDt;
        if (b.shootCooldown <= 0) {
          b.shootCooldown = 0.55 + Math.random() * 0.7;
          this.sound.playShoot(b.weaponId, Math.max(0.15, 1 - distPlayer / 180));
          _vC.set(b.x, b.y + 3.2, b.z);
          _vD.set(this.playerX, this.playerY + 2.8, this.playerZ);
          this.spawnTracer(_vC, _vD, 0xf87171);

          _rayDir.subVectors(_vD, _vC).normalize();
          this.camRaycaster.set(_vC, _rayDir);
          this.camRaycaster.far = distPlayer;
          const blocked =
            this.nearbyCamOccluders.length > 0 &&
            this.camRaycaster.intersectObjects(this.nearbyCamOccluders, true).length > 0;
          if (!blocked && Math.random() < diffAccuracy) {
            this.applyDamageToPlayer(8, b.name);
          }
        }
      } else {
        const dx = b.targetX - b.x;
        const dz = b.targetZ - b.z;
        const d = Math.hypot(dx, dz);
        if (d < 12) {
          const angle = Math.random() * Math.PI * 2;
          const r = Math.random() * Math.max(80, this.curZoneR * 0.75);
          b.targetX = this.curZoneX + Math.cos(angle) * r;
          b.targetZ = this.curZoneZ + Math.sin(angle) * r;
        } else {
          b.yaw = Math.atan2(-dx, -dz);
          const moved = this.resolveHorizontalCollision(
            b.x + (dx / d) * diffSpeed * stepDt,
            b.y,
            b.z + (dz / d) * diffSpeed * stepDt,
            1.3
          );
          b.x = moved.x;
          b.z = moved.z;
        }
      }

      // FIXED GROUNDING: Exact road/bridge/building slab/terrain triangle grounding so bots NEVER sink into ground!
      const targetGroundY = this.getSafeCharacterGroundY(b.x, b.y, b.z);
      b.y = THREE.MathUtils.damp(b.y, targetGroundY, 22, stepDt);
      if (b.y < targetGroundY) b.y = targetGroundY;

      if (isVisible) {
        b.rig.root.position.set(b.x, b.y, b.z);
        b.rig.root.rotation.y = b.yaw;
        if (distPlayer < animMaxDist) {
          animateCharacterRig(b.rig, engaging ? 'walk' : b.hasWeapon ? 'run' : 'sprint', this.elapsedTime + i, {
            hasWeapon: b.hasWeapon,
            hitTimer: b.hitTimer,
          });
        }
      }
    }

    // Background bot-vs-bot encounters paced for 120 bots over the 12km world
    if ((this.phase === 'playing' || this.phase === 'spectating') && this.frameCount % 180 === 0) {
      const aliveDeployed: BotActor[] = [];
      for (let i = 0; i < this.bots.length; i++) {
        const b = this.bots[i];
        if (b.alive && b.state !== 'in_plane') aliveDeployed.push(b);
      }
      const encounterChance = aliveDeployed.length > 65 ? 0.85 : aliveDeployed.length > 25 ? 0.68 : 0.45;
      if (aliveDeployed.length > 2 && Math.random() < encounterChance) {
        const victim = aliveDeployed[Math.floor(Math.random() * aliveDeployed.length)];
        const killer = aliveDeployed[Math.floor(Math.random() * aliveDeployed.length)];
        if (victim.id !== killer.id && Math.hypot(victim.x - this.playerX, victim.z - this.playerZ) > 240) {
          killer.kills++;
          this.eliminateBot(victim, killer.name, false);
          this.callbacks.onKillFeed(`${killer.name} eliminated ${victim.name}`);
        }
      }
      if (this.activeBotCount === 0 && this.phase === 'playing') {
        if (this.isMultiplayerMatch) {
          this.checkMultiplayerVictory();
        } else {
          this.placement = 1;
          this.phase = 'victory';
          this.sound.playVictory();
          this.callbacks.onMatchEnd?.({
            placement: 1,
            kills: this.killCount,
            damage: this.damageDealt,
            survivedSeconds: Math.round(this.matchTimeSec),
            characterId: this.selectedCharacterId,
          });
          this.pushHudSnapshot();
        }
      }
    }
  }

  private updateAirDrop(dt: number) {
    // Animate Supply Cargo Plane flyby overhead when Air Drop arrives
    if (this.supplyFlybyTimer > 0) {
      this.supplyFlybyTimer = Math.max(0, this.supplyFlybyTimer - dt);
      const t = 1 - this.supplyFlybyTimer / this.supplyFlybyDuration;
      this.planeGroup.visible = true;
      this.planeGroup.position.lerpVectors(this.supplyFlybyStart, this.supplyFlybyEnd, t);
      const dir = _vA.subVectors(this.supplyFlybyEnd, this.supplyFlybyStart).normalize();
      this.planeGroup.rotation.y = Math.atan2(-dir.x, -dir.z);
      for (const prop of this.planePropellers) {
        prop.rotation.z += dt * 30;
      }
      if (this.planeGroup.position.distanceTo(this.camera.position) < 620) {
        this.sound.playPlaneHum();
      }
      if (this.supplyFlybyTimer <= 0 && !this.flightActive) {
        this.planeGroup.visible = false;
      }
    }

    if (this.activeAirDrop && this.activeAirDrop.falling) {
      this.activeAirDrop.y -= 16 * dt;
      if (this.activeAirDrop.y <= (this.activeAirDrop.targetY ?? 12)) {
        this.activeAirDrop.y = this.activeAirDrop.targetY ?? 12;
        this.activeAirDrop.falling = false;
      }
      this.activeAirDrop.mesh.position.y = this.activeAirDrop.y;
      return;
    }

    if (!this.activeAirDrop && !this.flightActive) {
      this.airDropSpawnTimer -= dt;
      if (this.airDropSpawnTimer <= 0) {
        this.airDropSpawnTimer = 60;
        let ax = this.curZoneX;
        let az = this.curZoneZ;
        for (let attempt = 0; attempt < 12; attempt++) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * Math.max(140, this.curZoneR * 0.55);
          const cx = this.curZoneX + Math.cos(a) * r;
          const cz = this.curZoneZ + Math.sin(a) * r;
          if (!isWaterPoint(cx, cz) && getExactTerrainSurfaceY(cx, cz) > 3) {
            ax = cx;
            az = cz;
            break;
          }
        }
        const targetY = this.getSafeCharacterGroundY(ax, 320, az);
        const startY = Math.max(460, targetY + 260);
        const mesh = createLootMesh('airdrop');
        mesh.position.set(ax, startY, az);
        this.scene.add(mesh);

        const drop: LootActor = {
          id: `airdrop_${Date.now()}`,
          category: 'airdrop',
          amount: 1,
          x: ax,
          y: startY,
          z: az,
          mesh,
          collected: false,
          falling: true,
          targetY,
        };
        this.loots.push(drop);
        this.addLootToGrid(drop);
        this.activeAirDrop = drop;

        // Fly C-130 supply plane high over the drop coordinates
        const flyAngle = Math.random() * Math.PI * 2;
        const fx = Math.cos(flyAngle);
        const fz = Math.sin(flyAngle);
        const flyY = Math.max(680, targetY + 420);
        this.supplyFlybyStart.set(ax - fx * 2600, flyY, az - fz * 2600);
        this.supplyFlybyEnd.set(ax + fx * 2600, flyY, az + fz * 2600);
        this.supplyFlybyTimer = this.supplyFlybyDuration;
        this.planeGroup.visible = true;
        this.planeGroup.position.copy(this.supplyFlybyStart);

        this.sound.playAirDropIncoming();
        this.callbacks.onKillFeed(`Supply Air Drop is coming (${this.getTargetLocationLabel(ax, az)})!`);
      }
    }
  }

  private pickRandomFinalZoneAnchor() {
    const rng = this.matchRng;
    let chosenX = 0;
    let chosenZ = 0;
    let found = false;

    for (let attempt = 0; attempt < 48; attempt++) {
      const useSunsetBay = rng() < 0.12;
      let fx: number;
      let fz: number;
      if (useSunsetBay) {
        const r = Math.sqrt(rng()) * 400;
        const a = rng() * Math.PI * 2;
        fx = Math.cos(a) * r;
        fz = 5350 + Math.sin(a) * r;
      } else {
        const r = Math.sqrt(rng()) * (ISLAND_RADIUS - 320);
        const a = rng() * Math.PI * 2;
        fx = Math.cos(a) * r;
        fz = Math.sin(a) * r;
      }
      const isl = getIsland(fx, fz);
      if (!isl || isl.warmup) continue;
      if (isWaterPoint(fx, fz) || isReservedSpot(fx, fz)) continue;
      const groundH = getExactTerrainSurfaceY(fx, fz);
      if (groundH < 4.5 || groundH > 460) continue;
      if (
        !this.isMultiplayerMatch &&
        this.lastFinalZoneX < 90000 &&
        Math.hypot(fx - this.lastFinalZoneX, fz - this.lastFinalZoneZ) < 1100
      ) {
        continue;
      }
      chosenX = fx;
      chosenZ = fz;
      found = true;
      break;
    }

    if (!found) {
      const safePois = POIS.filter(
        (p) =>
          p.name !== 'Mount Ember' &&
          p.name !== 'Mt. Everpeak' &&
          (this.isMultiplayerMatch ||
            this.lastFinalZoneX >= 90000 ||
            Math.hypot(p.x - this.lastFinalZoneX, p.z - this.lastFinalZoneZ) >= 900)
      );
      const pool = safePois.length > 0 ? safePois : POIS;
      const pick = pool[Math.floor(rng() * pool.length)];
      chosenX = pick.x + (rng() - 0.5) * 180;
      chosenZ = pick.z + (rng() - 0.5) * 180;
    }

    this.finalZoneX = chosenX;
    this.finalZoneZ = chosenZ;
    this.lastFinalZoneX = chosenX;
    this.lastFinalZoneZ = chosenZ;
  }

  private computeNextSafeZoneTarget(
    curX: number,
    curZ: number,
    curR: number,
    nextR: number,
    isFinalPhase: boolean
  ): { x: number; z: number } {
    const rng = this.matchRng;
    const maxFromCur = Math.max(0, curR - nextR);
    const marginToFinal = Math.max(0, nextR - 55);
    const tBias = isFinalPhase ? 1.0 : 0.48 + rng() * 0.34;
    const jitter = isFinalPhase ? 0 : nextR * 0.28;

    let cx = THREE.MathUtils.lerp(curX, this.finalZoneX, tBias) + (rng() - 0.5) * jitter;
    let cz = THREE.MathUtils.lerp(curZ, this.finalZoneZ, tBias) + (rng() - 0.5) * jitter;

    const dfx = cx - this.finalZoneX;
    const dfz = cz - this.finalZoneZ;
    const df = Math.hypot(dfx, dfz);
    if (df > marginToFinal && df > 0.001) {
      cx = this.finalZoneX + (dfx / df) * marginToFinal;
      cz = this.finalZoneZ + (dfz / df) * marginToFinal;
    }

    const dcx = cx - curX;
    const dcz = cz - curZ;
    const dc = Math.hypot(dcx, dcz);
    if (dc > maxFromCur && dc > 0.001) {
      const fx = this.finalZoneX - curX;
      const fz = this.finalZoneZ - curZ;
      const dfCur = Math.hypot(fx, fz);
      if (dfCur > 0.001) {
        const step = Math.min(maxFromCur, dfCur);
        cx = curX + (fx / dfCur) * step;
        cz = curZ + (fz / dfCur) * step;
      } else {
        cx = curX + (dcx / dc) * maxFromCur;
        cz = curZ + (dcz / dc) * maxFromCur;
      }
    }

    return { x: cx, z: cz };
  }

  private updateSafeZone(dt: number) {
    const cfg = ZONE_PHASES[this.zonePhaseIdx];
    if (!this.zoneShrinking) {
      this.zoneWaitTimer -= dt;
      if (this.zoneWaitTimer <= 0) {
        this.zoneShrinking = true;
        this.zoneShrinkProgress = 0;
        this.startZoneX = this.curZoneX;
        this.startZoneZ = this.curZoneZ;
        this.startZoneR = this.curZoneR;
        this.sound.playZoneWarning();
      }
    } else {
      this.zoneShrinkProgress += dt / cfg.shrinkSec;
      const t = Math.min(1, this.zoneShrinkProgress);
      this.curZoneX = THREE.MathUtils.lerp(this.startZoneX, this.targetZoneX, t);
      this.curZoneZ = THREE.MathUtils.lerp(this.startZoneZ, this.targetZoneZ, t);
      this.curZoneR = THREE.MathUtils.lerp(this.startZoneR, this.targetZoneR, t);

      if (t >= 1) {
        this.zoneShrinking = false;
        if (this.zonePhaseIdx < ZONE_PHASES.length - 1) {
          this.zonePhaseIdx++;
          const nextCfg = ZONE_PHASES[this.zonePhaseIdx];
          this.zoneWaitTimer = nextCfg.waitSec;
          const isFinalPhase = this.zonePhaseIdx === ZONE_PHASES.length - 1;
          const nextTarget = this.computeNextSafeZoneTarget(
            this.curZoneX,
            this.curZoneZ,
            this.curZoneR,
            nextCfg.radius,
            isFinalPhase
          );
          this.targetZoneX = nextTarget.x;
          this.targetZoneZ = nextTarget.z;
          this.targetZoneR = nextCfg.radius;
        } else {
          this.zoneWaitTimer = 999;
        }
      }
    }

    this.zoneWallMesh.position.set(this.curZoneX, 420, this.curZoneZ);
    this.zoneWallMesh.scale.set(this.curZoneR, 1, this.curZoneR);

    if (this.phase === 'playing') {
      const dist = Math.hypot(this.playerX - this.curZoneX, this.playerZ - this.curZoneZ);
      if (dist > this.curZoneR) {
        this.zoneDamageTick += dt;
        if (this.zoneDamageTick >= 1.0) {
          this.zoneDamageTick = 0;
          this.applyDamageToPlayer(Math.ceil(cfg.dps), 'Playzone');
        }
      }
    }
  }

  private updateDangerZone(dt: number) {
    this.dangerZoneTimer -= dt;
    if (!this.dangerZoneActive && !this.dangerZoneWarning) {
      this.dangerZoneWallMesh.visible = false;
      this.dangerZoneRingMesh.visible = false;
      if (this.dangerZoneTimer <= 0) {
        this.dangerZoneWarning = true;
        this.dangerZoneTimer = 8;
        const angle = Math.random() * Math.PI * 2;
        const r = Math.random() * Math.max(120, this.curZoneR * 0.65);
        this.dangerX = this.curZoneX + Math.cos(angle) * r;
        this.dangerZ = this.curZoneZ + Math.sin(angle) * r;
        this.dangerR = 175;
        this.sound.playDangerZoneSiren();
        this.callbacks.onKillFeed(`Danger Zone is coming at ${this.getTargetLocationLabel(this.dangerX, this.dangerZ)}!`);
      }
    } else if (this.dangerZoneWarning) {
      if (this.dangerZoneTimer <= 0) {
        this.dangerZoneWarning = false;
        this.dangerZoneActive = true;
        this.dangerZoneTimer = 12;
        this.dangerShellTimer = 0.2;
      }
    } else if (this.dangerZoneActive) {
      this.dangerShellTimer -= dt;
      if (this.dangerShellTimer <= 0) {
        this.dangerShellTimer = 0.9 + Math.random() * 0.7;
        const a = Math.random() * Math.PI * 2;
        const rad = Math.random() * this.dangerR;
        const ex = this.dangerX + Math.cos(a) * rad;
        const ez = this.dangerZ + Math.sin(a) * rad;
        this.spawnExplosion(ex, getExactTerrainSurfaceY(ex, ez), ez);
      }
      if (this.dangerZoneTimer <= 0) {
        this.dangerZoneActive = false;
        this.dangerZoneTimer = 35;
      }
    }

    if (this.dangerZoneWarning || this.dangerZoneActive) {
      const groundY = getExactTerrainSurfaceY(this.dangerX, this.dangerZ);
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTime * 6.5);
      this.dangerZoneWallMesh.visible = true;
      this.dangerZoneWallMesh.position.set(this.dangerX, groundY + 110, this.dangerZ);
      this.dangerZoneWallMesh.scale.set(this.dangerR, 1, this.dangerR);
      (this.dangerZoneWallMesh.material as THREE.MeshBasicMaterial).opacity = this.dangerZoneActive
        ? 0.22 + pulse * 0.1
        : 0.12 + pulse * 0.08;

      this.dangerZoneRingMesh.visible = true;
      this.dangerZoneRingMesh.position.set(this.dangerX, groundY + 1.4, this.dangerZ);
      this.dangerZoneRingMesh.scale.set(this.dangerR, this.dangerR, 1);
      (this.dangerZoneRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.55 + pulse * 0.4;
    } else {
      this.dangerZoneWallMesh.visible = false;
      this.dangerZoneRingMesh.visible = false;
    }
  }

  private updateFX(dt: number) {
    for (let i = 0; i < this.tracerPool.length; i++) {
      const tr = this.tracerPool[i];
      if (!tr.active) continue;
      tr.life -= dt;
      if (tr.life <= 0) {
        tr.active = false;
        tr.line.visible = false;
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      const p = ex.age / ex.maxAge;
      const s = 1 + p * 26;
      ex.mesh.scale.set(s, s, s);
      (ex.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p);
      if (p >= 1) {
        this.scene.remove(ex.mesh);
        (ex.mesh.material as THREE.Material).dispose();
        this.explosions.splice(i, 1);
      }
    }

    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      p.age += dt;
      const t = p.age / p.maxAge;
      if (t >= 1) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.startScale, p.endScale, t));
    }
  }

  private drawMinimap() {
    if (this.phase === 'lobby') return;
    if (this.minimapCanvas) {
      this.renderMapToCanvas(this.minimapCanvas, false);
    }
    if (this.fullMapCanvas) {
      this.renderMapToCanvas(this.fullMapCanvas, true);
    }
  }

  private renderMapToCanvas(canvas: HTMLCanvasElement, isFull: boolean) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.mapData.staticMinimapCanvas, 0, 0, w, h);

    const toM = (val: number) => (val / MAP_SIZE + 0.5) * w;

    // Render Named Areas (POIS) cleanly on both Full Map & Minimap
    const shortNames: Record<string, string> = {
      'Metro City': 'Metro',
      'Sunset Bay': 'Sunset',
      'Mount Ember': 'Ember',
      'Mt. Everpeak': 'Everpeak',
      'Metro Downtown': 'Downtown',
      'Military Base': 'Military',
      'Cargo Harbor': 'Harbor',
      Residential: 'Resid.',
      'Fort Ironhill': 'Ironhill',
      Bendungan: 'Dam',
      'Dune Town': 'Dune',
      Farmlands: 'Farm',
      Frostpeak: 'Frost',
      Highmoor: 'Highmoor',
      Frostgate: 'Frostgate',
      Stonebridge: 'Stonebr.',
      Greenhaven: 'Greenhvn',
      Northreach: 'Northrch',
      Eastfork: 'Eastfork',
      Westvale: 'Westvale',
      Southport: 'Southprt',
      Suncrest: 'Suncrest',
      Sandpoint: 'Sandpnt',
      Timbermill: 'Timber',
    };

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (isFull) {
      for (const poi of POIS) {
        ctx.font = poi.major ? 'bold 10px sans-serif' : 'bold 8.5px sans-serif';
        const pxPoi = Math.max(42, Math.min(w - 42, toM(poi.x)));
        const pyPoi = Math.max(14, Math.min(h - 14, toM(poi.z)));
        const metrics = ctx.measureText(poi.name);
        const bw = metrics.width + 8;
        const bh = poi.major ? 14 : 12;
        ctx.fillStyle = poi.major ? 'rgba(15, 23, 42, 0.88)' : 'rgba(15, 23, 42, 0.72)';
        ctx.strokeStyle = poi.major ? 'rgba(250, 204, 21, 0.85)' : 'rgba(148, 163, 184, 0.55)';
        ctx.lineWidth = poi.major ? 1.3 : 0.9;
        ctx.beginPath();
        ctx.roundRect(pxPoi - bw / 2, pyPoi - bh / 2, bw, bh, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = poi.major ? '#fef08a' : '#e2e8f0';
        ctx.fillText(poi.name, pxPoi, pyPoi + 0.5);
      }
      // Label Pulau Terpencil (Warmup Island)
      const spX = Math.min(w - 48, toM(SPAWN_ISLAND.cx));
      const spY = Math.max(16, toM(SPAWN_ISLAND.cz));
      ctx.fillStyle = '#67e8f9';
      ctx.font = 'bold 9.5px sans-serif';
      ctx.fillText('Pulau Terpencil', spX, spY - 14);
    } else {
      const refX = this.phase === 'plane' ? this.planeGroup.position.x : this.playerX;
      const refZ = this.phase === 'plane' ? this.planeGroup.position.z : this.playerZ;
      ctx.font = 'bold 7.5px sans-serif';
      for (const poi of POIS) {
        if (!poi.major && Math.hypot(poi.x - refX, poi.z - refZ) > 2900) continue;
        const label = shortNames[poi.name] || poi.name;
        const pxPoi = Math.max(20, Math.min(w - 20, toM(poi.x)));
        const pyPoi = Math.max(10, Math.min(h - 10, toM(poi.z)));
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.strokeText(label, pxPoi, pyPoi);
        ctx.fillStyle = poi.major ? '#fef08a' : '#e2e8f0';
        ctx.fillText(label, pxPoi, pyPoi);
      }
    }
    ctx.restore();

    // Next Safe Zone (White)
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = isFull ? 2.5 : 2;
    ctx.beginPath();
    ctx.arc(toM(this.targetZoneX), toM(this.targetZoneZ), (this.targetZoneR / MAP_SIZE) * w, 0, Math.PI * 2);
    ctx.stroke();

    // Current Safe Zone (Sky Blue)
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = isFull ? 3 : 2.5;
    ctx.beginPath();
    ctx.arc(toM(this.curZoneX), toM(this.curZoneZ), (this.curZoneR / MAP_SIZE) * w, 0, Math.PI * 2);
    ctx.stroke();

    // Danger Zone (Red Pulsing Circle)
    if (this.dangerZoneActive || this.dangerZoneWarning) {
      const dx = toM(this.dangerX);
      const dy = toM(this.dangerZ);
      const dr = (this.dangerR / MAP_SIZE) * w;
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTime * 7);

      ctx.fillStyle = this.dangerZoneActive
        ? `rgba(239, 68, 68, ${0.28 + pulse * 0.18})`
        : `rgba(239, 68, 68, ${0.18 + pulse * 0.14})`;
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = this.dangerZoneActive ? '#fef08a' : '#ef4444';
      ctx.lineWidth = isFull ? 3 : 2.5;
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#fef08a';
      ctx.font = isFull ? 'bold 12px sans-serif' : 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isFull ? 'DANGER!' : '!', dx, dy);
    }

    // Air Drop Crate icon on Map
    if (this.activeAirDrop && !this.activeAirDrop.collected) {
      const ax = toM(this.activeAirDrop.x);
      const ay = toM(this.activeAirDrop.z);
      const pulseR = (isFull ? 10 : 6) + 3 * (0.5 + 0.5 * Math.sin(this.elapsedTime * 6));
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = isFull ? 2 : 1.5;
      ctx.beginPath();
      ctx.arc(ax, ay, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      const sz = isFull ? 11 : 8;
      ctx.fillStyle = '#ef4444';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.fillRect(ax - sz / 2, ay - sz / 2, sz, sz);
      ctx.strokeRect(ax - sz / 2, ay - sz / 2, sz, sz);
      if (isFull) {
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('DROP', ax, ay - 14);
      }
    }

    // Plane Flight Path & Live Plane Icon
    if (this.phase === 'plane' || this.phase === 'parachute') {
      const sx = toM(this.planeStart.x);
      const sy = toM(this.planeStart.z);
      const ex = toM(this.planeEnd.x);
      const ey = toM(this.planeEnd.z);

      ctx.save();
      ctx.setLineDash(isFull ? [8, 6] : [4, 4]);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = isFull ? 2.8 : 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.restore();

      // Flight direction arrowhead near end
      const planeAngle = Math.atan2(ey - sy, ex - sx);
      if (isFull) {
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(planeAngle);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-10, -5);
        ctx.lineTo(-10, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (this.phase === 'plane') {
        const plx = toM(this.planeGroup.position.x);
        const ply = toM(this.planeGroup.position.z);
        ctx.save();
        ctx.translate(plx, ply);
        ctx.rotate(planeAngle);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        const s = isFull ? 1.45 : 0.95;
        ctx.beginPath();
        ctx.moveTo(9 * s, 0);
        ctx.lineTo(2 * s, 2.5 * s);
        ctx.lineTo(-2 * s, 9 * s);
        ctx.lineTo(-4 * s, 9 * s);
        ctx.lineTo(-1.5 * s, 2 * s);
        ctx.lineTo(-7 * s, 2 * s);
        ctx.lineTo(-9 * s, 4.5 * s);
        ctx.lineTo(-10 * s, 4.5 * s);
        ctx.lineTo(-9 * s, 0);
        ctx.lineTo(-10 * s, -4.5 * s);
        ctx.lineTo(-9 * s, -4.5 * s);
        ctx.lineTo(-7 * s, -2 * s);
        ctx.lineTo(-1.5 * s, -2 * s);
        ctx.lineTo(-4 * s, -9 * s);
        ctx.lineTo(-2 * s, -9 * s);
        ctx.lineTo(2 * s, -2.5 * s);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Vehicles
    ctx.fillStyle = '#22c55e';
    const vSz = isFull ? 5 : 3;
    for (const v of this.vehicles) {
      if (v.health > 0) {
        ctx.fillRect(toM(v.x) - vSz / 2, toM(v.z) - vSz / 2, vSz, vSz);
      }
    }

    // Mabar Party Teammates & Warmup Human Players on Minimap & Full Map
    if (this.isMultiplayerMatch) {
      this.remotePlayers.forEach((rp) => {
        if (!rp.alive || rp.phase === 'lobby') return;
        const isTeam = this.isTeammateActor(rp);
        if (!isTeam && this.phase !== 'warmup') return;
        const tx = Math.max(8, Math.min(w - 8, toM(rp.x)));
        const ty = Math.max(8, Math.min(h - 8, toM(rp.z)));
        ctx.fillStyle = isTeam ? '#34d399' : '#fb923c';
        ctx.strokeStyle = isTeam ? '#064e3b' : '#431407';
        ctx.lineWidth = isFull ? 2 : 1.5;
        ctx.beginPath();
        ctx.arc(tx, ty, isFull ? (isTeam ? 7 : 5) : (isTeam ? 5 : 3.2), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (isTeam && rp.slotNumber > 0) {
          ctx.fillStyle = '#022c22';
          ctx.font = isFull ? 'bold 9px sans-serif' : 'bold 7px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(rp.slotNumber), tx, ty + 0.5);
        }
        if (isFull || isTeam) {
          ctx.fillStyle = isTeam ? '#a7f3d0' : '#fed7aa';
          ctx.font = isFull ? 'bold 10px sans-serif' : 'bold 8px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(rp.name.slice(0, 10), tx, ty - (isFull ? 11 : 8));
        }
      });
    }

    const px = Math.max(8, Math.min(w - 8, toM(this.phase === 'plane' ? this.planeGroup.position.x : this.playerX)));
    const py = Math.max(8, Math.min(h - 8, toM(this.phase === 'plane' ? this.planeGroup.position.z : this.playerZ)));

    // Player Waypoint Pin + Guide Line
    if (this.waypointActive) {
      const wx = toM(this.waypointX);
      const wy = toM(this.waypointZ);

      ctx.save();
      ctx.setLineDash(isFull ? [6, 5] : [3, 3]);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = isFull ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(wx, wy);
      ctx.stroke();
      ctx.restore();

      const pr = isFull ? 8 : 5;
      ctx.fillStyle = '#06b6d4';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = isFull ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.arc(wx, wy, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isFull) {
        ctx.fillStyle = '#67e8f9';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('PIN', wx, wy - 13);
      }
    }

    // Player Direction Arrow
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-this.camYaw);
    const arrowScale = isFull ? 1.35 : 1;
    ctx.scale(arrowScale, arrowScale);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private getTargetLocationLabel(tx: number, tz: number): string {
    const colIdx = Math.max(0, Math.min(7, Math.floor(((tx + HALF_MAP) / MAP_SIZE) * 8)));
    const rowIdx = Math.max(1, Math.min(8, Math.floor(((tz + HALF_MAP) / MAP_SIZE) * 8) + 1));

    let nearestPoi = 'Island';
    let bestPoiD = 600;
    for (const poi of POIS) {
      const d = Math.hypot(tx - poi.x, tz - poi.z);
      if (d < bestPoiD) {
        bestPoiD = d;
        nearestPoi = poi.name;
      }
    }

    const dx = tx - this.playerX;
    const dz = tz - this.playerZ;
    const dist = Math.round(Math.hypot(dx, dz));
    // Compass relative to minimap (-Z = Utara, +X = Timur, +Z = Selatan, -X = Barat)
    const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
    const dirs = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'];
    const dirIdx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;

    return `Sektor ${GRID_COLS[colIdx]}${rowIdx} (${nearestPoi}) · ${dist}m ${dirs[dirIdx]}`;
  }

  private pushHudSnapshot() {
    const px = this.phase === 'plane' ? this.planeGroup.position.x : this.playerX;
    const pz = this.phase === 'plane' ? this.planeGroup.position.z : this.playerZ;
    const colIdx = Math.max(0, Math.min(7, Math.floor(((px + HALF_MAP) / MAP_SIZE) * 8)));
    const rowIdx = Math.max(1, Math.min(8, Math.floor(((pz + HALF_MAP) / MAP_SIZE) * 8) + 1));

    let nearestPoi = this.phase === 'warmup' ? SPAWN_ISLAND.name : 'Wilderness';
    if (this.phase !== 'warmup') {
      let bestPoiD = 600;
      for (const poi of POIS) {
        const d = Math.hypot(px - poi.x, pz - poi.z);
        if (d < bestPoiD) {
          bestPoiD = d;
          nearestPoi = poi.name;
        }
      }
    }

    const groundY = getExactTerrainSurfaceY(px, pz);
    const aliveBots = this.activeBotCount;
    let aliveHumans = 0;
    this.remotePlayers.forEach((rp) => {
      if (rp.alive && rp.phase !== 'lobby') aliveHumans++;
    });
    const aliveCount =
      this.phase === 'gameover' || this.phase === 'spectating'
        ? aliveBots + aliveHumans
        : aliveBots + aliveHumans + 1;

    const nearV = this.phase === 'playing' && !this.currentVehicle ? this.findNearestVehicle() : null;
    const nearL = this.phase === 'playing' && !this.currentVehicle ? this.findNearestLoot() : null;
    const canVaultWindow = Boolean(this.findVaultableWindow());

    const distZone = Math.hypot(px - this.curZoneX, pz - this.curZoneZ);
    const distDanger = Math.hypot(px - this.dangerX, pz - this.dangerZ);
    const specBot = this.bots[this.spectateBotIdx];
    const squadMembers: SquadHudMember[] = [];
    const playerMarkers: PlayerScreenMarker[] = [];
    const poiMarkers: PoiScreenMarker[] = [];
    const roomRoster: RoomRosterPlayer[] = [];

    if (this.phase === 'plane' || this.phase === 'parachute' || this.isMultiplayerMatch) {
      this.camera.updateMatrixWorld();
    }

    // Project floating region/landmark names visible from the C-130 plane & parachute skyview
    if (this.phase === 'plane' || this.phase === 'parachute') {
      const camForward = _vC.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const candidates: PoiScreenMarker[] = [];
      for (let i = 0; i < POIS.length; i++) {
        const poi = POIS[i];
        _vA.set(poi.x, poi.y + 18, poi.z);
        _vB.copy(_vA).sub(this.camera.position);
        const dist = _vB.length();
        if (dist > 7400) continue;
        if (_vB.dot(camForward) <= 0.18) continue;

        _vA.project(this.camera);
        if (_vA.z >= 1) continue;
        const sx = (_vA.x * 0.5 + 0.5) * 100;
        const sy = (-_vA.y * 0.5 + 0.5) * 100;
        if (sx < 6 || sx > 94 || sy < 10 || sy > 80) continue;

        candidates.push({
          name: poi.name,
          xPct: sx,
          yPct: sy,
          distance: Math.round(dist),
          major: Boolean(poi.major),
        });
      }

      candidates.sort((a, b) => Number(Boolean(b.major)) - Number(Boolean(a.major)) || a.distance - b.distance);
      for (let i = 0; i < candidates.length && poiMarkers.length < 18; i++) {
        const c = candidates[i];
        let overlaps = false;
        for (let j = 0; j < poiMarkers.length; j++) {
          const existing = poiMarkers[j];
          if (Math.abs(c.xPct - existing.xPct) < 12 && Math.abs(c.yPct - existing.yPct) < 7) {
            overlaps = true;
            break;
          }
        }
        if (!overlaps) {
          poiMarkers.push(c);
        }
      }
    }

    if (this.isMultiplayerMatch && this.phase !== 'lobby') {
      this.remotePlayers.forEach((rp) => {
        const isTeam = this.isTeammateActor(rp);
        const dist = Math.round(
          Math.hypot(
            rp.x - (this.phase === 'plane' ? this.planeGroup.position.x : this.playerX),
            rp.z - (this.phase === 'plane' ? this.planeGroup.position.z : this.playerZ)
          )
        );

        roomRoster.push({
          id: rp.id,
          name: rp.name,
          characterId: rp.characterId,
          isTeammate: isTeam,
          alive: rp.alive,
          kills: rp.kills,
          distance: dist,
          micOn: rp.micOn,
          speaking: rp.speaking,
        });

        if (isTeam) {
          squadMembers.push({
            id: rp.id,
            name: rp.name,
            characterId: rp.characterId,
            health: Math.round(rp.health),
            armor: Math.round(rp.armor),
            alive: rp.alive,
            distance: dist,
            kills: rp.kills,
            slotNumber: rp.slotNumber || 2,
            speaking: rp.speaking,
            micOn: rp.micOn,
          });
        }

        if (!rp.alive || rp.phase === 'lobby' || rp.phase === 'gameover') return;
        if (!isTeam && this.phase !== 'warmup' && dist > 160) return;
        if (!isTeam && rp.phase === 'plane') return;

        // Project teammate or nearby real player onto 2D screen coordinates
        const worldY = rp.phase === 'plane' ? this.planeGroup.position.y : rp.y + 4.9;
        const worldX = rp.phase === 'plane' ? this.planeGroup.position.x : rp.x;
        const worldZ = rp.phase === 'plane' ? this.planeGroup.position.z : rp.z;
        _vA.set(worldX, worldY, worldZ);
        _vB.copy(_vA).sub(this.camera.position);
        const camForward = _vC.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
        const inFront = _vB.dot(camForward) > 0.2;

        _vA.project(this.camera);
        let sx = (_vA.x * 0.5 + 0.5) * 100;
        let sy = (-_vA.y * 0.5 + 0.5) * 100;
        if (!inFront) {
          sx = 100 - sx;
          sy = 100 - sy;
        }

        const onScreen = inFront && sx >= 5 && sx <= 95 && sy >= 6 && sy <= 94;
        if (!isTeam && !onScreen) return;

        let clampedX = sx;
        let clampedY = sy;
        let offscreenAngle = 0;
        if (!onScreen) {
          const dx = sx - 50;
          const dy = sy - 50;
          offscreenAngle = Math.atan2(dy, dx);
          const scale = Math.max(Math.abs(dx) / 43, Math.abs(dy) / 41, 1);
          clampedX = 50 + dx / scale;
          clampedY = 50 + dy / scale;
        }

        playerMarkers.push({
          id: rp.id,
          name: rp.name,
          characterId: rp.characterId,
          isTeammate: isTeam,
          slotNumber: rp.slotNumber,
          xPct: clampedX,
          yPct: clampedY,
          onScreen,
          offscreenAngle,
          distance: dist,
          health: Math.round(rp.health),
          alive: rp.alive,
          speaking: rp.speaking,
          micOn: rp.micOn,
        });
      });

      squadMembers.sort((a, b) => a.slotNumber - b.slotNumber);
      roomRoster.sort((a, b) => Number(b.isTeammate) - Number(a.isTeammate) || a.distance - b.distance);
    }

    this.callbacks.onHudUpdate({
      phase: this.phase,
      characterId: this.selectedCharacterId,
      aliveCount,
      totalPlayers: this.bots.length + 1 + this.remotePlayers.size,
      killCount: this.killCount,
      damageDealt: this.damageDealt,
      health: Math.round(this.health),
      armor: Math.round(this.armor),
      helmet: Math.round(this.helmet),
      medkits: this.medkits,
      activeSlot: this.activeSlot,
      slots: [
        this.slots[0] ? { ...this.slots[0] } : null,
        this.slots[1] ? { ...this.slots[1] } : null,
      ],
      isReloading: this.isReloading,
      isADS: this.isADS,
      isCrouch: this.isCrouch,
      isSprint: this.isSprint,
      inVehicle: Boolean(this.currentVehicle),
      vehicleName: this.currentVehicle ? VEHICLE_SPECS[this.currentVehicle.type].name : '',
      vehicleHealth: this.currentVehicle ? Math.round(this.currentVehicle.health) : 0,
      vehicleMaxHealth: this.currentVehicle ? this.currentVehicle.maxHealth : 100,
      vehicleSpeedKmh: this.currentVehicle ? Math.round(Math.abs(this.currentVehicle.speed) * 1.45) : 0,
      sectorLabel: `Sektor ${GRID_COLS[colIdx]}${rowIdx} · ${nearestPoi}`,
      waypointSector: this.waypointActive ? this.getTargetLocationLabel(this.waypointX, this.waypointZ) : '',
      altitude: Math.max(0, Math.round(this.playerY - groundY)),
      fallSpeedKmh: Math.round(this.fallSpeed * 3.6),
      parachuteOpen: this.parachuteOpen,
      warmupCountdown: this.phase === 'warmup' ? Math.max(0, Math.ceil(this.warmupTimer)) : 0,
      planeCanJump: this.planeProgress > 0.08,
      planeCountdown: Math.max(0, Math.ceil((1 - this.planeProgress) * this.planeDuration)),
      zonePhase: this.zonePhaseIdx + 1,
      zoneStateText: this.zoneShrinking
        ? `Zone ${this.zonePhaseIdx + 1} Shrinking`
        : `Zone ${this.zonePhaseIdx + 1} Closes In`,
      zoneCountdown: Math.max(0, Math.ceil(this.zoneWaitTimer)),
      outsideZone: this.phase === 'playing' && distZone > this.curZoneR,
      dangerZoneActive: this.dangerZoneActive || this.dangerZoneWarning,
      inDangerZone: (this.dangerZoneActive || this.dangerZoneWarning) && distDanger < this.dangerR,
      dangerZoneState: this.dangerZoneActive ? 'active' : this.dangerZoneWarning ? 'warning' : 'none',
      dangerZoneCountdown:
        this.dangerZoneActive || this.dangerZoneWarning ? Math.max(0, Math.ceil(this.dangerZoneTimer)) : 0,
      dangerZoneSector:
        this.dangerZoneActive || this.dangerZoneWarning
          ? this.getTargetLocationLabel(this.dangerX, this.dangerZ)
          : '',
      airDropActive: Boolean(this.activeAirDrop && !this.activeAirDrop.collected),
      airDropState:
        this.activeAirDrop && !this.activeAirDrop.collected
          ? this.activeAirDrop.falling
            ? 'falling'
            : 'landed'
          : 'none',
      airDropSector:
        this.activeAirDrop && !this.activeAirDrop.collected
          ? this.getTargetLocationLabel(this.activeAirDrop.x, this.activeAirDrop.z)
          : '',
      spectatingName: specBot ? specBot.name : 'Survivor',
      spectatingCharId: specBot ? specBot.characterId : 'soda_boy',
      spectatingKills: specBot ? specBot.kills : 0,
      matchTimeSec: Math.floor(this.matchTimeSec),
      placement: this.placement,
      canVaultWindow,
      nearbyLoot: nearL
        ? {
            type: 'loot',
            id: nearL.id,
            label:
              nearL.category === 'airdrop'
                ? 'AIR DROP (AWM + LVL3)'
                : nearL.category === 'crate'
                ? 'LOOT BOX'
                : nearL.category === 'weapon' && nearL.weaponId
                ? WEAPONS[nearL.weaponId].shortName
                : nearL.category.toUpperCase(),
          }
        : null,
      nearbyVehicle: nearV
        ? {
            type: 'vehicle',
            id: nearV.id,
            label: `Drive ${VEHICLE_SPECS[nearV.type].name}`,
          }
        : null,
      hitMarker: this.hitMarker,
      damageFlash: this.damageFlashTimer > 0,
      isMultiplayerMatch: this.isMultiplayerMatch,
      roomId: this.currentRoomId,
      humanCount: this.isMultiplayerMatch ? 1 + this.remotePlayers.size : 1,
      squadMembers,
      playerMarkers,
      poiMarkers,
      roomRoster,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.clearRemotePlayers();
    this.lobbySquadActors.forEach((a) => {
      this.scene.remove(a.rig.root);
      const mat = a.nameplate.material as THREE.SpriteMaterial;
      if (mat.map) mat.map.dispose();
      mat.dispose();
    });
    this.lobbySquadActors.clear();
    this.sharedExplosionGeo.dispose();
    for (const tr of this.tracerPool) {
      tr.line.geometry.dispose();
      (tr.line.material as THREE.Material).dispose();
    }
    this.sound.stopMenuMusic();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.dispose();
  }
}
