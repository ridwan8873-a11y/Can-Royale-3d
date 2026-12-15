/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SERVE_CLIENT =
  process.env.SERVE_CLIENT === 'true'
    ? true
    : process.env.SERVE_CLIENT === 'false' ||
        process.argv.includes('--server-only') ||
        Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RENDER)
      ? false
      : true;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const DB_FILE = path.join(DATA_DIR, 'players-db.json');

// Session signing secret: uses env var in production, or ephemeral random 32-byte key in dev
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const VALID_CHARS = new Set([
  'soda_boy',
  'energy_can',
  'graffiti_can',
  'smoke_can',
  'fire_fighter',
  'pineapple_soldier',
]);

const WEAPON_MAX_DMG: Record<string, number> = {
  m416: 35,
  akm: 45,
  ump45: 28,
  awm: 115,
  s1897: 115,
};

interface StoredPlayer {
  id: string;
  tag: string;
  name: string;
  characterId: string;
  activeSkin?: string;
  unlockedSkins?: string[];
  activeCosmetic?: string;
  unlockedCosmetics?: string[];
  unlockedEmotes?: string[];
  eventPoints?: number;
  claimedMissions?: string[];
  loginDays?: string[];
  matches?: number;
  survivedSeconds?: number;
  dailyDate?: string;
  dailyMatches?: number;
  dailyKills?: number;
  crateKeys?: number;
  cratesOpened?: number;
  coins?: number;
  diamonds?: number;
  secretHash: string;
  secretSalt: string;
  friends: string[];
  incomingRequests: string[];
  outgoingRequests: string[];
  wins: number;
  kills: number;
  lastSeenAt: number;
}

interface PartyInvite {
  id: string;
  partyId: string;
  fromId: string;
  fromName: string;
  fromChar: string;
  toId: string;
  createdAt: number;
}

interface PartyGroup {
  id: string;
  leaderId: string;
  memberIds: string[];
}

interface VoiceState {
  micOn: boolean;
  speakerOn: boolean;
  channel: 'team' | 'all';
  speaking: boolean;
}

interface RoomPlayerState {
  id: string;
  name: string;
  characterId: string;
  activeSkin?: string;
  partyId: string | null;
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
  micOn: boolean;
  speaking: boolean;
  lastUpdate: number;
}

interface GameRoom {
  id: string;
  seed: number;
  phase: 'warmup' | 'plane' | 'playing' | 'ended';
  createdAt: number;
  warmupDurationSec: number;
  planeDurationSec: number;
  warmupStartedAt: number;
  planeStartedAt: number;
  players: Map<string, RoomPlayerState>;
}

interface DbSnapshot {
  eventStartTime?: number;
  players: Record<string, StoredPlayer>;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadDb(): DbSnapshot {
  ensureDataDir();
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DbSnapshot>;
      if (parsed && typeof parsed.players === 'object' && parsed.players !== null) {
        return {
          eventStartTime: typeof parsed.eventStartTime === 'number' ? parsed.eventStartTime : undefined,
          players: parsed.players as Record<string, StoredPlayer>,
        };
      }
    }
  } catch {
    // Fallback to clean empty store if corrupted
  }
  return { players: {} };
}

const db: DbSnapshot = loadDb();
let saveTimer: NodeJS.Timeout | null = null;

function scheduleSaveDb() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      ensureDataDir();
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(db), 'utf8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('[DB] Failed to persist players:', err);
    }
  }, 400);
}

function hashSecret(secret: string, salt: string): string {
  return crypto.scryptSync(secret, salt, 32).toString('hex');
}

function verifySecret(secret: string, salt: string, expectedHex: string): boolean {
  try {
    const computed = Buffer.from(hashSecret(secret, salt), 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    if (computed.length !== expected.length) return false;
    return crypto.timingSafeEqual(computed, expected);
  } catch {
    return false;
  }
}

function signSessionToken(playerId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: playerId,
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 24 * 14,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!data.sub || !data.exp || Date.now() > data.exp) return null;
    if (!db.players[data.sub]) return null;
    return data.sub;
  } catch {
    return null;
  }
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^\w\s.\-]/g, '').trim().slice(0, 16);
}

function sanitizeChar(raw: unknown): string {
  if (typeof raw === 'string' && VALID_CHARS.has(raw)) return raw;
  return 'soda_boy';
}

function generateUniqueTag(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let tag = '';
    for (let i = 0; i < 5; i++) {
      tag += chars[crypto.randomInt(0, chars.length)];
    }
    const taken = Object.values(db.players).some((p) => p.tag === tag);
    if (!taken) return tag;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

// Live Runtime Maps
const onlineSockets = new Map<string, WebSocket>();
const playerRoomMap = new Map<string, string>();
const playerPartyMap = new Map<string, string>();
const parties = new Map<string, PartyGroup>();
const invites = new Map<string, PartyInvite>();
const rooms = new Map<string, GameRoom>();
const soloQueue = new Set<string>();
const voiceStates = new Map<string, VoiceState>();
const voiceAudioRate = new Map<string, { windowStart: number; count: number }>();

function getVoiceState(playerId: string): VoiceState {
  return (
    voiceStates.get(playerId) || {
      micOn: false,
      speakerOn: true,
      channel: 'team',
      speaking: false,
    }
  );
}

function getPublicProfile(p: StoredPlayer) {
  const online = onlineSockets.has(p.id);
  const roomId = playerRoomMap.get(p.id) || null;
  const partyId = playerPartyMap.get(p.id) || null;
  const partyGroup = partyId ? parties.get(partyId) : undefined;
  const voice = getVoiceState(p.id);
  return {
    id: p.id,
    tag: p.tag,
    name: p.name,
    characterId: p.characterId,
    wins: p.wins,
    kills: p.kills,
    online,
    inMatch: Boolean(roomId),
    partyId,
    partySize: partyGroup ? partyGroup.memberIds.length : 1,
    micOn: voice.micOn,
    speaking: voice.speaking,
    activeSkin: p.activeSkin || 'default',
    eventPoints: p.eventPoints || 0,
  };
}

function sendWs(ws: WebSocket | undefined, payload: unknown) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function sendToPlayer(playerId: string, payload: unknown) {
  sendWs(onlineSockets.get(playerId), payload);
}

function buildSocialState(playerId: string) {
  const me = db.players[playerId];
  if (!me) return null;

  const friendSet = new Set(me.friends);
  const inSet = new Set(me.incomingRequests);
  const outSet = new Set(me.outgoingRequests);

  const friends = me.friends
    .map((fid) => db.players[fid])
    .filter((p): p is StoredPlayer => Boolean(p))
    .map(getPublicProfile)
    .sort((a, b) => Number(b.online) - Number(a.online));

  const incomingRequests = me.incomingRequests
    .map((fid) => db.players[fid])
    .filter((p): p is StoredPlayer => Boolean(p))
    .map(getPublicProfile);

  const outgoingRequests = me.outgoingRequests
    .map((fid) => db.players[fid])
    .filter((p): p is StoredPlayer => Boolean(p))
    .map(getPublicProfile);

  // Real player recommendations ONLY (excludes self, friends, and pending requests; empty if none exist)
  const recommendations = Object.values(db.players)
    .filter((p) => p.id !== me.id && !friendSet.has(p.id) && !inSet.has(p.id) && !outSet.has(p.id))
    .map(getPublicProfile)
    .sort((a, b) => Number(b.online) - Number(a.online))
    .slice(0, 12);

  const incomingInvites = Array.from(invites.values())
    .filter((inv) => inv.toId === me.id && Date.now() - inv.createdAt < 120_000)
    .map((inv) => ({
      id: inv.id,
      partyId: inv.partyId,
      fromId: inv.fromId,
      fromName: inv.fromName,
      fromChar: inv.fromChar,
    }));

  const partyId = playerPartyMap.get(me.id);
  const partyGroup = partyId ? parties.get(partyId) : undefined;
  const party = partyGroup
    ? {
        id: partyGroup.id,
        leaderId: partyGroup.leaderId,
        members: partyGroup.memberIds
          .map((mid) => db.players[mid])
          .filter((p): p is StoredPlayer => Boolean(p))
          .map(getPublicProfile),
      }
    : null;

  // Live online players visible in Lobby (sorted: in Lobby first, then in Match)
  const lobbyPlayers = Array.from(onlineSockets.keys())
    .filter((pid) => pid !== me.id)
    .map((pid) => db.players[pid])
    .filter((p): p is StoredPlayer => Boolean(p))
    .map(getPublicProfile)
    .sort((a, b) => Number(a.inMatch) - Number(b.inMatch) || a.name.localeCompare(b.name))
    .slice(0, 40);

  return {
    type: 'social:state',
    friends,
    incomingRequests,
    outgoingRequests,
    recommendations,
    lobbyPlayers,
    incomingInvites,
    party,
  };
}

function pushSocialState(playerId: string) {
  const st = buildSocialState(playerId);
  if (st) sendToPlayer(playerId, st);
}

function pushPartyMembersSocial(partyId: string) {
  const grp = parties.get(partyId);
  if (!grp) return;
  for (const mid of grp.memberIds) {
    pushSocialState(mid);
  }
}

function broadcastSocialRefreshToOnline() {
  for (const pid of onlineSockets.keys()) {
    pushSocialState(pid);
  }
}

function removePlayerFromParty(playerId: string) {
  const pid = playerPartyMap.get(playerId);
  if (!pid) return;
  playerPartyMap.delete(playerId);
  const grp = parties.get(pid);
  if (!grp) return;
  grp.memberIds = grp.memberIds.filter((m) => m !== playerId);
  if (grp.memberIds.length === 0) {
    parties.delete(pid);
    for (const [iid, inv] of invites.entries()) {
      if (inv.partyId === pid) invites.delete(iid);
    }
  } else {
    if (grp.leaderId === playerId) {
      grp.leaderId = grp.memberIds[0];
    }
    pushPartyMembersSocial(pid);
  }
  pushSocialState(playerId);
}

function createOrJoinWarmupRoom(memberIds: string[]): GameRoom {
  // Look for an existing room currently in warmup with space (< 121 human players)
  let targetRoom: GameRoom | null = null;
  const now = Date.now();
  for (const r of rooms.values()) {
    if (r.phase === 'warmup') {
      const elapsedWarmup = (now - r.warmupStartedAt) / 1000;
      if (elapsedWarmup < r.warmupDurationSec - 2 && r.players.size + memberIds.length <= 121) {
        targetRoom = r;
        break;
      }
    }
  }

  if (!targetRoom) {
    const roomId = `room_${crypto.randomBytes(4).toString('hex')}`;
    targetRoom = {
      id: roomId,
      seed: crypto.randomInt(1000, 999999),
      phase: 'warmup',
      createdAt: now,
      warmupDurationSec: 30,
      planeDurationSec: 40,
      warmupStartedAt: now,
      planeStartedAt: 0,
      players: new Map(),
    };
    rooms.set(roomId, targetRoom);
  }

  for (const pid of memberIds) {
    const stored = db.players[pid];
    if (!stored) continue;
    // Leave previous room if any
    leaveCurrentRoom(pid);
    playerRoomMap.set(pid, targetRoom.id);
    const vState = getVoiceState(pid);
    const rp: RoomPlayerState = {
      id: pid,
      name: stored.name,
      characterId: stored.characterId,
      activeSkin: stored.activeSkin || 'default',
      partyId: playerPartyMap.get(pid) || null,
      x: 2850,
      y: 12,
      z: -2650,
      yaw: 0,
      pitch: -0.18,
      anim: 'idle',
      weaponId: 'm416',
      phase: targetRoom.phase,
      alive: true,
      health: 100,
      armor: 0,
      kills: 0,
      inVehicle: false,
      parachuteOpen: false,
      micOn: vState.micOn,
      speaking: vState.speaking,
      lastUpdate: now,
    };
    targetRoom.players.set(pid, rp);

    // Notify existing room members
    for (const otherId of targetRoom.players.keys()) {
      if (otherId !== pid) {
        sendToPlayer(otherId, { type: 'room:player_joined', player: rp });
      }
    }
  }

  const warmupRemainingSec = Math.max(
    1,
    Math.ceil(targetRoom.warmupDurationSec - (now - targetRoom.warmupStartedAt) / 1000)
  );
  const allPlayers = Array.from(targetRoom.players.values());

  for (const pid of memberIds) {
    sendToPlayer(pid, {
      type: 'match:joined',
      roomId: targetRoom.id,
      seed: targetRoom.seed,
      phase: targetRoom.phase,
      warmupRemainingSec,
      planeDurationSec: targetRoom.planeDurationSec,
      planeProgress: 0,
      players: allPlayers,
    });
  }

  broadcastSocialRefreshToOnline();
  return targetRoom;
}

function leaveCurrentRoom(playerId: string) {
  soloQueue.delete(playerId);
  const rid = playerRoomMap.get(playerId);
  if (!rid) return;
  playerRoomMap.delete(playerId);
  const r = rooms.get(rid);
  if (!r) return;
  r.players.delete(playerId);
  for (const otherId of r.players.keys()) {
    sendToPlayer(otherId, { type: 'room:player_left', playerId });
  }
  if (r.players.size === 0) {
    rooms.delete(rid);
  }
}

// Matchmaking & Room Tick Loop (20Hz snapshots + phase transitions)
setInterval(() => {
  const now = Date.now();

  // Flush queued solo players immediately into shared warmup room
  if (soloQueue.size > 0) {
    const batch = Array.from(soloQueue);
    soloQueue.clear();
    createOrJoinWarmupRoom(batch);
  }

  // Advance active rooms and broadcast snapshots
  for (const room of rooms.values()) {
    if (room.players.size === 0) {
      rooms.delete(room.id);
      continue;
    }

    if (room.phase === 'warmup') {
      const elapsed = (now - room.warmupStartedAt) / 1000;
      if (elapsed >= room.warmupDurationSec) {
        room.phase = 'plane';
        room.planeStartedAt = now;
        for (const p of room.players.values()) {
          p.phase = 'plane';
        }
        for (const pid of room.players.keys()) {
          sendToPlayer(pid, {
            type: 'room:phase',
            phase: 'plane',
            warmupRemainingSec: 0,
            planeProgress: 0,
          });
        }
      }
    } else if (room.phase === 'plane') {
      const pElapsed = (now - room.planeStartedAt) / 1000;
      if (pElapsed >= room.planeDurationSec) {
        room.phase = 'playing';
        for (const pid of room.players.keys()) {
          sendToPlayer(pid, {
            type: 'room:phase',
            phase: 'playing',
            warmupRemainingSec: 0,
            planeProgress: 1,
          });
        }
      }
    }

    const snapshotPlayers = Array.from(room.players.values());
    const payload = JSON.stringify({
      type: 'room:snapshot',
      roomId: room.id,
      phase: room.phase,
      warmupRemainingSec:
        room.phase === 'warmup'
          ? Math.max(0, Math.ceil(room.warmupDurationSec - (now - room.warmupStartedAt) / 1000))
          : 0,
      planeProgress:
        room.phase === 'plane'
          ? Math.min(1, (now - room.planeStartedAt) / (room.planeDurationSec * 1000))
          : room.phase === 'playing'
            ? 1
            : 0,
      serverTime: now,
      players: snapshotPlayers,
    });

    for (const pid of room.players.keys()) {
      const ws = onlineSockets.get(pid);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}, 55);

// Periodic cleanup of expired invites
setInterval(() => {
  const cutoff = Date.now() - 120_000;
  for (const [id, inv] of invites.entries()) {
    if (inv.createdAt < cutoff) invites.delete(id);
  }
}, 30_000);

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const extraOrigins = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // Scoped Origin CORS (allow Capacitor WebView origins + configured public origins, never wildcard '*' on auth)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const allowed =
        origin === 'https://localhost' ||
        origin === 'http://localhost' ||
        origin === 'capacitor://localhost' ||
        origin === 'http://localhost:3000' ||
        origin === process.env.APP_URL ||
        extraOrigins.includes(origin) ||
        /^https:\/\/[a-z0-9.-]+\.run\.app$/i.test(origin) ||
        /^https:\/\/[a-z0-9.-]+\.onrender\.com$/i.test(origin) ||
        /^https:\/\/[a-z0-9.-]+\.railway\.app$/i.test(origin);

      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Healthcheck for Render / Railway / Cloud Run / APK verification
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'can-royale-multiplayer',
      onlinePlayers: onlineSockets.size,
      activeRooms: rooms.size,
      registeredPlayers: Object.keys(db.players).length,
      timestamp: Date.now(),
    });
  });

  // Authenticate or Register Player Account
  app.post('/api/auth/session', (req, res) => {
    const body = (req.body || {}) as {
      playerId?: unknown;
      deviceSecret?: unknown;
      name?: unknown;
      characterId?: unknown;
    };

    const reqName = sanitizeName(body.name) || 'Player';
    const reqChar = sanitizeChar(body.characterId);

    if (
      typeof body.playerId === 'string' &&
      typeof body.deviceSecret === 'string' &&
      db.players[body.playerId]
    ) {
      const existing = db.players[body.playerId];
      if (!verifySecret(body.deviceSecret, existing.secretSalt, existing.secretHash)) {
        res.status(401).json({ error: 'Invalid player credentials' });
        return;
      }
      if (body.name) existing.name = reqName;
      if (body.characterId) existing.characterId = reqChar;
      existing.lastSeenAt = Date.now();
      scheduleSaveDb();

      const token = signSessionToken(existing.id);
      res.json({
        token,
        player: getPublicProfile(existing),
      });
      return;
    }

    // Create new real player account
    const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
    const deviceSecret = crypto.randomBytes(24).toString('hex');
    const secretSalt = crypto.randomBytes(16).toString('hex');
    const secretHash = hashSecret(deviceSecret, secretSalt);
    const tag = generateUniqueTag();

    const created: StoredPlayer = {
      id: playerId,
      tag,
      name: reqName === 'Player' ? `Survivor_${tag.slice(0, 3)}` : reqName,
      characterId: reqChar,
      secretHash,
      secretSalt,
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      wins: 0,
      kills: 0,
      lastSeenAt: Date.now(),
    };

    db.players[playerId] = created;
    scheduleSaveDb();

    const token = signSessionToken(playerId);
    res.status(201).json({
      token,
      deviceSecret,
      player: getPublicProfile(created),
    });
  });

  // Modernized Real Player Search & Mabar Recommendation (Authenticated)
  app.get('/api/players/search', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const callerId = verifySessionToken(token);
    if (!callerId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const q = String(req.query.q || '')
      .trim()
      .replace(/^#/, '')
      .toLowerCase();
    const onlineOnly = req.query.online === 'true';

    const me = db.players[callerId];
    const friendSet = me ? new Set(me.friends) : new Set<string>();

    let pool = Object.values(db.players).filter((p) => p.id !== callerId);

    if (onlineOnly) {
      pool = pool.filter((p) => onlineSockets.has(p.id));
    }

    if (q.length > 0) {
      pool = pool.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.tag.toLowerCase().includes(q) ||
          p.characterId.toLowerCase().includes(q)
      );
    }

    const results = pool
      .map(getPublicProfile)
      .sort((a, b) => {
        // Online players first, then in lobby vs in match, then wins/kills
        if (a.online !== b.online) return Number(b.online) - Number(a.online);
        if (a.inMatch !== b.inMatch) return Number(a.inMatch) - Number(b.inMatch);
        return b.wins - a.wins;
      })
      .slice(0, 20);

    res.json({
      players: results,
      totalOnline: onlineSockets.size,
    });
  });

  // =========================================================================
  // SODA MAYHEM – THE FIRST DROP EVENT SYSTEM (14 DAYS SERVER-AUTHORITATIVE)
  // =========================================================================
  const EVENT_DURATION_DAYS = 14;
  const EVENT_DURATION_MS = EVENT_DURATION_DAYS * 24 * 60 * 60 * 1000;

  function getAuthoritativeEventWindow() {
    const now = Date.now();
    if (
      typeof db.eventStartTime !== 'number' ||
      db.eventStartTime > now ||
      now - db.eventStartTime >= EVENT_DURATION_MS
    ) {
      db.eventStartTime = now;
      scheduleSaveDb();
    }
    const startTime = db.eventStartTime;
    const endTime = startTime + EVENT_DURATION_MS;
    return { startTime, endTime, now, remainingMs: Math.max(0, endTime - now) };
  }

  function getServerToday(): string {
    return new Date().toISOString().slice(0, 10);
  }

  function ensurePlayerEventDefaults(p: StoredPlayer) {
    const today = getServerToday();
    if (!Array.isArray(p.unlockedSkins)) p.unlockedSkins = [];
    if (!Array.isArray(p.unlockedCosmetics)) p.unlockedCosmetics = [];
    if (!Array.isArray(p.unlockedEmotes)) p.unlockedEmotes = [];
    if (!Array.isArray(p.claimedMissions)) p.claimedMissions = [];
    if (!Array.isArray(p.loginDays)) p.loginDays = [today];
    if (!p.loginDays.includes(today)) p.loginDays.push(today);
    if (p.dailyDate !== today) {
      p.dailyDate = today;
      p.dailyMatches = 0;
      p.dailyKills = 0;
      p.claimedMissions = p.claimedMissions.filter((id) => !id.startsWith('daily_'));
    }
    if (typeof p.matches !== 'number') p.matches = 0;
    if (typeof p.survivedSeconds !== 'number') p.survivedSeconds = 0;
    if (typeof p.crateKeys !== 'number') p.crateKeys = 2;
    if (typeof p.cratesOpened !== 'number') p.cratesOpened = 0;
    if (typeof p.coins !== 'number') p.coins = 1500;
    if (typeof p.diamonds !== 'number') p.diamonds = 200;
    if (typeof p.eventPoints !== 'number') p.eventPoints = 0;
    if (!p.activeSkin) p.activeSkin = 'default';
  }

  const SODA_MAYHEM_MISSIONS = [
    {
      id: 'daily_play_1',
      type: 'daily',
      title: 'Misi Harian: Main 1 Pertandingan',
      description: 'Selesaikan minimal 1 pertandingan Battle Royale hari ini.',
      target: 1,
      unit: 'Match',
      rewardPoints: 60,
      rewardCoins: 500,
      rewardDiamonds: 0,
      rewardCrateKeys: 1,
      rewardSkin: null as string | null,
      rewardEmote: null as string | null,
      rewardCosmetic: null as string | null,
      rewardLabel: '1x Kunci Soda Crate + 500 Koin',
    },
    {
      id: 'daily_kill_2',
      type: 'daily',
      title: 'Misi Harian: 2 Eliminasi',
      description: 'Tumbangkan minimal 2 musuh atau bot hari ini.',
      target: 2,
      unit: 'Musuh',
      rewardPoints: 80,
      rewardCoins: 800,
      rewardDiamonds: 30,
      rewardCrateKeys: 0,
      rewardSkin: null as string | null,
      rewardEmote: null as string | null,
      rewardCosmetic: null as string | null,
      rewardLabel: '800 Koin Emas + 30 Diamond',
    },
    {
      id: 'play_5_matches',
      type: 'weekly',
      title: 'Misi Mingguan: Bermain 5 Pertandingan',
      description: 'Mainkan 5 pertandingan Battle Royale selama festival berlangsung.',
      target: 5,
      unit: 'Match',
      rewardPoints: 180,
      rewardCoins: 1000,
      rewardDiamonds: 100,
      rewardCrateKeys: 1,
      rewardSkin: 'energy_rush',
      rewardEmote: null as string | null,
      rewardCosmetic: null as string | null,
      rewardLabel: 'Skin Energy Rush + 100 Diamond + 1x Kunci',
    },
    {
      id: 'eliminate_10_enemies',
      type: 'weekly',
      title: 'Misi Mingguan: Eliminasi 10 Musuh',
      description: 'Kumpulkan total 10 eliminasi lawan di arena Pulau Can.',
      target: 10,
      unit: 'Musuh',
      rewardPoints: 220,
      rewardCoins: 1200,
      rewardDiamonds: 0,
      rewardCrateKeys: 1,
      rewardSkin: 'blue_raspberry',
      rewardEmote: 'soda_toast',
      rewardCosmetic: null as string | null,
      rewardLabel: 'Skin Blue Raspberry + Emote Soda Toast',
    },
    {
      id: 'survive_5_minutes',
      type: 'weekly',
      title: 'Misi Mingguan: Bertahan Selama 5 Menit',
      description: 'Bertahan hidup total akumulasi 300 detik di medan tempur.',
      target: 300,
      unit: 'Detik',
      rewardPoints: 260,
      rewardCoins: 2000,
      rewardDiamonds: 50,
      rewardCrateKeys: 1,
      rewardSkin: 'toxic_green',
      rewardEmote: null as string | null,
      rewardCosmetic: 'fizz_crown_badge',
      rewardLabel: 'Skin Toxic Green + Kosmetik Lencana Fizz Crown',
    },
    {
      id: 'login_3_days',
      type: 'special',
      title: 'Festival Utama: Login 3 Hari',
      description: 'Login ke CanRoyale3D selama 3 hari berbeda dalam 14 hari event.',
      target: 3,
      unit: 'Hari',
      rewardPoints: 150,
      rewardCoins: 1500,
      rewardDiamonds: 50,
      rewardCrateKeys: 1,
      rewardSkin: 'soda_classic',
      rewardEmote: null as string | null,
      rewardCosmetic: null as string | null,
      rewardLabel: 'Skin Soda Classic + 1,500 Koin + 1x Kunci',
    },
    {
      id: 'win_3_matches',
      type: 'special',
      title: 'Grand Challenge: Menang 3 Pertandingan',
      description: 'Raih peringkat #1 Can Champion sebanyak 3 kali untuk hadiah utama!',
      target: 3,
      unit: 'Menang',
      rewardPoints: 500,
      rewardCoins: 3000,
      rewardDiamonds: 300,
      rewardCrateKeys: 2,
      rewardSkin: 'golden_soda',
      rewardEmote: null as string | null,
      rewardCosmetic: 'festival_champ_banner',
      rewardLabel: '★ EKSKLUSIF: Skin Golden Soda + Banner Juara ★',
    },
  ];

  function getMissionProgress(p: StoredPlayer, missionId: string): number {
    switch (missionId) {
      case 'daily_play_1':
        return p.dailyMatches || 0;
      case 'daily_kill_2':
        return p.dailyKills || 0;
      case 'login_3_days':
        return p.loginDays ? p.loginDays.length : 1;
      case 'play_5_matches':
        return p.matches || 0;
      case 'eliminate_10_enemies':
        return p.kills || 0;
      case 'survive_5_minutes':
        return p.survivedSeconds || 0;
      case 'win_3_matches':
        return p.wins || 0;
      default:
        return 0;
    }
  }

  function serializePlayerEventState(p: StoredPlayer) {
    ensurePlayerEventDefaults(p);
    return {
      points: p.eventPoints || 0,
      activeSkin: p.activeSkin || 'default',
      unlockedSkins: p.unlockedSkins || [],
      activeCosmetic: p.activeCosmetic || 'none',
      unlockedCosmetics: p.unlockedCosmetics || [],
      unlockedEmotes: p.unlockedEmotes || [],
      claimedMissions: p.claimedMissions || [],
      cratesOpened: p.cratesOpened || 0,
      crateKeys: p.crateKeys ?? 0,
      loginDays: p.loginDays || [],
      matches: p.matches || 0,
      kills: p.kills || 0,
      wins: p.wins || 0,
      survivedSeconds: p.survivedSeconds || 0,
      dailyMatches: p.dailyMatches || 0,
      dailyKills: p.dailyKills || 0,
      coins: p.coins ?? 1500,
      diamonds: p.diamonds ?? 200,
    };
  }

  const SODA_CRATE_DROPS = [
    { id: 'golden_soda', name: 'Skin Golden Soda (Eksklusif 24K)', type: 'skin', weight: 6, rarity: 'mythic' },
    { id: 'toxic_green', name: 'Skin Toxic Green (Radioactive Lime)', type: 'skin', weight: 14, rarity: 'epic' },
    { id: 'blue_raspberry', name: 'Skin Blue Raspberry (Neon Fizz)', type: 'skin', weight: 18, rarity: 'rare' },
    { id: 'energy_rush', name: 'Skin Energy Rush (Volt Surge)', type: 'skin', weight: 20, rarity: 'rare' },
    { id: 'soda_classic', name: 'Skin Soda Classic (Festival Vintage)', type: 'skin', weight: 20, rarity: 'common' },
    { id: 'soda_toast', name: 'Emote: Soda Toast Dance', type: 'emote', weight: 8, rarity: 'epic' },
    { id: 'coins_2000', name: '2,000 Koin Emas', type: 'coins', amount: 2000, weight: 8, rarity: 'common' },
    { id: 'diamonds_150', name: '150 Diamond Royale', type: 'diamonds', amount: 150, weight: 6, rarity: 'rare' },
  ];

  // Get Soda Mayhem Event Status & Server-Authoritative Countdown
  app.get('/api/event/soda-mayhem', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const callerId = verifySessionToken(token);
    const caller = callerId ? db.players[callerId] : undefined;

    if (caller) {
      ensurePlayerEventDefaults(caller);
      scheduleSaveDb();
    }

    const win = getAuthoritativeEventWindow();
    const missionsWithProgress = SODA_MAYHEM_MISSIONS.map((m) => {
      const progress = caller ? getMissionProgress(caller, m.id) : 0;
      const claimed = caller ? (caller.claimedMissions || []).includes(m.id) : false;
      return {
        ...m,
        progress,
        completed: progress >= m.target,
        claimed,
      };
    });

    res.json({
      ok: true,
      event: {
        id: 'soda_mayhem',
        title: 'SODA MAYHEM – THE FIRST DROP',
        theme: 'Festival Karakter Kaleng Soda Cartoon Low Poly 3D',
        startTime: win.startTime,
        endTime: win.endTime,
        durationDays: EVENT_DURATION_DAYS,
        serverTime: win.now,
        remainingMs: win.remainingMs,
        isActive: win.remainingMs > 0,
      },
      missions: missionsWithProgress,
      crateDrops: SODA_CRATE_DROPS,
      playerState: caller ? serializePlayerEventState(caller) : null,
    });
  });

  // Get Event Leaderboard (Sorted by Mayhem Points)
  app.get('/api/event/soda-mayhem/leaderboard', (_req, res) => {
    const leaderboard = Object.values(db.players)
      .map((p) => {
        const points = (p.eventPoints || 0) + (p.wins * 150) + (p.kills * 40);
        return {
          id: p.id,
          name: p.name,
          tag: p.tag,
          characterId: p.characterId,
          activeSkin: p.activeSkin || 'default',
          activeCosmetic: p.activeCosmetic || 'none',
          points,
          wins: p.wins,
          kills: p.kills,
          online: onlineSockets.has(p.id),
        };
      })
      .sort((a, b) => b.points - a.points)
      .slice(0, 25);

    res.json({
      ok: true,
      leaderboard,
      serverTime: Date.now(),
    });
  });

  // Sync Event Progress (Matches, Kills, Survival, Wins, Server Login Streak)
  app.post('/api/event/soda-mayhem/sync', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const callerId = verifySessionToken(token);
    if (!callerId || !db.players[callerId]) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const p = db.players[callerId];
    ensurePlayerEventDefaults(p);

    const body = (req.body || {}) as {
      deltaMatches?: number;
      deltaKills?: number;
      deltaWins?: number;
      deltaSurvivedSeconds?: number;
    };

    const addMatches = Math.max(0, Math.min(1, Math.round(Number(body.deltaMatches) || 0)));
    const addKills = Math.max(0, Math.min(60, Math.round(Number(body.deltaKills) || 0)));
    const addWins = Math.max(0, Math.min(1, Math.round(Number(body.deltaWins) || 0)));
    const addSurvived = Math.max(0, Math.min(3600, Math.round(Number(body.deltaSurvivedSeconds) || 0)));

    if (addMatches > 0) {
      p.matches = (p.matches || 0) + addMatches;
      p.dailyMatches = (p.dailyMatches || 0) + addMatches;
      p.eventPoints = (p.eventPoints || 0) + 25;
      p.coins = (p.coins || 0) + 120 + addKills * 25 + addWins * 250;
    }
    if (addKills > 0) {
      p.kills = (p.kills || 0) + addKills;
      p.dailyKills = (p.dailyKills || 0) + addKills;
    }
    if (addWins > 0) {
      p.wins = (p.wins || 0) + addWins;
    }
    if (addSurvived > 0) {
      p.survivedSeconds = (p.survivedSeconds || 0) + addSurvived;
    }

    scheduleSaveDb();

    res.json({
      ok: true,
      playerState: serializePlayerEventState(p),
    });
  });

  // Claim Mission Reward (Server-Validated, Authentic & Persisted)
  app.post('/api/event/soda-mayhem/claim', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const callerId = verifySessionToken(token);
    if (!callerId || !db.players[callerId]) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const p = db.players[callerId];
    ensurePlayerEventDefaults(p);

    const missionId = String(req.body?.missionId || '');
    const mission = SODA_MAYHEM_MISSIONS.find((m) => m.id === missionId);
    if (!mission) {
      res.status(404).json({ error: 'Misi tidak ditemukan' });
      return;
    }

    if (p.claimedMissions!.includes(missionId)) {
      res.status(400).json({ error: 'Hadiah misi ini sudah diklaim' });
      return;
    }

    const progress = getMissionProgress(p, missionId);
    if (progress < mission.target) {
      res.status(400).json({
        error: `Misi belum selesai (${progress}/${mission.target} ${mission.unit})`,
      });
      return;
    }

    p.claimedMissions!.push(missionId);
    p.eventPoints = (p.eventPoints || 0) + mission.rewardPoints;
    p.coins = (p.coins || 0) + mission.rewardCoins;
    p.diamonds = (p.diamonds || 0) + mission.rewardDiamonds;
    p.crateKeys = (p.crateKeys || 0) + mission.rewardCrateKeys;

    if (mission.rewardSkin && !p.unlockedSkins!.includes(mission.rewardSkin)) {
      p.unlockedSkins!.push(mission.rewardSkin);
    }
    if (mission.rewardEmote && !p.unlockedEmotes!.includes(mission.rewardEmote)) {
      p.unlockedEmotes!.push(mission.rewardEmote);
    }
    if (mission.rewardCosmetic && !p.unlockedCosmetics!.includes(mission.rewardCosmetic)) {
      p.unlockedCosmetics!.push(mission.rewardCosmetic);
      if (!p.activeCosmetic || p.activeCosmetic === 'none') {
        p.activeCosmetic = mission.rewardCosmetic;
      }
    }

    scheduleSaveDb();

    res.json({
      ok: true,
      missionId,
      rewardLabel: mission.rewardLabel,
      playerState: serializePlayerEventState(p),
    });
  });

  // Open Interactive Soda Crate (Requires 1 Crate Key OR 500 Coins)
  app.post('/api/event/soda-mayhem/crate/open', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const callerId = verifySessionToken(token);
    if (!callerId || !db.players[callerId]) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const p = db.players[callerId];
    ensurePlayerEventDefaults(p);

    const CRATE_COIN_COST = 500;
    let spent: 'key' | 'coins' = 'key';
    if ((p.crateKeys || 0) >= 1) {
      p.crateKeys = (p.crateKeys || 0) - 1;
      spent = 'key';
    } else if ((p.coins || 0) >= CRATE_COIN_COST) {
      p.coins = (p.coins || 0) - CRATE_COIN_COST;
      spent = 'coins';
    } else {
      res.status(400).json({ error: 'Kunci Soda Crate habis & Koin kurang dari 500. Selesaikan misi dulu!' });
      return;
    }

    // Weighted Random Roll using crypto.randomInt for fair server RNG
    const totalWeight = SODA_CRATE_DROPS.reduce((sum, d) => sum + d.weight, 0);
    let rand = crypto.randomInt(0, totalWeight * 100) / 100;
    let selectedDrop = SODA_CRATE_DROPS[0];
    for (const drop of SODA_CRATE_DROPS) {
      if (rand < drop.weight) {
        selectedDrop = drop;
        break;
      }
      rand -= drop.weight;
    }

    p.cratesOpened = (p.cratesOpened || 0) + 1;
    p.eventPoints = (p.eventPoints || 0) + 75;

    let isNewItem = false;
    let duplicateCoins = 0;
    if (selectedDrop.type === 'skin') {
      if (!p.unlockedSkins!.includes(selectedDrop.id)) {
        p.unlockedSkins!.push(selectedDrop.id);
        isNewItem = true;
      } else {
        duplicateCoins = 600;
        p.coins = (p.coins || 0) + duplicateCoins;
      }
    } else if (selectedDrop.type === 'emote') {
      if (!p.unlockedEmotes!.includes(selectedDrop.id)) {
        p.unlockedEmotes!.push(selectedDrop.id);
        isNewItem = true;
      } else {
        duplicateCoins = 600;
        p.coins = (p.coins || 0) + duplicateCoins;
      }
    } else if (selectedDrop.type === 'coins') {
      p.coins = (p.coins || 0) + (selectedDrop.amount || 1000);
    } else if (selectedDrop.type === 'diamonds') {
      p.diamonds = (p.diamonds || 0) + (selectedDrop.amount || 100);
    }

    scheduleSaveDb();

    res.json({
      ok: true,
      spent,
      item: selectedDrop,
      isNewSkin: isNewItem,
      duplicateCoins,
      playerState: serializePlayerEventState(p),
    });
  });

  // Equip Skin (Validated Unlock, Persisted on Server & Party)
  app.post('/api/event/soda-mayhem/equip-skin', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const callerId = verifySessionToken(token);
    if (!callerId || !db.players[callerId]) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const p = db.players[callerId];
    ensurePlayerEventDefaults(p);

    const skinId = String(req.body?.skinId || 'default');
    if (skinId !== 'default' && !p.unlockedSkins!.includes(skinId)) {
      res.status(403).json({ error: 'Skin ini belum dibuka! Selesaikan misi atau buka Soda Crate.' });
      return;
    }

    p.activeSkin = skinId;
    scheduleSaveDb();

    const partyId = playerPartyMap.get(callerId);
    if (partyId) {
      pushPartyMembersSocial(partyId);
    }

    res.json({
      ok: true,
      activeSkin: p.activeSkin,
      playerState: serializePlayerEventState(p),
    });
  });

  // Equip Festival Cosmetic Badge/Banner (Persisted)
  app.post('/api/event/soda-mayhem/equip-cosmetic', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const callerId = verifySessionToken(token);
    if (!callerId || !db.players[callerId]) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const p = db.players[callerId];
    ensurePlayerEventDefaults(p);

    const cosmeticId = String(req.body?.cosmeticId || 'none');
    if (cosmeticId !== 'none' && !p.unlockedCosmetics!.includes(cosmeticId)) {
      res.status(403).json({ error: 'Item kosmetik belum terbuka!' });
      return;
    }

    p.activeCosmetic = cosmeticId;
    scheduleSaveDb();

    res.json({
      ok: true,
      activeCosmetic: p.activeCosmetic,
      playerState: serializePlayerEventState(p),
    });
  });

  // Serve Vite in AI Studio Dev, or Static dist/ when SERVE_CLIENT=true
  if (SERVE_CLIENT) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      if (fs.existsSync(distDir)) {
        app.use(express.static(distDir));
        app.get('*', (_req, res) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    }
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    if (reqUrl.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let authedPlayerId: string | null = null;

    const authTimeout = setTimeout(() => {
      if (!authedPlayerId && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Auth timeout');
      }
    }, 8000);

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawBuf)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (!authedPlayerId) {
        if (type !== 'auth') {
          ws.close(4001, 'Must authenticate first');
          return;
        }
        const pid = verifySessionToken(String(msg.token || ''));
        if (!pid) {
          sendWs(ws, { type: 'auth:error', error: 'Invalid or expired session token' });
          ws.close(4001, 'Unauthorized');
          return;
        }
        clearTimeout(authTimeout);
        authedPlayerId = pid;

        const prevWs = onlineSockets.get(pid);
        if (prevWs && prevWs !== ws && prevWs.readyState === WebSocket.OPEN) {
          prevWs.close(4002, 'Replaced by new connection');
        }
        onlineSockets.set(pid, ws);
        if (!voiceStates.has(pid)) {
          voiceStates.set(pid, { micOn: false, speakerOn: true, channel: 'team', speaking: false });
        }

        const me = db.players[pid];
        me.lastSeenAt = Date.now();
        scheduleSaveDb();

        sendWs(ws, { type: 'auth:ok', player: getPublicProfile(me) });
        broadcastSocialRefreshToOnline();
        return;
      }

      const me = db.players[authedPlayerId];
      if (!me) return;

      if (type === 'ping') {
        sendWs(ws, { type: 'pong', t: Date.now() });
        return;
      }

      if (type === 'profile:update') {
        const nextName = sanitizeName(msg.name);
        if (nextName) me.name = nextName;
        if (msg.characterId) me.characterId = sanitizeChar(msg.characterId);
        me.lastSeenAt = Date.now();
        scheduleSaveDb();
        sendWs(ws, { type: 'auth:ok', player: getPublicProfile(me) });
        broadcastSocialRefreshToOnline();
        return;
      }

      if (type === 'social:sync') {
        pushSocialState(me.id);
        return;
      }

      if (type === 'friend:request') {
        const targetId = String(msg.targetId || '');
        const target = db.players[targetId];
        if (!target || target.id === me.id) return;
        if (me.friends.includes(target.id)) return;

        // If target already requested us, auto-accept both!
        if (me.incomingRequests.includes(target.id)) {
          me.incomingRequests = me.incomingRequests.filter((id) => id !== target.id);
          target.outgoingRequests = target.outgoingRequests.filter((id) => id !== me.id);
          me.friends.push(target.id);
          target.friends.push(me.id);
        } else {
          if (!me.outgoingRequests.includes(target.id)) me.outgoingRequests.push(target.id);
          if (!target.incomingRequests.includes(me.id)) target.incomingRequests.push(me.id);
        }
        scheduleSaveDb();
        pushSocialState(me.id);
        pushSocialState(target.id);
        return;
      }

      if (type === 'friend:respond') {
        const fromId = String(msg.fromId || '');
        const accept = Boolean(msg.accept);
        const sender = db.players[fromId];
        me.incomingRequests = me.incomingRequests.filter((id) => id !== fromId);
        if (sender) {
          sender.outgoingRequests = sender.outgoingRequests.filter((id) => id !== me.id);
          if (accept) {
            if (!me.friends.includes(sender.id)) me.friends.push(sender.id);
            if (!sender.friends.includes(me.id)) sender.friends.push(me.id);
            sendToPlayer(sender.id, {
              type: 'party:notice',
              kind: 'info',
              message: `${me.name} menerima permintaan pertemananmu!`,
            });
          } else {
            sendToPlayer(sender.id, {
              type: 'party:notice',
              kind: 'decline',
              message: `${me.name} menolak permintaan pertemanan.`,
            });
          }
          pushSocialState(sender.id);
        }
        scheduleSaveDb();
        pushSocialState(me.id);
        return;
      }

      if (type === 'friend:remove') {
        const targetId = String(msg.targetId || '');
        const target = db.players[targetId];
        me.friends = me.friends.filter((id) => id !== targetId);
        if (target) {
          target.friends = target.friends.filter((id) => id !== me.id);
          pushSocialState(target.id);
        }
        scheduleSaveDb();
        pushSocialState(me.id);
        return;
      }

      if (type === 'party:invite') {
        const targetId = String(msg.targetId || '');
        const target = db.players[targetId];
        if (!target || target.id === me.id) return;
        if (!onlineSockets.has(target.id)) {
          sendWs(ws, {
            type: 'party:notice',
            kind: 'decline',
            message: `${target.name} sedang offline.`,
          });
          return;
        }
        if (playerRoomMap.has(target.id)) {
          sendWs(ws, {
            type: 'party:notice',
            kind: 'decline',
            message: `${target.name} sedang di dalam pertandingan.`,
          });
          return;
        }

        let partyId = playerPartyMap.get(me.id);
        if (!partyId || !parties.has(partyId)) {
          partyId = `party_${crypto.randomBytes(4).toString('hex')}`;
          parties.set(partyId, { id: partyId, leaderId: me.id, memberIds: [me.id] });
          playerPartyMap.set(me.id, partyId);
        }
        const party = parties.get(partyId)!;
        if (party.memberIds.includes(target.id)) return;
        if (party.memberIds.length >= 4) {
          sendWs(ws, {
            type: 'party:notice',
            kind: 'decline',
            message: 'Party sudah penuh (maks 4 pemain).',
          });
          return;
        }

        // Replace any duplicate invite from same party to same target
        for (const [existingId, existingInv] of invites.entries()) {
          if (existingInv.partyId === partyId && existingInv.toId === target.id) {
            invites.delete(existingId);
          }
        }

        const invId = `inv_${crypto.randomBytes(4).toString('hex')}`;
        invites.set(invId, {
          id: invId,
          partyId,
          fromId: me.id,
          fromName: me.name,
          fromChar: me.characterId,
          toId: target.id,
          createdAt: Date.now(),
        });
        pushPartyMembersSocial(partyId);
        pushSocialState(target.id);
        return;
      }

      if (type === 'party:respond') {
        const inviteId = String(msg.inviteId || '');
        const accept = Boolean(msg.accept);
        const inv = invites.get(inviteId);
        if (!inv || inv.toId !== me.id) {
          pushSocialState(me.id);
          return;
        }
        invites.delete(inviteId);

        const party = parties.get(inv.partyId);
        if (!accept) {
          sendToPlayer(inv.fromId, {
            type: 'party:notice',
            kind: 'decline',
            message: `${me.name} menolak undangan mabar.`,
          });
          pushSocialState(me.id);
          return;
        }

        if (!party || party.memberIds.length >= 4) {
          sendWs(ws, {
            type: 'party:notice',
            kind: 'decline',
            message: 'Party sudah tidak tersedia atau penuh.',
          });
          pushSocialState(me.id);
          return;
        }

        removePlayerFromParty(me.id);
        party.memberIds.push(me.id);
        playerPartyMap.set(me.id, party.id);
        sendToPlayer(party.leaderId, {
          type: 'party:notice',
          kind: 'info',
          message: `${me.name} bergabung ke tim mabar!`,
        });
        pushPartyMembersSocial(party.id);
        return;
      }

      if (type === 'party:leave') {
        removePlayerFromParty(me.id);
        return;
      }

      if (type === 'match:queue') {
        const partyId = playerPartyMap.get(me.id);
        const party = partyId ? parties.get(partyId) : undefined;
        if (party && party.memberIds.length > 1) {
          if (party.leaderId !== me.id) {
            sendWs(ws, {
              type: 'party:notice',
              kind: 'decline',
              message: 'Hanya ketua party yang bisa memulai match.',
            });
            return;
          }
          // Pull all online party members into the exact same shared room!
          const readyMembers = party.memberIds.filter((mid) => onlineSockets.has(mid));
          createOrJoinWarmupRoom(readyMembers);
        } else {
          soloQueue.add(me.id);
          sendWs(ws, { type: 'match:queued', queueCount: soloQueue.size });
        }
        return;
      }

      if (type === 'match:cancel') {
        soloQueue.delete(me.id);
        return;
      }

      if (type === 'game:leave') {
        leaveCurrentRoom(me.id);
        broadcastSocialRefreshToOnline();
        return;
      }

      if (type === 'game:state') {
        const rid = playerRoomMap.get(me.id);
        if (!rid) return;
        const room = rooms.get(rid);
        if (!room) return;
        const rp = room.players.get(me.id);
        if (!rp) return;

        const clampCoord = (v: unknown, min: number, max: number) => {
          const n = Number(v);
          if (!Number.isFinite(n)) return 0;
          return Math.max(min, Math.min(max, n));
        };

        rp.x = clampCoord(msg.x, -4200, 4200);
        rp.y = clampCoord(msg.y, -20, 1200);
        rp.z = clampCoord(msg.z, -4200, 4200);
        rp.yaw = Number.isFinite(Number(msg.yaw)) ? Number(msg.yaw) : rp.yaw;
        rp.pitch = clampCoord(msg.pitch, -1.4, 1.4);
        rp.anim = typeof msg.anim === 'string' ? msg.anim.slice(0, 16) : rp.anim;
        rp.weaponId = typeof msg.weaponId === 'string' && msg.weaponId in WEAPON_MAX_DMG ? msg.weaponId : rp.weaponId;
        rp.phase = typeof msg.phase === 'string' ? msg.phase.slice(0, 16) : rp.phase;
        if (typeof msg.health === 'number' && Number.isFinite(msg.health)) {
          // Only allow healing/bot-dmg updates if still alive; server remains authoritative for PvP hits
          if (rp.alive) {
            rp.health = Math.max(0, Math.min(100, msg.health));
            if (rp.health <= 0) rp.alive = false;
          }
        }
        rp.inVehicle = Boolean(msg.inVehicle);
        rp.parachuteOpen = Boolean(msg.parachuteOpen);
        rp.lastUpdate = Date.now();
        return;
      }

      if (type === 'game:shoot') {
        const rid = playerRoomMap.get(me.id);
        if (!rid) return;
        const room = rooms.get(rid);
        if (!room) return;
        const payload = {
          type: 'room:shoot',
          shooterId: me.id,
          originX: Number(msg.originX) || 0,
          originY: Number(msg.originY) || 0,
          originZ: Number(msg.originZ) || 0,
          dirX: Number(msg.dirX) || 0,
          dirY: Number(msg.dirY) || 0,
          dirZ: Number(msg.dirZ) || 0,
          weaponId: String(msg.weaponId || 'm416'),
        };
        for (const pid of room.players.keys()) {
          if (pid !== me.id) sendToPlayer(pid, payload);
        }
        return;
      }

      if (type === 'game:hit') {
        const rid = playerRoomMap.get(me.id);
        if (!rid) return;
        const room = rooms.get(rid);
        if (!room) return;
        const attacker = room.players.get(me.id);
        const targetId = String(msg.targetId || '');
        const target = room.players.get(targetId);
        if (!attacker || !target || !attacker.alive || !target.alive || target.id === attacker.id) return;

        const wId = String(msg.weaponId || 'm416');
        const cap = WEAPON_MAX_DMG[wId] || 40;
        const rawDmg = Math.max(1, Math.min(cap, Math.round(Number(msg.damage) || 0)));
        const mitigated = target.armor > 0 ? Math.round(rawDmg * 0.68) : rawDmg;
        target.armor = Math.max(0, target.armor - rawDmg * 0.35);
        target.health = Math.max(0, target.health - mitigated);

        const dmgPayload = {
          type: 'room:damaged',
          targetId: target.id,
          attackerId: attacker.id,
          attackerName: attacker.name,
          damage: mitigated,
          health: target.health,
          armor: Math.round(target.armor),
          weaponId: wId,
        };
        for (const pid of room.players.keys()) {
          sendToPlayer(pid, dmgPayload);
        }

        if (target.health <= 0) {
          target.alive = false;
          attacker.kills += 1;
          me.kills += 1;
          scheduleSaveDb();
          const elimPayload = {
            type: 'room:eliminated',
            targetId: target.id,
            attackerId: attacker.id,
            attackerName: attacker.name,
            targetName: target.name,
            weaponId: wId,
          };
          for (const pid of room.players.keys()) {
            sendToPlayer(pid, elimPayload);
          }
        }
        return;
      }

      if (type === 'voice:state') {
        const prev = getVoiceState(me.id);
        const next: VoiceState = {
          micOn: typeof msg.micOn === 'boolean' ? msg.micOn : prev.micOn,
          speakerOn: typeof msg.speakerOn === 'boolean' ? msg.speakerOn : prev.speakerOn,
          channel: msg.channel === 'all' ? 'all' : msg.channel === 'team' ? 'team' : prev.channel,
          speaking: Boolean(msg.speaking) && (typeof msg.micOn === 'boolean' ? msg.micOn : prev.micOn),
        };
        voiceStates.set(me.id, next);

        const rid = playerRoomMap.get(me.id);
        const room = rid ? rooms.get(rid) : undefined;
        const rp = room?.players.get(me.id);
        if (rp) {
          rp.micOn = next.micOn;
          rp.speaking = next.speaking;
        }

        const peerUpdate = {
          type: 'voice:peer_state',
          playerId: me.id,
          name: me.name,
          micOn: next.micOn,
          speaking: next.speaking,
          channel: next.channel,
        };

        const pid = playerPartyMap.get(me.id);
        const party = pid ? parties.get(pid) : undefined;
        const notified = new Set<string>();
        if (party) {
          for (const mid of party.memberIds) {
            if (mid !== me.id) {
              notified.add(mid);
              sendToPlayer(mid, peerUpdate);
            }
          }
        }
        if (room) {
          for (const memberId of room.players.keys()) {
            if (memberId !== me.id && !notified.has(memberId)) {
              notified.add(memberId);
              sendToPlayer(memberId, peerUpdate);
            }
          }
        }
        if (prev.micOn !== next.micOn || prev.channel !== next.channel) {
          broadcastSocialRefreshToOnline();
        }
        return;
      }

      if (type === 'voice:signal') {
        const targetId = String(msg.targetId || '');
        const signalType = String(msg.signalType || '');
        if (!targetId || targetId === me.id || !onlineSockets.has(targetId)) return;
        if (signalType !== 'offer' && signalType !== 'answer' && signalType !== 'ice') return;

        // Verify caller & target share a party OR share a game room
        const myPartyId = playerPartyMap.get(me.id);
        const targetPartyId = playerPartyMap.get(targetId);
        const sameParty = Boolean(myPartyId && targetPartyId && myPartyId === targetPartyId);
        const myRoomId = playerRoomMap.get(me.id);
        const targetRoomId = playerRoomMap.get(targetId);
        const sameRoom = Boolean(myRoomId && targetRoomId && myRoomId === targetRoomId);
        if (!sameParty && !sameRoom) return;

        const dataStr = JSON.stringify(msg.data ?? null);
        if (dataStr.length > 16384) return;

        sendToPlayer(targetId, {
          type: 'voice:signal',
          fromId: me.id,
          signalType,
          data: msg.data,
        });
        return;
      }

      if (type === 'voice:audio') {
        const now = Date.now();
        const rate = voiceAudioRate.get(me.id) || { windowStart: now, count: 0 };
        if (now - rate.windowStart > 1000) {
          rate.windowStart = now;
          rate.count = 0;
        }
        rate.count += 1;
        voiceAudioRate.set(me.id, rate);
        if (rate.count > 28) return;

        const pcm = typeof msg.pcm === 'string' ? msg.pcm : '';
        if (!pcm || pcm.length > 4096) return;
        const sampleRate = Math.max(8000, Math.min(24000, Math.round(Number(msg.sampleRate) || 12000)));
        const channel = msg.channel === 'all' ? 'all' : 'team';
        const filterTargets = Array.isArray(msg.targetIds)
          ? new Set(msg.targetIds.map((id) => String(id)))
          : null;

        const recipients = new Set<string>();
        const myPartyId = playerPartyMap.get(me.id);
        const myRoomId = playerRoomMap.get(me.id);

        if (channel === 'team') {
          const grp = myPartyId ? parties.get(myPartyId) : undefined;
          if (grp) {
            for (const mid of grp.memberIds) {
              if (mid !== me.id) recipients.add(mid);
            }
          }
        } else if (myRoomId) {
          const room = rooms.get(myRoomId);
          if (room) {
            for (const pid of room.players.keys()) {
              if (pid !== me.id) recipients.add(pid);
            }
          }
        }

        if (recipients.size === 0) return;

        const audioPayload = JSON.stringify({
          type: 'voice:audio',
          fromId: me.id,
          fromName: me.name,
          channel,
          sampleRate,
          pcm,
        });

        for (const tid of recipients) {
          if (filterTargets && !filterTargets.has(tid)) continue;
          const tVoice = getVoiceState(tid);
          if (!tVoice.speakerOn) continue;
          const targetWs = onlineSockets.get(tid);
          if (targetWs && targetWs.readyState === WebSocket.OPEN) {
            targetWs.send(audioPayload);
          }
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (authedPlayerId) {
        if (onlineSockets.get(authedPlayerId) === ws) {
          onlineSockets.delete(authedPlayerId);
        }
        voiceStates.delete(authedPlayerId);
        voiceAudioRate.delete(authedPlayerId);
        leaveCurrentRoom(authedPlayerId);
        removePlayerFromParty(authedPlayerId);
        broadcastSocialRefreshToOnline();
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[CanRoyaleServer] Listening on 0.0.0.0:${PORT} (SERVE_CLIENT=${SERVE_CLIENT})`);
  });
}

bootstrap().catch((err) => {
  console.error('[CanRoyaleServer] Fatal startup error:', err);
  process.exit(1);
});
