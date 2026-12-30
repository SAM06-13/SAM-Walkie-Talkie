import {
  composeRoomKey,
  DevicePushRegistration,
  NetworkTransportType,
  normalizeTacticalCode,
  PeerPresence,
  PeerProfile,
} from '@sam/protocol';
import type WebSocket from 'ws';

export interface ConnectedPeerSession {
  peerId: string;
  socket: WebSocket;
  profile: PeerProfile;
  coverageId: string;
  channelId: string;
  roomKey: string;
  networkType: NetworkTransportType;
  batteryPct?: number;
  pushRegistration?: DevicePushRegistration;
  isTransmitting: boolean;
  joinedAtMs: number;
  lastSeenAtMs: number;
}

/**
 * Maintains strict coverage & closed-channel isolation.
 * A peer in `(coverageA, channel1)` cannot see, query, or route WebRTC signaling to
 * a peer in `(coverageB, channel1)` or `(coverageA, channel2)`.
 */
export class ChannelRegistry {
  private readonly sessionsByPeerId = new Map<string, ConnectedPeerSession>();
  private readonly peersByRoomKey = new Map<string, Set<string>>();
  private readonly knownPushTokensByRoom = new Map<string, Map<string, DevicePushRegistration>>();

  public joinRoom(params: {
    socket: WebSocket;
    profile: PeerProfile;
    coverageId: string;
    channelId: string;
    channelPasscodeHash?: string;
    networkType: NetworkTransportType;
    batteryPct?: number;
    pushRegistration?: DevicePushRegistration;
  }): ConnectedPeerSession {
    const coverageId = normalizeTacticalCode(params.coverageId);
    const channelId = normalizeTacticalCode(params.channelId);
    const roomKey = composeRoomKey(coverageId, channelId, params.channelPasscodeHash);
    const now = Date.now();

    // Remove previous session if peerId reconnected cleanly.
    this.removePeer(params.profile.peerId);

    const session: ConnectedPeerSession = {
      peerId: params.profile.peerId,
      socket: params.socket,
      profile: params.profile,
      coverageId,
      channelId,
      roomKey,
      networkType: params.networkType,
      batteryPct: params.batteryPct,
      pushRegistration: params.pushRegistration,
      isTransmitting: false,
      joinedAtMs: now,
      lastSeenAtMs: now,
    };

    this.sessionsByPeerId.set(session.peerId, session);
    this.addPeerToRoomIndex(roomKey, session.peerId);

    if (params.pushRegistration) {
      this.recordPushToken(roomKey, session.peerId, params.pushRegistration);
    }

    return session;
  }

  public switchChannel(
    peerId: string,
    coverageId: string,
    channelId: string,
    channelPasscodeHash?: string
  ): { previousRoomKey: string; session: ConnectedPeerSession } | null {
    const session = this.sessionsByPeerId.get(peerId);
    if (!session) {
      return null;
    }

    const previousRoomKey = session.roomKey;
    const nextCov = normalizeTacticalCode(coverageId);
    const nextChan = normalizeTacticalCode(channelId);
    const nextRoomKey = composeRoomKey(nextCov, nextChan, channelPasscodeHash);

    this.removePeerFromRoomIndex(previousRoomKey, peerId);
    session.coverageId = nextCov;
    session.channelId = nextChan;
    session.roomKey = nextRoomKey;
    session.isTransmitting = false;
    session.lastSeenAtMs = Date.now();
    this.addPeerToRoomIndex(nextRoomKey, peerId);

    if (session.pushRegistration) {
      this.recordPushToken(nextRoomKey, peerId, session.pushRegistration);
    }

    return { previousRoomKey, session };
  }

  public removePeer(peerId: string): ConnectedPeerSession | null {
    const existing = this.sessionsByPeerId.get(peerId);
    if (!existing) {
      return null;
    }
    this.removePeerFromRoomIndex(existing.roomKey, peerId);
    this.sessionsByPeerId.delete(peerId);
    return existing;
  }

  public getPeer(peerId: string): ConnectedPeerSession | undefined {
    return this.sessionsByPeerId.get(peerId);
  }

  public getPeersInRoom(roomKey: string): ConnectedPeerSession[] {
    const peerIds = this.peersByRoomKey.get(roomKey);
    if (!peerIds) {
      return [];
    }
    const result: ConnectedPeerSession[] = [];
    for (const id of peerIds) {
      const s = this.sessionsByPeerId.get(id);
      if (s) {
        result.push(s);
      }
    }
    return result;
  }

  /**
   * Resolves a signaling target ONLY if both sender and receiver are connected in the exact same roomKey.
   */
  public resolveSameRoomTarget(
    senderPeerId: string,
    targetPeerId: string,
    expectedRoomKey: string
  ): ConnectedPeerSession | null {
    const sender = this.sessionsByPeerId.get(senderPeerId);
    const target = this.sessionsByPeerId.get(targetPeerId);
    if (!sender || !target) {
      return null;
    }
    if (sender.roomKey !== expectedRoomKey || target.roomKey !== expectedRoomKey) {
      return null;
    }
    return target;
  }

  public setTransmitting(peerId: string, isTransmitting: boolean): void {
    const s = this.sessionsByPeerId.get(peerId);
    if (s) {
      s.isTransmitting = isTransmitting;
      s.lastSeenAtMs = Date.now();
    }
  }

  public updateTelemetry(
    peerId: string,
    networkType: NetworkTransportType,
    batteryPct?: number
  ): ConnectedPeerSession | null {
    const s = this.sessionsByPeerId.get(peerId);
    if (!s) {
      return null;
    }
    s.networkType = networkType;
    if (batteryPct !== undefined) {
      s.batteryPct = batteryPct;
    }
    s.lastSeenAtMs = Date.now();
    return s;
  }

  public updateProfile(peerId: string, profile: PeerProfile): ConnectedPeerSession | null {
    const s = this.sessionsByPeerId.get(peerId);
    if (!s) {
      return null;
    }
    s.profile = { ...profile, peerId };
    s.lastSeenAtMs = Date.now();
    return s;
  }

  public getRoomPresence(roomKey: string): PeerPresence[] {
    return this.getPeersInRoom(roomKey).map((s) => ({
      peerId: s.peerId,
      callsign: s.profile.callsign,
      avatarDataUri: s.profile.avatarDataUri,
      coverageId: s.coverageId,
      channelId: s.channelId,
      networkType: s.networkType,
      batteryPct: s.batteryPct,
      isTransmitting: s.isTransmitting,
      joinedAtMs: s.joinedAtMs,
      lastSeenAtMs: s.lastSeenAtMs,
    }));
  }

  /**
   * Returns push tokens registered to a room excluding the current speaker and any currently active socket if desired.
   */
  public getPushTargetsForRoom(
    roomKey: string,
    excludePeerId: string
  ): Array<{ peerId: string; registration: DevicePushRegistration }> {
    const map = this.knownPushTokensByRoom.get(roomKey);
    if (!map) {
      return [];
    }
    const targets: Array<{ peerId: string; registration: DevicePushRegistration }> = [];
    for (const [peerId, registration] of map.entries()) {
      if (peerId !== excludePeerId) {
        targets.push({ peerId, registration });
      }
    }
    return targets;
  }

  public getRoomCount(): number {
    return this.peersByRoomKey.size;
  }

  public getPeerCount(): number {
    return this.sessionsByPeerId.size;
  }

  private addPeerToRoomIndex(roomKey: string, peerId: string): void {
    let set = this.peersByRoomKey.get(roomKey);
    if (!set) {
      set = new Set();
      this.peersByRoomKey.set(roomKey, set);
    }
    set.add(peerId);
  }

  private removePeerFromRoomIndex(roomKey: string, peerId: string): void {
    const set = this.peersByRoomKey.get(roomKey);
    if (!set) {
      return;
    }
    set.delete(peerId);
    if (set.size === 0) {
      this.peersByRoomKey.delete(roomKey);
    }
  }

  private recordPushToken(
    roomKey: string,
    peerId: string,
    reg: DevicePushRegistration
  ): void {
    let map = this.knownPushTokensByRoom.get(roomKey);
    if (!map) {
      map = new Map();
      this.knownPushTokensByRoom.set(roomKey, map);
    }
    map.set(peerId, reg);
  }
}
