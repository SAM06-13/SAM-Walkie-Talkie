import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ServerToClientMessage } from '@sam/protocol';
import WebSocket from 'ws';
import { loadConfig } from '../src/config';
import { SignalingServer } from '../src/ws/SignalingServer';

function nextMatchingMessage(
  ws: WebSocket,
  predicate: (msg: ServerToClientMessage) => boolean,
  timeoutMs = 3000
): Promise<ServerToClientMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', handler);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);

    const handler = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString()) as ServerToClientMessage;
      if (predicate(parsed)) {
        clearTimeout(timer);
        ws.off('message', handler);
        resolve(parsed);
      }
    };
    ws.on('message', handler);
  });
}

describe('SignalingServer WebSocket integration', () => {
  it('handles join, coverage isolation, PTT floor lifecycle, audio level relay, and ICE restart', async () => {
    const config = loadConfig({
      PORT: '0',
      HOST: '127.0.0.1',
      TURN_SHARED_SECRET: 'integration-test-secret',
      TURN_URLS: 'turns:turn.example.com:443?transport=tcp',
      FLOOR_LEASE_MS: '5000',
    });

    const server = new SignalingServer(config);
    const { port } = await server.start();

    const ws1 = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const ws2 = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const wsOtherCov = new WebSocket(`ws://127.0.0.1:${port}/ws`);

    await Promise.all([
      new Promise<void>((r) => ws1.once('open', () => r())),
      new Promise<void>((r) => ws2.once('open', () => r())),
      new Promise<void>((r) => wsOtherCov.once('open', () => r())),
    ]);

    try {
      const joined1Promise = nextMatchingMessage(ws1, (m) => m.type === 'auth:joined');
      ws1.send(
        JSON.stringify({
          type: 'auth:join',
          reqId: 'j1',
          profile: { peerId: 'sam-alpha', callsign: 'SAM-ALFA' },
          coverageId: 'COV-CLARO-TAC',
          channelId: 'CH-ALPHA-01',
          networkType: '4G_LTE',
        })
      );
      const joined1 = await joined1Promise;
      assert.equal(joined1.type, 'auth:joined');
      if (joined1.type !== 'auth:joined') return;
      assert.equal(joined1.opusConfig.useInbandFec, true);
      assert.ok(joined1.iceServers.some((s) => Boolean(s.credential)));

      const joined2Promise = nextMatchingMessage(ws2, (m) => m.type === 'auth:joined');
      ws2.send(
        JSON.stringify({
          type: 'auth:join',
          reqId: 'j2',
          profile: { peerId: 'sam-bravo', callsign: 'BRAVO-2' },
          coverageId: 'COV-CLARO-TAC',
          channelId: 'CH-ALPHA-01',
          networkType: '2G_EDGE',
        })
      );
      const joined2 = await joined2Promise;
      assert.equal(joined2.type, 'auth:joined');
      if (joined2.type !== 'auth:joined') return;
      assert.equal(joined2.opusConfig.targetBitrateBps, 16000);

      // Join peer 3 on a DIFFERENT coverage (Movistar) on the same channel code
      const joined3Promise = nextMatchingMessage(wsOtherCov, (m) => m.type === 'auth:joined');
      wsOtherCov.send(
        JSON.stringify({
          type: 'auth:join',
          reqId: 'j3',
          profile: { peerId: 'mov-charlie', callsign: 'CHARLIE-3' },
          coverageId: 'COV-MOVISTAR-OPS',
          channelId: 'CH-ALPHA-01',
          networkType: '5G',
        })
      );
      const joined3 = await joined3Promise;
      assert.equal(joined3.type, 'auth:joined');
      if (joined3.type !== 'auth:joined') return;
      assert.equal(joined3.peers.length, 1);

      // Peer 1 acquires floor -> Peer 2 receives ptt:floor_granted; Peer 3 must NOT receive it
      let leakedToOtherCoverage = false;
      wsOtherCov.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as ServerToClientMessage;
        if (msg.type === 'ptt:floor_granted' || msg.type === 'ptt:audio_level') {
          leakedToOtherCoverage = true;
        }
      });

      const granted1P = nextMatchingMessage(ws1, (m) => m.type === 'ptt:floor_granted');
      const granted2P = nextMatchingMessage(ws2, (m) => m.type === 'ptt:floor_granted');

      ws1.send(
        JSON.stringify({
          type: 'ptt:request_floor',
          reqId: 'req-ptt-1',
          roomKey: joined1.roomKey,
          clientTsMs: Date.now(),
        })
      );

      const [g1, g2] = await Promise.all([granted1P, granted2P]);
      assert.equal(g1.type, 'ptt:floor_granted');
      assert.equal(g2.type, 'ptt:floor_granted');
      if (g1.type !== 'ptt:floor_granted') return;

      // Peer 2 attempting PTT while Peer 1 speaks must get FLOOR_BUSY
      const denied2P = nextMatchingMessage(ws2, (m) => m.type === 'ptt:floor_denied');
      ws2.send(
        JSON.stringify({
          type: 'ptt:request_floor',
          reqId: 'req-ptt-2',
          roomKey: joined1.roomKey,
          clientTsMs: Date.now(),
        })
      );
      const denied = await denied2P;
      assert.equal(denied.type, 'ptt:floor_denied');
      if (denied.type === 'ptt:floor_denied') {
        assert.equal(denied.reason, 'FLOOR_BUSY');
      }

      // Live audio level waveform relay for lock-screen tracker
      const levelP = nextMatchingMessage(ws2, (m) => m.type === 'ptt:audio_level');
      ws1.send(
        JSON.stringify({
          type: 'ptt:audio_level',
          roomKey: joined1.roomKey,
          floorEpoch: g1.floorEpoch,
          rmsDb: -14,
          normalizedLevel: 0.78,
          waveformBins: [0.3, 0.7, 0.9, 0.5],
        })
      );
      const lvl = await levelP;
      assert.equal(lvl.type, 'ptt:audio_level');

      // ICE restart signaling between peer 1 and peer 2
      const iceNotifyP = nextMatchingMessage(ws2, (m) => m.type === 'rtc:ice_restart_notify');
      ws1.send(
        JSON.stringify({
          type: 'rtc:ice_restart_notify',
          roomKey: joined1.roomKey,
          networkType: 'WIFI',
          reason: 'HANDOVER_4G_TO_WIFI',
        })
      );
      const iceNotify = await iceNotifyP;
      assert.equal(iceNotify.type, 'rtc:ice_restart_notify');

      // Release floor
      const rel2P = nextMatchingMessage(ws2, (m) => m.type === 'ptt:floor_released');
      ws1.send(
        JSON.stringify({
          type: 'ptt:release_floor',
          reqId: 'rel-1',
          roomKey: joined1.roomKey,
          floorEpoch: g1.floorEpoch,
          durationMs: 420,
        })
      );
      const rel2 = await rel2P;
      assert.equal(rel2.type, 'ptt:floor_released');
      assert.equal(leakedToOtherCoverage, false);
    } finally {
      ws1.close();
      ws2.close();
      wsOtherCov.close();
      await server.stop();
    }
  });
});
