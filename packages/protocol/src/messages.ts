import { NetworkTransportType } from './coverage';

export interface PeerProfile {
  peerId: string;
  callsign: string;
  /** Base64 lightweight thumbnail (<24 KB) or HTTPS avatar URL for instant lock-screen rendering */
  avatarDataUri?: string;
}

export interface DevicePushRegistration {
  platform: 'android' | 'ios';
  fcmToken?: string;
  apnsPttToken?: string;
  apnsVoipToken?: string;
  pushChannelId?: string;
}

export interface PeerPresence {
  peerId: string;
  callsign: string;
  avatarDataUri?: string;
  coverageId: string;
  channelId: string;
  networkType: NetworkTransportType;
  batteryPct?: number;
  isTransmitting: boolean;
  joinedAtMs: number;
  lastSeenAtMs: number;
}

export interface FloorStateSnapshot {
  roomKey: string;
  isLocked: boolean;
  speakerPeerId: string | null;
  speakerCallsign: string | null;
  speakerAvatarDataUri?: string;
  floorEpoch: number;
  grantedAtMs: number | null;
  leaseExpiresAtMs: number | null;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface OpusAdaptiveConfig {
  minBitrateBps: number;
  targetBitrateBps: number;
  maxBitrateBps: number;
  ptimeMs: 10 | 20 | 40;
  useInbandFec: boolean;
  useDtx: boolean;
  packetLossPercentageHint: number;
}

export interface RtcSessionDescriptionPayload {
  type: 'offer' | 'answer';
  sdp: string;
}

export interface RtcIceCandidatePayload {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
}

export type FloorDenyReason = 'FLOOR_BUSY' | 'NOT_IN_ROOM' | 'RATE_LIMITED' | 'INVALID_ROOM';

export type FloorReleaseReason =
  | 'USER_RELEASE'
  | 'LEASE_TIMEOUT'
  | 'DISCONNECT'
  | 'CHANNEL_SWITCH';

export type ClientToServerMessage =
  | {
      type: 'auth:join';
      reqId: string;
      profile: PeerProfile;
      coverageId: string;
      channelId: string;
      channelPasscodeHash?: string;
      networkType: NetworkTransportType;
      batteryPct?: number;
      pushRegistration?: DevicePushRegistration;
    }
  | {
      type: 'channel:switch';
      reqId: string;
      coverageId: string;
      channelId: string;
      channelPasscodeHash?: string;
    }
  | {
      type: 'profile:update';
      profile: PeerProfile;
    }
  | {
      type: 'ptt:request_floor';
      reqId: string;
      roomKey: string;
      clientTsMs: number;
    }
  | {
      type: 'ptt:renew_floor';
      roomKey: string;
      floorEpoch: number;
    }
  | {
      type: 'ptt:release_floor';
      reqId: string;
      roomKey: string;
      floorEpoch: number;
      durationMs: number;
    }
  | {
      type: 'ptt:audio_level';
      roomKey: string;
      floorEpoch: number;
      rmsDb: number;
      normalizedLevel: number;
      waveformBins: number[];
    }
  | {
      type: 'rtc:offer';
      roomKey: string;
      targetPeerId: string;
      description: RtcSessionDescriptionPayload;
      iceRestart?: boolean;
    }
  | {
      type: 'rtc:answer';
      roomKey: string;
      targetPeerId: string;
      description: RtcSessionDescriptionPayload;
    }
  | {
      type: 'rtc:ice_candidate';
      roomKey: string;
      targetPeerId: string;
      candidate: RtcIceCandidatePayload;
    }
  | {
      type: 'rtc:ice_restart_notify';
      roomKey: string;
      networkType: NetworkTransportType;
      reason: string;
    }
  | {
      type: 'net:telemetry';
      networkType: NetworkTransportType;
      batteryPct?: number;
      rttMs?: number;
      packetLossPct?: number;
      activeBitrateBps?: number;
    }
  | {
      type: 'ping';
      clientTsMs: number;
    };

export type ServerToClientMessage =
  | {
      type: 'auth:joined';
      reqId: string;
      peerId: string;
      roomKey: string;
      coverageId: string;
      channelId: string;
      floorState: FloorStateSnapshot;
      peers: PeerPresence[];
      iceServers: IceServerConfig[];
      opusConfig: OpusAdaptiveConfig;
    }
  | {
      type: 'channel:switched';
      reqId: string;
      roomKey: string;
      coverageId: string;
      channelId: string;
      floorState: FloorStateSnapshot;
      peers: PeerPresence[];
      opusConfig: OpusAdaptiveConfig;
    }
  | {
      type: 'presence:sync';
      roomKey: string;
      peers: PeerPresence[];
    }
  | {
      type: 'ptt:floor_granted';
      reqId?: string;
      roomKey: string;
      speakerPeerId: string;
      speakerCallsign: string;
      speakerAvatarDataUri?: string;
      floorEpoch: number;
      grantedAtMs: number;
      leaseExpiresAtMs: number;
    }
  | {
      type: 'ptt:floor_denied';
      reqId?: string;
      roomKey: string;
      reason: FloorDenyReason;
      currentSpeakerId: string | null;
      currentSpeakerCallsign: string | null;
      floorEpoch: number;
    }
  | {
      type: 'ptt:floor_released';
      reqId?: string;
      roomKey: string;
      previousSpeakerId: string;
      floorEpoch: number;
      reason: FloorReleaseReason;
    }
  | {
      type: 'ptt:audio_level';
      roomKey: string;
      speakerPeerId: string;
      floorEpoch: number;
      rmsDb: number;
      normalizedLevel: number;
      waveformBins: number[];
    }
  | {
      type: 'rtc:offer';
      roomKey: string;
      fromPeerId: string;
      description: RtcSessionDescriptionPayload;
      iceRestart?: boolean;
    }
  | {
      type: 'rtc:answer';
      roomKey: string;
      fromPeerId: string;
      description: RtcSessionDescriptionPayload;
    }
  | {
      type: 'rtc:ice_candidate';
      roomKey: string;
      fromPeerId: string;
      candidate: RtcIceCandidatePayload;
    }
  | {
      type: 'rtc:ice_restart_notify';
      roomKey: string;
      fromPeerId: string;
      networkType: NetworkTransportType;
      reason: string;
    }
  | {
      type: 'rtc:turn_refresh';
      iceServers: IceServerConfig[];
    }
  | {
      type: 'error';
      reqId?: string;
      code: string;
      message: string;
    }
  | {
      type: 'pong';
      clientTsMs: number;
      serverTsMs: number;
    };
