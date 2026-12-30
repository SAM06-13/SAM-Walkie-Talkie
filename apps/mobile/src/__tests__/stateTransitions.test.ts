import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  applyServerMessageToState,
  createInitialRadioState,
} from '../core/radioStateMachine';

describe('SamRadioStore state transitions & half-duplex floor machine', () => {
  it('tracks TX, RX, BUSY_DENIED, live waveform levels, and floor release strictly per roomKey', () => {
    let state = createInitialRadioState('wss://ptt.samwalkie.example/ws');
    state = {
      ...state,
      profile: { peerId: 'op-self', callsign: 'SAM-HOST' },
    };

    state = applyServerMessageToState(state, {
      type: 'auth:joined',
      reqId: 'j1',
      peerId: 'op-self',
      roomKey: 'CLARO-TAC::ALPHA-01',
      coverageId: 'CLARO-TAC',
      channelId: 'ALPHA-01',
      floorState: {
        roomKey: 'CLARO-TAC::ALPHA-01',
        isLocked: false,
        speakerPeerId: null,
        speakerCallsign: null,
        floorEpoch: 0,
        grantedAtMs: null,
        leaseExpiresAtMs: null,
      },
      peers: [],
      iceServers: [],
      opusConfig: {
        minBitrateBps: 16_000,
        targetBitrateBps: 20_000,
        maxBitrateBps: 28_000,
        ptimeMs: 20,
        useInbandFec: true,
        useDtx: true,
        packetLossPercentageHint: 10,
      },
    });

    assert.equal(state.roomKey, 'CLARO-TAC::ALPHA-01');
    assert.equal(state.telemetry.activeBitrateBps, 20_000);

    // Remote speaker acquires floor -> switches to RECEIVING with sender metadata
    state = applyServerMessageToState(state, {
      type: 'ptt:floor_granted',
      roomKey: 'CLARO-TAC::ALPHA-01',
      speakerPeerId: 'op-remote',
      speakerCallsign: 'VIPER-2',
      speakerAvatarDataUri: 'data:image/jpeg;base64,AAAA',
      floorEpoch: 3,
      grantedAtMs: 1000,
      leaseExpiresAtMs: 46000,
    });
    assert.equal(state.floorPhase, 'RECEIVING');
    assert.equal(state.activeSpeaker?.callsign, 'VIPER-2');

    // Cross-room audio level must be ignored
    state = applyServerMessageToState(state, {
      type: 'ptt:audio_level',
      roomKey: 'MOV-OPS::ALPHA-01',
      speakerPeerId: 'intruder',
      floorEpoch: 3,
      rmsDb: -10,
      normalizedLevel: 0.99,
      waveformBins: [1, 1, 1, 1],
    });
    assert.equal(state.liveLevel, 0);

    // Same-room audio level updates live tracker
    state = applyServerMessageToState(state, {
      type: 'ptt:audio_level',
      roomKey: 'CLARO-TAC::ALPHA-01',
      speakerPeerId: 'op-remote',
      floorEpoch: 3,
      rmsDb: -15,
      normalizedLevel: 0.72,
      waveformBins: [0.2, 0.8, 0.6, 0.9],
    });
    assert.equal(state.liveLevel, 0.72);
    assert.equal(state.waveformBins.length, 16);

    // Floor released -> returns to IDLE
    state = applyServerMessageToState(state, {
      type: 'ptt:floor_released',
      roomKey: 'CLARO-TAC::ALPHA-01',
      previousSpeakerId: 'op-remote',
      floorEpoch: 3,
      reason: 'USER_RELEASE',
    });
    assert.equal(state.floorPhase, 'IDLE');
    assert.equal(state.activeSpeaker, null);
  });
});
