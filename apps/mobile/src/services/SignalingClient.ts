import {
  ClientToServerMessage,
  DevicePushRegistration,
  NetworkTransportType,
  PeerProfile,
  ServerToClientMessage,
} from '@sam/protocol';

export type SignalingConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED';

export interface SignalingClientConfig {
  serverUrl: string;
  onStatusChange: (status: SignalingConnectionStatus) => void;
  onMessage: (message: ServerToClientMessage) => void;
  onLatencySample: (rttMs: number) => void;
}

/**
 * Resilient WSS signaling client with exponential backoff reconnection,
 * keepalive RTT probes, and atomic floor renewal heartbeats.
 */
export class SignalingClient {
  private readonly config: SignalingClientConfig;
  private serverUrl: string;
  private ws: WebSocket | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private manuallyStopped = false;
  private lastJoinPayload: Extract<ClientToServerMessage, { type: 'auth:join' }> | null = null;

  constructor(config: SignalingClientConfig) {
    this.config = config;
    this.serverUrl = config.serverUrl;
  }

  public setServerUrl(nextUrl: string, reconnectNow = true): void {
    this.serverUrl = nextUrl;
    if (reconnectNow && !this.manuallyStopped) {
      this.forceReconnect();
    }
  }

  public connectAndJoin(params: {
    profile: PeerProfile;
    coverageId: string;
    channelId: string;
    channelPasscodeHash?: string;
    networkType: NetworkTransportType;
    batteryPct?: number;
    pushRegistration?: DevicePushRegistration;
  }): void {
    this.manuallyStopped = false;
    this.lastJoinPayload = {
      type: 'auth:join',
      reqId: `join-${Date.now()}`,
      profile: params.profile,
      coverageId: params.coverageId,
      channelId: params.channelId,
      channelPasscodeHash: params.channelPasscodeHash,
      networkType: params.networkType,
      batteryPct: params.batteryPct,
      pushRegistration: params.pushRegistration,
    };
    this.openSocket();
  }

  public updateJoinParams(
    partial: Partial<Omit<Extract<ClientToServerMessage, { type: 'auth:join' }>, 'type' | 'reqId'>>
  ): void {
    if (!this.lastJoinPayload) return;
    this.lastJoinPayload = {
      ...this.lastJoinPayload,
      ...partial,
    };
  }

  public send(message: ClientToServerMessage): boolean {
    if (!this.ws || this.ws.readyState !== 1) {
      return false;
    }
    this.ws.send(JSON.stringify(message));
    return true;
  }

  public forceReconnect(): void {
    if (this.manuallyStopped) return;
    this.cleanupTimers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.reconnectAttempt = 0;
    this.openSocket();
  }

  public disconnect(): void {
    this.manuallyStopped = true;
    this.cleanupTimers();
    if (this.ws) {
      this.ws.close(1000, 'USER_LOGOUT');
      this.ws = null;
    }
    this.config.onStatusChange('DISCONNECTED');
  }

  private openSocket(): void {
    if (this.manuallyStopped) return;
    this.config.onStatusChange('CONNECTING');

    const socket = new WebSocket(this.serverUrl);
    this.ws = socket;

    socket.onopen = () => {
      this.reconnectAttempt = 0;
      this.config.onStatusChange('CONNECTED');
      if (this.lastJoinPayload) {
        this.send({
          ...this.lastJoinPayload,
          reqId: `join-${Date.now()}`,
        });
      }
      this.startHeartbeat();
    };

    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ServerToClientMessage;
        if (msg.type === 'pong') {
          const rtt = Math.max(1, Date.now() - msg.clientTsMs);
          this.config.onLatencySample(rtt);
          return;
        }
        this.config.onMessage(msg);
      } catch {
        // Ignore malformed frame
      }
    };

    socket.onerror = () => {
      // Closed handler schedules reconnect
    };

    socket.onclose = () => {
      this.cleanupTimers();
      this.config.onStatusChange('DISCONNECTED');
      if (!this.manuallyStopped) {
        this.scheduleReconnect();
      }
    };
  }

  private startHeartbeat(): void {
    this.cleanupPing();
    this.pingTimer = setInterval(() => {
      this.send({ type: 'ping', clientTsMs: Date.now() });
    }, 12_000);
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.manuallyStopped) return;
    const baseDelay = Math.min(15_000, 500 * Math.pow(2, this.reconnectAttempt));
    const jitter = Math.floor(Math.random() * 400);
    this.reconnectAttempt += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, baseDelay + jitter);
  }

  private cleanupPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private cleanupTimers(): void {
    this.cleanupPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
