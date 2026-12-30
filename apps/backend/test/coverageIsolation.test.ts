import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { composeRoomKey, hashChannelPasscode, sha256Hex } from '@sam/protocol';
import type WebSocket from 'ws';
import { ChannelRegistry } from '../src/registry/ChannelRegistry';

function fakeSocket(): WebSocket {
  return { readyState: 1 } as unknown as WebSocket;
}

describe('ChannelRegistry (coverage and closed-channel isolation)', () => {
  it('matches Node crypto SHA-256 digest in pure TS protocol sha256Hex', () => {
    const sample = 'SAM-PTT-V1:COV-CLARO-TAC:CH-CMD-02:9911';
    const expected = createHash('sha256').update(sample).digest('hex');
    assert.equal(sha256Hex(sample), expected);
  });

  it('isolates peers across coverage providers and closed-channel passcodes', () => {
    const reg = new ChannelRegistry();

    const sClaro = reg.joinRoom({
      socket: fakeSocket(),
      profile: { peerId: 'u1', callsign: 'ALPHA-1' },
      coverageId: 'COV-CLARO-TAC',
      channelId: 'CH-ALPHA-01',
      networkType: '4G_LTE',
    });

    const sMovistar = reg.joinRoom({
      socket: fakeSocket(),
      profile: { peerId: 'u2', callsign: 'BRAVO-2' },
      coverageId: 'COV-MOVISTAR-OPS',
      channelId: 'CH-ALPHA-01',
      networkType: '3G',
    });

    const pinHashA = hashChannelPasscode('COV-CLARO-TAC', 'CH-CMD-02', '9911');
    const pinHashB = hashChannelPasscode('COV-CLARO-TAC', 'CH-CMD-02', '0000');

    const sClaroSecretA = reg.joinRoom({
      socket: fakeSocket(),
      profile: { peerId: 'u3', callsign: 'CMD-3' },
      coverageId: 'COV-CLARO-TAC',
      channelId: 'CH-CMD-02',
      channelPasscodeHash: pinHashA,
      networkType: 'WIFI',
    });

    const sClaroSecretB = reg.joinRoom({
      socket: fakeSocket(),
      profile: { peerId: 'u4', callsign: 'INTRUDER-4' },
      coverageId: 'COV-CLARO-TAC',
      channelId: 'CH-CMD-02',
      channelPasscodeHash: pinHashB,
      networkType: '2G_EDGE',
    });

    assert.notEqual(sClaro.roomKey, sMovistar.roomKey);
    assert.notEqual(sClaroSecretA.roomKey, sClaroSecretB.roomKey);
    assert.equal(
      composeRoomKey('COV-CLARO-TAC', 'CH-ALPHA-01'),
      sClaro.roomKey
    );

    // Cross-coverage WebRTC target resolution must return null
    assert.equal(reg.resolveSameRoomTarget('u1', 'u2', sClaro.roomKey), null);
    assert.equal(reg.resolveSameRoomTarget('u3', 'u4', sClaroSecretA.roomKey), null);

    // Switching u2 to Claro ALPHA-01 unites them strictly in that room
    const switched = reg.switchChannel('u2', 'COV-CLARO-TAC', 'CH-ALPHA-01');
    assert.ok(switched);
    assert.equal(switched.session.roomKey, sClaro.roomKey);
    assert.ok(reg.resolveSameRoomTarget('u1', 'u2', sClaro.roomKey));
    assert.equal(reg.getRoomPresence(sClaro.roomKey).length, 2);
  });
});
