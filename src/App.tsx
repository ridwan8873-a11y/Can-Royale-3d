/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Backpack,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Crown,
  Eye,
  Headphones,
  Heart,
  MapPin,
  Mic,
  MicOff,
  Music,
  Navigation,
  Package,
  Play,
  Radio,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Skull,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Truck,
  User,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Wind,
  X,
} from 'lucide-react';
import { BattleRoyaleEngine } from './game/BattleRoyaleEngine';
import gameLogoImg from './assets/images/can_royale_logo_1797166552415.jpg';
import { MultiplayerClient, PublicPlayerProfile, SocialSnapshot } from './net/MultiplayerClient';
import { VoiceChannel, VoiceManager, VoiceUiState } from './net/VoiceManager';
import {
  ALL_CHARACTERS,
  CHARACTER_SPECS,
  CareerStats,
  CharacterId,
  DamagePopup,
  Difficulty,
  GraphicsQuality,
  HudSnapshot,
  KillNotification,
  WEAPONS,
  WeaponId,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'lobby',
  characterId: 'soda_boy',
  aliveCount: 121,
  totalPlayers: 121,
  killCount: 0,
  damageDealt: 0,
  health: 100,
  armor: 0,
  helmet: 0,
  medkits: 2,
  activeSlot: 0,
  slots: [
    { weaponId: 'm416', magAmmo: 30, reserveAmmo: 90 },
    null,
  ],
  isReloading: false,
  isADS: false,
  isCrouch: false,
  isSprint: false,
  inVehicle: false,
  vehicleName: '',
  vehicleHealth: 0,
  vehicleMaxHealth: 100,
  vehicleSpeedKmh: 0,
  sectorLabel: 'Sektor D4 · Metro City',
  waypointSector: '',
  altitude: 0,
  fallSpeedKmh: 0,
  parachuteOpen: false,
  warmupCountdown: 0,
  planeCanJump: false,
  planeCountdown: 40,
  zonePhase: 1,
  zoneStateText: 'Zone 1 Closes In',
  zoneCountdown: 120,
  outsideZone: false,
  dangerZoneActive: false,
  inDangerZone: false,
  dangerZoneState: 'none',
  dangerZoneCountdown: 0,
  dangerZoneSector: '',
  airDropActive: false,
  airDropState: 'none',
  airDropSector: '',
  spectatingName: '',
  spectatingCharId: 'soda_boy',
  spectatingKills: 0,
  matchTimeSec: 0,
  placement: 121,
  canVaultWindow: false,
  nearbyLoot: null,
  nearbyVehicle: null,
  hitMarker: 'none',
  damageFlash: false,
  isMultiplayerMatch: false,
  roomId: null,
  humanCount: 1,
  squadMembers: [],
  playerMarkers: [],
  roomRoster: [],
};

const STARTER_OPTIONS: WeaponId[] = ['m416', 'akm', 'ump45', 's1897'];
const ALL_WEAPON_LIST: WeaponId[] = ['m416', 'akm', 'ump45', 's1897', 'awm'];

type LobbyModal = 'none' | 'characters' | 'inventory' | 'friends' | 'leaderboard' | 'settings' | 'quests';
type HudWidgetId = 'sectorCard' | 'topRight' | 'joystick' | 'statusBar' | 'utilityPad' | 'combatPad';

interface HudWidgetConfig {
  xPct: number;
  yPct: number;
  scale: number;
  opacity: number;
}

type HudLayoutConfig = Record<HudWidgetId, HudWidgetConfig>;

const HUD_LAYOUT_KEY = 'br3d_hud_layout_v2';
const CAREER_KEY = 'br3d_career_v1';
const PLAYER_NAME_KEY = 'br3d_player_name_v1';
const CHARACTER_PREF_KEY = 'br3d_character_v1';
const GRAPHICS_PREF_KEY = 'br3d_gfx_v1';

const DEFAULT_HUD_LAYOUT: HudLayoutConfig = {
  sectorCard: { xPct: 2, yPct: 3, scale: 1.0, opacity: 1.0 },
  topRight: { xPct: 98, yPct: 3, scale: 1.0, opacity: 1.0 },
  joystick: { xPct: 11, yPct: 77, scale: 1.0, opacity: 1.0 },
  statusBar: { xPct: 45, yPct: 96, scale: 1.0, opacity: 1.0 },
  utilityPad: { xPct: 73, yPct: 96, scale: 1.0, opacity: 1.0 },
  combatPad: { xPct: 98, yPct: 96, scale: 1.0, opacity: 1.0 },
};

const WIDGET_ANCHORS: Record<HudWidgetId, { translate: string; origin: string }> = {
  sectorCard: { translate: 'translate(0%, 0%)', origin: 'top left' },
  topRight: { translate: 'translate(-100%, 0%)', origin: 'top right' },
  joystick: { translate: 'translate(-50%, -50%)', origin: 'center center' },
  statusBar: { translate: 'translate(-50%, -100%)', origin: 'bottom center' },
  utilityPad: { translate: 'translate(-50%, -100%)', origin: 'bottom center' },
  combatPad: { translate: 'translate(-100%, -100%)', origin: 'bottom right' },
};

const WIDGET_LABELS: Record<HudWidgetId, string> = {
  sectorCard: 'Sektor & Zona',
  topRight: 'Minimap & Info',
  joystick: 'Joystick Gerak',
  statusBar: 'HP & Senjata',
  utilityPad: 'Tombol Utilitas',
  combatPad: 'Tembak & Bidik',
};

const RIVAL_LEADERBOARD = [
  { name: 'CaptainFizz', characterId: 'soda_boy' as CharacterId, wins: 14, kills: 118, bestDamage: 1420 },
  { name: 'VoltRunner', characterId: 'energy_can' as CharacterId, wins: 11, kills: 96, bestDamage: 1290 },
  { name: 'SprayKing', characterId: 'graffiti_can' as CharacterId, wins: 8, kills: 84, bestDamage: 1150 },
  { name: 'PineBoom', characterId: 'pineapple_soldier' as CharacterId, wins: 6, kills: 69, bestDamage: 980 },
  { name: 'FoamHero', characterId: 'fire_fighter' as CharacterId, wins: 4, kills: 52, bestDamage: 870 },
  { name: 'MistNinja', characterId: 'smoke_can' as CharacterId, wins: 3, kills: 41, bestDamage: 740 },
];

function loadSavedHudLayout(): HudLayoutConfig {
  try {
    const raw = localStorage.getItem(HUD_LAYOUT_KEY);
    if (!raw) return DEFAULT_HUD_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<HudLayoutConfig>;
    const merged: HudLayoutConfig = { ...DEFAULT_HUD_LAYOUT };
    (Object.keys(DEFAULT_HUD_LAYOUT) as HudWidgetId[]).forEach((k) => {
      if (parsed[k]) {
        merged[k] = {
          xPct: Math.max(1, Math.min(99, Number(parsed[k]!.xPct ?? DEFAULT_HUD_LAYOUT[k].xPct))),
          yPct: Math.max(2, Math.min(98, Number(parsed[k]!.yPct ?? DEFAULT_HUD_LAYOUT[k].yPct))),
          scale: Math.max(0.6, Math.min(1.45, Number(parsed[k]!.scale ?? 1))),
          opacity: Math.max(0.4, Math.min(1.0, Number(parsed[k]!.opacity ?? 1))),
        };
      }
    });
    return merged;
  } catch {
    return DEFAULT_HUD_LAYOUT;
  }
}

function loadCareerStats(): CareerStats {
  const fallback: CareerStats = {
    matches: 0,
    wins: 0,
    totalKills: 0,
    bestDamage: 0,
    bestPlacement: 121,
    history: [],
  };
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CareerStats>;
    return {
      matches: Number(parsed.matches ?? 0),
      wins: Number(parsed.wins ?? 0),
      totalKills: Number(parsed.totalKills ?? 0),
      bestDamage: Number(parsed.bestDamage ?? 0),
      bestPlacement: Number(parsed.bestPlacement ?? 121),
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 10) : [],
    };
  } catch {
    return fallback;
  }
}

function loadSavedCharacter(): CharacterId {
  try {
    const raw = localStorage.getItem(CHARACTER_PREF_KEY) as CharacterId | null;
    if (raw && ALL_CHARACTERS.includes(raw)) return raw;
  } catch {
    // Ignore storage read failure
  }
  return 'soda_boy';
}

function loadSavedPlayerName(): string {
  try {
    const raw = localStorage.getItem(PLAYER_NAME_KEY);
    if (raw && raw.trim().length > 0) return raw.trim().slice(0, 16);
  } catch {
    // Ignore storage read failure
  }
  return 'Player 01';
}

function loadSavedGraphicsQuality(): GraphicsQuality {
  try {
    const raw = localStorage.getItem(GRAPHICS_PREF_KEY);
    if (raw === 'auto' || raw === 'low' || raw === 'high') return raw;
  } catch {
    // Ignore storage read failure
  }
  return 'auto';
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const fullMapRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<BattleRoyaleEngine | null>(null);
  const joyZoneRef = useRef<HTMLDivElement>(null);
  const joyKnobRef = useRef<HTMLDivElement>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [killFeed, setKillFeed] = useState<string[]>([]);
  const [killNotif, setKillNotif] = useState<KillNotification | null>(null);
  const [damagePopups, setDamagePopups] = useState<DamagePopup[]>([]);

  // Player Profile, Lobby Modals & Settings
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterId>(loadSavedCharacter);
  const [playerName, setPlayerName] = useState<string>(loadSavedPlayerName);
  const [career, setCareer] = useState<CareerStats>(loadCareerStats);
  const [activeModal, setActiveModal] = useState<LobbyModal>('none');

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [sensitivity, setSensitivity] = useState(1.0);
  const [aimSensitivity, setAimSensitivity] = useState(0.85);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(loadSavedGraphicsQuality);
  const [starterWeapon, setStarterWeapon] = useState<WeaponId>('m416');

  // Multiplayer, Friends / Mabar & Voice Chat State
  const mpRef = useRef<MultiplayerClient | null>(null);
  const voiceRef = useRef<VoiceManager | null>(null);
  const [social, setSocial] = useState<SocialSnapshot>({
    connected: false,
    connecting: false,
    serverConfigured: true,
    serverError: null,
    self: null,
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    recommendations: [],
    lobbyPlayers: [],
    incomingInvites: [],
    party: null,
    inQueue: false,
    queueCount: 0,
  });
  const [voiceUi, setVoiceUi] = useState<VoiceUiState>({
    micOn: false,
    speakerOn: true,
    channel: 'team',
    selfSpeaking: false,
    micPermissionError: null,
    peerStates: {},
    mutedPeers: [],
  });
  const [showLobbyPlayers, setShowLobbyPlayers] = useState(true);
  const [isRoomRosterOpen, setIsRoomRosterOpen] = useState(false);
  const [noticeToast, setNoticeToast] = useState<{ id: number; message: string; kind: 'info' | 'decline' } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicPlayerProfile[]>([]);
  const [searchingPlayers, setSearchingPlayers] = useState(false);
  const [mabarRelation, setMabarRelation] = useState<'team' | 'enemy'>('team');

  // Custom HUD Layout & Tactical Map State
  const [hudLayout, setHudLayout] = useState<HudLayoutConfig>(loadSavedHudLayout);
  const [isEditingHud, setIsEditingHud] = useState(false);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [selectedWidget, setSelectedWidget] = useState<HudWidgetId>('combatPad');
  const draggingWidgetRef = useRef<{
    id: HudWidgetId;
    startClientX: number;
    startClientY: number;
    origXPct: number;
    origYPct: number;
  } | null>(null);

  // Automatic Landscape ("Langsung Miring") state
  const [viewport, setViewport] = useState(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));

  const isForcedLandscape = viewport.h > viewport.w;
  const gameW = isForcedLandscape ? viewport.h : viewport.w;
  const gameH = isForcedLandscape ? viewport.w : viewport.h;
  const compactHudScale = Math.max(0.72, Math.min(1, gameH / 460, gameW / 860));
  const forcedLandscapeRef = useRef(isForcedLandscape);
  forcedLandscapeRef.current = isForcedLandscape;
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const gameSizeRef = useRef({ w: gameW, h: gameH });
  gameSizeRef.current = { w: gameW, h: gameH };

  // Map raw screen touch/mouse position into rotated landscape coordinates
  const toLandscapePoint = (clientX: number, clientY: number) => {
    if (!forcedLandscapeRef.current) {
      return { x: clientX, y: clientY };
    }
    return {
      x: clientY,
      y: viewportRef.current.w - clientX,
    };
  };

  // Track window resize
  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Resize WebGL renderer whenever effective landscape dimensions change
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.resize(gameW, gameH);
    }
  }, [gameW, gameH]);

  // Mount Three.js Battle Royale Engine & Multiplayer Client once
  useEffect(() => {
    if (!canvasMountRef.current) return;

    const mp = new MultiplayerClient({
      onSocialUpdate: (snap) => {
        setSocial(snap);
        voiceRef.current?.setSelfId(snap.self?.id ?? null);
        const partyIds = snap.party ? snap.party.members.map((m) => m.id) : [];
        engineRef.current?.setPartyMemberIds(partyIds, snap.party?.id ?? null);
        if (snap.party) {
          engineRef.current?.setLobbySquadMembers(
            snap.party.members.map((m) => ({
              id: m.id,
              name: m.name,
              characterId: m.characterId,
              isLeader: m.id === snap.party!.leaderId,
              speaking: Boolean(m.speaking),
            })),
            snap.self?.id ?? null
          );
        } else {
          engineRef.current?.setLobbySquadMembers([], snap.self?.id ?? null);
        }
      },
      onNotice: (message, kind) => {
        const id = Date.now();
        setNoticeToast({ id, message, kind });
        window.setTimeout(() => {
          setNoticeToast((cur) => (cur && cur.id === id ? null : cur));
        }, 3800);
      },
      onMatchJoined: (ev) => {
        const selfId = mp.getSelfId();
        if (!selfId || !engineRef.current) return;
        setActiveModal('none');
        setIsMapOpen(false);
        setIsRoomRosterOpen(false);
        setKillFeed([]);
        setKillNotif(null);
        setDamagePopups([]);
        engineRef.current.startMultiplayerMatch(ev, selfId);
      },
      onRoomPhase: (phase) => {
        engineRef.current?.onServerRoomPhase(phase);
      },
      onRoomSnapshot: (snap) => {
        engineRef.current?.applyMultiplayerSnapshot(snap);
      },
      onRemoteShoot: (ev) => {
        engineRef.current?.spawnRemoteTracer(ev);
      },
      onRoomDamaged: (ev) => {
        engineRef.current?.applyAuthoritativeDamage(ev);
      },
      onRoomEliminated: (ev) => {
        engineRef.current?.handleRemoteElimination(ev);
      },
      onVoicePeerState: (ev) => {
        voiceRef.current?.handlePeerState(ev);
      },
      onVoiceSignal: (ev) => {
        void voiceRef.current?.handleSignal(ev.fromId, ev.signalType, ev.data);
      },
      onVoiceAudio: (ev) => {
        voiceRef.current?.handleIncomingAudio(ev);
      },
    });
    mpRef.current = mp;

    const voice = new VoiceManager(
      {
        sendVoiceState: (st) => mp.sendVoiceState(st),
        sendVoiceSignal: (targetId, signalType, data) => mp.sendVoiceSignal(targetId, signalType, data),
        sendVoiceAudio: (payload) => mp.sendVoiceAudio(payload),
      },
      (uiState) => {
        setVoiceUi(uiState);
        engineRef.current?.setVoicePeerStates(uiState.peerStates);
      }
    );
    voiceRef.current = voice;

    const engine = new BattleRoyaleEngine(canvasMountRef.current, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onKillFeed: (msg) => setKillFeed((prev) => [msg, ...prev.slice(0, 1)]),
      onDamagePopup: (popup) => {
        setDamagePopups((prev) => [...prev.slice(-11), popup]);
        window.setTimeout(() => {
          setDamagePopups((prev) => prev.filter((p) => p.id !== popup.id));
        }, 720);
      },
      onKillNotification: (notif) => {
        setKillNotif(notif);
        window.setTimeout(() => {
          setKillNotif((cur) => (cur && cur.id === notif.id ? null : cur));
        }, 2200);
      },
      onMatchEnd: (result) => {
        setCareer((prev) => {
          const next: CareerStats = {
            matches: prev.matches + 1,
            wins: prev.wins + (result.placement === 1 ? 1 : 0),
            totalKills: prev.totalKills + result.kills,
            bestDamage: Math.max(prev.bestDamage, result.damage),
            bestPlacement: prev.matches === 0 ? result.placement : Math.min(prev.bestPlacement, result.placement),
            history: [
              {
                id: Date.now(),
                date: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                characterId: result.characterId,
                placement: result.placement,
                kills: result.kills,
                damage: result.damage,
              },
              ...prev.history.slice(0, 9),
            ],
          };
          try {
            localStorage.setItem(CAREER_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage quota errors
          }
          return next;
        });
      },
      onNetworkState: (state) => {
        mp.sendGameState(state);
      },
      onNetworkShoot: (shoot) => {
        mp.sendShoot(shoot);
      },
      onNetworkHit: (hit) => {
        mp.sendHit(hit.targetId, hit.damage, hit.weaponId);
      },
    });
    engineRef.current = engine;
    engine.setGraphicsQuality(graphicsQuality);
    engine.setCharacter(selectedCharacter);
    engine.resize(gameW, gameH);
    void mp.connect(playerName, selectedCharacter);

    return () => {
      voice.dispose();
      voiceRef.current = null;
      mp.dispose();
      mpRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync active voice peers based on Lobby Party vs In-Game Room Channel
  useEffect(() => {
    const voice = voiceRef.current;
    if (!voice || !social.connected) return;
    if (hud.phase === 'lobby') {
      const partyIds = social.party ? social.party.members.map((m) => m.id) : [];
      voice.syncPeers(partyIds);
    } else if (hud.isMultiplayerMatch) {
      if (voiceUi.channel === 'all') {
        voice.syncPeers(hud.roomRoster.map((r) => r.id));
      } else {
        const teamIds = hud.squadMembers.map((m) => m.id);
        const partyIds = social.party ? social.party.members.map((m) => m.id) : [];
        voice.syncPeers(Array.from(new Set([...teamIds, ...partyIds])));
      }
    }
  }, [hud.phase, hud.isMultiplayerMatch, hud.roomRoster, hud.squadMembers, social.connected, social.party, voiceUi.channel]);

  // Connect minimap & full tactical map canvas refs when visible
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setMinimapCanvas(minimapRef.current);
      engineRef.current.setFullMapCanvas(isMapOpen ? fullMapRef.current : null);
    }
  }, [hud.phase, isEditingHud, isMapOpen]);

  // Auto-close tactical map & room roster outside active match or during HUD editor
  useEffect(() => {
    if (hud.phase === 'lobby' || hud.phase === 'victory' || hud.phase === 'gameover' || isEditingHud) {
      setIsMapOpen(false);
      setIsRoomRosterOpen(false);
    }
  }, [hud.phase, isEditingHud]);

  // Surface mic permission errors both in Lobby and In-Game via noticeToast
  useEffect(() => {
    if (!voiceUi.micPermissionError) return;
    const id = Date.now();
    const msg = voiceUi.micPermissionError;
    setNoticeToast({ id, message: msg, kind: 'decline' });
    const t = window.setTimeout(() => {
      setNoticeToast((cur) => (cur && cur.id === id ? null : cur));
    }, 4000);
    return () => clearTimeout(t);
  }, [voiceUi.micPermissionError]);

  // Keyboard M / Escape shortcut for Tactical Map
  useEffect(() => {
    const onMapKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const inMatch =
        hud.phase === 'warmup' ||
        hud.phase === 'plane' ||
        hud.phase === 'parachute' ||
        hud.phase === 'playing';
      if (!inMatch || isEditingHud) return;
      if (e.code === 'KeyM') {
        setIsMapOpen((prev) => !prev);
      } else if (e.code === 'Escape') {
        setIsMapOpen(false);
      }
    };
    window.addEventListener('keydown', onMapKey);
    return () => window.removeEventListener('keydown', onMapKey);
  }, [hud.phase, isEditingHud]);

  // Save HUD Layout to localStorage
  const saveHudLayout = (nextLayout: HudLayoutConfig) => {
    setHudLayout(nextLayout);
    try {
      localStorage.setItem(HUD_LAYOUT_KEY, JSON.stringify(nextLayout));
    } catch {
      // Ignore storage quota errors
    }
  };

  const selectCharacter = (charId: CharacterId) => {
    setSelectedCharacter(charId);
    engineRef.current?.setCharacter(charId);
    mpRef.current?.updateProfile(playerName, charId);
    try {
      localStorage.setItem(CHARACTER_PREF_KEY, charId);
    } catch {
      // Ignore storage quota errors
    }
  };

  const updatePlayerName = (val: string) => {
    const clean = val.slice(0, 16);
    setPlayerName(clean);
    mpRef.current?.updateProfile(clean || 'Player 01', selectedCharacter);
    try {
      localStorage.setItem(PLAYER_NAME_KEY, clean || 'Player 01');
    } catch {
      // Ignore storage errors
    }
  };

  const runPlayerSearch = async (query: string) => {
    setSearchQuery(query);
    if (query.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    setSearchingPlayers(true);
    const list = (await mpRef.current?.searchRealPlayers(query)) || [];
    setSearchResults(list);
    setSearchingPlayers(false);
  };

  const handlePlayMatch = () => {
    setActiveModal('none');
    if (social.connected) {
      if (social.inQueue) {
        mpRef.current?.cancelMatchmaking();
      } else {
        mpRef.current?.queueMatchmaking(social.party && social.party.members.length > 1 ? 'party' : 'solo');
      }
      return;
    }
    // Offline training fallback only when multiplayer server is unreachable
    setKillFeed([]);
    setKillNotif(null);
    setDamagePopups([]);
    engineRef.current?.startMatch();
  };

  const handleReturnToLobby = () => {
    mpRef.current?.leaveMatchRoom();
    engineRef.current?.returnToLobby();
  };

  // --- HUD WIDGET DRAGGING (MOUSE & TOUCH IN ROTATED LANDSCAPE) ---
  const startWidgetDrag = (id: HudWidgetId, clientX: number, clientY: number) => {
    setSelectedWidget(id);
    const pt = toLandscapePoint(clientX, clientY);
    draggingWidgetRef.current = {
      id,
      startClientX: pt.x,
      startClientY: pt.y,
      origXPct: hudLayout[id].xPct,
      origYPct: hudLayout[id].yPct,
    };
  };

  const moveWidgetDrag = (clientX: number, clientY: number) => {
    const drag = draggingWidgetRef.current;
    if (!drag) return;
    const pt = toLandscapePoint(clientX, clientY);
    const dxPct = ((pt.x - drag.startClientX) / Math.max(1, gameSizeRef.current.w)) * 100;
    const dyPct = ((pt.y - drag.startClientY) / Math.max(1, gameSizeRef.current.h)) * 100;
    const nx = Math.max(1, Math.min(99, drag.origXPct + dxPct));
    const ny = Math.max(2, Math.min(98, drag.origYPct + dyPct));
    setHudLayout((prev) => ({
      ...prev,
      [drag.id]: { ...prev[drag.id], xPct: nx, yPct: ny },
    }));
  };

  const endWidgetDrag = () => {
    if (draggingWidgetRef.current) {
      draggingWidgetRef.current = null;
      saveHudLayout(hudLayout);
    }
  };

  const getWidgetStyle = (id: HudWidgetId): React.CSSProperties => {
    const cfg = hudLayout[id];
    const anchor = WIDGET_ANCHORS[id];
    const effScale = cfg.scale * compactHudScale;
    let safeOffset: React.CSSProperties = {};
    if (id === 'sectorCard') {
      safeOffset = { paddingLeft: 'env(safe-area-inset-left)' };
    } else if (id === 'topRight' || id === 'combatPad') {
      safeOffset = { paddingRight: 'env(safe-area-inset-right)' };
    }
    return {
      left: `${cfg.xPct}%`,
      top: `${cfg.yPct}%`,
      transformOrigin: anchor.origin,
      transform: `${anchor.translate} scale(${effScale})`,
      opacity: cfg.opacity,
      ...safeOffset,
    };
  };

  // --- MULTI-TOUCH JOYSTICK & CAMERA LOOK ---
  const joyTouchIdRef = useRef<number | null>(null);
  const lookTouchIdRef = useRef<number | null>(null);
  const lastLookPosRef = useRef({ x: 0, y: 0 });
  const mouseDownRef = useRef(false);
  const fireTouchIdRef = useRef<number | null>(null);
  const fireMouseDownRef = useRef(false);
  const lastFirePosRef = useRef({ x: 0, y: 0 });

  // Allow dragging the mouse anywhere while holding FIRE button to aim
  useEffect(() => {
    const onWinMouseMove = (e: MouseEvent) => {
      if (!fireMouseDownRef.current || isEditingHud) return;
      const pt = toLandscapePoint(e.clientX, e.clientY);
      const dx = pt.x - lastFirePosRef.current.x;
      const dy = pt.y - lastFirePosRef.current.y;
      engineRef.current?.addLookDelta(dx, dy);
      lastFirePosRef.current = pt;
    };
    const onWinMouseUp = () => {
      if (fireMouseDownRef.current) {
        fireMouseDownRef.current = false;
        engineRef.current?.setFiring(false);
      }
    };
    window.addEventListener('mousemove', onWinMouseMove);
    window.addEventListener('mouseup', onWinMouseUp);
    return () => {
      window.removeEventListener('mousemove', onWinMouseMove);
      window.removeEventListener('mouseup', onWinMouseUp);
    };
  }, [isEditingHud]);

  const updateJoystickFromScreen = (clientX: number, clientY: number) => {
    const zone = joyZoneRef.current;
    const knob = joyKnobRef.current;
    if (!zone || !knob) return;

    const rect = zone.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const rawDx = clientX - centerX;
    const rawDy = clientY - centerY;
    const dx = forcedLandscapeRef.current ? rawDy : rawDx;
    const dy = forcedLandscapeRef.current ? -rawDx : rawDy;

    const maxR = 32;
    const dist = Math.hypot(dx, dy);
    const clampedX = dist > maxR ? (dx / dist) * maxR : dx;
    const clampedY = dist > maxR ? (dy / dist) * maxR : dy;

    knob.style.transform = `translate(${clampedX}px, ${clampedY}px)`;
    engineRef.current?.setJoystick(clampedX / maxR, clampedY / maxR);
  };

  const resetJoystick = () => {
    joyTouchIdRef.current = null;
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = 'translate(0px, 0px)';
    }
    engineRef.current?.setJoystick(0, 0);
  };

  // Right-side / Canvas Camera Look handlers
  const handleLookTouchStart = (e: React.TouchEvent) => {
    engineRef.current?.unlockAudioInLobby();
    if (isEditingHud) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (lookTouchIdRef.current === null && t.identifier !== joyTouchIdRef.current) {
        lookTouchIdRef.current = t.identifier;
        lastLookPosRef.current = toLandscapePoint(t.clientX, t.clientY);
      }
    }
  };

  const handleLookTouchMove = (e: React.TouchEvent) => {
    if (isEditingHud) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchIdRef.current) {
        const pt = toLandscapePoint(t.clientX, t.clientY);
        const dx = pt.x - lastLookPosRef.current.x;
        const dy = pt.y - lastLookPosRef.current.y;
        engineRef.current?.addLookDelta(dx, dy);
        lastLookPosRef.current = pt;
      }
    }
  };

  const handleLookTouchEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchIdRef.current) {
        lookTouchIdRef.current = null;
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    engineRef.current?.unlockAudioInLobby();
    if (isEditingHud) return;
    mouseDownRef.current = true;
    lastLookPosRef.current = toLandscapePoint(e.clientX, e.clientY);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isEditingHud || !mouseDownRef.current) return;
    const pt = toLandscapePoint(e.clientX, e.clientY);
    engineRef.current?.addLookDelta(pt.x - lastLookPosRef.current.x, pt.y - lastLookPosRef.current.y);
    lastLookPosRef.current = pt;
  };

  const handleMouseUp = () => {
    mouseDownRef.current = false;
  };

  // Vehicle touch steering state
  const vehControlRef = useRef({ gas: false, brake: false, steer: 0 });
  const syncVehicleInputs = (patch: Partial<{ gas: boolean; brake: boolean; steer: number }>) => {
    vehControlRef.current = { ...vehControlRef.current, ...patch };
    engineRef.current?.setVehicleInputs(
      vehControlRef.current.gas,
      vehControlRef.current.brake,
      vehControlRef.current.steer
    );
  };

  const activeWeaponSlot = hud.slots[hud.activeSlot];
  const activeWeaponSpec = activeWeaponSlot ? WEAPONS[activeWeaponSlot.weaponId] : null;
  const activeHasScope = Boolean(activeWeaponSpec?.hasScope);
  const activeCharSpec = CHARACTER_SPECS[selectedCharacter];

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const leaderboardEntries = useMemo(() => {
    const you = {
      name: `${playerName.trim() || 'Player 01'} (You)`,
      characterId: selectedCharacter,
      wins: career.wins,
      kills: career.totalKills,
      bestDamage: career.bestDamage,
      isYou: true,
    };
    const combined = [
      ...RIVAL_LEADERBOARD.map((r) => ({ ...r, isYou: false })),
      you,
    ];
    combined.sort((a, b) => b.wins * 100 + b.kills - (a.wins * 100 + a.kills));
    return combined;
  }, [career.bestDamage, career.totalKills, career.wins, playerName, selectedCharacter]);

  const showInGameHud =
    hud.phase === 'warmup' ||
    hud.phase === 'plane' ||
    hud.phase === 'parachute' ||
    hud.phase === 'playing';
  const selectedCfg = hudLayout[selectedWidget];

  // Multi-touch safe button handler: fires immediately on pointerdown even while another finger drags the joystick
  const pressAction = (fn: () => void, allowInEditor = false) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (isEditingHud && !allowInEditor) return;
      e.stopPropagation();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      engineRef.current?.unlockAudioInLobby();
      fn();
    },
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 0 && (!isEditingHud || allowInEditor)) {
        fn();
      }
    },
  });

  return (
    <div
      onPointerDown={() => engineRef.current?.unlockAudioInLobby()}
      className="fixed inset-0 bg-slate-950 overflow-hidden"
    >
      {/* Landscape Game Root Container (auto-rotates 90deg when screen is portrait) */}
      <div
        style={
          isForcedLandscape
            ? {
                width: `${viewport.h}px`,
                height: `${viewport.w}px`,
                transform: 'rotate(90deg) translateY(-100%)',
                transformOrigin: 'top left',
                position: 'absolute',
                top: 0,
                left: 0,
              }
            : {
                width: '100%',
                height: '100%',
                position: 'relative',
              }
        }
        className="overflow-hidden select-none text-white"
      >
        {/* Dedicated WebGL Mount Container */}
        <div
          ref={canvasMountRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onTouchStart={handleLookTouchStart}
          onTouchMove={handleLookTouchMove}
          onTouchEnd={handleLookTouchEnd}
          onTouchCancel={handleLookTouchEnd}
          className="absolute inset-0 z-0 cursor-crosshair"
        />

        {/* Damage Red Vignette */}
        {hud.damageFlash && !isEditingHud && (
          <div className="absolute inset-0 z-10 pointer-events-none border-[8px] border-red-500/80 bg-red-600/15" />
        )}

        {/* Freefall Wind Streak Overlay */}
        {hud.phase === 'parachute' && !hud.parachuteOpen && !isEditingHud && (
          <div className="absolute inset-0 z-10 pointer-events-none overflow-hidden opacity-45">
            <div className="sky-streak absolute inset-x-0 -top-20 bottom-0 bg-[repeating-linear-gradient(90deg,transparent,transparent_48px,rgba(255,255,255,0.22)_49px,transparent_50px)]" />
          </div>
        )}

        {/* Floating Hit Damage Numbers */}
        {hud.phase === 'playing' && !isEditingHud && damagePopups.length > 0 && (
          <div className="absolute inset-0 z-20 pointer-events-none overflow-hidden">
            {damagePopups.map((p) => (
              <div
                key={p.id}
                style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
                className={`dmg-popup absolute font-display font-black tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] whitespace-nowrap ${
                  p.isKill
                    ? 'text-red-400 text-2xl sm:text-3xl'
                    : p.damage >= 60
                      ? 'text-orange-300 text-xl sm:text-2xl'
                      : 'text-amber-300 text-lg sm:text-xl'
                }`}
              >
                {p.damage}
                {p.isKill ? ' ✕' : ''}
              </div>
            ))}
          </div>
        )}

        {/* Top-Center Alerts Above Player: Danger Zone Is Coming, Airdrop Is Coming & Kill Banner */}
        {hud.phase === 'playing' && !isEditingHud && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-1.5 max-w-[92%]">
            {hud.dangerZoneState !== 'none' && (
              <div
                className={`border-2 rounded-2xl px-4 py-1.5 flex items-center gap-2.5 shadow-xl ${
                  hud.dangerZoneState === 'warning'
                    ? 'bg-red-950/95 border-red-400 text-red-100'
                    : 'bg-red-900/95 border-amber-300 text-white'
                }`}
              >
                <Skull className="w-4 h-4 text-amber-300 shrink-0" />
                <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-center">
                  <span className="font-display font-black text-xs sm:text-sm tracking-wide text-amber-300 whitespace-nowrap">
                    {hud.dangerZoneState === 'warning'
                      ? `DANGER ZONE IS COMING! (${hud.dangerZoneCountdown}s)`
                      : `RED DANGER ZONE AKTIF (${hud.dangerZoneCountdown}s)`}
                  </span>
                  {hud.dangerZoneSector && (
                    <span className="text-[11px] font-extrabold text-red-100 whitespace-nowrap">
                      · {hud.dangerZoneSector}
                    </span>
                  )}
                </div>
              </div>
            )}

            {hud.airDropState === 'falling' && (
              <div className="bg-amber-950/95 border-2 border-amber-400 rounded-2xl px-4 py-1.5 flex items-center gap-2.5 shadow-xl">
                <Package className="w-4 h-4 text-amber-300 shrink-0" />
                <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-center">
                  <span className="font-display font-black text-xs sm:text-sm tracking-wide text-amber-300 whitespace-nowrap">
                    AIRDROP IS COMING!
                  </span>
                  {hud.airDropSector && (
                    <span className="text-[11px] font-extrabold text-amber-100 whitespace-nowrap">
                      · {hud.airDropSector}
                    </span>
                  )}
                </div>
              </div>
            )}

            {killNotif && (
              <div
                key={killNotif.id}
                className="bg-slate-950/92 border-2 border-amber-400 rounded-2xl px-4 py-1.5 flex items-center gap-2.5 shadow-[0_4px_0_#92400e]"
              >
                <Skull className="w-4 h-4 text-red-400 shrink-0" />
                <span className="font-display font-black text-xs sm:text-sm tracking-wide text-amber-300 whitespace-nowrap">
                  ELIMINATED {killNotif.victimName}
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-[11px] font-extrabold text-sky-300 whitespace-nowrap">
                  {killNotif.weaponName}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-display font-black text-[11px] whitespace-nowrap">
                  {killNotif.totalKills} KILLS
                </span>
              </div>
            )}
          </div>
        )}

        {/* Floating Incoming Mabar Invite & Party Notice Toast */}
        {(noticeToast || social.incomingInvites.length > 0) && !isEditingHud && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-1.5 max-w-[92%] pointer-events-none">
            {social.incomingInvites.slice(0, 1).map((inv) => (
              <div
                key={inv.id}
                className="pointer-events-auto bg-slate-950/95 border-2 border-emerald-400 rounded-2xl px-3.5 py-2 flex items-center gap-3 shadow-2xl"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-6 h-6 rounded-lg border border-white flex items-center justify-center font-display font-black text-xs text-white shrink-0"
                    style={{ backgroundColor: CHARACTER_SPECS[inv.fromChar]?.badgeHex || '#34d399' }}
                  >
                    {inv.fromName.charAt(0)}
                  </span>
                  <div className="leading-tight">
                    <div className="text-xs font-black text-emerald-300">UNDANGAN MABAR</div>
                    <div className="text-[11px] font-bold text-white">{inv.fromName} mengajak main bersama</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => mpRef.current?.respondPartyInvite(inv.id, true)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-[11px] cursor-pointer"
                  >
                    TERIMA
                  </button>
                  <button
                    onClick={() => mpRef.current?.respondPartyInvite(inv.id, false)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-red-500/80 border border-slate-600 text-slate-200 font-black text-[11px] cursor-pointer"
                  >
                    TOLAK
                  </button>
                </div>
              </div>
            ))}

            {noticeToast && (
              <div
                className={`px-3.5 py-1.5 rounded-xl border-2 text-xs font-extrabold shadow-xl ${
                  noticeToast.kind === 'decline'
                    ? 'bg-red-950/95 border-red-400 text-red-100'
                    : 'bg-slate-950/95 border-sky-400 text-sky-200'
                }`}
              >
                {noticeToast.message}
              </div>
            )}
          </div>
        )}

        {/* ============================================================
            1. CARTOON TACTICAL 3D LOBBY OVERLAY (CLEAN & UNOBSTRUCTED)
           ============================================================ */}
        {hud.phase === 'lobby' && !isEditingHud && (
          <div
            style={{
              paddingLeft: 'max(12px, env(safe-area-inset-left))',
              paddingRight: 'max(12px, env(safe-area-inset-right))',
              paddingTop: 'max(8px, env(safe-area-inset-top))',
              paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
            }}
            className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between"
          >
            {/* Lobby Top Bar */}
            <div className="flex items-start justify-between gap-2">
              {/* Compact Brand + Online Tag Pill */}
              <div className="pointer-events-auto flex items-center gap-2">
                <div className="bg-slate-950/88 border-2 border-amber-400/90 rounded-2xl px-2.5 py-1.5 flex items-center gap-2 shadow-lg">
                  <img
                    src={gameLogoImg}
                    alt="Can Royale 3D"
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-lg border border-amber-300 object-cover shrink-0"
                  />
                  <div className="leading-tight">
                    <h1 className="font-display text-xs sm:text-sm font-black tracking-wide text-amber-300">
                      CAN ROYALE 3D
                    </h1>
                    <div className="flex items-center gap-1.5 text-[10px] font-bold">
                      {social.connected ? (
                        <span className="text-emerald-300 flex items-center gap-1">
                          <Wifi className="w-3 h-3" /> Online {social.self ? `#${social.self.tag}` : ''}
                        </span>
                      ) : social.connecting ? (
                        <span className="text-sky-300">Menghubungkan...</span>
                      ) : (
                        <span className="text-slate-400 flex items-center gap-1">
                          <WifiOff className="w-3 h-3" /> {social.serverConfigured ? 'Offline' : 'Server Belum Diset'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Simplified Top Navigation (No Fullscreen button!) */}
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  onClick={() => setActiveModal((m) => (m === 'characters' ? 'none' : 'characters'))}
                  className={`px-2.5 py-1.5 rounded-xl border-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer active:translate-y-0.5 transition ${
                    activeModal === 'characters'
                      ? 'bg-amber-400 text-slate-950 border-white'
                      : 'bg-slate-950/88 border-amber-400/70 text-amber-300'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Hero</span>
                </button>

                <button
                  onClick={() => setActiveModal((m) => (m === 'inventory' ? 'none' : 'inventory'))}
                  className={`px-2.5 py-1.5 rounded-xl border-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer active:translate-y-0.5 transition ${
                    activeModal === 'inventory'
                      ? 'bg-sky-400 text-slate-950 border-white'
                      : 'bg-slate-950/88 border-sky-400/70 text-sky-300'
                  }`}
                >
                  <Backpack className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Loadout</span>
                </button>

                <button
                  onClick={() => {
                    mpRef.current?.refreshSocial();
                    setActiveModal((m) => (m === 'friends' ? 'none' : 'friends'));
                  }}
                  className={`relative px-2.5 py-1.5 rounded-xl border-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer active:translate-y-0.5 transition ${
                    activeModal === 'friends'
                      ? 'bg-emerald-400 text-slate-950 border-white'
                      : 'bg-slate-950/88 border-emerald-400/70 text-emerald-300'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Teman</span>
                  {social.incomingRequests.length + social.incomingInvites.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[10px] font-black leading-tight">
                      {social.incomingRequests.length + social.incomingInvites.length}
                    </span>
                  )}
                </button>

                <button
                  onClick={() => setActiveModal((m) => (m === 'leaderboard' ? 'none' : 'leaderboard'))}
                  className={`px-2.5 py-1.5 rounded-xl border-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer active:translate-y-0.5 transition ${
                    activeModal === 'leaderboard'
                      ? 'bg-amber-300 text-slate-950 border-white'
                      : 'bg-slate-950/88 border-slate-600 text-slate-200'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={() => setActiveModal((m) => (m === 'quests' ? 'none' : 'quests'))}
                  className={`px-2.5 py-1.5 rounded-xl border-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer active:translate-y-0.5 transition ${
                    activeModal === 'quests'
                      ? 'bg-emerald-400 text-slate-950 border-white'
                      : 'bg-slate-950/88 border-emerald-400/70 text-emerald-300'
                  }`}
                  title="Misi Harian"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Misi</span>
                </button>

                <button
                  onClick={() => setActiveModal((m) => (m === 'settings' ? 'none' : 'settings'))}
                  className={`px-2.5 py-1.5 rounded-xl border-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer active:translate-y-0.5 transition ${
                    activeModal === 'settings'
                      ? 'bg-violet-400 text-slate-950 border-white'
                      : 'bg-slate-950/88 border-slate-600 text-slate-200'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Lobby Middle-Left: Live Players in Same Lobby (Compact & Collapsible) */}
            <div className="my-auto flex items-start justify-between pointer-events-none">
              <div className="pointer-events-auto w-56 sm:w-64 max-w-[46%] bg-slate-950/82 border border-slate-700/90 rounded-2xl shadow-xl overflow-hidden">
                <button
                  onClick={() => setShowLobbyPlayers((v) => !v)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 bg-slate-900/90 border-b border-slate-800 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-black text-emerald-300">
                    <Users className="w-3.5 h-3.5" />
                    PEMAIN LOBBY ({social.connected ? social.lobbyPlayers.length + 1 : 0})
                  </span>
                  {showLobbyPlayers ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                {showLobbyPlayers && (
                  <div className="max-h-36 sm:max-h-48 overflow-y-auto p-1.5 flex flex-col gap-1">
                    {!social.connected ? (
                      <div className="px-2 py-2 text-[10px] font-semibold text-slate-400">
                        Menghubungkan ke server online...
                      </div>
                    ) : social.lobbyPlayers.length === 0 ? (
                      <div className="px-2 py-2 text-[10px] font-semibold text-slate-400 leading-snug">
                        Belum ada pemain online lain. Bagikan{' '}
                        <span className="text-emerald-300 font-mono font-bold">
                          #{social.self?.tag}
                        </span>{' '}
                        ke temanmu!
                      </div>
                    ) : (
                      social.lobbyPlayers.map((lp) => {
                        const isFriend = social.friends.some((f) => f.id === lp.id);
                        const inParty = social.party?.members.some((m) => m.id === lp.id);
                        const isPendingReq = social.outgoingRequests.some((r) => r.id === lp.id);
                        const peerVoice = voiceUi.peerStates[lp.id];
                        const isSpeaking = Boolean(peerVoice?.speaking || lp.speaking);
                        return (
                          <div
                            key={lp.id}
                            className="px-2 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-1.5"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60"
                                style={{ backgroundColor: CHARACTER_SPECS[lp.characterId]?.badgeHex || '#38bdf8' }}
                              />
                              <div className="min-w-0 leading-tight">
                                <div className="text-[11px] font-extrabold text-white truncate flex items-center gap-1">
                                  <span className="truncate">{lp.name}</span>
                                  {isSpeaking && <Radio className="w-3 h-3 text-emerald-400 shrink-0 animate-pulse" />}
                                </div>
                                <div className="text-[9px] font-bold flex items-center gap-1">
                                  <span className="font-mono text-slate-400">#{lp.tag}</span>
                                  <span className="text-slate-600">·</span>
                                  <span className={lp.inMatch ? 'text-amber-300' : 'text-emerald-400'}>
                                    {lp.inMatch ? 'In Match' : 'Di Lobby'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {!isFriend && !isPendingReq && (
                                <button
                                  onClick={() => mpRef.current?.sendFriendRequest(lp.id)}
                                  className="p-1 rounded-lg bg-slate-800 hover:bg-emerald-400 hover:text-slate-950 border border-slate-700 text-emerald-300 cursor-pointer"
                                  title="Tambah Teman"
                                >
                                  <UserPlus className="w-3 h-3" />
                                </button>
                              )}
                              {inParty ? (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-400/20 text-emerald-300 text-[9px] font-black">
                                  TIM
                                </span>
                              ) : (
                                <button
                                  disabled={lp.inMatch}
                                  onClick={() => mpRef.current?.inviteFriendToParty(lp.id)}
                                  className={`px-2 py-0.5 rounded-lg text-[9px] font-black cursor-pointer ${
                                    lp.inMatch
                                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                      : 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                                  }`}
                                >
                                  Undang
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Lobby Bottom Bar (Unobstructed Center Character!) */}
            <div className="flex items-end justify-between gap-2">
              {/* Left Compact Hero + Party Roster + Voice Bar */}
              <div className="pointer-events-auto flex flex-col gap-1.5">
                {social.party && social.party.members.length > 1 && (
                  <div className="bg-slate-950/90 border-2 border-emerald-400/80 rounded-2xl px-3 py-1.5 flex flex-wrap items-center gap-2 shadow-lg">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-black text-emerald-300">
                        TIM ({social.party.members.length}/4)
                      </span>
                      <button
                        onClick={() => {
                          const next = mabarRelation === 'team' ? 'enemy' : 'team';
                          setMabarRelation(next);
                          engineRef.current?.setMabarRelation(next);
                        }}
                        className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold cursor-pointer transition ${
                          mabarRelation === 'team'
                            ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200'
                            : 'bg-red-500/30 border-red-400 text-red-200'
                        }`}
                        title="Pilih mau jadi Teman (Se-tim) atau Musuh (Duel) saat mabar"
                      >
                        {mabarRelation === 'team' ? '🤝 Mode: Teman' : '⚔️ Mode: Musuh'}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {social.party.members.map((m) => {
                        const isMe = m.id === social.self?.id;
                        const isSpeaking = isMe
                          ? voiceUi.selfSpeaking
                          : Boolean(voiceUi.peerStates[m.id]?.speaking || m.speaking);
                        const isLeader = m.id === social.party?.leaderId;
                        return (
                          <span
                            key={m.id}
                            className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold flex items-center gap-1 ${
                              isSpeaking
                                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                                : 'bg-slate-800 border-slate-600 text-white'
                            }`}
                          >
                            {isLeader && <Crown className="w-2.5 h-2.5 text-amber-300" />}
                            <span>{m.name}</span>
                            {isSpeaking && <Radio className="w-2.5 h-2.5 text-emerald-300 animate-pulse" />}
                          </span>
                        );
                      })}
                    </div>
                    <button
                      onClick={() => mpRef.current?.leaveParty()}
                      className="text-[10px] font-black text-red-300 hover:text-red-200 cursor-pointer ml-1"
                    >
                      Keluar
                    </button>
                  </div>
                )}

                {voiceUi.micPermissionError && (
                  <div className="bg-red-950/95 border border-red-400 rounded-xl px-2.5 py-1 text-[10px] font-bold text-red-200 max-w-xs">
                    {voiceUi.micPermissionError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => setActiveModal('characters')}
                    className="bg-slate-950/88 border-2 border-slate-700 hover:border-amber-400 rounded-2xl px-3 py-1.5 flex items-center gap-2 cursor-pointer transition shadow-lg"
                  >
                    <span
                      className="w-6 h-6 rounded-lg border border-white flex items-center justify-center font-display font-black text-xs text-white shrink-0"
                      style={{ backgroundColor: activeCharSpec.badgeHex }}
                    >
                      {activeCharSpec.name.charAt(0)}
                    </span>
                    <span className="text-xs font-extrabold text-white">{playerName || 'Player 01'}</span>
                  </button>

                  <button
                    onClick={() => setActiveModal('inventory')}
                    className="bg-slate-950/88 border-2 border-slate-700 hover:border-sky-400 rounded-2xl px-3 py-1.5 text-xs font-extrabold text-sky-300 cursor-pointer transition shadow-lg"
                  >
                    {WEAPONS[starterWeapon].shortName}
                  </button>

                  {/* Lobby Voice Chat Controls */}
                  <button
                    onClick={() => void voiceRef.current?.setMicEnabled(!voiceUi.micOn)}
                    className={`rounded-2xl px-2.5 py-1.5 border-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer transition shadow-lg ${
                      voiceUi.micOn
                        ? voiceUi.selfSpeaking
                          ? 'bg-emerald-400 text-slate-950 border-white ring-2 ring-emerald-300'
                          : 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                        : 'bg-slate-950/88 border-slate-700 text-slate-300 hover:border-emerald-400'
                    }`}
                    title={voiceUi.micOn ? 'Matikan Mikrofon' : 'Nyalakan Mikrofon'}
                  >
                    {voiceUi.micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{voiceUi.micOn ? 'Mic ON' : 'Mic OFF'}</span>
                  </button>

                  <button
                    onClick={() => voiceRef.current?.setSpeakerEnabled(!voiceUi.speakerOn)}
                    className={`rounded-2xl px-2.5 py-1.5 border-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer transition shadow-lg ${
                      voiceUi.speakerOn
                        ? 'bg-slate-950/88 border-sky-400/70 text-sky-300'
                        : 'bg-red-950/85 border-red-400 text-red-300'
                    }`}
                    title={voiceUi.speakerOn ? 'Suara Tim ON' : 'Suara Tim OFF'}
                  >
                    <Headphones className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Right Start Match CTA */}
              <div className="pointer-events-auto flex flex-col items-end gap-1.5">
                {!social.connected && !social.connecting && (
                  <button
                    onClick={() => void mpRef.current?.connect(playerName, selectedCharacter)}
                    className="px-2.5 py-1 rounded-xl bg-slate-950/90 border border-slate-700 text-[10px] font-bold text-amber-300 cursor-pointer hover:border-amber-400"
                  >
                    {social.serverError ? 'Reconnect Server' : 'Coba Online'}
                  </button>
                )}

                <button
                  onClick={handlePlayMatch}
                  className={`px-6 sm:px-8 py-3 rounded-2xl border-2 border-slate-950 font-display font-black text-base sm:text-lg tracking-wide active:translate-y-0.5 transition flex items-center gap-2 cursor-pointer ${
                    social.inQueue
                      ? 'bg-sky-400 text-slate-950 shadow-[0_4px_0_#0369a1]'
                      : 'bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 shadow-[0_4px_0_#92400e] hover:brightness-105'
                  }`}
                >
                  <Play className="w-4 h-4 fill-slate-950" />
                  {social.inQueue
                    ? 'BATALKAN ANTRIAN'
                    : social.party && social.party.members.length > 1
                      ? 'PLAY MABAR'
                      : social.connected
                        ? 'PLAY ONLINE'
                        : 'PLAY SOLO'}
                </button>
              </div>
            </div>

            {/* ============================================================
                LOBBY MODALS (SOLID/TRANSLUCENT SLATE — NO BACKDROP-BLUR)
               ============================================================ */}
            {activeModal !== 'none' && (
              <div
                onClick={() => setActiveModal('none')}
                className="pointer-events-auto absolute inset-0 z-30 bg-slate-950/75 flex items-center justify-center p-3 sm:p-5"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-2xl max-h-[88%] overflow-y-auto bg-slate-900 border-2 border-amber-400 rounded-3xl p-4 sm:p-5 shadow-2xl flex flex-col gap-3.5"
                >
                  {/* Modal Header */}
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                    <h2 className="font-display text-lg sm:text-xl font-black text-amber-300 flex items-center gap-2">
                      {activeModal === 'characters' && (
                        <>
                          <Sparkles className="w-5 h-5" /> PILIH KARAKTER KARTUN (6 HERO)
                        </>
                      )}
                      {activeModal === 'inventory' && (
                        <>
                          <Backpack className="w-5 h-5 text-sky-400" /> ARMORY & STARTER LOADOUT
                        </>
                      )}
                      {activeModal === 'friends' && (
                        <>
                          <UserPlus className="w-5 h-5 text-emerald-400" /> TEMAN & MABAR ONLINE
                        </>
                      )}
                      {activeModal === 'leaderboard' && (
                        <>
                          <Trophy className="w-5 h-5 text-emerald-400" /> KARIER & LEADERBOARD
                        </>
                      )}
                      {activeModal === 'quests' && (
                        <>
                          <Award className="w-5 h-5 text-emerald-400" /> MISI HARIAN & HADIAH
                        </>
                      )}
                    </h2>
                    <button
                      onClick={() => setActiveModal('none')}
                      className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 cursor-pointer"
                      aria-label="Tutup"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* MODAL: CHARACTERS */}
                  {activeModal === 'characters' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {ALL_CHARACTERS.map((charId) => {
                        const spec = CHARACTER_SPECS[charId];
                        const isSel = selectedCharacter === charId;
                        return (
                          <button
                            key={charId}
                            onClick={() => selectCharacter(charId)}
                            className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer flex flex-col gap-1.5 ${
                              isSel
                                ? 'bg-amber-400/15 border-amber-400 shadow-[0_3px_0_#92400e]'
                                : 'bg-slate-950/90 border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="w-9 h-9 rounded-xl border-2 border-white flex items-center justify-center font-display font-black text-base text-white shrink-0"
                                  style={{ backgroundColor: spec.badgeHex }}
                                >
                                  {spec.name.charAt(0)}
                                </span>
                                <div>
                                  <div className="font-display font-black text-sm text-white">{spec.name}</div>
                                  <div className="text-[10px] font-bold text-amber-300">{spec.title}</div>
                                </div>
                              </div>
                              {isSel && (
                                <span className="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-black text-[10px]">
                                  DIPILIH
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-300 leading-snug">{spec.tagline}</p>
                            <div className="text-[10px] font-bold text-sky-300">
                              Efek Eliminasi: {spec.deathLabel}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* MODAL: INVENTORY / WEAPONS */}
                  {activeModal === 'inventory' && (
                    <div className="flex flex-col gap-2.5">
                      <p className="text-xs text-slate-300">
                        Pilih senjata awal saat terjun dari pesawat. AWM Sniper bisa didapatkan dari{' '}
                        <span className="text-amber-300 font-bold">Supply Air Drop</span> atau bangunan militer.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {ALL_WEAPON_LIST.map((wId) => {
                          const w = WEAPONS[wId];
                          const canBeStarter = STARTER_OPTIONS.includes(wId);
                          const isEquipped = starterWeapon === wId;
                          return (
                            <div
                              key={wId}
                              className={`p-3 rounded-2xl border-2 flex flex-col gap-2 ${
                                isEquipped
                                  ? 'bg-sky-500/15 border-sky-400'
                                  : 'bg-slate-950/90 border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <div>
                                  <div className="font-display font-black text-sm text-white flex items-center gap-2">
                                    <span>{w.name}</span>
                                    <span
                                      className="w-2.5 h-2.5 rounded-full inline-block"
                                      style={{ backgroundColor: w.accentHex }}
                                    />
                                  </div>
                                  <div className="text-[10px] font-bold text-slate-400">
                                    {w.category} · {w.ammoType} · Mag {w.magSize}
                                  </div>
                                </div>
                                {canBeStarter ? (
                                  <button
                                    onClick={() => {
                                      setStarterWeapon(wId);
                                      engineRef.current?.setStarterWeapon(wId);
                                    }}
                                    className={`px-2.5 py-1 rounded-xl text-[10px] font-black cursor-pointer transition ${
                                      isEquipped
                                        ? 'bg-sky-400 text-slate-950'
                                        : 'bg-slate-800 text-slate-200 border border-slate-600 hover:border-sky-400'
                                    }`}
                                  >
                                    {isEquipped ? 'TERPASANG' : 'PAKAI'}
                                  </button>
                                ) : (
                                  <span className="px-2 py-1 rounded-xl bg-amber-400/20 border border-amber-400/60 text-amber-300 text-[10px] font-black">
                                    AIR DROP
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-3 gap-2 text-[10px] font-bold text-slate-300">
                                <div>
                                  DMG <span className="text-amber-300">{w.damage}{w.pellets > 1 ? `×${w.pellets}` : ''}</span>
                                </div>
                                <div>
                                  JARAK <span className="text-sky-300">{w.range}m</span>
                                </div>
                                <div>
                                  RELOAD <span className="text-emerald-300">{(w.reloadMs / 1000).toFixed(1)}s</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* MODAL: LEADERBOARD & CAREER */}
                  {activeModal === 'leaderboard' && (
                    <div className="flex flex-col gap-3">
                      <div className="grid grid-cols-4 gap-2 bg-slate-950 border border-slate-800 rounded-2xl p-3 text-center">
                        <div>
                          <div className="text-[10px] font-bold text-slate-400">MATCHES</div>
                          <div className="font-display text-lg font-black text-white">{career.matches}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold text-slate-400">WINS</div>
                          <div className="font-display text-lg font-black text-amber-400">{career.wins}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold text-slate-400">TOTAL KILLS</div>
                          <div className="font-display text-lg font-black text-emerald-400">{career.totalKills}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold text-slate-400">BEST RANK</div>
                          <div className="font-display text-lg font-black text-sky-400">
                            {career.matches > 0 ? `#${career.bestPlacement}` : '-'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="text-[11px] font-extrabold text-slate-400">TOP SURVIVORS</div>
                        {leaderboardEntries.map((entry, idx) => {
                          const cSpec = CHARACTER_SPECS[entry.characterId];
                          return (
                            <div
                              key={entry.name}
                              className={`px-3 py-2 rounded-xl border flex items-center justify-between text-xs ${
                                entry.isYou
                                  ? 'bg-amber-400/15 border-amber-400 font-bold'
                                  : 'bg-slate-950/90 border-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="w-5 text-center font-display font-black text-amber-300">
                                  #{idx + 1}
                                </span>
                                <span
                                  className="w-3 h-3 rounded-full"
                                  style={{ backgroundColor: cSpec.badgeHex }}
                                />
                                <span className="text-white">{entry.name}</span>
                              </div>
                              <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                                <span className="text-amber-300">{entry.wins}W</span>
                                <span className="text-emerald-300">{entry.kills}K</span>
                                <span className="text-slate-400 hidden sm:inline">DMG {entry.bestDamage}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* MODAL: QUESTS */}
                  {activeModal === 'quests' && (
                    <div className="flex flex-col gap-3">
                      <div className="text-xs text-slate-300">
                        Selesaikan misi setiap hari untuk klaim hadiah koin dan EXP akunmu!
                      </div>
                      <div className="flex flex-col gap-2">
                        {[
                          { title: 'Mainkan 1 Match Battle Royale', reward: '50 Coin + 100 EXP', done: career.matches > 0 },
                          { title: 'Raih Total 2 Kills Musuh / Bot', reward: '100 Coin + 200 EXP', done: career.totalKills >= 2 },
                          { title: 'Masuk Top 10 Survivor', reward: '150 Coin + 300 EXP', done: career.bestPlacement <= 10 },
                        ].map((q, idx) => (
                          <div key={idx} className="bg-slate-950 border border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-3">
                            <div className="flex flex-col gap-0.5">
                              <span className="text-xs font-bold text-white">{q.title}</span>
                              <span className="text-[10px] text-amber-300 font-extrabold">Hadiah: {q.reward}</span>
                            </div>
                            <span className={`px-3 py-1 rounded-xl text-[10px] font-black ${q.done ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'}`}>
                              {q.done ? 'SELESAI' : 'BELUM'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* MODAL: SETTINGS */}
                  {activeModal === 'settings' && (
                    <div className="flex flex-col gap-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 flex flex-col gap-2">
                          <label className="text-[11px] font-bold text-slate-400">NAMA PEMAIN</label>
                          <input
                            type="text"
                            value={playerName}
                            maxLength={16}
                            onChange={(e) => updatePlayerName(e.target.value)}
                            className="bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-1.5 text-xs font-bold text-white outline-none"
                          />
                        </div>

                        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 flex flex-col gap-2">
                          <span className="text-[11px] font-bold text-slate-400">KUALITAS GRAFIK</span>
                          <div className="flex gap-1.5">
                            {(
                              [
                                { id: 'auto', label: 'AUTO (Pintar)' },
                                { id: 'low', label: 'RINGAN' },
                                { id: 'high', label: 'HD' },
                              ] as { id: GraphicsQuality; label: string }[]
                            ).map((q) => (
                              <button
                                key={q.id}
                                onClick={() => {
                                  setGraphicsQuality(q.id);
                                  engineRef.current?.setGraphicsQuality(q.id);
                                  try {
                                    localStorage.setItem(GRAPHICS_PREF_KEY, q.id);
                                  } catch {
                                    // Ignore storage quota errors
                                  }
                                }}
                                className={`flex-1 py-1.5 px-1 rounded-xl text-[10px] font-extrabold uppercase cursor-pointer transition ${
                                  graphicsQuality === q.id
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-slate-900 border border-slate-700 text-slate-300'
                                }`}
                              >
                                {q.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 flex flex-col gap-2">
                          <div className="flex justify-between text-[11px] font-bold">
                            <span className="text-slate-400">SENSITIVITAS KAMERA</span>
                            <span className="text-amber-300 tabular-nums">{sensitivity.toFixed(1)}x</span>
                          </div>
                          <input
                            type="range"
                            min="0.4"
                            max="2.0"
                            step="0.1"
                            value={sensitivity}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setSensitivity(val);
                              engineRef.current?.setSensitivity(val);
                            }}
                            className="w-full accent-amber-400 cursor-pointer"
                          />
                        </div>

                        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 flex flex-col gap-2">
                          <div className="flex justify-between text-[11px] font-bold">
                            <span className="text-slate-400">SENSITIVITAS AIM (ADS)</span>
                            <span className="text-sky-300 tabular-nums">{aimSensitivity.toFixed(2)}x</span>
                          </div>
                          <input
                            type="range"
                            min="0.4"
                            max="1.8"
                            step="0.05"
                            value={aimSensitivity}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setAimSensitivity(val);
                              engineRef.current?.setAimSensitivity(val);
                            }}
                            className="w-full accent-sky-400 cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <button
                          onClick={() => {
                            const next = !soundEnabled;
                            setSoundEnabled(next);
                            engineRef.current?.setSoundEnabled(next);
                          }}
                          className={`px-3 py-2.5 rounded-2xl border-2 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer ${
                            soundEnabled
                              ? 'bg-emerald-400/15 border-emerald-400 text-emerald-300'
                              : 'bg-slate-950 border-slate-700 text-slate-400'
                          }`}
                        >
                          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                          <span>Efek Suara: {soundEnabled ? 'ON' : 'OFF'}</span>
                        </button>

                        <button
                          onClick={() => {
                            const next = !musicEnabled;
                            setMusicEnabled(next);
                            engineRef.current?.setMusicEnabled(next);
                          }}
                          className={`px-3 py-2.5 rounded-2xl border-2 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer ${
                            musicEnabled
                              ? 'bg-amber-400/15 border-amber-400 text-amber-300'
                              : 'bg-slate-950 border-slate-700 text-slate-400'
                          }`}
                        >
                          <Music className="w-4 h-4" />
                          <span>Musik Lobby: {musicEnabled ? 'ON' : 'OFF'}</span>
                        </button>

                        <button
                          onClick={() => {
                            setActiveModal('none');
                            setIsEditingHud(true);
                          }}
                          className="px-3 py-2.5 rounded-2xl bg-sky-400 text-slate-950 border-2 border-slate-950 text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-4 h-4" />
                          <span>ATUR HUD / UI</span>
                        </button>
                      </div>

                      <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-400">KESULITAN BOT AI</span>
                        <div className="flex gap-1.5">
                          {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => (
                            <button
                              key={d}
                              onClick={() => {
                                setDifficulty(d);
                                engineRef.current?.setDifficulty(d);
                              }}
                              className={`px-3 py-1 rounded-xl text-[11px] font-extrabold uppercase cursor-pointer ${
                                difficulty === d
                                  ? 'bg-sky-400 text-slate-950'
                                  : 'bg-slate-900 border border-slate-700 text-slate-300'
                              }`}
                            >
                              {d}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* MODAL: FRIENDS & MABAR ONLINE */}
                  {activeModal === 'friends' && (
                    <div className="flex flex-col gap-3">
                      {/* Connection & Self ID Banner */}
                      <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-bold text-slate-400">ID PEMAIN KAMU</div>
                          <div className="text-sm font-black text-white flex items-center gap-2">
                            <span>{social.self?.name || playerName || 'Player 01'}</span>
                            {social.self && (
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-400/20 border border-emerald-400/50 text-emerald-300 font-mono text-xs">
                                #{social.self.tag}
                              </span>
                            )}
                          </div>
                        </div>
                        {!social.connected && (
                          <div className="text-[11px] font-bold text-amber-300">
                            {social.serverError || 'Belum terhubung ke server multiplayer'}
                          </div>
                        )}
                      </div>

                      {/* Search Real Players */}
                      <div className="flex gap-2">
                        <div className="flex-1 relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => void runPlayerSearch(e.target.value)}
                            placeholder="Cari nama atau #TAG player asli..."
                            className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-xl pl-8 pr-3 py-2 text-xs text-white outline-none"
                          />
                        </div>
                        <button
                          onClick={() => mpRef.current?.refreshSocial()}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 cursor-pointer"
                        >
                          Refresh
                        </button>
                      </div>

                      {/* Search Results */}
                      {searchQuery.trim().length >= 2 && (
                        <div className="flex flex-col gap-1.5">
                          <div className="text-[10px] font-extrabold text-sky-300">
                            HASIL PENCARIAN {searchingPlayers ? '(Mencari...)' : ''}
                          </div>
                          {searchResults.length === 0 && !searchingPlayers ? (
                            <div className="text-xs text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
                              Tidak ditemukan player asli dengan nama/tag tersebut.
                            </div>
                          ) : (
                            searchResults.map((p) => {
                              const isFriend = social.friends.some((f) => f.id === p.id);
                              const isPending = social.outgoingRequests.some((r) => r.id === p.id);
                              return (
                                <div
                                  key={p.id}
                                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="w-3 h-3 rounded-full"
                                      style={{ backgroundColor: CHARACTER_SPECS[p.characterId]?.badgeHex || '#38bdf8' }}
                                    />
                                    <span className="text-xs font-bold text-white">{p.name}</span>
                                    <span className="text-[10px] font-mono text-slate-400">#{p.tag}</span>
                                    <span className={`text-[10px] font-bold ${p.online ? 'text-emerald-400' : 'text-slate-500'}`}>
                                      {p.online ? 'Online' : 'Offline'}
                                    </span>
                                  </div>
                                  {isFriend ? (
                                    <span className="text-[10px] font-bold text-emerald-400">Sudah Teman</span>
                                  ) : isPending ? (
                                    <span className="text-[10px] font-bold text-amber-300">Terkirim</span>
                                  ) : (
                                    <button
                                      onClick={() => mpRef.current?.sendFriendRequest(p.id)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-400 text-slate-950 text-[11px] font-black cursor-pointer"
                                    >
                                      + Tambah
                                    </button>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}

                      {/* Incoming Friend Requests */}
                      {social.incomingRequests.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <div className="text-[10px] font-extrabold text-amber-300">PERMINTAAN PERTEMANAN MASUK</div>
                          {social.incomingRequests.map((req) => (
                            <div
                              key={req.id}
                              className="px-3 py-2 rounded-xl bg-amber-400/10 border border-amber-400/60 flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-white">{req.name}</span>
                                <span className="text-[10px] font-mono text-amber-300">#{req.tag}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => mpRef.current?.respondFriendRequest(req.id, true)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-400 text-slate-950 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                                >
                                  <UserCheck className="w-3 h-3" /> Terima
                                </button>
                                <button
                                  onClick={() => mpRef.current?.respondFriendRequest(req.id, false)}
                                  className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                                >
                                  <UserX className="w-3 h-3" /> Tolak
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Friends List + Mabar Invite */}
                      <div className="flex flex-col gap-1.5">
                        <div className="text-[10px] font-extrabold text-slate-400">
                          DAFTAR TEMAN ({social.friends.length})
                        </div>
                        {social.friends.length === 0 ? (
                          <div className="text-xs text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
                            Belum ada teman. Tambahkan dari rekomendasi player asli di bawah atau cari #TAG.
                          </div>
                        ) : (
                          social.friends.map((f) => {
                            const inParty = social.party?.members.some((m) => m.id === f.id);
                            return (
                              <div
                                key={f.id}
                                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`w-2.5 h-2.5 rounded-full ${f.online ? 'bg-emerald-400' : 'bg-slate-600'}`}
                                  />
                                  <span className="text-xs font-bold text-white">{f.name}</span>
                                  <span className="text-[10px] font-mono text-slate-400">#{f.tag}</span>
                                  {f.inMatch && <span className="text-[10px] text-amber-300 font-bold">In Match</span>}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {inParty ? (
                                    <span className="text-[10px] font-bold text-emerald-300">Di Tim</span>
                                  ) : (
                                    <button
                                      disabled={!f.online || f.inMatch}
                                      onClick={() => mpRef.current?.inviteFriendToParty(f.id)}
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                                        f.online && !f.inMatch
                                          ? 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                      }`}
                                    >
                                      Undang Mabar
                                    </button>
                                  )}
                                  <button
                                    onClick={() => mpRef.current?.removeFriend(f.id)}
                                    className="p-1 rounded-lg bg-slate-900 hover:bg-red-950 text-slate-400 hover:text-red-300 border border-slate-700 cursor-pointer"
                                    title="Hapus Teman"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Real Player Recommendations ONLY (empty if no other real players exist!) */}
                      <div className="flex flex-col gap-1.5">
                        <div className="text-[10px] font-extrabold text-emerald-300">
                          REKOMENDASI PLAYER ASLI
                        </div>
                        {social.recommendations.length === 0 ? (
                          <div className="text-xs text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
                            Belum ada player asli lain yang terdaftar/online di server saat ini.
                          </div>
                        ) : (
                          social.recommendations.map((rec) => {
                            const isPending = social.outgoingRequests.some((r) => r.id === rec.id);
                            return (
                              <div
                                key={rec.id}
                                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`w-2.5 h-2.5 rounded-full ${rec.online ? 'bg-emerald-400' : 'bg-slate-600'}`}
                                  />
                                  <span className="text-xs font-bold text-white">{rec.name}</span>
                                  <span className="text-[10px] font-mono text-slate-400">#{rec.tag}</span>
                                  <span className="text-[10px] text-slate-400">
                                    {rec.wins}W · {rec.kills}K
                                  </span>
                                </div>
                                {isPending ? (
                                  <span className="text-[10px] font-bold text-amber-300">Menunggu Acc</span>
                                ) : (
                                  <button
                                    onClick={() => mpRef.current?.sendFriendRequest(rec.id)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-black cursor-pointer"
                                  >
                                    + Add Friend
                                  </button>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================
            2. CUSTOMIZABLE HUD WIDGETS (IN-GAME & HUD EDITOR MODE)
           ============================================================ */}
        {(showInGameHud || isEditingHud) && (
          <>
            {/* 2D Projected Screen Player Nameplates & Offscreen Teammate Arrows */}
            {!isEditingHud && hud.isMultiplayerMatch && hud.playerMarkers.length > 0 && (
              <div className="absolute inset-0 z-[15] pointer-events-none overflow-hidden">
                {hud.playerMarkers.map((m) => (
                  <div
                    key={m.id}
                    style={{ left: `${m.xPct}%`, top: `${m.yPct}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5"
                  >
                    {m.onScreen ? (
                      <div
                        className={`px-2 py-0.5 rounded-lg border shadow-md flex items-center gap-1.5 whitespace-nowrap ${
                          m.isTeammate
                            ? 'bg-emerald-950/90 border-emerald-400 text-emerald-100'
                            : 'bg-slate-950/85 border-amber-400/90 text-amber-100'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded text-[9px] font-black flex items-center justify-center shrink-0 ${
                            m.isTeammate ? 'bg-emerald-400 text-slate-950' : 'bg-amber-400 text-slate-950'
                          }`}
                        >
                          {m.isTeammate ? m.slotNumber || 'T' : 'P'}
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-extrabold leading-none">
                          {m.name}
                        </span>
                        <span className="text-[9px] font-mono opacity-85 leading-none">{m.distance}m</span>
                        {m.speaking && <Radio className="w-3 h-3 text-emerald-300 animate-pulse shrink-0" />}
                      </div>
                    ) : (
                      <div className="px-2 py-0.5 rounded-xl bg-emerald-950/92 border-2 border-emerald-400 text-emerald-100 shadow-lg flex items-center gap-1 whitespace-nowrap">
                        <Navigation
                          className="w-3 h-3 text-emerald-300 fill-emerald-300 shrink-0"
                          style={{ transform: `rotate(${(m.offscreenAngle * 180) / Math.PI + 90}deg)` }}
                        />
                        <span className="text-[10px] font-black">{m.name}</span>
                        <span className="text-[9px] font-mono text-emerald-300">{m.distance}m</span>
                      </div>
                    )}
                    {m.onScreen && m.isTeammate && (
                      <div className="w-16 h-1 rounded-full bg-slate-900/90 border border-emerald-400/50 overflow-hidden">
                        <div className="h-full bg-emerald-400" style={{ width: `${m.health}%` }} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Widget 1: Compact Sector, Zone, Alerts & Squad Teammate Bars */}
            <div style={getWidgetStyle('sectorCard')} className="absolute z-20 flex flex-col gap-1 pointer-events-none">
              <div className="bg-slate-950/85 border border-slate-700 rounded-xl px-2.5 py-1 flex items-center gap-2 text-[11px] font-extrabold shadow">
                <span className="text-amber-300 whitespace-nowrap">{hud.sectorLabel.split('·')[0].trim()}</span>
                <span className="text-slate-600">|</span>
                <span className="text-sky-300 font-mono tabular-nums">{hud.zoneCountdown}s</span>
                <span className="text-slate-600">|</span>
                <span className="font-mono tabular-nums text-slate-300">{formatTime(hud.matchTimeSec)}</span>
              </div>

              {/* Pro Squad Status Panel (Always shows teammates' HP, Distance & Voice) */}
              {!isEditingHud && hud.isMultiplayerMatch && hud.squadMembers.length > 0 && (
                <div className="flex flex-col gap-1 mt-0.5 max-w-[195px]">
                  {hud.squadMembers.map((tm) => (
                    <div
                      key={tm.id}
                      className={`px-2 py-1 rounded-xl border flex flex-col gap-0.5 shadow ${
                        tm.alive
                          ? 'bg-slate-950/85 border-emerald-400/70'
                          : 'bg-slate-950/75 border-red-500/60 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 text-[10px] font-extrabold">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="w-3.5 h-3.5 rounded bg-emerald-400 text-slate-950 text-[9px] font-black flex items-center justify-center shrink-0">
                            {tm.slotNumber}
                          </span>
                          <span className="text-white truncate">{tm.name}</span>
                          {tm.speaking && <Radio className="w-3 h-3 text-emerald-400 animate-pulse shrink-0" />}
                        </div>
                        <span className="font-mono text-[9px] text-emerald-300 shrink-0">
                          {tm.alive ? `${tm.distance}m` : 'KO'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${tm.health > 30 ? 'bg-emerald-400' : 'bg-red-500'}`}
                          style={{ width: `${tm.alive ? tm.health : 0}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!isEditingHud && hud.outsideZone && (
                <div className="bg-sky-950/92 border border-sky-400 rounded-lg px-2 py-0.5 text-[10px] font-bold text-sky-100 w-fit">
                  Di Luar Zona Aman
                </div>
              )}

              {!isEditingHud && hud.inDangerZone && (
                <div className="bg-red-950/92 border border-red-500 rounded-lg px-2 py-0.5 text-[10px] font-bold text-red-100 w-fit">
                  RED ZONE!
                </div>
              )}

              {!isEditingHud && killFeed.length > 0 && (
                <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2 py-0.5 text-[10px] font-semibold text-slate-200 w-fit max-w-[220px] truncate">
                  {killFeed[0]}
                </div>
              )}
            </div>

            {/* Widget 2: Compact Alive/Kills + Voice + Room Players + HUD/Sound + Square Minimap */}
            <div style={getWidgetStyle('topRight')} className="absolute z-20 flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-1">
                <div className="bg-slate-950/88 border border-slate-700 rounded-xl px-2 py-1 text-xs font-extrabold flex items-center gap-1.5 tabular-nums shadow">
                  <span className="flex items-center gap-1 text-sky-300">
                    <Users className="w-3.5 h-3.5" /> {hud.aliveCount}
                  </span>
                  <span className="text-slate-600">|</span>
                  <span className="flex items-center gap-1 text-amber-300">
                    <Skull className="w-3.5 h-3.5" /> {hud.killCount}
                  </span>
                </div>

                {hud.isMultiplayerMatch && (
                  <>
                    <button
                      {...pressAction(() => setIsRoomRosterOpen((v) => !v))}
                      className="px-2 py-1 rounded-xl bg-slate-950/88 border border-emerald-400/80 text-emerald-300 text-[10px] font-black cursor-pointer hover:bg-emerald-400 hover:text-slate-950 transition touch-none flex items-center gap-1"
                      aria-label="Pemain Satu Room"
                    >
                      <Users className="w-3 h-3" />
                      <span>{hud.humanCount}</span>
                    </button>

                    <button
                      {...pressAction(() => {
                        const next: VoiceChannel = voiceUi.channel === 'team' ? 'all' : 'team';
                        voiceRef.current?.setChannel(next);
                      })}
                      className={`px-2 py-1 rounded-xl border text-[10px] font-black cursor-pointer transition touch-none ${
                        voiceUi.channel === 'all'
                          ? 'bg-amber-400 text-slate-950 border-white'
                          : 'bg-slate-950/88 border-emerald-400/70 text-emerald-300'
                      }`}
                      title="Saluran Suara: TIM atau SEMUA"
                    >
                      {voiceUi.channel === 'all' ? 'ALL' : 'TIM'}
                    </button>

                    <button
                      {...pressAction(() => void voiceRef.current?.setMicEnabled(!voiceUi.micOn))}
                      className={`p-1.5 rounded-xl border cursor-pointer transition touch-none ${
                        voiceUi.micOn
                          ? voiceUi.selfSpeaking
                            ? 'bg-emerald-400 text-slate-950 border-white ring-2 ring-emerald-300'
                            : 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                          : 'bg-slate-950/88 border-slate-700 text-slate-300'
                      }`}
                      aria-label="Mikrofon"
                    >
                      {voiceUi.micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      {...pressAction(() => voiceRef.current?.setSpeakerEnabled(!voiceUi.speakerOn))}
                      className={`p-1.5 rounded-xl border cursor-pointer transition touch-none ${
                        voiceUi.speakerOn
                          ? 'bg-slate-950/88 border-sky-400/70 text-sky-300'
                          : 'bg-red-950/90 border-red-400 text-red-300'
                      }`}
                      aria-label="Speaker Voice"
                    >
                      <Headphones className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                <button
                  {...pressAction(() => setIsEditingHud(true))}
                  className="p-1.5 rounded-xl bg-slate-950/88 border border-slate-700 text-sky-300 cursor-pointer hover:border-sky-400 transition touch-none"
                  aria-label="Atur UI"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>

                <button
                  {...pressAction(() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    engineRef.current?.setSoundEnabled(next);
                  })}
                  className="p-1.5 rounded-xl bg-slate-950/88 border border-slate-700 text-amber-300 cursor-pointer hover:border-amber-400 transition touch-none"
                  aria-label="Toggle Audio"
                >
                  {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
              </div>

              <button
                type="button"
                {...pressAction(() => setIsMapOpen(true))}
                className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 border-slate-800 hover:border-amber-400 bg-sky-400 overflow-hidden shadow-xl cursor-pointer touch-none active:scale-95 transition"
                aria-label="Buka Peta Pulau"
              >
                <canvas ref={minimapRef} width={300} height={300} className="w-full h-full block" />
                <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-slate-950/85 text-[8px] font-black text-amber-300 pointer-events-none">
                  MAP
                </span>
              </button>
            </div>

            {/* Room Players Roster Drawer (Tap player count badge in match) */}
            {isRoomRosterOpen && hud.isMultiplayerMatch && !isEditingHud && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setIsRoomRosterOpen(false);
                }}
                className="absolute inset-0 z-40 bg-slate-950/75 flex items-center justify-center p-4"
              >
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md max-h-[82%] overflow-y-auto bg-slate-900 border-2 border-emerald-400 rounded-3xl p-4 shadow-2xl flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-emerald-300" />
                      <h3 className="font-display text-sm font-black text-emerald-300">
                        PEMAIN SATU ROOM ({hud.humanCount})
                      </h3>
                    </div>
                    <button
                      onClick={() => setIsRoomRosterOpen(false)}
                      className="p-1 rounded-xl bg-slate-800 border border-slate-600 text-slate-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Self Entry */}
                  <div className="px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/70 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black">
                        KAMU
                      </span>
                      <span className="font-extrabold text-white">{playerName || 'Player 01'}</span>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-300">
                      {voiceUi.micOn ? (voiceUi.selfSpeaking ? 'Berbicara...' : 'Mic ON') : 'Mic OFF'}
                    </span>
                  </div>

                  {hud.roomRoster.length === 0 ? (
                    <div className="text-xs text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-3 text-center">
                      Belum ada pemain asli lain di room ini (bermain bersama 120 Bot).
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {hud.roomRoster.map((rp) => {
                        const isFriend = social.friends.some((f) => f.id === rp.id);
                        const isPendingReq = social.outgoingRequests.some((r) => r.id === rp.id);
                        const isMuted = voiceUi.mutedPeers.includes(rp.id);
                        return (
                          <div
                            key={rp.id}
                            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: CHARACTER_SPECS[rp.characterId]?.badgeHex || '#38bdf8' }}
                              />
                              <div className="min-w-0 leading-tight">
                                <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                                  <span className="truncate">{rp.name}</span>
                                  {rp.isTeammate && (
                                    <span className="px-1.5 py-0.2 rounded bg-emerald-400 text-slate-950 text-[9px] font-black">
                                      TIM
                                    </span>
                                  )}
                                  {rp.speaking && <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {rp.alive ? `${rp.distance}m` : 'Eliminated'} · {rp.kills} Kills
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() => voiceRef.current?.togglePeerMuted(rp.id)}
                                className={`p-1.5 rounded-lg border text-[10px] cursor-pointer ${
                                  isMuted
                                    ? 'bg-red-950 border-red-400 text-red-300'
                                    : 'bg-slate-800 border-slate-600 text-slate-200'
                                }`}
                                title={isMuted ? 'Unmute Player' : 'Mute Player'}
                              >
                                {isMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                              </button>
                              {!isFriend &&
                                (isPendingReq ? (
                                  <span className="text-[10px] font-bold text-amber-300">Terkirim</span>
                                ) : (
                                  <button
                                    onClick={() => mpRef.current?.sendFriendRequest(rp.id)}
                                    className="px-2 py-1 rounded-lg bg-emerald-400 text-slate-950 text-[10px] font-black cursor-pointer"
                                  >
                                    + Teman
                                  </button>
                                ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* ============================================================
            2B. PULAU TERPENCIL WARMUP ISLAND HUD (30s COUNTDOWN)
           ============================================================ */}
        {hud.phase === 'warmup' && !isEditingHud && (
          <>
            <div className="absolute left-1/2 -translate-x-1/2 top-3 z-20 pointer-events-none bg-slate-950/92 border-2 border-amber-400 rounded-2xl px-4 py-2 flex flex-col items-center gap-0.5 shadow-2xl max-w-[90%]">
              <div className="font-display font-black text-xs sm:text-sm tracking-wide text-amber-300 text-center">
                PULAU TERPENCIL · MENUNGGU SURVIVOR
              </div>
              <div className="flex items-center gap-3 text-xs font-extrabold text-white">
                <span className="text-sky-300">{hud.aliveCount} Pemain Terkumpul</span>
                <span className="text-slate-600">|</span>
                <span className="font-mono tabular-nums text-emerald-300">
                  Pesawat Berangkat: {hud.warmupCountdown}s
                </span>
              </div>
            </div>

            <div
              style={getWidgetStyle('joystick')}
              ref={joyZoneRef}
              onTouchStart={(e) => {
                e.stopPropagation();
                if (joyTouchIdRef.current !== null) return;
                const t = e.changedTouches[0];
                if (!t) return;
                joyTouchIdRef.current = t.identifier;
                updateJoystickFromScreen(t.clientX, t.clientY);
              }}
              onTouchMove={(e) => {
                e.stopPropagation();
                for (let i = 0; i < e.changedTouches.length; i++) {
                  const t = e.changedTouches[i];
                  if (t.identifier === joyTouchIdRef.current) {
                    updateJoystickFromScreen(t.clientX, t.clientY);
                  }
                }
              }}
              onTouchEnd={(e) => {
                e.stopPropagation();
                for (let i = 0; i < e.changedTouches.length; i++) {
                  if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
                    resetJoystick();
                  }
                }
              }}
              onTouchCancel={(e) => {
                for (let i = 0; i < e.changedTouches.length; i++) {
                  if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
                    resetJoystick();
                  }
                }
              }}
              className="absolute z-20 w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-950/50 border-2 border-white/75 flex items-center justify-center touch-none shadow-lg"
            >
              <div className="w-12 h-12 rounded-full border border-white/20 pointer-events-none flex items-center justify-center">
                <div
                  ref={joyKnobRef}
                  className="w-10 h-10 rounded-full bg-amber-400 border-2 border-slate-950 pointer-events-none shadow"
                />
              </div>
            </div>

            <div className="absolute bottom-5 right-5 z-20 flex items-center gap-2">
              <button
                {...pressAction(() => engineRef.current?.toggleCrouch())}
                className={`px-3.5 py-2.5 rounded-xl border-2 text-xs font-black cursor-pointer active:scale-95 touch-none ${
                  hud.isCrouch
                    ? 'bg-amber-400 text-slate-950 border-white'
                    : 'bg-slate-950/90 text-white border-slate-600'
                }`}
              >
                CROUCH
              </button>
              <button
                {...pressAction(() => engineRef.current?.jump())}
                className="px-4 py-3 rounded-2xl bg-emerald-400 border-2 border-slate-950 text-slate-950 font-display font-black text-sm shadow-[0_4px_0_#065f46] active:scale-95 cursor-pointer touch-none"
              >
                JUMP
              </button>
            </div>
          </>
        )}

        {/* ============================================================
            3. AIRCRAFT FLIGHT HUD
           ============================================================ */}
        {hud.phase === 'plane' && !isEditingHud && (
          <div className="absolute inset-x-0 bottom-5 z-20 flex items-center justify-between px-5 pointer-events-none">
            <div className="bg-slate-950/90 border-2 border-slate-700 rounded-2xl px-4 py-2.5 text-xs shadow-lg">
              <div className="font-display font-black text-amber-300 text-sm">C-130 CARTOON AIRCRAFT</div>
              <div className="text-slate-300 mt-0.5 font-semibold">
                Geser layar untuk cek pulau · Auto terjun{' '}
                <span className="font-mono tabular-nums text-white font-black">{hud.planeCountdown}s</span>
              </div>
            </div>

            <button
              {...pressAction(() => engineRef.current?.jumpFromPlane())}
              className="pointer-events-auto px-7 py-3.5 rounded-2xl bg-emerald-400 hover:bg-emerald-300 border-2 border-slate-950 text-slate-950 font-display font-black text-base sm:text-lg shadow-[0_4px_0_#065f46] active:translate-y-0.5 transition cursor-pointer touch-none"
            >
              TERJUN PAYUNG
            </button>
          </div>
        )}

        {/* ============================================================
            4. PARACHUTE & SKYDIVING HUD
           ============================================================ */}
        {hud.phase === 'parachute' && !isEditingHud && (
          <>
            <div className="absolute left-1/2 -translate-x-1/2 top-3 z-20 pointer-events-none bg-slate-950/90 border-2 border-slate-700 rounded-2xl px-4 py-1.5 flex items-center gap-4 text-xs shadow-lg">
              <div className="flex items-center gap-1.5">
                <Wind className="w-4 h-4 text-sky-400" />
                <span className="text-slate-400 text-[10px] font-bold">ALT</span>
                <span className="font-display font-black text-sm text-amber-300 tabular-nums">
                  {hud.altitude}m
                </span>
              </div>
              <span className="text-slate-700">|</span>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 text-[10px] font-bold">SPEED</span>
                <span className="font-display font-black text-sm text-white tabular-nums">
                  {hud.fallSpeedKmh} km/h
                </span>
              </div>
            </div>

            <div
              style={getWidgetStyle('joystick')}
              ref={joyZoneRef}
              onTouchStart={(e) => {
                e.stopPropagation();
                if (joyTouchIdRef.current !== null) return;
                const t = e.changedTouches[0];
                if (!t) return;
                joyTouchIdRef.current = t.identifier;
                updateJoystickFromScreen(t.clientX, t.clientY);
              }}
              onTouchMove={(e) => {
                e.stopPropagation();
                for (let i = 0; i < e.changedTouches.length; i++) {
                  const t = e.changedTouches[i];
                  if (t.identifier === joyTouchIdRef.current) {
                    updateJoystickFromScreen(t.clientX, t.clientY);
                  }
                }
              }}
              onTouchEnd={(e) => {
                e.stopPropagation();
                for (let i = 0; i < e.changedTouches.length; i++) {
                  if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
                    resetJoystick();
                  }
                }
              }}
              onTouchCancel={(e) => {
                for (let i = 0; i < e.changedTouches.length; i++) {
                  if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
                    resetJoystick();
                  }
                }
              }}
              className="absolute z-20 w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-950/50 border-2 border-white/75 flex items-center justify-center touch-none"
            >
              <div
                ref={joyKnobRef}
                className="w-10 h-10 rounded-full bg-amber-400 border-2 border-slate-950 pointer-events-none shadow-lg"
              />
            </div>

            {!hud.parachuteOpen && (
              <button
                {...pressAction(() => engineRef.current?.openParachute())}
                className="absolute bottom-6 right-5 z-20 px-6 py-3.5 rounded-2xl bg-amber-400 border-2 border-slate-950 text-slate-950 font-display font-black text-sm sm:text-base shadow-[0_4px_0_#92400e] active:translate-y-0.5 transition cursor-pointer touch-none"
              >
                BUKA PARASUT
              </button>
            )}
          </>
        )}

        {/* ============================================================
            5. ACTIVE COMBAT & VEHICLE HUD (OR EDITOR PREVIEW)
           ============================================================ */}
        {(hud.phase === 'playing' || isEditingHud) && (
          <>
            {/* Center Crosshair + Hitmarker */}
            {!hud.inVehicle && !isEditingHud && (
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none">
                <div className="relative w-6 h-6 flex items-center justify-center">
                  <div className="w-1.5 h-1.5 rounded-full bg-amber-300 border border-slate-950" />
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-1.5 bg-white" />
                  <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-0.5 h-1.5 bg-white" />
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 h-0.5 w-1.5 bg-white" />
                  <div className="absolute right-0 top-1/2 -translate-y-1/2 h-0.5 w-1.5 bg-white" />
                  {hud.hitMarker !== 'none' && (
                    <Crosshair
                      className={`w-7 h-7 absolute ${
                        hud.hitMarker === 'kill' ? 'text-red-500' : 'text-amber-300'
                      }`}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Contextual Loot / Vehicle Prompt */}
            {(hud.nearbyVehicle || hud.nearbyLoot) && !hud.inVehicle && !isEditingHud && (
              <div className="absolute bottom-[74px] sm:bottom-[82px] left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
                {hud.nearbyVehicle && (
                  <button
                    {...pressAction(() => engineRef.current?.interact())}
                    className="px-3.5 py-2 rounded-xl bg-amber-400 border-2 border-slate-950 text-slate-950 font-black text-xs shadow-lg flex items-center gap-1.5 active:scale-95 cursor-pointer whitespace-nowrap touch-none"
                  >
                    <Truck className="w-3.5 h-3.5" /> {hud.nearbyVehicle.label}
                  </button>
                )}
                {hud.nearbyLoot && (
                  <button
                    {...pressAction(() => engineRef.current?.interact())}
                    className="px-3.5 py-2 rounded-xl bg-emerald-400 border-2 border-slate-950 text-slate-950 font-black text-xs shadow-lg flex items-center gap-1.5 active:scale-95 cursor-pointer whitespace-nowrap touch-none"
                  >
                    <Package className="w-3.5 h-3.5" /> Ambil {hud.nearbyLoot.label}
                  </button>
                )}
              </div>
            )}

            {/* Widget 3: Health, Armor, Helmet & Weapon Slots */}
            <div
              style={getWidgetStyle('statusBar')}
              className="absolute z-20 flex items-center gap-2.5 sm:gap-3 bg-slate-950/90 border-2 border-slate-700 rounded-2xl px-3 py-1.5 sm:px-3.5 sm:py-2 shadow-xl"
            >
              <div className="flex flex-col gap-1 w-28 sm:w-36">
                <div className="flex items-center gap-1.5 text-[11px] font-bold">
                  <Heart className="w-3.5 h-3.5 text-red-500 fill-red-500 shrink-0" />
                  <div className="flex-1 h-2.5 bg-slate-800 border border-slate-700 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${hud.health > 30 ? 'bg-emerald-400' : 'bg-red-500'}`}
                      style={{ width: `${hud.health}%` }}
                    />
                  </div>
                  <span className="tabular-nums w-6 text-right font-extrabold">{hud.health}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-sky-300">
                  <Shield className="w-3 h-3 shrink-0" />
                  <div className="flex-1 h-2 bg-slate-800 border border-slate-700 rounded-full overflow-hidden">
                    <div className="h-full bg-sky-400 transition-all" style={{ width: `${hud.armor}%` }} />
                  </div>
                  <span className="tabular-nums w-6 text-right">{hud.armor}</span>
                </div>
              </div>

              {!hud.inVehicle ? (
                <div className="flex items-center gap-1.5 border-l border-slate-700 pl-2.5 sm:pl-3">
                  {[0, 1].map((idx) => {
                    const slot = hud.slots[idx as 0 | 1];
                    const active = hud.activeSlot === idx;
                    const wSpec = slot ? WEAPONS[slot.weaponId] : null;
                    return (
                      <button
                        key={idx}
                        {...pressAction(() => engineRef.current?.switchWeaponSlot(idx as 0 | 1))}
                        className={`px-2 sm:px-2.5 py-1 rounded-xl border-2 text-left cursor-pointer min-w-[70px] sm:min-w-[82px] transition touch-none ${
                          active
                            ? 'bg-amber-400/20 border-amber-400 text-white'
                            : 'bg-slate-900/90 border-slate-700 text-slate-400 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] sm:text-[11px] font-black text-amber-300 leading-tight whitespace-nowrap">
                            {wSpec ? wSpec.shortName : `Slot ${idx + 1}`}
                          </span>
                          {wSpec && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: wSpec.accentHex }}
                            />
                          )}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums leading-tight mt-0.5">
                          {slot ? `${slot.magAmmo}/${slot.reserveAmmo}` : 'Empty'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="border-l border-slate-700 pl-3 flex items-center gap-3">
                  <div>
                    <div className="text-[11px] font-black text-amber-300 leading-tight">{hud.vehicleName}</div>
                    <div className="text-[11px] font-mono tabular-nums leading-tight mt-0.5">
                      {hud.vehicleSpeedKmh} km/h · HP {Math.round((hud.vehicleHealth / hud.vehicleMaxHealth) * 100)}%
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ON-FOOT CONTROLS (OR EDITOR PREVIEW) */}
            {!hud.inVehicle || isEditingHud ? (
              <>
                {/* Widget 4: Left Virtual Joystick */}
                <div
                  style={getWidgetStyle('joystick')}
                  ref={joyZoneRef}
                  onTouchStart={(e) => {
                    if (isEditingHud) return;
                    e.stopPropagation();
                    if (joyTouchIdRef.current !== null) return;
                    const t = e.changedTouches[0];
                    if (!t) return;
                    joyTouchIdRef.current = t.identifier;
                    updateJoystickFromScreen(t.clientX, t.clientY);
                  }}
                  onTouchMove={(e) => {
                    if (isEditingHud) return;
                    e.stopPropagation();
                    for (let i = 0; i < e.changedTouches.length; i++) {
                      const t = e.changedTouches[i];
                      if (t.identifier === joyTouchIdRef.current) {
                        updateJoystickFromScreen(t.clientX, t.clientY);
                      }
                    }
                  }}
                  onTouchEnd={(e) => {
                    if (isEditingHud) return;
                    e.stopPropagation();
                    for (let i = 0; i < e.changedTouches.length; i++) {
                      if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
                        resetJoystick();
                      }
                    }
                  }}
                  onTouchCancel={(e) => {
                    for (let i = 0; i < e.changedTouches.length; i++) {
                      if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
                        resetJoystick();
                      }
                    }
                  }}
                  className="absolute z-20 w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-950/50 border-2 border-white/75 flex items-center justify-center touch-none shadow-lg"
                >
                  <div className="w-12 h-12 rounded-full border border-white/20 pointer-events-none flex items-center justify-center">
                    <div
                      ref={joyKnobRef}
                      className="w-10 h-10 rounded-full bg-amber-400 border-2 border-slate-950 pointer-events-none shadow"
                    />
                  </div>
                </div>

                {/* Widget 5: Utility Bar */}
                <div style={getWidgetStyle('utilityPad')} className="absolute z-20 flex items-center gap-1.5">
                  <button
                    {...pressAction(() => engineRef.current?.useMedkit())}
                    className="px-2.5 py-2 rounded-xl bg-slate-950/90 border-2 border-emerald-400 text-emerald-300 text-[11px] font-black cursor-pointer active:scale-95 whitespace-nowrap touch-none"
                  >
                    MED ({hud.medkits})
                  </button>
                  <button
                    {...pressAction(() => engineRef.current?.toggleCrouch())}
                    className={`px-2.5 py-2 rounded-xl border-2 text-[11px] font-black cursor-pointer active:scale-95 whitespace-nowrap touch-none ${
                      hud.isCrouch
                        ? 'bg-amber-400 text-slate-950 border-white'
                        : 'bg-slate-950/90 text-white border-slate-600'
                    }`}
                  >
                    CROUCH
                  </button>
                  <button
                    {...pressAction(() => engineRef.current?.startReload())}
                    className="px-2.5 py-2 rounded-xl bg-slate-950/90 border-2 border-slate-600 text-white text-[11px] font-black cursor-pointer active:scale-95 whitespace-nowrap touch-none"
                  >
                    {hud.isReloading ? 'WAIT...' : 'RELOAD'}
                  </button>
                  <button
                    {...pressAction(() => engineRef.current?.triggerEmote('dance'))}
                    className="px-2.5 py-2 rounded-xl bg-slate-950/90 border-2 border-amber-400 text-amber-300 text-[11px] font-black cursor-pointer active:scale-95 whitespace-nowrap touch-none"
                  >
                    🕺 EMOTE
                  </button>
                </div>

                {/* Widget 6: Primary Combat Column (SCOPE ADS for scoped sniper only, JUMP, FIRE) */}
                <div style={getWidgetStyle('combatPad')} className="absolute z-20 flex flex-col items-end gap-1.5">
                  <div className="flex gap-1.5">
                    {activeHasScope && (
                      <button
                        {...pressAction(() => engineRef.current?.toggleADS())}
                        className={`px-3 py-2 rounded-xl border-2 text-[11px] font-black cursor-pointer active:scale-95 touch-none ${
                          hud.isADS
                            ? 'bg-amber-400 text-slate-950 border-white'
                            : 'bg-slate-950/90 text-amber-300 border-amber-400'
                        }`}
                      >
                        SCOPE
                      </button>
                    )}
                    <button
                      {...pressAction(() => engineRef.current?.jump())}
                      className={`px-3 py-2 rounded-xl border-2 text-[11px] font-black cursor-pointer active:scale-95 touch-none transition ${
                        hud.canVaultWindow
                          ? 'bg-amber-400 text-slate-950 border-white shadow-[0_3px_0_#92400e]'
                          : 'bg-slate-950/90 border-slate-600 text-white'
                      }`}
                    >
                      {hud.canVaultWindow ? 'VAULT' : 'JUMP'}
                    </button>
                  </div>

                  <button
                    onMouseDown={(e) => {
                      if (isEditingHud) return;
                      e.stopPropagation();
                      fireMouseDownRef.current = true;
                      lastFirePosRef.current = toLandscapePoint(e.clientX, e.clientY);
                      engineRef.current?.setFiring(true);
                    }}
                    onTouchStart={(e) => {
                      if (isEditingHud) return;
                      e.stopPropagation();
                      if (fireTouchIdRef.current !== null) return;
                      const t = e.changedTouches[0];
                      if (t) {
                        fireTouchIdRef.current = t.identifier;
                        lastFirePosRef.current = toLandscapePoint(t.clientX, t.clientY);
                      }
                      engineRef.current?.setFiring(true);
                    }}
                    onTouchMove={(e) => {
                      if (isEditingHud) return;
                      e.stopPropagation();
                      for (let i = 0; i < e.changedTouches.length; i++) {
                        const t = e.changedTouches[i];
                        if (t.identifier === fireTouchIdRef.current) {
                          const pt = toLandscapePoint(t.clientX, t.clientY);
                          const dx = pt.x - lastFirePosRef.current.x;
                          const dy = pt.y - lastFirePosRef.current.y;
                          engineRef.current?.addLookDelta(dx, dy);
                          lastFirePosRef.current = pt;
                        }
                      }
                    }}
                    onTouchEnd={(e) => {
                      if (isEditingHud) return;
                      e.stopPropagation();
                      for (let i = 0; i < e.changedTouches.length; i++) {
                        if (e.changedTouches[i].identifier === fireTouchIdRef.current) {
                          fireTouchIdRef.current = null;
                          engineRef.current?.setFiring(false);
                        }
                      }
                    }}
                    onTouchCancel={(e) => {
                      if (isEditingHud) return;
                      e.stopPropagation();
                      fireTouchIdRef.current = null;
                      engineRef.current?.setFiring(false);
                    }}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-red-600 hover:bg-red-500 border-4 border-amber-400 font-display font-black text-sm sm:text-base shadow-[0_4px_0_#7f1d1d] active:scale-90 transition cursor-pointer touch-none"
                  >
                    FIRE
                  </button>
                </div>
              </>
            ) : (
              /* VEHICLE MOBILE CONTROLS */
              <>
                <div className="absolute bottom-4 left-4 sm:bottom-5 sm:left-5 z-20 flex gap-2.5">
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      syncVehicleInputs({ steer: -1 });
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      syncVehicleInputs({ steer: 0 });
                    }}
                    onPointerCancel={() => syncVehicleInputs({ steer: 0 })}
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-950/90 border-2 border-amber-400 font-display font-black text-lg active:bg-amber-400 active:text-slate-950 cursor-pointer touch-none"
                  >
                    ◀
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      syncVehicleInputs({ steer: 1 });
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      syncVehicleInputs({ steer: 0 });
                    }}
                    onPointerCancel={() => syncVehicleInputs({ steer: 0 })}
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-950/90 border-2 border-amber-400 font-display font-black text-lg active:bg-amber-400 active:text-slate-950 cursor-pointer touch-none"
                  >
                    ▶
                  </button>
                </div>

                <div className="absolute bottom-4 right-4 sm:bottom-5 sm:right-5 z-20 flex items-end gap-2">
                  <button
                    {...pressAction(() => engineRef.current?.interact())}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-950/95 border-2 border-red-400 text-red-300 font-black text-xs cursor-pointer touch-none"
                  >
                    EXIT
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      syncVehicleInputs({ brake: true });
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      syncVehicleInputs({ brake: false });
                    }}
                    onPointerCancel={() => syncVehicleInputs({ brake: false })}
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-red-600/95 border-2 border-white font-display font-black text-xs cursor-pointer touch-none"
                  >
                    BRAKE
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      syncVehicleInputs({ gas: true });
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      syncVehicleInputs({ gas: false });
                    }}
                    onPointerCancel={() => syncVehicleInputs({ gas: false })}
                    className="w-14 h-18 sm:w-16 sm:h-20 rounded-2xl bg-emerald-500 border-2 border-amber-300 text-slate-950 font-display font-black text-sm cursor-pointer touch-none"
                  >
                    GAS
                  </button>
                </div>
              </>
            )}

            {/* Reloading indicator */}
            {hud.isReloading && activeWeaponSpec && !isEditingHud && (
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 translate-y-8 z-20 pointer-events-none bg-slate-950/90 border-2 border-amber-400 rounded-xl px-3 py-1 text-xs font-extrabold text-amber-300">
                Reloading {activeWeaponSpec.shortName}...
              </div>
            )}
          </>
        )}

        {/* ============================================================
            6. SPECTATING HUD
           ============================================================ */}
        {hud.phase === 'spectating' && !isEditingHud && (
          <div className="absolute inset-x-0 top-3 z-30 flex items-center justify-center px-4 pointer-events-none">
            <div className="pointer-events-auto bg-slate-950/92 border-2 border-sky-400 rounded-2xl px-4 py-2 flex items-center gap-3 shadow-2xl">
              <div className="flex items-center gap-1.5 text-sky-300 font-display font-black text-xs">
                <Eye className="w-4 h-4" />
                <span>SPECTATING</span>
              </div>
              <span className="text-slate-600">|</span>
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: CHARACTER_SPECS[hud.spectatingCharId].badgeHex }}
                />
                <span className="font-extrabold text-sm text-white">{hud.spectatingName}</span>
                <span className="text-xs font-bold text-amber-300">{hud.spectatingKills} Kills</span>
              </div>
              <span className="text-slate-600">|</span>
              <span className="text-xs font-bold text-slate-300">{hud.aliveCount} Alive</span>
              <div className="flex items-center gap-1.5 ml-1">
                <button
                  onClick={() => engineRef.current?.cycleSpectator(-1)}
                  className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white cursor-pointer"
                  aria-label="Sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => engineRef.current?.cycleSpectator(1)}
                  className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white cursor-pointer"
                  aria-label="Berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={handleReturnToLobby}
                  className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs cursor-pointer ml-1"
                >
                  Lobby
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================
            6B. FULL INTERACTIVE TACTICAL MAP MODAL (RESPONSIVE LANDSCAPE)
           ============================================================ */}
        {isMapOpen && showInGameHud && !isEditingHud && (
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              setIsMapOpen(false);
            }}
            onTouchStart={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 bg-slate-950/92 flex items-center justify-center p-2 sm:p-4"
          >
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className={`bg-slate-900 border-2 border-amber-400 rounded-3xl p-2.5 sm:p-4 shadow-2xl flex max-h-[95%] max-w-[96%] overflow-hidden ${
                gameH < 520 ? 'flex-row items-stretch gap-3' : 'flex-col gap-2.5'
              }`}
            >
              {/* Interactive Square Map Canvas */}
              <div className="flex items-center justify-center shrink-0">
                <div
                  className="relative aspect-square rounded-2xl border-2 border-slate-700 overflow-hidden bg-sky-400 shadow-inner"
                  style={(() => {
                    const side =
                      gameH < 520
                        ? Math.max(190, Math.min(gameH - 36, gameW * 0.54, 480))
                        : Math.max(220, Math.min(gameH - 150, gameW - 60, 520));
                    return { width: `${side}px`, height: `${side}px` };
                  })()}
                >
                  <canvas
                    ref={fullMapRef}
                    width={512}
                    height={512}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return;
                      let normX: number;
                      let normY: number;
                      if (forcedLandscapeRef.current) {
                        normX = (e.clientY - rect.top) / rect.height;
                        normY = (rect.right - e.clientX) / rect.width;
                      } else {
                        normX = (e.clientX - rect.left) / rect.width;
                        normY = (e.clientY - rect.top) / rect.height;
                      }
                      engineRef.current?.setMapWaypoint(normX, normY);
                    }}
                    className="w-full h-full block cursor-crosshair touch-none"
                  />
                </div>
              </div>

              {/* Info, Controls & Legend */}
              <div
                className={`flex flex-col justify-between gap-2 ${
                  gameH < 520 ? 'w-52 sm:w-64 min-w-0 py-0.5' : 'w-full'
                }`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-4 h-4 text-amber-300 shrink-0" />
                      <h2 className="font-display text-xs sm:text-sm font-black text-amber-300 tracking-wide truncate">
                        PETA PULAU 8×8
                      </h2>
                    </div>
                    <button
                      type="button"
                      {...pressAction(() => setIsMapOpen(false))}
                      className="px-2.5 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 border border-slate-950 text-slate-950 font-black text-[11px] flex items-center gap-1 cursor-pointer touch-none shrink-0"
                    >
                      <X className="w-3.5 h-3.5" /> Tutup
                    </button>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="text-[11px] font-extrabold text-slate-200 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-700">
                      Posisi: <span className="text-amber-300">{hud.sectorLabel}</span>
                    </div>
                    {hud.waypointSector ? (
                      <div className="flex flex-col gap-1 bg-cyan-950/90 px-2.5 py-1.5 rounded-xl border border-cyan-400/80">
                        <span className="text-[11px] font-extrabold text-cyan-200 leading-snug">
                          Pin: {hud.waypointSector}
                        </span>
                        <button
                          type="button"
                          {...pressAction(() => engineRef.current?.clearMapWaypoint())}
                          className="w-fit px-2 py-0.5 rounded-lg bg-cyan-900 hover:bg-cyan-800 border border-cyan-400 text-cyan-100 font-bold text-[10px] cursor-pointer touch-none"
                        >
                          Hapus Pin
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] font-semibold text-cyan-300 bg-slate-950/80 px-2.5 py-1.5 rounded-xl border border-slate-800">
                        Ketuk area di peta untuk memasang pin tujuan.
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact Legend */}
                <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-bold text-slate-300 bg-slate-950/75 p-2 rounded-xl border border-slate-800">
                  <span className="text-cyan-300">● Biru Muda: Pin</span>
                  <span className="text-amber-300">▲ Kuning: Kamu</span>
                  <span className="text-sky-300">○ Biru: Safe Zone</span>
                  <span className="text-red-400">○ Merah: Danger</span>
                  <span className="text-emerald-400">■ Hijau: Mobil</span>
                  <span className="text-yellow-300">┄ Jalur Pesawat</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================
            7. CUSTOM HUD LAYOUT EDITOR OVERLAY ("ATUR UI SENDIRI")
           ============================================================ */}
        {isEditingHud && (
          <div
            onMouseMove={(e) => moveWidgetDrag(e.clientX, e.clientY)}
            onMouseUp={endWidgetDrag}
            onMouseLeave={endWidgetDrag}
            onTouchMove={(e) => {
              if (e.touches[0]) moveWidgetDrag(e.touches[0].clientX, e.touches[0].clientY);
            }}
            onTouchEnd={endWidgetDrag}
            onTouchCancel={endWidgetDrag}
            className="absolute inset-0 z-40 bg-slate-950/55"
          >
            {(Object.keys(DEFAULT_HUD_LAYOUT) as HudWidgetId[]).map((wId) => {
              const isSelected = selectedWidget === wId;
              return (
                <div
                  key={wId}
                  style={getWidgetStyle(wId)}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    startWidgetDrag(wId, e.clientX, e.clientY);
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    if (e.touches[0]) startWidgetDrag(wId, e.touches[0].clientX, e.touches[0].clientY);
                  }}
                  className={`absolute z-40 min-w-[96px] min-h-[56px] px-3 py-2 rounded-2xl border-2 border-dashed cursor-grab active:cursor-grabbing flex items-center justify-center touch-none ${
                    isSelected
                      ? 'border-amber-400 bg-amber-400/20 shadow-lg'
                      : 'border-sky-300/80 bg-slate-900/50 hover:border-white'
                  }`}
                >
                  <span className="px-2 py-0.5 rounded-md bg-slate-950/90 text-[10px] font-extrabold text-amber-300 whitespace-nowrap shadow">
                    {WIDGET_LABELS[wId]}
                  </span>
                </div>
              );
            })}

            <div
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="absolute top-3 left-1/2 -translate-x-1/2 z-50 bg-slate-950/95 border-2 border-amber-400 rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-3 shadow-2xl max-w-[94%]"
            >
              <div className="text-xs font-extrabold text-amber-400 whitespace-nowrap">
                ATUR UI · <span className="text-white">{WIDGET_LABELS[selectedWidget]}</span>
              </div>

              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-400 font-bold">Ukuran</span>
                <input
                  type="range"
                  min="0.6"
                  max="1.45"
                  step="0.05"
                  value={selectedCfg.scale}
                  onChange={(e) => {
                    const scale = parseFloat(e.target.value);
                    const next = {
                      ...hudLayout,
                      [selectedWidget]: { ...selectedCfg, scale },
                    };
                    saveHudLayout(next);
                  }}
                  className="w-20 accent-amber-400 cursor-pointer"
                />
                <span className="font-mono tabular-nums w-9 text-amber-300">
                  {Math.round(selectedCfg.scale * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-400 font-bold">Opasitas</span>
                <input
                  type="range"
                  min="0.4"
                  max="1.0"
                  step="0.05"
                  value={selectedCfg.opacity}
                  onChange={(e) => {
                    const opacity = parseFloat(e.target.value);
                    const next = {
                      ...hudLayout,
                      [selectedWidget]: { ...selectedCfg, opacity },
                    };
                    saveHudLayout(next);
                  }}
                  className="w-20 accent-sky-400 cursor-pointer"
                />
                <span className="font-mono tabular-nums w-9 text-sky-300">
                  {Math.round(selectedCfg.opacity * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  onClick={() => saveHudLayout(DEFAULT_HUD_LAYOUT)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-bold text-slate-200 cursor-pointer flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
                <button
                  onClick={() => {
                    saveHudLayout(hudLayout);
                    setIsEditingHud(false);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-black cursor-pointer flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" /> Simpan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================
            8. VICTORY & GAME OVER SCREENS
           ============================================================ */}
        {(hud.phase === 'victory' || hud.phase === 'gameover') && (
          <div className="absolute inset-0 z-30 bg-slate-950/90 flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-slate-900 border-2 border-amber-400 rounded-3xl p-6 text-center flex flex-col gap-4 shadow-2xl">
              {hud.phase === 'victory' ? (
                <>
                  <Award className="w-14 h-14 text-amber-400 mx-auto" />
                  <h2 className="font-display text-2xl sm:text-3xl font-black text-amber-300">
                    BOOYAH! CARTOON CHAMPION!
                  </h2>
                </>
              ) : (
                <>
                  <Skull className="w-14 h-14 text-red-500 mx-auto" />
                  <h2 className="font-display text-2xl sm:text-3xl font-black text-red-400">
                    ELIMINATED · RANK #{hud.placement}/{hud.totalPlayers}
                  </h2>
                </>
              )}

              <div className="flex items-center justify-center gap-2 text-xs font-bold text-slate-300">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: CHARACTER_SPECS[hud.characterId].badgeHex }}
                />
                <span>{CHARACTER_SPECS[hud.characterId].name}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-slate-950 rounded-2xl p-3 border border-slate-800">
                <div>
                  <div className="text-[11px] text-slate-400 font-bold">KILLS</div>
                  <div className="font-display text-xl font-black text-amber-400 tabular-nums">
                    {hud.killCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-bold">DAMAGE</div>
                  <div className="font-display text-xl font-black text-white tabular-nums">
                    {hud.damageDealt}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-bold">SURVIVED</div>
                  <div className="font-display text-xl font-black text-sky-400 tabular-nums">
                    {formatTime(hud.matchTimeSec)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {hud.phase === 'gameover' && hud.aliveCount > 0 && (
                  <button
                    onClick={() => engineRef.current?.startSpectating()}
                    className="flex-1 py-3.5 rounded-2xl bg-sky-400 hover:bg-sky-300 border-2 border-slate-950 text-slate-950 font-display font-black text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition"
                  >
                    <Eye className="w-4 h-4" />
                    SPECTATE
                  </button>
                )}
                <button
                  onClick={handleReturnToLobby}
                  className="flex-1 py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-300 border-2 border-slate-950 text-slate-950 font-display font-black text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition"
                >
                  <RotateCcw className="w-4 h-4" />
                  RETURN TO LOBBY
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
