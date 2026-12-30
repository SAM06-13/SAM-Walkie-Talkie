import { createHmac } from 'crypto';
import {
  findCoveragePreset,
  IceServerConfig,
  NetworkTransportType,
  OpusAdaptiveConfig,
} from '@sam/protocol';
import { BackendConfig } from '../config';

/**
 * Generates RFC-compatible coturn REST ephemeral credentials (HMAC-SHA1).
 * Prevents open-relay abuse while supporting UDP, TCP, and TLS port 443 carrier traversal.
 */
export function buildIceServersForPeer(peerId: string, config: BackendConfig): IceServerConfig[] {
  const servers: IceServerConfig[] = [];

  if (config.stunUrls.length > 0) {
    servers.push({ urls: config.stunUrls });
  }

  if (config.turnUrls.length > 0) {
    const expiryEpochSec = Math.floor(Date.now() / 1000) + config.turnCredentialTtlSec;
    const username = `${expiryEpochSec}:${peerId}`;
    const credential = createHmac('sha1', config.turnSharedSecret)
      .update(username)
      .digest('base64');

    servers.push({
      urls: config.turnUrls,
      username,
      credential,
    });
  }

  return servers;
}

/**
 * Selects Opus parameters (16–32 kbps) tailored for the chosen coverage preset and radio link.
 */
export function buildOpusConfig(
  coverageId: string,
  networkType: NetworkTransportType
): OpusAdaptiveConfig {
  const preset = findCoveragePreset(coverageId);
  const baseMin = preset?.minBitrateBps ?? 16000;
  const baseMax = preset?.maxBitrateBps ?? 32000;
  let target = preset?.recommendedBitrateBps ?? 24000;
  let ptimeMs: 10 | 20 | 40 = 20;
  let packetLossHint = 10;

  if (networkType === '2G_EDGE') {
    target = 16000;
    ptimeMs = 40;
    packetLossHint = 20;
  } else if (networkType === '3G') {
    target = Math.min(20000, baseMax);
    ptimeMs = 20;
    packetLossHint = 15;
  } else if (networkType === 'WIFI' || networkType === '5G') {
    target = Math.min(32000, baseMax);
    ptimeMs = 20;
    packetLossHint = 5;
  }

  return {
    minBitrateBps: Math.max(16000, baseMin),
    targetBitrateBps: Math.max(16000, Math.min(32000, target)),
    maxBitrateBps: Math.min(32000, baseMax),
    ptimeMs,
    useInbandFec: true,
    useDtx: true,
    packetLossPercentageHint: packetLossHint,
  };
}
