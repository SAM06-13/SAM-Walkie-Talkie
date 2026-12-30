import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { computeAdaptiveOpusBitrate, tuneOpusSdp } from '../core/opusTuning';
import { getTacticalToneWavBase64 } from '../services/TacticalToneSynthesizer';

describe('WebRtcAudioEngine Opus adaptation & SDP tuning', () => {
  it('scales Opus bitrate inside 16–32 kbps across 2G/3G/4G/5G/WiFi conditions', () => {
    assert.equal(
      computeAdaptiveOpusBitrate({
        networkType: '2G_EDGE',
        coverageId: 'COV-AUTO-GLOBAL',
        rttMs: 600,
        packetLossPct: 12,
      }),
      16_000
    );

    assert.equal(
      computeAdaptiveOpusBitrate({
        networkType: '3G',
        coverageId: 'COV-CLARO-TAC',
        rttMs: 280,
        packetLossPct: 4,
      }),
      20_000
    );

    assert.equal(
      computeAdaptiveOpusBitrate({
        networkType: 'WIFI',
        coverageId: 'COV-WIFI-CQB',
        rttMs: 45,
        packetLossPct: 0.2,
      }),
      32_000
    );

    // 2G-SURVIVAL preset clamps ceiling to 16 kbps even over 5G
    assert.equal(
      computeAdaptiveOpusBitrate({
        networkType: '5G',
        coverageId: 'COV-2G-SURVIVAL',
        rttMs: 30,
        packetLossPct: 0,
      }),
      16_000
    );
  });

  it('munges SDP Opus fmtp with FEC, DTX, mono, and target maxaveragebitrate', () => {
    const sampleSdp = [
      'v=0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111 0',
      'a=rtpmap:111 opus/48000/2',
      'a=fmtp:111 minptime=10;useinbandfec=1',
      'a=rtpmap:0 PCMU/8000',
    ].join('\r\n');

    const tuned = tuneOpusSdp(sampleSdp, {
      minBitrateBps: 16_000,
      targetBitrateBps: 18_000,
      maxBitrateBps: 32_000,
      ptimeMs: 20,
      useInbandFec: true,
      useDtx: true,
      packetLossPercentageHint: 12,
    });

    assert.ok(tuned.includes('a=fmtp:111 '));
    assert.ok(tuned.includes('useinbandfec=1'));
    assert.ok(tuned.includes('usedtx=1'));
    assert.ok(tuned.includes('maxaveragebitrate=18000'));
    assert.ok(tuned.includes('stereo=0'));
  });

  it('synthesizes valid RIFF/WAVE tactical chirp and roger beep PCM buffers', () => {
    const chirpB64 = getTacticalToneWavBase64('TX_CHIRP');
    const rogerB64 = getTacticalToneWavBase64('ROGER_BEEP');
    const chirpBytes = Buffer.from(chirpB64, 'base64');
    const rogerBytes = Buffer.from(rogerB64, 'base64');

    assert.equal(chirpBytes.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(chirpBytes.subarray(8, 12).toString('ascii'), 'WAVE');
    assert.equal(rogerBytes.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.ok(rogerBytes.length > 44);
  });
});
