import { useSyncExternalStore } from 'react';
import type { CallEvent, CallParticipant, CallSignal } from '../types';
import { callApi } from './api';
import { wsService } from './websocket';
import { peerChanges, RING_TIMEOUT_MS, rms, shouldOffer, speakingWithHold, withCallState } from './callLogic';

/**
 * Voice calls in the browser: one per room, audio sent directly between browsers (a full mesh of
 * RTCPeerConnections). The server only knows who is in which call and relays the WebRTC setup messages.
 * <p>
 * A module singleton, like wsService, so a call survives navigating between rooms. React reads it with useCall().
 */

export interface ActiveCall {
  roomId: string;
  direct: boolean;
  muted: boolean;
  deafened: boolean;
  /** Mic and connection are being set up; nothing is sent yet. */
  starting: boolean;
}

export interface IncomingCall {
  roomId: string;
  fromUserId: string;
  fromName: string;
}

export interface CallState {
  /** Calls going on in my rooms, whether or not I'm in them. */
  calls: Record<string, CallParticipant[]>;
  active: ActiveCall | null;
  /** userId → currently speaking, me included. */
  speaking: Record<string, boolean>;
  /** userId → connection state of the audio link to them. */
  links: Record<string, RTCPeerConnectionState>;
  incoming: IncomingCall | null;
}

interface Peer {
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  /** Connection candidates that arrived before the remote description; they can't be added until it is set. */
  pendingIce: RTCIceCandidateInit[];
  /** Setup messages for one peer are handled strictly in order. */
  queue: Promise<void>;
  meter?: Meter;
}

interface Meter {
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  buffer: Float32Array<ArrayBuffer>;
  lastLoudAt: number;
}

const INITIAL: CallState = { calls: {}, active: null, speaking: {}, links: {}, incoming: null };
const FALLBACK_ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

function newClientId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

class CallManager {
  private state: CallState = INITIAL;
  private listeners = new Set<() => void>();
  private noticeListeners = new Set<(message: string) => void>();

  private me: string | null = null;
  /** This tab; the server lets one tab per user be in a call. */
  private readonly clientId = newClientId();
  private unsubscribers: Array<() => void> = [];

  private localStream: MediaStream | null = null;
  private localMeter: Meter | null = null;
  private peers = new Map<string, Peer>();
  private iceServers: RTCIceServer[] = FALLBACK_ICE;
  private audioCtx: AudioContext | null = null;
  private levelTimer: ReturnType<typeof setInterval> | null = null;
  private ringTimer: ReturnType<typeof setTimeout> | null = null;
  private incomingTimer: ReturnType<typeof setTimeout> | null = null;
  private ringtone: { ctx: AudioContext; timer: ReturnType<typeof setInterval> } | null = null;
  private mutedBeforeDeafen = false;
  /** Bumped on every join and teardown, so an async join that was overtaken stops. */
  private generation = 0;

  // ---- store ----

  getState = (): CallState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Short messages for the user ("Call is full"); the app shows them as toasts. */
  onNotice(listener: (message: string) => void): () => void {
    this.noticeListeners.add(listener);
    return () => this.noticeListeners.delete(listener);
  }

  private set(patch: Partial<CallState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  private notice(message: string) {
    this.noticeListeners.forEach((l) => l(message));
  }

  // ---- lifecycle ----

  /** Start listening for call events as this user. Safe to call repeatedly. */
  init(userId: string) {
    if (this.me === userId) return;
    this.reset();
    this.me = userId;
    this.unsubscribers = [
      wsService.subscribeToCalls((e) => this.onEvent(e)),
      wsService.subscribeToCallSignals((s) => this.onSignal(s)),
      wsService.onConnect(() => this.onReconnect()),
    ];
    this.refreshCalls();
  }

  /** Signing out: leave any call and forget everything. */
  reset() {
    this.leave();
    this.dismissIncoming();
    this.unsubscribers.forEach((u) => u());
    this.unsubscribers = [];
    this.me = null;
    this.set(INITIAL);
  }

  private refreshCalls() {
    callApi.getActive()
      .then((calls) => this.set({ calls }))
      .catch((err) => console.error('[Call] Failed to load active calls:', err));
  }

  /** The STOMP session was replaced: the server dropped us from the call with the old one, so say we're here. */
  private onReconnect() {
    this.refreshCalls();
    const active = this.state.active;
    if (active && !active.starting) {
      wsService.sendCall(active.roomId, 'join', { clientId: this.clientId });
      if (active.muted) wsService.sendCall(active.roomId, 'mute', { muted: true });
    }
  }

  // ---- user actions ----

  async join(roomId: string, options: { direct?: boolean } = {}) {
    if (!this.me || this.state.active?.roomId === roomId) return;
    if (this.state.active) this.leave();
    if (this.state.incoming?.roomId === roomId) this.dismissIncoming();

    const generation = ++this.generation;
    this.set({
      active: { roomId, direct: !!options.direct, muted: false, deafened: false, starting: true },
      speaking: {},
      links: {},
    });

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      if (generation !== this.generation) return;
      console.error('[Call] Microphone unavailable:', err);
      this.teardown();
      this.notice('Allow microphone access to join the call.');
      return;
    }
    if (generation !== this.generation) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.localStream = stream;

    this.iceServers = await callApi.getIceServers().catch(() => FALLBACK_ICE);
    if (generation !== this.generation) return;

    this.audioCtx = new AudioContext();
    this.audioCtx.resume().catch(() => {});
    this.localMeter = this.createMeter(stream);
    this.startLevelLoop();

    if (!wsService.sendCall(roomId, 'join', { clientId: this.clientId })) {
      this.teardown();
      this.notice("You're offline. Try again when the connection is back.");
      return;
    }
    this.set({ active: { ...this.state.active!, starting: false } });

    if (options.direct) {
      this.ringTimer = setTimeout(() => {
        if (this.state.active?.roomId === roomId && this.peers.size === 0) {
          this.notice('No answer.');
          this.leave();
        }
      }, RING_TIMEOUT_MS);
    }
    this.syncPeers();
  }

  leave() {
    const active = this.state.active;
    if (!active) return;
    if (!active.starting) wsService.sendCall(active.roomId, 'leave', { clientId: this.clientId });
    this.teardown();
  }

  toggleMute() {
    const active = this.state.active;
    if (!active) return;
    // Unmuting while deafened undeafens too, like any voice app: you can't talk without hearing.
    if (active.muted && active.deafened) {
      this.setDeafened(false);
      this.setMuted(false);
      return;
    }
    this.setMuted(!active.muted);
  }

  /** Deafen also mutes the mic; undeafen restores the mic to how it was. */
  toggleDeafen() {
    const active = this.state.active;
    if (!active) return;
    if (!active.deafened) {
      this.mutedBeforeDeafen = active.muted;
      this.setDeafened(true);
      this.setMuted(true);
    } else {
      this.setDeafened(false);
      this.setMuted(this.mutedBeforeDeafen);
    }
  }

  /** Answer the ringing direct call. Returns its room, for the app to open. */
  accept(): string | null {
    const incoming = this.state.incoming;
    if (!incoming) return null;
    this.dismissIncoming();
    void this.join(incoming.roomId, { direct: true });
    return incoming.roomId;
  }

  decline() {
    const incoming = this.state.incoming;
    if (!incoming) return;
    wsService.sendCall(incoming.roomId, 'decline');
    this.dismissIncoming();
  }

  private setMuted(muted: boolean) {
    const active = this.state.active;
    if (!active) return;
    this.localStream?.getAudioTracks().forEach((t) => { t.enabled = !muted; });
    if (active.muted !== muted && !active.starting) wsService.sendCall(active.roomId, 'mute', { muted });
    this.set({ active: { ...this.state.active!, muted } });
  }

  private setDeafened(deafened: boolean) {
    if (!this.state.active) return;
    this.peers.forEach((p) => { p.audio.muted = deafened; });
    this.set({ active: { ...this.state.active, deafened } });
  }

  // ---- server events ----

  private onEvent(e: CallEvent) {
    const active = this.state.active;
    switch (e.type) {
      case 'STATE': {
        const participants = e.participants ?? [];
        this.set({ calls: withCallState(this.state.calls, e.roomId, participants) });
        if (this.state.incoming?.roomId === e.roomId && participants.length === 0) this.dismissIncoming();
        if (active?.roomId === e.roomId) this.syncPeers();
        return;
      }
      case 'RING':
        if (active?.roomId === e.roomId || !e.fromUserId) return;
        this.showIncoming({ roomId: e.roomId, fromUserId: e.fromUserId, fromName: e.fromName ?? 'Someone' });
        return;
      case 'DECLINED':
        if (active?.roomId === e.roomId && this.peers.size === 0) {
          this.notice(`${e.fromName ?? 'They'} declined the call.`);
          this.leave();
        }
        return;
      case 'TAKEN_OVER':
        if (active?.roomId === e.roomId && e.clientId !== this.clientId) {
          this.teardown();
          this.notice('You joined this call from another tab.');
        }
        return;
      case 'FULL':
        if (active?.roomId === e.roomId) {
          this.teardown();
          this.notice('This call is full.');
        }
    }
  }

  /** Open and close peer connections to match who the server says is in my call. */
  private syncPeers() {
    const active = this.state.active;
    if (!active || active.starting || !this.localStream || !this.me) return;
    const participants = this.state.calls[active.roomId] ?? [];
    // Until the server lists me, the others don't expect me: offering now could beat my own join.
    if (!participants.some((p) => p.userId === this.me)) return;

    const { added, removed } = peerChanges(this.peers.keys(), participants, this.me);
    removed.forEach((id) => this.closePeer(id));
    // A direct call is a phone call: when the other person hangs up, it's over.
    if (active.direct && removed.length > 0 && added.length === 0 && this.peers.size === 0) {
      this.notice('Call ended.');
      this.leave();
      return;
    }
    for (const id of added) {
      this.createPeer(id);
      if (shouldOffer(this.me, id)) this.enqueue(id, () => this.sendOffer(id));
    }
    if (this.peers.size > 0 && this.ringTimer) {
      clearTimeout(this.ringTimer);
      this.ringTimer = null;
    }
  }

  private onSignal(s: CallSignal) {
    const active = this.state.active;
    if (!active || active.starting || s.roomId !== active.roomId || !this.localStream) return;
    // A signal can beat the STATE that announces its sender; the server already checked they're in this call.
    if (!this.peers.has(s.from)) this.createPeer(s.from);
    this.enqueue(s.from, () => this.handleSignal(s));
  }

  private async handleSignal(s: CallSignal) {
    const peer = this.peers.get(s.from);
    if (!peer) return;
    const { pc } = peer;
    if (s.kind === 'offer') {
      await pc.setRemoteDescription(s.data);
      await this.flushIce(peer);
      await pc.setLocalDescription(await pc.createAnswer());
      this.signal(s.from, 'answer', pc.localDescription!.toJSON());
    } else if (s.kind === 'answer') {
      if (pc.signalingState !== 'have-local-offer') return;
      await pc.setRemoteDescription(s.data);
      await this.flushIce(peer);
    } else if (s.kind === 'ice' && s.data) {
      if (pc.remoteDescription) await pc.addIceCandidate(s.data);
      else peer.pendingIce.push(s.data);
    }
  }

  // ---- WebRTC ----

  private createPeer(userId: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = !!this.state.active?.deafened;
    const peer: Peer = { pc, audio, pendingIce: [], queue: Promise.resolve() };
    this.peers.set(userId, peer);

    this.localStream?.getTracks().forEach((track) => pc.addTrack(track, this.localStream!));
    pc.onicecandidate = (e) => {
      if (e.candidate) this.signal(userId, 'ice', e.candidate.toJSON());
    };
    pc.ontrack = (e) => {
      const [stream] = e.streams;
      if (!stream || audio.srcObject === stream) return;
      audio.srcObject = stream;
      audio.play().catch(() => this.notice('Click anywhere to hear the call.'));
      peer.meter?.source.disconnect();
      peer.meter = this.createMeter(stream) ?? undefined;
    };
    pc.onconnectionstatechange = () => {
      if (this.peers.get(userId) !== peer) return;
      this.set({ links: { ...this.state.links, [userId]: pc.connectionState } });
      // The offerer repairs a broken link (e.g. the network changed) with an ICE restart.
      if (pc.connectionState === 'failed' && this.me && shouldOffer(this.me, userId)) {
        this.enqueue(userId, () => this.sendOffer(userId, true));
      }
    };
    this.set({ links: { ...this.state.links, [userId]: pc.connectionState } });
    return peer;
  }

  private async sendOffer(userId: string, iceRestart = false) {
    const pc = this.peers.get(userId)?.pc;
    if (!pc) return;
    await pc.setLocalDescription(await pc.createOffer({ iceRestart }));
    this.signal(userId, 'offer', pc.localDescription!.toJSON());
  }

  private async flushIce(peer: Peer) {
    const pending = peer.pendingIce.splice(0);
    for (const candidate of pending) await peer.pc.addIceCandidate(candidate);
  }

  private enqueue(userId: string, task: () => Promise<void>) {
    const peer = this.peers.get(userId);
    if (!peer) return;
    peer.queue = peer.queue.then(task).catch((err) => console.error(`[Call] Signaling with ${userId} failed:`, err));
  }

  private signal(to: string, kind: CallSignal['kind'], data: unknown) {
    const active = this.state.active;
    if (active) wsService.sendCall(active.roomId, 'signal', { to, kind, data });
  }

  private closePeer(userId: string) {
    const peer = this.peers.get(userId);
    if (!peer) return;
    this.peers.delete(userId);
    peer.pc.close();
    peer.audio.srcObject = null;
    peer.meter?.source.disconnect();
    const links = { ...this.state.links };
    delete links[userId];
    const speaking = { ...this.state.speaking };
    delete speaking[userId];
    this.set({ links, speaking });
  }

  /** Close everything locally, without telling the server (callers do that when it's still listening). */
  private teardown() {
    this.generation++;
    [...this.peers.keys()].forEach((id) => this.closePeer(id));
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    this.localMeter?.source.disconnect();
    this.localMeter = null;
    if (this.levelTimer) clearInterval(this.levelTimer);
    this.levelTimer = null;
    if (this.ringTimer) clearTimeout(this.ringTimer);
    this.ringTimer = null;
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.mutedBeforeDeafen = false;
    this.set({ active: null, speaking: {}, links: {} });
  }

  // ---- speaking indicators ----

  private createMeter(stream: MediaStream): Meter | null {
    if (!this.audioCtx) return null;
    try {
      const source = this.audioCtx.createMediaStreamSource(stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      return { source, analyser, buffer: new Float32Array(analyser.fftSize), lastLoudAt: 0 };
    } catch {
      return null;
    }
  }

  private startLevelLoop() {
    if (this.levelTimer) clearInterval(this.levelTimer);
    this.levelTimer = setInterval(() => {
      const now = performance.now();
      const next: Record<string, boolean> = {};
      const measure = (id: string, meter: Meter | null | undefined, silenced: boolean) => {
        if (!meter) return;
        meter.analyser.getFloatTimeDomainData(meter.buffer);
        const result = speakingWithHold(silenced ? 0 : rms(meter.buffer), meter.lastLoudAt, now);
        meter.lastLoudAt = result.lastLoudAt;
        if (result.speaking) next[id] = true;
      };
      if (this.me) measure(this.me, this.localMeter, !!this.state.active?.muted);
      this.peers.forEach((peer, id) => measure(id, peer.meter, false));

      const prev = this.state.speaking;
      const changed = Object.keys(next).length !== Object.keys(prev).length
        || Object.keys(next).some((id) => !prev[id]);
      if (changed) this.set({ speaking: next });
    }, 120);
  }

  // ---- ringing ----

  private showIncoming(incoming: IncomingCall) {
    this.dismissIncoming();
    this.set({ incoming });
    this.startRingtone();
    this.incomingTimer = setTimeout(() => this.dismissIncoming(), RING_TIMEOUT_MS);
  }

  private dismissIncoming() {
    if (this.incomingTimer) clearTimeout(this.incomingTimer);
    this.incomingTimer = null;
    this.stopRingtone();
    if (this.state.incoming) this.set({ incoming: null });
  }

  /** A soft two-tone ring, every two seconds. Browsers may keep it silent until the page has been clicked once. */
  private startRingtone() {
    try {
      const ctx = new AudioContext();
      const ring = () => {
        [0, 0.5].forEach((offset) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = offset ? 480 : 440;
          gain.gain.setValueAtTime(0, ctx.currentTime + offset);
          gain.gain.linearRampToValueAtTime(0.06, ctx.currentTime + offset + 0.03);
          gain.gain.linearRampToValueAtTime(0, ctx.currentTime + offset + 0.4);
          osc.connect(gain).connect(ctx.destination);
          osc.start(ctx.currentTime + offset);
          osc.stop(ctx.currentTime + offset + 0.42);
        });
      };
      ring();
      this.ringtone = { ctx, timer: setInterval(ring, 2000) };
    } catch {
      this.ringtone = null;
    }
  }

  private stopRingtone() {
    if (!this.ringtone) return;
    clearInterval(this.ringtone.timer);
    this.ringtone.ctx.close().catch(() => {});
    this.ringtone = null;
  }
}

export const callManager = new CallManager();

export function useCall(): CallState {
  return useSyncExternalStore(callManager.subscribe, callManager.getState);
}

/** Whether this browser can make calls at all (WebRTC and microphone access, which needs HTTPS or localhost). */
export function callsSupported(): boolean {
  return typeof RTCPeerConnection !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}
