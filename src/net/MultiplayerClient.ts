/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { resolveServerEndpoints } from '../config/serverConfig';
import { CharacterId } from '../game/types';

export interface PublicPlayerProfile {
  id: string;
  tag: string;
  name: string;
  characterId: CharacterId;
  wins: number;
  kills: number;
  online: boolean;
  inMatch: boolean;
  partyId?: string | null;
  partySize?: number;
  micOn?: boolean;
  speaking?: boolean;
  activeSkin?: string;
  eventPoints?: number;
}

export interface PartyInviteItem {
  id: string;
  partyId: string;
  fromId: string;
  fromName: string;
  fromChar: CharacterId;
}

export interface PartyInfo {
  id: string;
  leaderId: string;
  members: PublicPlayerProfile[];
}

export interface SocialSnapshot {
  connected: boolean;
  connecting: boolean;
  serverConfigured: boolean;
  serverError: string | null;
  self: PublicPlayerProfile | null;
  friends: PublicPlayerProfile[];
  incomingRequests: PublicPlayerProfile[];
  outgoingRequests: PublicPlayerProfile[];
  recommendations: PublicPlayerProfile[];
  lobbyPlayers: PublicPlayerProfile[];
  incomingInvites: PartyInviteItem[];
  party: PartyInfo | null;
  inQueue: boolean;
  queueCount: number;
}

export interface RoomPlayerSnapshot {
  id: string;
  name: string;
  characterId: CharacterId;
  partyId?: string | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  anim: string;
  weaponId: string;
  phase: string;
  alive: boolean;
  health: number;
  armor: number;
  kills: number;
  inVehicle: boolean;
  parachuteOpen: boolean;
  micOn?: boolean;
  speaking?: boolean;
  activeSkin?: string;
}

export interface MatchJoinedEvent {
  roomId: string;
  seed: number;
  phase: 'warmup' | 'plane' | 'playing' | 'ended';
  warmupRemainingSec: number;
  planeDurationSec: number;
  planeProgress: number;
  players: RoomPlayerSnapshot[];
}

export interface RoomSnapshotEvent {
  roomId: string;
  phase: 'warmup' | 'plane' | 'playing' | 'ended';
  warmupRemainingSec: number;
  planeProgress: number;
  players: RoomPlayerSnapshot[];
}

export interface RemoteShootEvent {
  shooterId: string;
  originX: number;
  originY: number;
  originZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  weaponId: string;
}

export interface RoomDamagedEvent {
  targetId: string;
  attackerId: string;
  attackerName: string;
  damage: number;
  health: number;
  armor: number;
  weaponId: string;
}

export interface RoomEliminatedEvent {
  targetId: string;
  attackerId: string;
  attackerName: string;
  targetName: string;
  weaponId: string;
}

export interface VoicePeerStateEvent {
  playerId: string;
  name: string;
  micOn: boolean;
  speaking: boolean;
  channel: 'team' | 'all';
}

export interface VoiceSignalEvent {
  fromId: string;
  signalType: 'offer' | 'answer' | 'ice';
  data: unknown;
}

export interface VoiceAudioEvent {
  fromId: string;
  fromName: string;
  channel: 'team' | 'all';
  sampleRate: number;
  pcm: string;
}

export interface MultiplayerCallbacks {
  onSocialUpdate: (social: SocialSnapshot) => void;
  onNotice: (message: string, kind: 'info' | 'decline') => void;
  onMatchJoined: (event: MatchJoinedEvent) => void;
  onRoomPhase: (phase: 'warmup' | 'plane' | 'playing' | 'ended') => void;
  onRoomSnapshot: (event: RoomSnapshotEvent) => void;
  onRemoteShoot: (event: RemoteShootEvent) => void;
  onRoomDamaged: (event: RoomDamagedEvent) => void;
  onRoomEliminated: (event: RoomEliminatedEvent) => void;
  onVoicePeerState?: (event: VoicePeerStateEvent) => void;
  onVoiceSignal?: (event: VoiceSignalEvent) => void;
  onVoiceAudio?: (event: VoiceAudioEvent) => void;
}

const CRED_STORAGE_KEY = 'can_royale_device_cred_v1';

interface StoredDeviceCred {
  playerId: string;
  deviceSecret: string;
}

function loadDeviceCred(): StoredDeviceCred | null {
  try {
    const raw = localStorage.getItem(CRED_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDeviceCred>;
    if (typeof parsed.playerId === 'string' && typeof parsed.deviceSecret === 'string') {
      return { playerId: parsed.playerId, deviceSecret: parsed.deviceSecret };
    }
  } catch {
    // Ignore storage read failure
  }
  return null;
}

function saveDeviceCred(cred: StoredDeviceCred) {
  try {
    localStorage.setItem(CRED_STORAGE_KEY, JSON.stringify(cred));
  } catch {
    // Ignore storage write failure
  }
}

export class MultiplayerClient {
  private callbacks: MultiplayerCallbacks;
  private endpoints = resolveServerEndpoints();
  private ws: WebSocket | null = null;
  // Session token stays strictly in JS memory (never localStorage)
  private sessionToken: string | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private disposed = false;

  private lastPlayerName = 'Player 01';
  private lastCharId: CharacterId = 'soda_boy';

  private state: SocialSnapshot;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    this.state = {
      connected: false,
      connecting: false,
      serverConfigured: this.endpoints.configured,
      serverError: this.endpoints.error,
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
    };
  }

  public getSnapshot(): SocialSnapshot {
    return this.state;
  }

  public getSelfId(): string | null {
    return this.state.self?.id ?? null;
  }

  public getToken(): string | null {
    return this.sessionToken;
  }

  public isConnected(): boolean {
    return this.state.connected && Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  private emitSocial() {
    this.callbacks.onSocialUpdate({ ...this.state });
  }

  public async connect(name: string, characterId: CharacterId) {
    this.lastPlayerName = name;
    this.lastCharId = characterId;
    this.endpoints = resolveServerEndpoints();

    if (!this.endpoints.configured) {
      this.state.serverConfigured = false;
      this.state.serverError = this.endpoints.error;
      this.state.connecting = false;
      this.state.connected = false;
      this.emitSocial();
      return;
    }

    if (this.state.connecting || this.isConnected()) return;
    this.state.connecting = true;
    this.state.serverConfigured = true;
    this.state.serverError = null;
    this.emitSocial();

    try {
      const cred = loadDeviceCred();
      const res = await fetch(`${this.endpoints.httpUrl}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId: cred?.playerId,
          deviceSecret: cred?.deviceSecret,
          name,
          characterId,
        }),
      });

      if (!res.ok) {
        // Retry once as fresh registration if stored device credentials were reset on server
        if (res.status === 401 && cred) {
          const freshRes = await fetch(`${this.endpoints.httpUrl}/api/auth/session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, characterId }),
          });
          if (!freshRes.ok) throw new Error(`Auth failed (${freshRes.status})`);
          const freshData = (await freshRes.json()) as {
            token: string;
            deviceSecret?: string;
            player: PublicPlayerProfile;
          };
          if (freshData.deviceSecret) {
            saveDeviceCred({ playerId: freshData.player.id, deviceSecret: freshData.deviceSecret });
          }
          this.sessionToken = freshData.token;
          this.state.self = freshData.player;
        } else {
          throw new Error(`Auth failed (${res.status})`);
        }
      } else {
        const data = (await res.json()) as {
          token: string;
          deviceSecret?: string;
          player: PublicPlayerProfile;
        };
        if (data.deviceSecret) {
          saveDeviceCred({ playerId: data.player.id, deviceSecret: data.deviceSecret });
        }
        this.sessionToken = data.token;
        this.state.self = data.player;
      }

      this.openWebSocket();
    } catch (err) {
      this.state.connecting = false;
      this.state.connected = false;
      this.state.serverError = err instanceof Error ? err.message : 'Gagal terhubung ke server multiplayer.';
      this.emitSocial();
      this.scheduleReconnect();
    }
  }

  private openWebSocket() {
    if (this.disposed || !this.sessionToken || !this.endpoints.wsUrl) return;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close error
      }
      this.ws = null;
    }

    const ws = new WebSocket(this.endpoints.wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token: this.sessionToken }));
    };

    ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      if (type === 'auth:ok') {
        this.state.connected = true;
        this.state.connecting = false;
        this.state.serverError = null;
        this.state.self = msg.player as PublicPlayerProfile;
        this.emitSocial();
        this.startPingLoop();
        return;
      }

      if (type === 'auth:error') {
        this.state.connected = false;
        this.state.connecting = false;
        this.state.serverError = String(msg.error || 'Autentikasi gagal');
        this.emitSocial();
        return;
      }

      if (type === 'social:state') {
        this.state.friends = (msg.friends as PublicPlayerProfile[]) || [];
        this.state.incomingRequests = (msg.incomingRequests as PublicPlayerProfile[]) || [];
        this.state.outgoingRequests = (msg.outgoingRequests as PublicPlayerProfile[]) || [];
        this.state.recommendations = (msg.recommendations as PublicPlayerProfile[]) || [];
        this.state.lobbyPlayers = (msg.lobbyPlayers as PublicPlayerProfile[]) || [];
        this.state.incomingInvites = (msg.incomingInvites as PartyInviteItem[]) || [];
        this.state.party = (msg.party as PartyInfo | null) || null;
        this.emitSocial();
        return;
      }

      if (type === 'party:notice') {
        this.callbacks.onNotice(
          String(msg.message || ''),
          msg.kind === 'decline' ? 'decline' : 'info'
        );
        return;
      }

      if (type === 'match:queued') {
        this.state.inQueue = true;
        this.state.queueCount = Number(msg.queueCount || 1);
        this.emitSocial();
        return;
      }

      if (type === 'match:joined') {
        this.state.inQueue = false;
        this.emitSocial();
        this.callbacks.onMatchJoined({
          roomId: String(msg.roomId || ''),
          seed: Number(msg.seed || 1),
          phase: (msg.phase as MatchJoinedEvent['phase']) || 'warmup',
          warmupRemainingSec: Number(msg.warmupRemainingSec || 30),
          planeDurationSec: Number(msg.planeDurationSec || 40),
          planeProgress: Number(msg.planeProgress || 0),
          players: (msg.players as RoomPlayerSnapshot[]) || [],
        });
        return;
      }

      if (type === 'room:phase') {
        this.callbacks.onRoomPhase((msg.phase as MatchJoinedEvent['phase']) || 'plane');
        return;
      }

      if (type === 'room:snapshot') {
        this.callbacks.onRoomSnapshot({
          roomId: String(msg.roomId || ''),
          phase: (msg.phase as RoomSnapshotEvent['phase']) || 'warmup',
          warmupRemainingSec: Number(msg.warmupRemainingSec || 0),
          planeProgress: Number(msg.planeProgress || 0),
          players: (msg.players as RoomPlayerSnapshot[]) || [],
        });
        return;
      }

      if (type === 'room:shoot') {
        this.callbacks.onRemoteShoot(msg as unknown as RemoteShootEvent);
        return;
      }

      if (type === 'room:damaged') {
        this.callbacks.onRoomDamaged(msg as unknown as RoomDamagedEvent);
        return;
      }

      if (type === 'room:eliminated') {
        this.callbacks.onRoomEliminated(msg as unknown as RoomEliminatedEvent);
        return;
      }

      if (type === 'voice:peer_state') {
        this.callbacks.onVoicePeerState?.(msg as unknown as VoicePeerStateEvent);
        return;
      }

      if (type === 'voice:signal') {
        this.callbacks.onVoiceSignal?.(msg as unknown as VoiceSignalEvent);
        return;
      }

      if (type === 'voice:audio') {
        this.callbacks.onVoiceAudio?.(msg as unknown as VoiceAudioEvent);
      }
    };

    ws.onclose = () => {
      this.stopPingLoop();
      this.state.connected = false;
      this.state.connecting = false;
      this.state.inQueue = false;
      this.emitSocial();
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      // Handled via onclose
    };
  }

  private startPingLoop() {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping' });
    }, 20_000);
  }

  private stopPingLoop() {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.disposed && !this.isConnected()) {
        void this.connect(this.lastPlayerName, this.lastCharId);
      }
    }, 4500);
  }

  private send(payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public updateProfile(name: string, characterId: CharacterId) {
    this.lastPlayerName = name;
    this.lastCharId = characterId;
    this.send({ type: 'profile:update', name, characterId });
  }

  public refreshSocial() {
    this.send({ type: 'social:sync' });
  }

  public async searchRealPlayers(query: string): Promise<PublicPlayerProfile[]> {
    if (!this.endpoints.configured || !this.sessionToken || query.trim().length < 2) return [];
    try {
      const res = await fetch(
        `${this.endpoints.httpUrl}/api/players/search?q=${encodeURIComponent(query.trim())}`,
        {
          headers: { Authorization: `Bearer ${this.sessionToken}` },
        }
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { players?: PublicPlayerProfile[] };
      return Array.isArray(data.players) ? data.players : [];
    } catch {
      return [];
    }
  }

  public sendFriendRequest(targetId: string) {
    this.send({ type: 'friend:request', targetId });
  }

  public respondFriendRequest(fromId: string, accept: boolean) {
    this.send({ type: 'friend:respond', fromId, accept });
  }

  public removeFriend(targetId: string) {
    this.send({ type: 'friend:remove', targetId });
  }

  public inviteFriendToParty(targetId: string) {
    this.send({ type: 'party:invite', targetId });
  }

  public respondPartyInvite(inviteId: string, accept: boolean) {
    this.send({ type: 'party:respond', inviteId, accept });
  }

  public leaveParty() {
    this.send({ type: 'party:leave' });
  }

  public queueMatchmaking(mode: 'solo' | 'party' = 'solo') {
    this.state.inQueue = true;
    this.emitSocial();
    this.send({ type: 'match:queue', mode });
  }

  public cancelMatchmaking() {
    this.state.inQueue = false;
    this.emitSocial();
    this.send({ type: 'match:cancel' });
  }

  public leaveMatchRoom() {
    this.send({ type: 'game:leave' });
  }

  public sendGameState(payload: {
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
  }) {
    this.send({ type: 'game:state', ...payload });
  }

  public sendShoot(payload: {
    originX: number;
    originY: number;
    originZ: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    weaponId: string;
  }) {
    this.send({ type: 'game:shoot', ...payload });
  }

  public sendHit(targetId: string, damage: number, weaponId: string) {
    this.send({ type: 'game:hit', targetId, damage, weaponId });
  }

  public sendVoiceState(state: {
    micOn: boolean;
    speakerOn: boolean;
    channel: 'team' | 'all';
    speaking: boolean;
  }) {
    this.send({ type: 'voice:state', ...state });
  }

  public sendVoiceSignal(targetId: string, signalType: 'offer' | 'answer' | 'ice', data: unknown) {
    this.send({ type: 'voice:signal', targetId, signalType, data });
  }

  public sendVoiceAudio(payload: {
    channel: 'team' | 'all';
    targetIds: string[];
    sampleRate: number;
    pcm: string;
  }) {
    this.send({ type: 'voice:audio', ...payload });
  }

  public dispose() {
    this.disposed = true;
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close error
      }
      this.ws = null;
    }
  }
}
