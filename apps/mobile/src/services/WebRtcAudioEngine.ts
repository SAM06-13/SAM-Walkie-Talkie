import {
  IceServerConfig,
  NetworkTransportType,
  OpusAdaptiveConfig,
  RtcIceCandidatePayload,
  RtcSessionDescriptionPayload,
} from '@sam/protocol';
import {
  mediaDevices,
  MediaStream,
  RTCIceCandidate,
  RTCPeerConnection,
  RTCSessionDescription,
} from 'react-native-webrtc';
import { computeAdaptiveOpusBitrate, tuneOpusSdp } from '../core/opusTuning';

export { computeAdaptiveOpusBitrate, tuneOpusSdp };

export interface WebRtcAudioEngineCallbacks {
  onSendOffer: (targetPeerId: string, description: RtcSessionDescriptionPayload, iceRestart?: boolean) => void;
  onSendAnswer: (targetPeerId: string, description: RtcSessionDescriptionPayload) => void;
  onSendIceCandidate: (targetPeerId: string, candidate: RtcIceCandidatePayload) => void;
  onTelemetryStats: (stats: { rttMs: number; packetLossPct: number; activeBitrateBps: number }) => void;
  onRemoteAudioLevel: (level: number) => void;
}

/**
 * Manages DTLS-SRTP encrypted WebRTC audio links across room peers,
 * hardware AEC/NS/AGC capture, adaptive Opus 16–32 kbps scaling, and ICE restart on network change.
 */
export class WebRtcAudioEngine {
  private readonly callbacks: WebRtcAudioEngineCallbacks;
  private localStream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private iceServers: IceServerConfig[] = [];
  private opusConfig: OpusAdaptiveConfig = {
    minBitrateBps: 16_000,
    targetBitrateBps: 24_000,
    maxBitrateBps: 32_000,
    ptimeMs: 20,
    useInbandFec: true,
    useDtx: true,
    packetLossPercentageHint: 10,
  };
  private statsPollTimer: ReturnType<typeof setInterval> | null = null;
  private localPeerId = '';
  private activeCoverageId = 'COV-AUTO-GLOBAL';
  private networkType: NetworkTransportType = 'WIFI';

  constructor(callbacks: WebRtcAudioEngineCallbacks) {
    this.callbacks = callbacks;
  }

  public configure(params: {
    localPeerId: string;
    iceServers: IceServerConfig[];
    opusConfig: OpusAdaptiveConfig;
    coverageId: string;
    networkType: NetworkTransportType;
  }): void {
    this.localPeerId = params.localPeerId;
    this.iceServers = params.iceServers;
    this.opusConfig = params.opusConfig;
    this.activeCoverageId = params.coverageId;
    this.networkType = params.networkType;
  }

  /**
   * Initializes local microphone track with WebRTC APM (AEC, NS, AGC) kept muted
   * until floor ownership is confirmed (strict half-duplex).
   */
  public async ensureMicrophoneReady(): Promise<void> {
    if (this.localStream) return;
    const audioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      sampleRate: 48_000,
    };
    const stream = await mediaDevices.getUserMedia({
      audio: audioConstraints as unknown as boolean,
      video: false,
    });
    for (const track of stream.getAudioTracks()) {
      track.enabled = false;
    }
    this.localStream = stream;
  }

  public setTransmitEnabled(enabled: boolean): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = enabled;
    }
  }

  public async syncRoomPeers(remotePeerIds: string[]): Promise<void> {
    const targetSet = new Set(remotePeerIds.filter((id) => id !== this.localPeerId));

    for (const [existingId, pc] of this.peers.entries()) {
      if (!targetSet.has(existingId)) {
        pc.close();
        this.peers.delete(existingId);
      }
    }

    for (const remotePeerId of targetSet) {
      if (!this.peers.has(remotePeerId)) {
        const pc = await this.createPeerConnection(remotePeerId);
        // Deterministic glare avoidance: lexicographically smaller peerId initiates Offer
        if (this.localPeerId < remotePeerId) {
          await this.createAndSendOffer(remotePeerId, pc, false);
        }
      }
    }

    this.ensureStatsPolling();
  }

  public async handleRemoteOffer(
    fromPeerId: string,
    description: RtcSessionDescriptionPayload
  ): Promise<void> {
    let pc = this.peers.get(fromPeerId);
    if (!pc) {
      pc = await this.createPeerConnection(fromPeerId);
    }
    await pc.setRemoteDescription(new RTCSessionDescription(description));
    const answer = await pc.createAnswer();
    const tunedSdp = tuneOpusSdp(answer.sdp, this.opusConfig);
    await pc.setLocalDescription(new RTCSessionDescription({ type: 'answer', sdp: tunedSdp }));
    this.callbacks.onSendAnswer(fromPeerId, { type: 'answer', sdp: tunedSdp });
    await this.applySenderBitrate(pc, this.opusConfig.targetBitrateBps);
  }

  public async handleRemoteAnswer(
    fromPeerId: string,
    description: RtcSessionDescriptionPayload
  ): Promise<void> {
    const pc = this.peers.get(fromPeerId);
    if (!pc) return;
    await pc.setRemoteDescription(new RTCSessionDescription(description));
    await this.applySenderBitrate(pc, this.opusConfig.targetBitrateBps);
  }

  public async handleRemoteIceCandidate(
    fromPeerId: string,
    candidate: RtcIceCandidatePayload
  ): Promise<void> {
    const pc = this.peers.get(fromPeerId);
    if (!pc) return;
    await pc.addIceCandidate(new RTCIceCandidate(candidate));
  }

  /**
   * Executes seamless ICE restart across all active peer links on Wi-Fi ↔ cellular handover.
   */
  public async triggerIceRestart(networkType: NetworkTransportType): Promise<void> {
    this.networkType = networkType;
    const adaptedBitrate = computeAdaptiveOpusBitrate({
      networkType,
      coverageId: this.activeCoverageId,
      rttMs: 180,
      packetLossPct: networkType === '2G_EDGE' ? 10 : 2,
    });
    this.opusConfig = { ...this.opusConfig, targetBitrateBps: adaptedBitrate };

    for (const [peerId, pc] of this.peers.entries()) {
      try {
        pc.restartIce();
        await this.createAndSendOffer(peerId, pc, true);
      } catch {
        // Non-fatal; next reconnect cycle will rebuild PC
      }
    }
  }

  public disposeAll(): void {
    if (this.statsPollTimer) {
      clearInterval(this.statsPollTimer);
      this.statsPollTimer = null;
    }
    for (const pc of this.peers.values()) {
      pc.close();
    }
    this.peers.clear();
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
  }

  private async createPeerConnection(remotePeerId: string): Promise<RTCPeerConnection> {
    await this.ensureMicrophoneReady();

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceTransportPolicy: 'all',
    });

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (ev: {
      candidate?: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null } | null;
    }) => {
      if (ev.candidate) {
        this.callbacks.onSendIceCandidate(remotePeerId, {
          candidate: ev.candidate.candidate,
          sdpMid: ev.candidate.sdpMid,
          sdpMLineIndex: ev.candidate.sdpMLineIndex,
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
        pc.restartIce();
        void this.createAndSendOffer(remotePeerId, pc, true);
      }
    };

    pc.ontrack = () => {
      // Tune jitter buffer hint when supported by underlying WebRTC receiver
      for (const receiver of pc.getReceivers()) {
        if (receiver.track?.kind === 'audio') {
          const extendable = receiver as unknown as { playoutDelayHint?: number };
          extendable.playoutDelayHint = this.networkType === '2G_EDGE' ? 0.12 : 0.05;
        }
      }
    };

    this.peers.set(remotePeerId, pc);
    return pc;
  }

  private async createAndSendOffer(
    remotePeerId: string,
    pc: RTCPeerConnection,
    iceRestart: boolean
  ): Promise<void> {
    const offer = await pc.createOffer({
      iceRestart,
      offerToReceiveAudio: true,
    });
    const tunedSdp = tuneOpusSdp(offer.sdp, this.opusConfig);
    await pc.setLocalDescription(new RTCSessionDescription({ type: 'offer', sdp: tunedSdp }));
    this.callbacks.onSendOffer(remotePeerId, { type: 'offer', sdp: tunedSdp }, iceRestart);
  }

  private async applySenderBitrate(pc: RTCPeerConnection, targetBps: number): Promise<void> {
    for (const sender of pc.getSenders()) {
      if (sender.track?.kind !== 'audio') continue;
      try {
        const params = sender.getParameters();
        const existingFirst = params.encodings[0];
        if (existingFirst) {
          existingFirst.maxBitrate = targetBps;
          existingFirst.minBitrate = 16_000;
        } else {
          params.encodings = [{ active: true, minBitrate: 16_000, maxBitrate: targetBps }];
        }
        await sender.setParameters(params);
      } catch {
        // Ignore platform implementations without runtime setParameters
      }
    }
  }

  private ensureStatsPolling(): void {
    if (this.statsPollTimer) return;
    this.statsPollTimer = setInterval(() => {
      void this.sampleStats();
    }, 1500);
  }

  private async sampleStats(): Promise<void> {
    const first = this.peers.values().next().value as RTCPeerConnection | undefined;
    if (!first) return;
    try {
      const report = (await first.getStats()) as Map<string, Record<string, unknown>>;
      let rttMs = 0;
      let packetLossPct = 0;
      let audioLevel = 0;

      report.forEach((entry: Record<string, unknown>) => {
        if (entry.type === 'candidate-pair' && entry.state === 'succeeded') {
          const rttSec = Number(entry.currentRoundTripTime ?? 0);
          if (rttSec > 0) rttMs = Math.round(rttSec * 1000);
        }
        if (entry.type === 'inbound-rtp' && entry.kind === 'audio') {
          const lost = Number(entry.packetsLost ?? 0);
          const recv = Number(entry.packetsReceived ?? 1);
          packetLossPct = Math.min(100, Math.max(0, (lost / Math.max(1, lost + recv)) * 100));
          const lvl = Number(entry.audioLevel ?? 0);
          if (lvl > audioLevel) audioLevel = lvl;
        }
      });

      const adapted = computeAdaptiveOpusBitrate({
        networkType: this.networkType,
        coverageId: this.activeCoverageId,
        rttMs,
        packetLossPct,
      });

      if (adapted !== this.opusConfig.targetBitrateBps) {
        this.opusConfig = { ...this.opusConfig, targetBitrateBps: adapted };
        for (const pc of this.peers.values()) {
          await this.applySenderBitrate(pc, adapted);
        }
      }

      if (audioLevel > 0) {
        this.callbacks.onRemoteAudioLevel(audioLevel);
      }

      this.callbacks.onTelemetryStats({
        rttMs,
        packetLossPct: Number(packetLossPct.toFixed(1)),
        activeBitrateBps: adapted,
      });
    } catch {
      // Non-fatal stats sample failure
    }
  }
}
