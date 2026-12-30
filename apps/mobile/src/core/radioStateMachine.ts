import {
  composeRoomKey,
  NetworkTransportType,
  PeerPresence,
  PeerProfile,
  ServerToClientMessage,
} from '@sam/protocol';
import type { SignalingConnectionStatus } from '../services/SignalingClient';

export type RadioFloorPhase =
  | 'IDLE'
  | 'REQUESTING'
  | 'TRANSMITTING'
  | 'RECEIVING'
  | 'BUSY_DENIED';

export interface RadioTelemetryState {
  networkType: NetworkTransportType;
  rttMs: number;
  packetLossPct: number;
  activeBitrateBps: number;
  batteryPct: number;
  encryptionProtocol: string;
}

export interface RadioAppState {
  initialized: boolean;
  serverUrl: string;
  connectionStatus: SignalingConnectionStatus;
  profile: PeerProfile;
  coverageId: string;
  channelId: string;
  channelPasscode: string;
  roomKey: string;
  floorPhase: RadioFloorPhase;
  floorEpoch: number;
  activeSpeaker: {
    peerId: string;
    callsign: string;
    avatarDataUri?: string;
  } | null;
  peers: PeerPresence[];
  waveformBins: number[];
  liveLevel: number;
  telemetry: RadioTelemetryState;
  lastError: string | null;
}

export const DEFAULT_WAVEFORM_BINS = Array.from({ length: 16 }, () => 0.08);

export function createInitialRadioState(serverUrl: string): RadioAppState {
  const coverageId = 'COV-AUTO-GLOBAL';
  const channelId = 'CH-ALPHA-01';
  return {
    initialized: false,
    serverUrl,
    connectionStatus: 'DISCONNECTED',
    profile: { peerId: 'OP-INIT', callsign: 'SAM-01' },
    coverageId,
    channelId,
    channelPasscode: '',
    roomKey: composeRoomKey(coverageId, channelId),
    floorPhase: 'IDLE',
    floorEpoch: 0,
    activeSpeaker: null,
    peers: [],
    waveformBins: [...DEFAULT_WAVEFORM_BINS],
    liveLevel: 0,
    telemetry: {
      networkType: 'WIFI',
      rttMs: 0,
      packetLossPct: 0,
      activeBitrateBps: 24_000,
      batteryPct: 100,
      encryptionProtocol: 'WSS + DTLS-SRTP',
    },
    lastError: null,
  };
}

/**
 * Pure state transition helper used by both the live UI hook and unit tests.
 */
export function applyServerMessageToState(
  state: RadioAppState,
  msg: ServerToClientMessage
): RadioAppState {
  switch (msg.type) {
    case 'auth:joined':
    case 'channel:switched': {
      const floor = msg.floorState;
      const isReceiving = Boolean(floor.isLocked && floor.speakerPeerId !== state.profile.peerId);
      const isTransmitting = Boolean(floor.isLocked && floor.speakerPeerId === state.profile.peerId);
      return {
        ...state,
        roomKey: msg.roomKey,
        coverageId: msg.coverageId,
        channelId: msg.channelId,
        peers: msg.peers,
        floorEpoch: floor.floorEpoch,
        floorPhase: isTransmitting ? 'TRANSMITTING' : isReceiving ? 'RECEIVING' : 'IDLE',
        activeSpeaker:
          floor.isLocked && floor.speakerPeerId
            ? {
                peerId: floor.speakerPeerId,
                callsign: floor.speakerCallsign ?? 'OPERADOR',
                avatarDataUri: floor.speakerAvatarDataUri,
              }
            : null,
        telemetry: {
          ...state.telemetry,
          activeBitrateBps: msg.opusConfig.targetBitrateBps,
        },
        lastError: null,
      };
    }

    case 'presence:sync': {
      if (msg.roomKey !== state.roomKey) return state;
      return { ...state, peers: msg.peers };
    }

    case 'ptt:floor_granted': {
      if (msg.roomKey !== state.roomKey) return state;
      const isSelf = msg.speakerPeerId === state.profile.peerId;
      return {
        ...state,
        floorEpoch: msg.floorEpoch,
        floorPhase: isSelf ? 'TRANSMITTING' : 'RECEIVING',
        activeSpeaker: {
          peerId: msg.speakerPeerId,
          callsign: msg.speakerCallsign,
          avatarDataUri: msg.speakerAvatarDataUri,
        },
        lastError: null,
      };
    }

    case 'ptt:floor_denied': {
      if (msg.roomKey !== state.roomKey) return state;
      return {
        ...state,
        floorPhase: msg.currentSpeakerId ? 'RECEIVING' : 'BUSY_DENIED',
        floorEpoch: msg.floorEpoch,
        activeSpeaker: msg.currentSpeakerId
          ? {
              peerId: msg.currentSpeakerId,
              callsign: msg.currentSpeakerCallsign ?? 'OPERADOR',
            }
          : state.activeSpeaker,
        lastError: msg.currentSpeakerCallsign
          ? `CANAL OCUPADO POR ${msg.currentSpeakerCallsign}`
          : 'TRANSMISIÓN DENEGADA',
      };
    }

    case 'ptt:floor_released': {
      if (msg.roomKey !== state.roomKey) return state;
      return {
        ...state,
        floorPhase: 'IDLE',
        floorEpoch: msg.floorEpoch,
        activeSpeaker: null,
        waveformBins: [...DEFAULT_WAVEFORM_BINS],
        liveLevel: 0,
      };
    }

    case 'ptt:audio_level': {
      if (msg.roomKey !== state.roomKey || msg.floorEpoch !== state.floorEpoch) {
        return state;
      }
      const padded = Array.from({ length: 16 }, (_, idx) => {
        const val = msg.waveformBins[idx % Math.max(1, msg.waveformBins.length)] ?? msg.normalizedLevel;
        return Math.max(0.08, Math.min(1, val));
      });
      return {
        ...state,
        liveLevel: msg.normalizedLevel,
        waveformBins: padded,
      };
    }

    case 'error':
      return { ...state, lastError: `${msg.code}: ${msg.message}` };

    default:
      return state;
  }
}

export function buildFakeSpeechBins(level: number, seed: number): number[] {
  const clamped = Math.max(0.08, Math.min(1, level));
  return Array.from({ length: 16 }, (_, i) => {
    const wave = 0.55 + 0.45 * Math.sin(seed * 0.65 + i * 0.8);
    return Math.max(0.08, Math.min(1, Number((clamped * wave).toFixed(2))));
  });
}
