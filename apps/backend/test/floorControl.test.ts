import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { FloorControlManager } from '../src/floor/FloorControlManager';

describe('FloorControlManager (atomic half-duplex floor control)', () => {
  it('grants floor atomically to first speaker and denies concurrent speaker', () => {
    let now = 1000;
    const mgr = new FloorControlManager({
      leaseMs: 5000,
      maxLeaseMs: 15000,
      minRequestCooldownMs: 50,
      nowFn: () => now,
    });

    const room = 'CLARO-TAC::ALPHA-01';
    const first = mgr.requestFloor(room, { peerId: 'peer-1', callsign: 'BRAVO-1' });
    assert.equal(first.granted, true);
    assert.equal(first.snapshot.speakerPeerId, 'peer-1');
    assert.equal(first.snapshot.floorEpoch, 1);

    now += 100;
    const second = mgr.requestFloor(room, { peerId: 'peer-2', callsign: 'DELTA-2' });
    assert.equal(second.granted, false);
    assert.equal(second.reason, 'FLOOR_BUSY');
    assert.equal(second.snapshot.speakerPeerId, 'peer-1');

    // Stale epoch release from peer-1 or wrong peer-2 cannot unlock floor
    assert.equal(mgr.releaseFloor(room, 'peer-2', 1, 'USER_RELEASE'), null);
    assert.equal(mgr.releaseFloor(room, 'peer-1', 99, 'USER_RELEASE'), null);

    // Valid release frees floor for peer-2 with incremented fencing epoch
    const released = mgr.releaseFloor(room, 'peer-1', 1, 'USER_RELEASE');
    assert.ok(released);
    assert.equal(released.floorEpoch, 1);

    now += 100;
    const nextGrant = mgr.requestFloor(room, { peerId: 'peer-2', callsign: 'DELTA-2' });
    assert.equal(nextGrant.granted, true);
    assert.equal(nextGrant.snapshot.floorEpoch, 2);
    assert.equal(nextGrant.snapshot.speakerPeerId, 'peer-2');

    mgr.dispose();
  });

  it('auto-reclaims floor on lease timeout so crashed speakers never deadlock channel', async () => {
    const timeouts: Array<{ roomKey: string; previousSpeakerId: string; floorEpoch: number }> = [];
    const mgr = new FloorControlManager({
      leaseMs: 60,
      maxLeaseMs: 180,
      minRequestCooldownMs: 10,
      onLeaseTimeout: (ev) => timeouts.push(ev),
    });

    const room = 'MOV-OPS::CMD-02';
    const grant = mgr.requestFloor(room, { peerId: 'peer-a', callsign: 'VIPER' });
    assert.equal(grant.granted, true);

    await new Promise((r) => setTimeout(r, 110));

    assert.equal(timeouts.length, 1);
    assert.equal(timeouts[0]?.previousSpeakerId, 'peer-a');
    assert.equal(mgr.getSnapshot(room).isLocked, false);

    const next = mgr.requestFloor(room, { peerId: 'peer-b', callsign: 'GHOST' });
    assert.equal(next.granted, true);
    assert.equal(next.snapshot.floorEpoch, 2);

    mgr.dispose();
  });

  it('caps lease renewal at maxLeaseMs', () => {
    let now = 10_000;
    const mgr = new FloorControlManager({
      leaseMs: 5_000,
      maxLeaseMs: 8_000,
      nowFn: () => now,
    });

    const room = 'AUTO-LINK::ALPHA-01';
    const g = mgr.requestFloor(room, { peerId: 'p1', callsign: 'SAM-1' });
    assert.equal(g.granted, true);

    now = 14_000;
    const renewed = mgr.renewFloor(room, 'p1', 1);
    assert.ok(renewed);
    assert.equal(renewed.leaseExpiresAtMs, 18_000);

    now = 18_500;
    assert.equal(mgr.renewFloor(room, 'p1', 1), null);
    mgr.dispose();
  });
});
