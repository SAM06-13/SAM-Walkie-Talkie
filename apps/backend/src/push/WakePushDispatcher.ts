import { createSign, KeyObject, createPrivateKey } from 'crypto';
import * as fs from 'fs';
import * as http2 from 'http2';
import * as https from 'https';
import { DevicePushRegistration } from '@sam/protocol';
import { BackendConfig } from '../config';

export interface WakePushEvent {
  roomKey: string;
  coverageId: string;
  channelId: string;
  speakerPeerId: string;
  speakerCallsign: string;
  speakerAvatarDataUri?: string;
  floorEpoch: number;
  leaseExpiresAtMs: number;
}

export interface FcmWakePayload {
  message: {
    token: string;
    android: {
      priority: 'HIGH';
      ttl: string;
      direct_boot_ok: boolean;
    };
    data: Record<string, string>;
  };
}

export interface ApnsPttPushRequest {
  deviceToken: string;
  pushType: 'pushtotalk' | 'voip';
  topic: string;
  priority: '10';
  expiration: string;
  payload: Record<string, unknown>;
}

/**
 * Dispatches high-priority background wake notifications via FCM (Android) and APNs PushToTalk/VoIP (iOS)
 * so locked or backgrounded radios awaken immediately, render sender metadata + live tracker, and play audio out loud.
 */
export class WakePushDispatcher {
  private readonly config: BackendConfig;
  private fcmServiceAccount?: { client_email: string; private_key: string; project_id?: string };
  private cachedFcmAccessToken?: { token: string; expiresAtMs: number };
  private apnsPrivateKey?: KeyObject;

  constructor(config: BackendConfig) {
    this.config = config;
    this.loadCredentialsIfPresent();
  }

  public buildFcmPayload(token: string, event: WakePushEvent): FcmWakePayload {
    return {
      message: {
        token,
        android: {
          priority: 'HIGH',
          ttl: '15s',
          direct_boot_ok: true,
        },
        data: {
          type: 'SAM_PTT_WAKE',
          roomKey: event.roomKey,
          coverageId: event.coverageId,
          channelId: event.channelId,
          speakerPeerId: event.speakerPeerId,
          speakerCallsign: event.speakerCallsign,
          // Truncate inline avatar data URI to fit FCM 4 KB data limit safely
          speakerAvatarPreview: event.speakerAvatarDataUri?.slice(0, 2048) ?? '',
          floorEpoch: String(event.floorEpoch),
          leaseExpiresAtMs: String(event.leaseExpiresAtMs),
          sentAtMs: String(Date.now()),
        },
      },
    };
  }

  public buildApnsPush(
    registration: DevicePushRegistration,
    event: WakePushEvent
  ): ApnsPttPushRequest | null {
    const expSec = Math.floor(Date.now() / 1000) + 15;
    if (registration.apnsPttToken) {
      return {
        deviceToken: registration.apnsPttToken,
        pushType: 'pushtotalk',
        topic: `${this.config.apnsBundleId}.voip-ptt`,
        priority: '10',
        expiration: String(expSec),
        payload: {
          speakerPeerId: event.speakerPeerId,
          speakerCallsign: event.speakerCallsign,
          roomKey: event.roomKey,
          coverageId: event.coverageId,
          channelId: event.channelId,
          floorEpoch: event.floorEpoch,
          leaseExpiresAtMs: event.leaseExpiresAtMs,
        },
      };
    }

    if (registration.apnsVoipToken) {
      return {
        deviceToken: registration.apnsVoipToken,
        pushType: 'voip',
        topic: `${this.config.apnsBundleId}.voip`,
        priority: '10',
        expiration: String(expSec),
        payload: {
          aps: { 'content-available': 1 },
          type: 'SAM_PTT_WAKE',
          speakerPeerId: event.speakerPeerId,
          speakerCallsign: event.speakerCallsign,
          roomKey: event.roomKey,
          coverageId: event.coverageId,
          channelId: event.channelId,
          floorEpoch: event.floorEpoch,
        },
      };
    }

    return null;
  }

  public async dispatchWakeToTargets(
    targets: Array<{ peerId: string; registration: DevicePushRegistration }>,
    event: WakePushEvent
  ): Promise<{ attempted: number; dispatched: number }> {
    let attempted = 0;
    let dispatched = 0;

    await Promise.allSettled(
      targets.map(async ({ registration }) => {
        if (registration.platform === 'android' && registration.fcmToken) {
          attempted += 1;
          const ok = await this.sendFcm(this.buildFcmPayload(registration.fcmToken, event));
          if (ok) dispatched += 1;
        } else if (registration.platform === 'ios') {
          const apnsReq = this.buildApnsPush(registration, event);
          if (apnsReq) {
            attempted += 1;
            const ok = await this.sendApns(apnsReq);
            if (ok) dispatched += 1;
          }
        }
      })
    );

    return { attempted, dispatched };
  }

  private async sendFcm(payload: FcmWakePayload): Promise<boolean> {
    const projectId = this.config.fcmProjectId ?? this.fcmServiceAccount?.project_id;
    if (!projectId || !this.fcmServiceAccount) {
      return false;
    }

    try {
      const accessToken = await this.getFcmAccessToken();
      const body = JSON.stringify(payload);
      await new Promise<void>((resolve, reject) => {
        const req = https.request(
          {
            hostname: 'fcm.googleapis.com',
            path: `/v1/projects/${projectId}/messages:send`,
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(body),
            },
          },
          (res) => {
            res.resume();
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              resolve();
            } else {
              reject(new Error(`FCM status ${res.statusCode}`));
            }
          }
        );
        req.on('error', reject);
        req.write(body);
        req.end();
      });
      return true;
    } catch {
      return false;
    }
  }

  private async sendApns(reqData: ApnsPttPushRequest): Promise<boolean> {
    if (!this.apnsPrivateKey || !this.config.apnsTeamId || !this.config.apnsKeyId) {
      return false;
    }

    const host = this.config.apnsProduction
      ? 'https://api.push.apple.com'
      : 'https://api.sandbox.push.apple.com';

    try {
      const jwt = this.createApnsJwt();
      const client = http2.connect(host);
      await new Promise<void>((resolve, reject) => {
        client.on('error', reject);
        const req = client.request({
          ':method': 'POST',
          ':path': `/3/device/${reqData.deviceToken}`,
          authorization: `bearer ${jwt}`,
          'apns-topic': reqData.topic,
          'apns-push-type': reqData.pushType,
          'apns-priority': reqData.priority,
          'apns-expiration': reqData.expiration,
          'content-type': 'application/json',
        });
        req.on('response', (headers) => {
          const status = Number(headers[':status'] ?? 500);
          client.close();
          if (status >= 200 && status < 300) resolve();
          else reject(new Error(`APNs status ${status}`));
        });
        req.on('error', (err) => {
          client.close();
          reject(err);
        });
        req.end(JSON.stringify(reqData.payload));
      });
      return true;
    } catch {
      return false;
    }
  }

  private loadCredentialsIfPresent(): void {
    if (this.config.fcmServiceAccountJson) {
      try {
        const trimmed = this.config.fcmServiceAccountJson.trim();
        const decoded = trimmed.startsWith('{')
          ? trimmed
          : Buffer.from(trimmed, 'base64').toString('utf8');
        const parsed = JSON.parse(decoded) as {
          client_email?: string;
          private_key?: string;
          project_id?: string;
        };
        if (parsed.client_email && parsed.private_key) {
          this.fcmServiceAccount = {
            client_email: parsed.client_email,
            private_key: parsed.private_key,
            project_id: parsed.project_id,
          };
        }
      } catch (err) {
        console.warn('[WakePushDispatcher] Failed to parse FCM_SERVICE_ACCOUNT_JSON:', err);
      }
    } else if (
      this.config.fcmServiceAccountJsonPath &&
      fs.existsSync(this.config.fcmServiceAccountJsonPath)
    ) {
      try {
        const raw = fs.readFileSync(this.config.fcmServiceAccountJsonPath, 'utf8');
        this.fcmServiceAccount = JSON.parse(raw);
      } catch (err) {
        console.warn('[WakePushDispatcher] Failed to read FCM service account file:', err);
      }
    }

    if (this.config.apnsP8KeyPath && fs.existsSync(this.config.apnsP8KeyPath)) {
      const pem = fs.readFileSync(this.config.apnsP8KeyPath, 'utf8');
      this.apnsPrivateKey = createPrivateKey(pem);
    }
  }

  private createApnsJwt(): string {
    if (!this.apnsPrivateKey || !this.config.apnsTeamId || !this.config.apnsKeyId) {
      throw new Error('APNs credentials incomplete');
    }
    const header = Buffer.from(
      JSON.stringify({ alg: 'ES256', kid: this.config.apnsKeyId })
    ).toString('base64url');
    const claims = Buffer.from(
      JSON.stringify({ iss: this.config.apnsTeamId, iat: Math.floor(Date.now() / 1000) })
    ).toString('base64url');
    const signingInput = `${header}.${claims}`;
    const signature = createSign('SHA256')
      .update(signingInput)
      .sign({ key: this.apnsPrivateKey, dsaEncoding: 'ieee-p1363' })
      .toString('base64url');
    return `${signingInput}.${signature}`;
  }

  private async getFcmAccessToken(): Promise<string> {
    if (
      this.cachedFcmAccessToken &&
      Date.now() < this.cachedFcmAccessToken.expiresAtMs - 60_000
    ) {
      return this.cachedFcmAccessToken.token;
    }
    if (!this.fcmServiceAccount) {
      throw new Error('FCM service account not loaded');
    }

    const iat = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const claims = Buffer.from(
      JSON.stringify({
        iss: this.fcmServiceAccount.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat,
        exp: iat + 3600,
      })
    ).toString('base64url');
    const assertion = `${header}.${claims}.${createSign('SHA256')
      .update(`${header}.${claims}`)
      .sign(this.fcmServiceAccount.private_key)
      .toString('base64url')}`;

    const form = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString();

    const json = await new Promise<{ access_token: string; expires_in: number }>(
      (resolve, reject) => {
        const req = https.request(
          'https://oauth2.googleapis.com/token',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'Content-Length': Buffer.byteLength(form),
            },
          },
          (res) => {
            let data = '';
            res.on('data', (c) => (data += c));
            res.on('end', () => {
              if (res.statusCode === 200) resolve(JSON.parse(data));
              else reject(new Error(`OAuth token failed ${res.statusCode}: ${data}`));
            });
          }
        );
        req.on('error', reject);
        req.write(form);
        req.end();
      }
    );

    this.cachedFcmAccessToken = {
      token: json.access_token,
      expiresAtMs: Date.now() + json.expires_in * 1000,
    };
    return json.access_token;
  }
}
