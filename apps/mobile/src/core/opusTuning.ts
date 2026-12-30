import {
  findCoveragePreset,
  NetworkTransportType,
  OpusAdaptiveConfig,
} from '@sam/protocol';

/**
 * Computes optimal Opus bitrate inside [16000, 32000] bps based on network class,
 * RTT, packet loss, and active coverage profile.
 */
export function computeAdaptiveOpusBitrate(params: {
  networkType: NetworkTransportType;
  coverageId: string;
  rttMs: number;
  packetLossPct: number;
}): number {
  const preset = findCoveragePreset(params.coverageId);
  const floor = Math.max(16_000, preset?.minBitrateBps ?? 16_000);
  const ceil = Math.min(32_000, preset?.maxBitrateBps ?? 32_000);

  let target = preset?.recommendedBitrateBps ?? 24_000;

  if (params.networkType === '2G_EDGE' || params.packetLossPct >= 8 || params.rttMs >= 450) {
    target = 16_000;
  } else if (params.networkType === '3G' || params.packetLossPct >= 3 || params.rttMs >= 260) {
    target = 20_000;
  } else if (params.networkType === '4G_LTE') {
    target = 24_000;
  } else if (params.networkType === '5G' || params.networkType === 'WIFI') {
    target = params.packetLossPct < 1.5 && params.rttMs < 160 ? 32_000 : 24_000;
  }

  return Math.max(floor, Math.min(ceil, target));
}

/**
 * Rewrites SDP Opus `a=fmtp` parameters to enforce low-latency mono speech,
 * In-Band FEC, Discontinuous Transmission (DTX), and 16–32 kbps maxaveragebitrate.
 */
export function tuneOpusSdp(sdp: string, opus: OpusAdaptiveConfig): string {
  const lines = sdp.split(/\r?\n/);
  let opusPayloadType: string | null = null;

  for (const line of lines) {
    const match = /^a=rtpmap:(\d+)\s+opus\/48000\/2/i.exec(line);
    if (match?.[1]) {
      opusPayloadType = match[1];
      break;
    }
  }
  if (!opusPayloadType) return sdp;

  const fmtpPrefix = `a=fmtp:${opusPayloadType} `;
  const desiredParams: Record<string, string> = {
    minptime: String(opus.ptimeMs),
    useinbandfec: opus.useInbandFec ? '1' : '0',
    usedtx: opus.useDtx ? '1' : '0',
    maxaveragebitrate: String(opus.targetBitrateBps),
    cbr: '0',
    stereo: '0',
    'sprop-stereo': '0',
  };

  let replaced = false;
  const updated = lines.map((line) => {
    if (!line.startsWith(fmtpPrefix)) return line;
    replaced = true;
    const rawParams = line.slice(fmtpPrefix.length).split(';').filter(Boolean);
    const merged = new Map<string, string>();
    for (const pair of rawParams) {
      const [k, v] = pair.split('=');
      if (k && v !== undefined) merged.set(k.trim(), v.trim());
    }
    for (const [k, v] of Object.entries(desiredParams)) {
      merged.set(k, v);
    }
    const serialized = Array.from(merged.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join(';');
    return `${fmtpPrefix}${serialized}`;
  });

  if (!replaced) {
    const rtpmapIdx = updated.findIndex((l) => l.startsWith(`a=rtpmap:${opusPayloadType} `));
    if (rtpmapIdx >= 0) {
      const serialized = Object.entries(desiredParams)
        .map(([k, v]) => `${k}=${v}`)
        .join(';');
      updated.splice(rtpmapIdx + 1, 0, `${fmtpPrefix}${serialized}`);
    }
  }

  return updated.join('\r\n');
}
