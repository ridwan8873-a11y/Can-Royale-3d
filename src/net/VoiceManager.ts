/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type VoiceChannel = 'team' | 'all';

export interface VoicePeerStatus {
  micOn: boolean;
  speaking: boolean;
  channel: VoiceChannel;
  webrtcConnected: boolean;
}

export interface VoiceUiState {
  micOn: boolean;
  speakerOn: boolean;
  channel: VoiceChannel;
  selfSpeaking: boolean;
  micPermissionError: string | null;
  peerStates: Record<string, VoicePeerStatus>;
  mutedPeers: string[];
}

export interface VoiceTransport {
  sendVoiceState: (state: {
    micOn: boolean;
    speakerOn: boolean;
    channel: VoiceChannel;
    speaking: boolean;
  }) => void;
  sendVoiceSignal: (targetId: string, signalType: 'offer' | 'answer' | 'ice', data: unknown) => void;
  sendVoiceAudio: (payload: {
    channel: VoiceChannel;
    targetIds: string[];
    sampleRate: number;
    pcm: string;
  }) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

// G.711 mu-law compression for crisp low-bandwidth 12kHz fallback voice relay
function encodeMuLawSample(sample: number): number {
  const MULAW_MAX = 0x1fff;
  const BIAS = 0x84;
  let pcm = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
  let sign = 0;
  if (pcm < 0) {
    sign = 0x80;
    pcm = -pcm;
  }
  if (pcm > MULAW_MAX) pcm = MULAW_MAX;
  pcm += BIAS;
  let exponent = 7;
  for (let expMask = 0x4000; (pcm & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {
    // Find exponent bit
  }
  const mantissa = (pcm >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

function decodeMuLawSample(uVal: number): number {
  const val = ~uVal & 0xff;
  const sign = val & 0x80;
  const exponent = (val >> 4) & 0x07;
  const mantissa = val & 0x0f;
  let sample = ((mantissa << 3) + 0x84) << exponent;
  sample -= 0x84;
  return (sign ? -sample : sample) / 32768;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

interface PeerEntry {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  makingOffer: boolean;
  ignoreOffer: boolean;
  iceConnected: boolean;
}

export class VoiceManager {
  private transport: VoiceTransport;
  private onUiChange: (state: VoiceUiState) => void;
  private selfId: string | null = null;
  private targetPeerIds: string[] = [];

  private micOn = false;
  private speakerOn = true;
  private channel: VoiceChannel = 'team';
  private selfSpeaking = false;
  private micPermissionError: string | null = null;
  private mutedPeers = new Set<string>();
  private peerStates = new Map<string, VoicePeerStatus>();

  private micStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private vadInterval: number | null = null;
  private lastVoiceDetectedAt = 0;
  private pcmAccum: number[] = [];
  private playbackCursor = new Map<string, number>();

  private peers = new Map<string, PeerEntry>();
  private disposed = false;

  constructor(transport: VoiceTransport, onUiChange: (state: VoiceUiState) => void) {
    this.transport = transport;
    this.onUiChange = onUiChange;
  }

  public getState(): VoiceUiState {
    const peerObj: Record<string, VoicePeerStatus> = {};
    this.peerStates.forEach((v, k) => {
      peerObj[k] = { ...v };
    });
    return {
      micOn: this.micOn,
      speakerOn: this.speakerOn,
      channel: this.channel,
      selfSpeaking: this.selfSpeaking,
      micPermissionError: this.micPermissionError,
      peerStates: peerObj,
      mutedPeers: Array.from(this.mutedPeers),
    };
  }

  private emitUi() {
    if (!this.disposed) {
      this.onUiChange(this.getState());
    }
  }

  private sendSelfVoiceState() {
    this.transport.sendVoiceState({
      micOn: this.micOn,
      speakerOn: this.speakerOn,
      channel: this.channel,
      speaking: this.micOn && this.selfSpeaking,
    });
  }

  public setSelfId(id: string | null) {
    this.selfId = id;
  }

  public async setMicEnabled(enabled: boolean): Promise<boolean> {
    if (enabled === this.micOn) return this.micOn;
    if (!enabled) {
      this.micOn = false;
      this.selfSpeaking = false;
      this.stopMicCapture();
      this.updateAllPeerSenders();
      this.sendSelfVoiceState();
      this.emitUi();
      return false;
    }

    this.micPermissionError = null;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.micPermissionError = 'Browser/perangkat tidak mendukung mikrofon.';
      this.emitUi();
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });

      if (this.disposed) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }

      this.micStream = stream;
      this.micOn = true;
      this.startMicProcessing(stream);
      this.updateAllPeerSenders();
      this.sendSelfVoiceState();
      this.emitUi();
      return true;
    } catch {
      this.micOn = false;
      this.selfSpeaking = false;
      this.micPermissionError = 'Izin mikrofon ditolak atau mic tidak tersedia.';
      this.sendSelfVoiceState();
      this.emitUi();
      return false;
    }
  }

  public setSpeakerEnabled(enabled: boolean) {
    this.speakerOn = enabled;
    this.peers.forEach((entry, pid) => {
      entry.audioEl.muted = !enabled || this.mutedPeers.has(pid);
    });
    this.sendSelfVoiceState();
    this.emitUi();
  }

  public setChannel(channel: VoiceChannel) {
    if (this.channel === channel) return;
    this.channel = channel;
    this.sendSelfVoiceState();
    this.emitUi();
  }

  public togglePeerMuted(peerId: string) {
    if (this.mutedPeers.has(peerId)) {
      this.mutedPeers.delete(peerId);
    } else {
      this.mutedPeers.add(peerId);
    }
    const entry = this.peers.get(peerId);
    if (entry) {
      entry.audioEl.muted = !this.speakerOn || this.mutedPeers.has(peerId);
    }
    this.emitUi();
  }

  public syncPeers(peerIds: string[]) {
    const unique = Array.from(new Set(peerIds.filter((id) => id && id !== this.selfId)));
    this.targetPeerIds = unique;
    const activeSet = new Set(unique);

    // Close removed peers
    for (const pid of this.peers.keys()) {
      if (!activeSet.has(pid)) {
        this.closePeer(pid);
      }
    }

    // Create connections for active voice peers when either mic or speaker is on
    if (!this.selfId || (!this.micOn && !this.speakerOn)) return;
    for (const pid of unique) {
      if (!this.peers.has(pid)) {
        this.ensurePeerConnection(pid);
      }
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.audioCtx = new Ctx();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  private startMicProcessing(stream: MediaStream) {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    this.micSource = ctx.createMediaStreamSource(stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.micSource.connect(this.analyser);

    // Lightweight downsampled processor for WSS relay fallback when WebRTC CGNAT fails
    this.processorNode = ctx.createScriptProcessor(4096, 1, 1);
    this.silentGain = ctx.createGain();
    this.silentGain.gain.value = 0;

    this.processorNode.onaudioprocess = (e) => {
      if (!this.micOn || this.disposed) return;
      const input = e.inputBuffer.getChannelData(0);
      const srcRate = ctx.sampleRate || 48000;
      const targetRate = 12000;
      const step = srcRate / targetRate;

      // Check peak energy for instant VAD
      let peak = 0;
      for (let i = 0; i < input.length; i += 8) {
        const a = Math.abs(input[i]);
        if (a > peak) peak = a;
      }
      const now = performance.now();
      if (peak > 0.022) {
        this.lastVoiceDetectedAt = now;
      }

      const recentlySpeaking = now - this.lastVoiceDetectedAt < 420;
      if (!recentlySpeaking) return;

      // Only relay over WSS to peers whose WebRTC ICE isn't connected yet
      const fallbackTargets = this.targetPeerIds.filter((pid) => {
        const entry = this.peers.get(pid);
        return !entry || !entry.iceConnected;
      });
      if (fallbackTargets.length === 0) return;

      for (let pos = 0; pos < input.length; pos += step) {
        this.pcmAccum.push(encodeMuLawSample(input[Math.floor(pos)]));
      }

      if (this.pcmAccum.length >= 1400) {
        const chunk = new Uint8Array(this.pcmAccum.splice(0, 1400));
        this.transport.sendVoiceAudio({
          channel: this.channel,
          targetIds: fallbackTargets,
          sampleRate: targetRate,
          pcm: bytesToBase64(chunk),
        });
      }
    };

    this.micSource.connect(this.processorNode);
    this.processorNode.connect(this.silentGain);
    this.silentGain.connect(ctx.destination);

    const freqBins = new Uint8Array(this.analyser.frequencyBinCount);
    this.vadInterval = window.setInterval(() => {
      if (!this.analyser || !this.micOn) {
        if (this.selfSpeaking) {
          this.selfSpeaking = false;
          this.sendSelfVoiceState();
          this.emitUi();
        }
        return;
      }
      this.analyser.getByteFrequencyData(freqBins);
      let sum = 0;
      for (let i = 0; i < freqBins.length; i++) sum += freqBins[i];
      const avg = sum / Math.max(1, freqBins.length);
      const detected = avg > 14 || performance.now() - this.lastVoiceDetectedAt < 380;
      if (detected !== this.selfSpeaking) {
        this.selfSpeaking = detected;
        this.sendSelfVoiceState();
        this.emitUi();
      }
    }, 120);
  }

  private stopMicCapture() {
    if (this.vadInterval !== null) {
      clearInterval(this.vadInterval);
      this.vadInterval = null;
    }
    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.silentGain) {
      this.silentGain.disconnect();
      this.silentGain = null;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.pcmAccum = [];
  }

  private ensurePeerConnection(peerId: string): PeerEntry {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioEl = new Audio();
    audioEl.autoplay = true;
    audioEl.muted = !this.speakerOn || this.mutedPeers.has(peerId);

    const entry: PeerEntry = {
      pc,
      audioEl,
      makingOffer: false,
      ignoreOffer: false,
      iceConnected: false,
    };
    this.peers.set(peerId, entry);

    // Ensure receive capability even if local mic is muted
    if (this.micStream) {
      const track = this.micStream.getAudioTracks()[0];
      if (track) pc.addTrack(track, this.micStream);
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.transport.sendVoiceSignal(peerId, 'ice', ev.candidate.toJSON());
      }
    };

    pc.onnegotiationneeded = async () => {
      if (!this.selfId) return;
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription) {
          this.transport.sendVoiceSignal(peerId, 'offer', pc.localDescription.toJSON());
        }
      } catch {
        // Ignore transient negotiation race
      } finally {
        entry.makingOffer = false;
      }
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] || new MediaStream([ev.track]);
      audioEl.srcObject = stream;
      audioEl.muted = !this.speakerOn || this.mutedPeers.has(peerId);
      void audioEl.play().catch(() => {
        // Autoplay unlock handled on next user gesture
      });
    };

    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      const connected = st === 'connected' || st === 'completed';
      if (entry.iceConnected !== connected) {
        entry.iceConnected = connected;
        const prev = this.peerStates.get(peerId) || {
          micOn: false,
          speaking: false,
          channel: 'team' as VoiceChannel,
          webrtcConnected: false,
        };
        this.peerStates.set(peerId, { ...prev, webrtcConnected: connected });
        this.emitUi();
      }
    };

    return entry;
  }

  private updateAllPeerSenders() {
    const track = this.micStream?.getAudioTracks()[0] || null;
    this.peers.forEach(async (entry) => {
      const senders = entry.pc.getSenders();
      const audioSender = senders.find((s) => s.track?.kind === 'audio' || s.track === null);
      if (track) {
        if (audioSender) {
          try {
            await audioSender.replaceTrack(track);
            const transceiver = entry.pc.getTransceivers().find((t) => t.sender === audioSender);
            if (transceiver && transceiver.direction === 'recvonly') {
              transceiver.direction = 'sendrecv';
            }
          } catch {
            // Fallback addTrack if needed
          }
        } else if (this.micStream) {
          entry.pc.addTrack(track, this.micStream);
        }
      } else if (audioSender) {
        try {
          await audioSender.replaceTrack(null);
        } catch {
          // Ignore
        }
      }
    });
  }

  public async handleSignal(fromId: string, signalType: string, data: unknown) {
    if (this.disposed || !this.selfId || !data) return;
    if (!this.targetPeerIds.includes(fromId)) {
      this.targetPeerIds.push(fromId);
    }
    const entry = this.ensurePeerConnection(fromId);
    const pc = entry.pc;
    const polite = this.selfId < fromId;

    try {
      if (signalType === 'offer') {
        const desc = data as RTCSessionDescriptionInit;
        const offerCollision = entry.makingOffer || pc.signalingState !== 'stable';
        entry.ignoreOffer = !polite && offerCollision;
        if (entry.ignoreOffer) return;

        await pc.setRemoteDescription(desc);
        await pc.setLocalDescription();
        if (pc.localDescription) {
          this.transport.sendVoiceSignal(fromId, 'answer', pc.localDescription.toJSON());
        }
      } else if (signalType === 'answer') {
        const desc = data as RTCSessionDescriptionInit;
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(desc);
        }
      } else if (signalType === 'ice') {
        try {
          await pc.addIceCandidate(data as RTCIceCandidateInit);
        } catch {
          if (!entry.ignoreOffer) {
            // Ignore stale ICE candidates
          }
        }
      }
    } catch {
      // Ignore transient signaling race
    }
  }

  public handlePeerState(ev: {
    playerId: string;
    micOn: boolean;
    speaking: boolean;
    channel: VoiceChannel;
  }) {
    const existing = this.peerStates.get(ev.playerId);
    this.peerStates.set(ev.playerId, {
      micOn: ev.micOn,
      speaking: ev.speaking,
      channel: ev.channel,
      webrtcConnected: existing?.webrtcConnected ?? false,
    });
    this.emitUi();
  }

  public handleIncomingAudio(ev: {
    fromId: string;
    channel: VoiceChannel;
    sampleRate: number;
    pcm: string;
  }) {
    if (this.disposed || !this.speakerOn || this.mutedPeers.has(ev.fromId)) return;
    // Respect channel isolation: if on 'team', ignore non-team 'all' broadcasts
    if (this.channel === 'team' && ev.channel === 'all') return;

    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    try {
      const bytes = base64ToBytes(ev.pcm);
      if (bytes.length === 0) return;
      const buf = ctx.createBuffer(1, bytes.length, ev.sampleRate || 12000);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < bytes.length; i++) {
        ch[i] = decodeMuLawSample(bytes[i]);
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);

      const now = ctx.currentTime;
      const cursor = this.playbackCursor.get(ev.fromId) ?? now;
      const startAt = cursor < now || cursor - now > 0.35 ? now + 0.02 : cursor;
      src.start(startAt);
      this.playbackCursor.set(ev.fromId, startAt + buf.duration);
    } catch {
      // Ignore malformed audio frame
    }
  }

  private closePeer(peerId: string) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    try {
      entry.pc.close();
    } catch {
      // Ignore
    }
    entry.audioEl.srcObject = null;
    this.peers.delete(peerId);
    this.playbackCursor.delete(peerId);
  }

  public dispose() {
    this.disposed = true;
    this.stopMicCapture();
    for (const pid of Array.from(this.peers.keys())) {
      this.closePeer(pid);
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}
