import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import {
  ClientToServerMessage,
  COVERAGE_PRESETS,
  CLOSED_CHANNEL_PRESETS,
  ServerToClientMessage,
} from '@sam/protocol';
import WebSocket, { WebSocketServer } from 'ws';
import { BackendConfig } from '../config';
import { FloorControlManager } from '../floor/FloorControlManager';
import { buildIceServersForPeer, buildOpusConfig } from '../media/TurnCredentials';
import { WakePushDispatcher } from '../push/WakePushDispatcher';
import { ChannelRegistry, ConnectedPeerSession } from '../registry/ChannelRegistry';

export class SignalingServer {
  private readonly config: BackendConfig;
  private readonly registry: ChannelRegistry;
  private readonly floorManager: FloorControlManager;
  private readonly pushDispatcher: WakePushDispatcher;
  private readonly httpServer: http.Server | https.Server;
  private readonly wss: WebSocketServer;
  private readonly peerIdBySocket = new Map<WebSocket, string>();
  private heartbeatInterval?: NodeJS.Timeout;

  constructor(config: BackendConfig) {
    this.config = config;
    this.registry = new ChannelRegistry();
    this.pushDispatcher = new WakePushDispatcher(config);
    this.floorManager = new FloorControlManager({
      leaseMs: config.floorLeaseMs,
      maxLeaseMs: config.floorMaxLeaseMs,
      onLeaseTimeout: (event) => {
        this.registry.setTransmitting(event.previousSpeakerId, false);
        this.broadcastToRoom(event.roomKey, {
          type: 'ptt:floor_released',
          roomKey: event.roomKey,
          previousSpeakerId: event.previousSpeakerId,
          floorEpoch: event.floorEpoch,
          reason: 'LEASE_TIMEOUT',
        });
        this.broadcastPresence(event.roomKey);
      },
    });

    const requestHandler: http.RequestListener = (req, res) => this.handleHttpRequest(req, res);
    if (config.tlsCertPath && config.tlsKeyPath) {
      this.httpServer = https.createServer(
        {
          cert: fs.readFileSync(config.tlsCertPath),
          key: fs.readFileSync(config.tlsKeyPath),
        },
        requestHandler
      );
    } else {
      this.httpServer = http.createServer(requestHandler);
    }

    this.wss = new WebSocketServer({
      server: this.httpServer,
      path: '/ws',
      maxPayload: 256 * 1024,
    });
    this.wss.on('connection', (ws) => this.onConnection(ws));
  }

  public async start(): Promise<{ port: number; host: string }> {
    await new Promise<void>((resolve) => {
      this.httpServer.listen(this.config.port, this.config.host, () => resolve());
    });

    this.heartbeatInterval = setInterval(() => this.sweepStaleConnections(), 10_000);
    this.heartbeatInterval.unref?.();

    const address = this.httpServer.address();
    const boundPort = typeof address === 'object' && address ? address.port : this.config.port;
    return { port: boundPort, host: this.config.host };
  }

  public async stop(): Promise<void> {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = undefined;
    }
    this.floorManager.dispose();
    for (const client of this.wss.clients) {
      client.close(1001, 'SERVER_SHUTDOWN');
    }
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    await new Promise<void>((resolve) => this.httpServer.close(() => resolve()));
  }

  private handleHttpRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');

    if (url.pathname === '/health') {
      res.writeHead(200);
      res.end(
        JSON.stringify({
          status: 'OK',
          service: 'sam-walkie-talkie-signaling',
          activePeers: this.registry.getPeerCount(),
          activeRooms: this.registry.getRoomCount(),
          timestampMs: Date.now(),
        })
      );
      return;
    }

    if (url.pathname === '/api/catalog') {
      res.writeHead(200);
      res.end(
        JSON.stringify({
          coverages: COVERAGE_PRESETS,
          channels: CLOSED_CHANNEL_PRESETS,
        })
      );
      return;
    }

    if (url.pathname === '/api/ice-servers') {
      const peerId = url.searchParams.get('peerId') ?? 'anonymous';
      res.writeHead(200);
      res.end(JSON.stringify({ iceServers: buildIceServersForPeer(peerId, this.config) }));
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ error: 'NOT_FOUND' }));
  }

  private onConnection(ws: WebSocket): void {
    ws.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      } catch {
        this.send(ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid JSON payload' });
        return;
      }
      this.handleMessage(ws, msg);
    });

    ws.on('close', () => {
      this.handleDisconnect(ws);
    });
  }

  private handleMessage(ws: WebSocket, msg: ClientToServerMessage): void {
    if (msg.type === 'ping') {
      const peerId = this.peerIdBySocket.get(ws);
      if (peerId) {
        const peer = this.registry.getPeer(peerId);
        if (peer) peer.lastSeenAtMs = Date.now();
      }
      this.send(ws, { type: 'pong', clientTsMs: msg.clientTsMs, serverTsMs: Date.now() });
      return;
    }

    if (msg.type === 'auth:join') {
      if (!msg.profile?.peerId || !msg.profile?.callsign?.trim()) {
        this.send(ws, {
          type: 'error',
          reqId: msg.reqId,
          code: 'INVALID_PROFILE',
          message: 'peerId and callsign are required',
        });
        return;
      }

      const previousPeerId = this.peerIdBySocket.get(ws);
      if (previousPeerId && previousPeerId !== msg.profile.peerId) {
        this.cleanupPeerSession(previousPeerId, 'DISCONNECT');
      }

      const session = this.registry.joinRoom({
        socket: ws,
        profile: {
          peerId: msg.profile.peerId,
          callsign: msg.profile.callsign.trim().slice(0, 24),
          avatarDataUri: msg.profile.avatarDataUri,
        },
        coverageId: msg.coverageId,
        channelId: msg.channelId,
        channelPasscodeHash: msg.channelPasscodeHash,
        networkType: msg.networkType,
        batteryPct: msg.batteryPct,
        pushRegistration: msg.pushRegistration,
      });

      this.peerIdBySocket.set(ws, session.peerId);
      const peers = this.registry.getRoomPresence(session.roomKey);
      const floorState = this.floorManager.getSnapshot(session.roomKey);

      this.send(ws, {
        type: 'auth:joined',
        reqId: msg.reqId,
        peerId: session.peerId,
        roomKey: session.roomKey,
        coverageId: session.coverageId,
        channelId: session.channelId,
        floorState,
        peers,
        iceServers: buildIceServersForPeer(session.peerId, this.config),
        opusConfig: buildOpusConfig(session.coverageId, session.networkType),
      });

      this.broadcastPresence(session.roomKey, session.peerId);
      return;
    }

    const peer = this.requireAuthenticatedPeer(ws);
    if (!peer) {
      this.send(ws, {
        type: 'error',
        code: 'UNAUTHORIZED',
        message: 'Authenticate with auth:join before sending signaling commands',
      });
      return;
    }

    switch (msg.type) {
      case 'channel:switch':
        this.handleChannelSwitch(peer, msg);
        break;
      case 'profile:update':
        this.registry.updateProfile(peer.peerId, msg.profile);
        this.broadcastPresence(peer.roomKey);
        break;
      case 'ptt:request_floor':
        this.handleRequestFloor(peer, msg);
        break;
      case 'ptt:renew_floor':
        this.floorManager.renewFloor(peer.roomKey, peer.peerId, msg.floorEpoch);
        break;
      case 'ptt:release_floor':
        this.handleReleaseFloor(peer, msg);
        break;
      case 'ptt:audio_level':
        if (this.floorManager.isCurrentSpeaker(peer.roomKey, peer.peerId, msg.floorEpoch)) {
          this.broadcastToRoom(
            peer.roomKey,
            {
              type: 'ptt:audio_level',
              roomKey: peer.roomKey,
              speakerPeerId: peer.peerId,
              floorEpoch: msg.floorEpoch,
              rmsDb: msg.rmsDb,
              normalizedLevel: msg.normalizedLevel,
              waveformBins: msg.waveformBins.slice(0, 24),
            },
            peer.peerId
          );
        }
        break;
      case 'rtc:offer':
      case 'rtc:answer':
      case 'rtc:ice_candidate':
        this.relayRtcMessage(peer, msg);
        break;
      case 'rtc:ice_restart_notify':
        if (msg.roomKey === peer.roomKey) {
          this.broadcastToRoom(
            peer.roomKey,
            {
              type: 'rtc:ice_restart_notify',
              roomKey: peer.roomKey,
              fromPeerId: peer.peerId,
              networkType: msg.networkType,
              reason: msg.reason,
            },
            peer.peerId
          );
        }
        break;
      case 'net:telemetry':
        this.registry.updateTelemetry(peer.peerId, msg.networkType, msg.batteryPct);
        break;
    }
  }

  private handleChannelSwitch(
    peer: ConnectedPeerSession,
    msg: Extract<ClientToServerMessage, { type: 'channel:switch' }>
  ): void {
    const oldRoomKey = peer.roomKey;
    const releaseEvent = this.floorManager.releaseFloor(
      oldRoomKey,
      peer.peerId,
      null,
      'CHANNEL_SWITCH'
    );
    if (releaseEvent) {
      this.broadcastToRoom(oldRoomKey, {
        type: 'ptt:floor_released',
        roomKey: oldRoomKey,
        previousSpeakerId: releaseEvent.previousSpeakerId,
        floorEpoch: releaseEvent.floorEpoch,
        reason: 'CHANNEL_SWITCH',
      });
    }

    const switched = this.registry.switchChannel(
      peer.peerId,
      msg.coverageId,
      msg.channelId,
      msg.channelPasscodeHash
    );
    if (!switched) return;

    this.broadcastPresence(oldRoomKey);
    const { session } = switched;

    this.send(session.socket, {
      type: 'channel:switched',
      reqId: msg.reqId,
      roomKey: session.roomKey,
      coverageId: session.coverageId,
      channelId: session.channelId,
      floorState: this.floorManager.getSnapshot(session.roomKey),
      peers: this.registry.getRoomPresence(session.roomKey),
      opusConfig: buildOpusConfig(session.coverageId, session.networkType),
    });

    this.broadcastPresence(session.roomKey, session.peerId);
  }

  private handleRequestFloor(
    peer: ConnectedPeerSession,
    msg: Extract<ClientToServerMessage, { type: 'ptt:request_floor' }>
  ): void {
    if (msg.roomKey !== peer.roomKey) {
      this.send(peer.socket, {
        type: 'ptt:floor_denied',
        reqId: msg.reqId,
        roomKey: msg.roomKey,
        reason: 'NOT_IN_ROOM',
        currentSpeakerId: null,
        currentSpeakerCallsign: null,
        floorEpoch: 0,
      });
      return;
    }

    const outcome = this.floorManager.requestFloor(peer.roomKey, {
      peerId: peer.peerId,
      callsign: peer.profile.callsign,
      avatarDataUri: peer.profile.avatarDataUri,
    });

    if (!outcome.granted) {
      this.send(peer.socket, {
        type: 'ptt:floor_denied',
        reqId: msg.reqId,
        roomKey: peer.roomKey,
        reason: outcome.reason,
        currentSpeakerId: outcome.snapshot.speakerPeerId,
        currentSpeakerCallsign: outcome.snapshot.speakerCallsign,
        floorEpoch: outcome.snapshot.floorEpoch,
      });
      return;
    }

    this.registry.setTransmitting(peer.peerId, true);
    const grantedMsg: ServerToClientMessage = {
      type: 'ptt:floor_granted',
      reqId: msg.reqId,
      roomKey: peer.roomKey,
      speakerPeerId: peer.peerId,
      speakerCallsign: peer.profile.callsign,
      speakerAvatarDataUri: peer.profile.avatarDataUri,
      floorEpoch: outcome.snapshot.floorEpoch,
      grantedAtMs: outcome.snapshot.grantedAtMs ?? Date.now(),
      leaseExpiresAtMs: outcome.snapshot.leaseExpiresAtMs ?? Date.now() + this.config.floorLeaseMs,
    };

    this.broadcastToRoom(peer.roomKey, grantedMsg);
    this.broadcastPresence(peer.roomKey);

    // Wake backgrounded/locked peers via FCM & APNs PushToTalk/VoIP
    const pushTargets = this.registry.getPushTargetsForRoom(peer.roomKey, peer.peerId);
    if (pushTargets.length > 0) {
      void this.pushDispatcher.dispatchWakeToTargets(pushTargets, {
        roomKey: peer.roomKey,
        coverageId: peer.coverageId,
        channelId: peer.channelId,
        speakerPeerId: peer.peerId,
        speakerCallsign: peer.profile.callsign,
        speakerAvatarDataUri: peer.profile.avatarDataUri,
        floorEpoch: outcome.snapshot.floorEpoch,
        leaseExpiresAtMs: grantedMsg.leaseExpiresAtMs,
      });
    }
  }

  private handleReleaseFloor(
    peer: ConnectedPeerSession,
    msg: Extract<ClientToServerMessage, { type: 'ptt:release_floor' }>
  ): void {
    if (msg.roomKey !== peer.roomKey) return;
    const released = this.floorManager.releaseFloor(
      peer.roomKey,
      peer.peerId,
      msg.floorEpoch,
      'USER_RELEASE'
    );
    if (!released) return;

    this.registry.setTransmitting(peer.peerId, false);
    this.broadcastToRoom(peer.roomKey, {
      type: 'ptt:floor_released',
      reqId: msg.reqId,
      roomKey: peer.roomKey,
      previousSpeakerId: peer.peerId,
      floorEpoch: released.floorEpoch,
      reason: 'USER_RELEASE',
    });
    this.broadcastPresence(peer.roomKey);
  }

  private relayRtcMessage(
    peer: ConnectedPeerSession,
    msg: Extract<
      ClientToServerMessage,
      { type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice_candidate' }
    >
  ): void {
    const target = this.registry.resolveSameRoomTarget(
      peer.peerId,
      msg.targetPeerId,
      msg.roomKey
    );
    if (!target) {
      this.send(peer.socket, {
        type: 'error',
        code: 'ROOM_ISOLATION_VIOLATION',
        message: 'Target peer is not connected in the same coverage/channel',
      });
      return;
    }

    if (msg.type === 'rtc:offer') {
      this.send(target.socket, {
        type: 'rtc:offer',
        roomKey: msg.roomKey,
        fromPeerId: peer.peerId,
        description: msg.description,
        iceRestart: msg.iceRestart,
      });
    } else if (msg.type === 'rtc:answer') {
      this.send(target.socket, {
        type: 'rtc:answer',
        roomKey: msg.roomKey,
        fromPeerId: peer.peerId,
        description: msg.description,
      });
    } else {
      this.send(target.socket, {
        type: 'rtc:ice_candidate',
        roomKey: msg.roomKey,
        fromPeerId: peer.peerId,
        candidate: msg.candidate,
      });
    }
  }

  private handleDisconnect(ws: WebSocket): void {
    const peerId = this.peerIdBySocket.get(ws);
    this.peerIdBySocket.delete(ws);
    if (peerId) {
      this.cleanupPeerSession(peerId, 'DISCONNECT');
    }
  }

  private cleanupPeerSession(peerId: string, reason: 'DISCONNECT'): void {
    const removed = this.registry.removePeer(peerId);
    if (!removed) return;

    const released = this.floorManager.releaseFloor(removed.roomKey, peerId, null, reason);
    if (released) {
      this.broadcastToRoom(removed.roomKey, {
        type: 'ptt:floor_released',
        roomKey: removed.roomKey,
        previousSpeakerId: peerId,
        floorEpoch: released.floorEpoch,
        reason,
      });
    }
    this.broadcastPresence(removed.roomKey);
  }

  private sweepStaleConnections(): void {
    const cutoff = Date.now() - this.config.heartbeatTimeoutMs;
    for (const [ws, peerId] of this.peerIdBySocket.entries()) {
      const peer = this.registry.getPeer(peerId);
      if (!peer || peer.lastSeenAtMs < cutoff) {
        this.peerIdBySocket.delete(ws);
        this.cleanupPeerSession(peerId, 'DISCONNECT');
        ws.terminate();
      }
    }
  }

  private requireAuthenticatedPeer(ws: WebSocket): ConnectedPeerSession | null {
    const peerId = this.peerIdBySocket.get(ws);
    if (!peerId) return null;
    return this.registry.getPeer(peerId) ?? null;
  }

  private broadcastPresence(roomKey: string, excludePeerId?: string): void {
    const peers = this.registry.getRoomPresence(roomKey);
    this.broadcastToRoom(roomKey, { type: 'presence:sync', roomKey, peers }, excludePeerId);
  }

  private broadcastToRoom(
    roomKey: string,
    payload: ServerToClientMessage,
    excludePeerId?: string
  ): void {
    const peers = this.registry.getPeersInRoom(roomKey);
    for (const p of peers) {
      if (excludePeerId && p.peerId === excludePeerId) continue;
      this.send(p.socket, payload);
    }
  }

  private send(ws: WebSocket, payload: ServerToClientMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }
}
