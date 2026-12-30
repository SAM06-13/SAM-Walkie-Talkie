export interface BackendConfig {
  port: number;
  host: string;
  tlsCertPath?: string;
  tlsKeyPath?: string;
  stunUrls: string[];
  turnUrls: string[];
  turnSharedSecret: string;
  turnCredentialTtlSec: number;
  floorLeaseMs: number;
  floorMaxLeaseMs: number;
  heartbeatTimeoutMs: number;
  fcmProjectId?: string;
  fcmServiceAccountJsonPath?: string;
  fcmServiceAccountJson?: string;
  apnsBundleId: string;
  apnsTeamId?: string;
  apnsKeyId?: string;
  apnsP8KeyPath?: string;
  apnsProduction: boolean;
}

function parseList(raw: string | undefined, fallback: string[]): string[] {
  if (!raw || !raw.trim()) {
    return fallback;
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BackendConfig {
  return {
    port: Number(env.PORT ?? 8443),
    host: env.HOST ?? '0.0.0.0',
    tlsCertPath: env.TLS_CERT_PATH || undefined,
    tlsKeyPath: env.TLS_KEY_PATH || undefined,
    stunUrls: parseList(env.STUN_URLS, ['stun:stun.l.google.com:19302']),
    turnUrls: parseList(env.TURN_URLS, []),
    turnSharedSecret: env.TURN_SHARED_SECRET ?? 'dev-insecure-turn-secret-change-me',
    turnCredentialTtlSec: Number(env.TURN_CREDENTIAL_TTL_SEC ?? 43200),
    floorLeaseMs: Number(env.FLOOR_LEASE_MS ?? 45_000),
    floorMaxLeaseMs: Number(env.FLOOR_MAX_LEASE_MS ?? 60_000),
    heartbeatTimeoutMs: Number(env.HEARTBEAT_TIMEOUT_MS ?? 25_000),
    fcmProjectId: env.FCM_PROJECT_ID || undefined,
    fcmServiceAccountJsonPath: env.FCM_SERVICE_ACCOUNT_JSON_PATH || undefined,
    fcmServiceAccountJson:
      env.FCM_SERVICE_ACCOUNT_JSON || env.FCM_SERVICE_ACCOUNT_JSON_BASE64 || undefined,
    apnsBundleId: env.APNS_BUNDLE_ID ?? 'com.samwalkietalkie.app',
    apnsTeamId: env.APNS_TEAM_ID || undefined,
    apnsKeyId: env.APNS_KEY_ID || undefined,
    apnsP8KeyPath: env.APNS_P8_KEY_PATH || undefined,
    apnsProduction: env.APNS_PRODUCTION === 'true',
  };
}
