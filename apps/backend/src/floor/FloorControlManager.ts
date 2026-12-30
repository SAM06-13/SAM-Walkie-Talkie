import {
  FloorDenyReason,
  FloorReleaseReason,
  FloorStateSnapshot,
} from '@sam/protocol';

export interface FloorHolderInfo {
  peerId: string;
  callsign: string;
  avatarDataUri?: string;
}

export interface FloorGrantResult {
  granted: true;
  snapshot: FloorStateSnapshot;
}

export interface FloorDenyResult {
  granted: false;
  reason: FloorDenyReason;
  snapshot: FloorStateSnapshot;
}

export type FloorRequestOutcome = FloorGrantResult | FloorDenyResult;

export interface FloorTimeoutEvent {
  roomKey: string;
  previousSpeakerId: string;
  floorEpoch: number;
  reason: FloorReleaseReason;
}

interface RoomFloorRecord {
  roomKey: string;
  isLocked: boolean;
  speakerPeerId: string | null;
  speakerCallsign: string | null;
  speakerAvatarDataUri?: string;
  floorEpoch: number;
  grantedAtMs: number | null;
  leaseExpiresAtMs: number | null;
  leaseTimer: NodeJS.Timeout | null;
  lastRequestByPeerMs: Map<string, number>;
}

export interface FloorControlOptions {
  leaseMs: number;
  maxLeaseMs: number;
  minRequestCooldownMs?: number;
  nowFn?: () => number;
  onLeaseTimeout?: (event: FloorTimeoutEvent) => void;
}

/**
 * Atomic per-room half-duplex floor controller.
 *
 * Guarantees single-speaker exclusivity inside each `(coverageId, channelId)` room
 * using synchronous compare-and-set transitions + monotonic `floorEpoch` fencing tokens
 * and lease timeout recovery so crashed speakers never deadlock a tactical channel.
 */
export class FloorControlManager {
  private readonly rooms = new Map<string, RoomFloorRecord>();
  private readonly leaseMs: number;
  private readonly maxLeaseMs: number;
  private readonly minRequestCooldownMs: number;
  private readonly nowFn: () => number;
  private readonly onLeaseTimeout?: (event: FloorTimeoutEvent) => void;

  constructor(options: FloorControlOptions) {
    this.leaseMs = options.leaseMs;
    this.maxLeaseMs = options.maxLeaseMs;
    this.minRequestCooldownMs = options.minRequestCooldownMs ?? 120;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.onLeaseTimeout = options.onLeaseTimeout;
  }

  public getSnapshot(roomKey: string): FloorStateSnapshot {
    const rec = this.rooms.get(roomKey);
    if (!rec) {
      return {
        roomKey,
        isLocked: false,
        speakerPeerId: null,
        speakerCallsign: null,
        floorEpoch: 0,
        grantedAtMs: null,
        leaseExpiresAtMs: null,
      };
    }
    return this.toSnapshot(rec);
  }

  /**
   * Attempts to atomically acquire the speaking floor for `holder` in `roomKey`.
   * Rejects immediately if another speaker holds a valid lease or if rate-limited.
   */
  public requestFloor(roomKey: string, holder: FloorHolderInfo): FloorRequestOutcome {
    const now = this.nowFn();
    const rec = this.getOrCreateRecord(roomKey);

    const lastReq = rec.lastRequestByPeerMs.get(holder.peerId) ?? 0;
    if (now - lastReq < this.minRequestCooldownMs && rec.speakerPeerId !== holder.peerId) {
      return {
        granted: false,
        reason: 'RATE_LIMITED',
        snapshot: this.toSnapshot(rec),
      };
    }
    rec.lastRequestByPeerMs.set(holder.peerId, now);

    // Reclaim stale lock automatically if lease already expired.
    if (rec.isLocked && rec.leaseExpiresAtMs !== null && now >= rec.leaseExpiresAtMs) {
      this.clearLeaseTimer(rec);
      rec.isLocked = false;
      rec.speakerPeerId = null;
      rec.speakerCallsign = null;
      rec.speakerAvatarDataUri = undefined;
      rec.grantedAtMs = null;
      rec.leaseExpiresAtMs = null;
    }

    if (rec.isLocked && rec.speakerPeerId !== holder.peerId) {
      return {
        granted: false,
        reason: 'FLOOR_BUSY',
        snapshot: this.toSnapshot(rec),
      };
    }

    // Idempotent renewal if the same speaker already holds the floor, otherwise increment epoch.
    const isSameSpeaker = rec.isLocked && rec.speakerPeerId === holder.peerId;
    if (!isSameSpeaker) {
      rec.floorEpoch += 1;
      rec.grantedAtMs = now;
    }

    rec.isLocked = true;
    rec.speakerPeerId = holder.peerId;
    rec.speakerCallsign = holder.callsign;
    rec.speakerAvatarDataUri = holder.avatarDataUri;
    rec.leaseExpiresAtMs = now + this.leaseMs;

    this.armLeaseTimer(rec, rec.floorEpoch, this.leaseMs);

    return {
      granted: true,
      snapshot: this.toSnapshot(rec),
    };
  }

  /**
   * Renews an active PTT lease while the operator keeps holding the button,
   * bounded by `maxLeaseMs` from original `grantedAtMs`.
   */
  public renewFloor(roomKey: string, peerId: string, floorEpoch: number): FloorStateSnapshot | null {
    const rec = this.rooms.get(roomKey);
    if (!rec || !rec.isLocked || rec.speakerPeerId !== peerId || rec.floorEpoch !== floorEpoch) {
      return null;
    }

    const now = this.nowFn();
    const grantedAt = rec.grantedAtMs ?? now;
    const hardCapMs = grantedAt + this.maxLeaseMs;
    const nextExpiry = Math.min(now + this.leaseMs, hardCapMs);
    const remainingMs = Math.max(0, nextExpiry - now);
    if (remainingMs === 0) {
      return null;
    }

    rec.leaseExpiresAtMs = nextExpiry;
    this.armLeaseTimer(rec, rec.floorEpoch, remainingMs);
    return this.toSnapshot(rec);
  }

  /**
   * Releases the floor only if `peerId` and `floorEpoch` match the current lock holder.
   * Returns a release event when released, or `null` if stale/not holder.
   */
  public releaseFloor(
    roomKey: string,
    peerId: string,
    floorEpoch: number | null,
    reason: FloorReleaseReason
  ): FloorTimeoutEvent | null {
    const rec = this.rooms.get(roomKey);
    if (!rec || !rec.isLocked || rec.speakerPeerId !== peerId) {
      return null;
    }
    if (floorEpoch !== null && rec.floorEpoch !== floorEpoch) {
      return null;
    }

    const releasedEpoch = rec.floorEpoch;
    this.clearLeaseTimer(rec);
    rec.isLocked = false;
    rec.speakerPeerId = null;
    rec.speakerCallsign = null;
    rec.speakerAvatarDataUri = undefined;
    rec.grantedAtMs = null;
    rec.leaseExpiresAtMs = null;

    return {
      roomKey,
      previousSpeakerId: peerId,
      floorEpoch: releasedEpoch,
      reason,
    };
  }

  /**
   * Validates that incoming live audio-level telemetry belongs to the active fenced speaker.
   */
  public isCurrentSpeaker(roomKey: string, peerId: string, floorEpoch: number): boolean {
    const rec = this.rooms.get(roomKey);
    return Boolean(
      rec && rec.isLocked && rec.speakerPeerId === peerId && rec.floorEpoch === floorEpoch
    );
  }

  public deleteRoom(roomKey: string): void {
    const rec = this.rooms.get(roomKey);
    if (rec) {
      this.clearLeaseTimer(rec);
      this.rooms.delete(roomKey);
    }
  }

  public dispose(): void {
    for (const rec of this.rooms.values()) {
      this.clearLeaseTimer(rec);
    }
    this.rooms.clear();
  }

  private getOrCreateRecord(roomKey: string): RoomFloorRecord {
    let rec = this.rooms.get(roomKey);
    if (!rec) {
      rec = {
        roomKey,
        isLocked: false,
        speakerPeerId: null,
        speakerCallsign: null,
        speakerAvatarDataUri: undefined,
        floorEpoch: 0,
        grantedAtMs: null,
        leaseExpiresAtMs: null,
        leaseTimer: null,
        lastRequestByPeerMs: new Map(),
      };
      this.rooms.set(roomKey, rec);
    }
    return rec;
  }

  private armLeaseTimer(rec: RoomFloorRecord, epoch: number, delayMs: number): void {
    this.clearLeaseTimer(rec);
    const timer = setTimeout(() => {
      if (!rec.isLocked || rec.floorEpoch !== epoch || !rec.speakerPeerId) {
        return;
      }
      const speakerId = rec.speakerPeerId;
      rec.isLocked = false;
      rec.speakerPeerId = null;
      rec.speakerCallsign = null;
      rec.speakerAvatarDataUri = undefined;
      rec.grantedAtMs = null;
      rec.leaseExpiresAtMs = null;
      rec.leaseTimer = null;

      this.onLeaseTimeout?.({
        roomKey: rec.roomKey,
        previousSpeakerId: speakerId,
        floorEpoch: epoch,
        reason: 'LEASE_TIMEOUT',
      });
    }, delayMs);
    timer.unref?.();
    rec.leaseTimer = timer;
  }

  private clearLeaseTimer(rec: RoomFloorRecord): void {
    if (rec.leaseTimer) {
      clearTimeout(rec.leaseTimer);
      rec.leaseTimer = null;
    }
  }

  private toSnapshot(rec: RoomFloorRecord): FloorStateSnapshot {
    return {
      roomKey: rec.roomKey,
      isLocked: rec.isLocked,
      speakerPeerId: rec.speakerPeerId,
      speakerCallsign: rec.speakerCallsign,
      speakerAvatarDataUri: rec.speakerAvatarDataUri,
      floorEpoch: rec.floorEpoch,
      grantedAtMs: rec.grantedAtMs,
      leaseExpiresAtMs: rec.leaseExpiresAtMs,
    };
  }
}
