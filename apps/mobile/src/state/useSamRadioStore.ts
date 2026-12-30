import {
  composeRoomKey,
  hashChannelPasscode,
  PeerProfile,
} from '@sam/protocol';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyServerMessageToState,
  buildFakeSpeechBins,
  createInitialRadioState,
  DEFAULT_WAVEFORM_BINS,
  RadioAppState,
  RadioFloorPhase,
  RadioTelemetryState,
} from '../core/radioStateMachine';
import { NativePttBridge } from '../services/NativePttBridge';
import { startNetworkMonitor } from '../services/NetworkMonitor';
import {
  DEFAULT_SIGNALING_SERVER_URL,
  loadOrCreateOperatorProfile,
  loadRadioPrefs,
  loadServerUrl,
  saveOperatorProfile,
  saveRadioPrefs,
  saveServerUrl,
} from '../services/ProfileStorage';
import { SignalingClient } from '../services/SignalingClient';
import { getTacticalToneWavBase64 } from '../services/TacticalToneSynthesizer';
import { WebRtcAudioEngine } from '../services/WebRtcAudioEngine';

export type { RadioAppState, RadioFloorPhase, RadioTelemetryState };
export {
  applyServerMessageToState,
  buildFakeSpeechBins,
  createInitialRadioState,
  DEFAULT_WAVEFORM_BINS,
};

export function useSamRadioStore(signalingUrl = DEFAULT_SIGNALING_SERVER_URL) {
  const [state, setState] = useState<RadioAppState>(() => createInitialRadioState(signalingUrl));
  const stateRef = useRef(state);
  stateRef.current = state;

  const signalingRef = useRef<SignalingClient | null>(null);
  const webrtcRef = useRef<WebRtcAudioEngine | null>(null);
  const renewTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const txLevelTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const txStartedAtRef = useRef<number>(0);

  const stopTxTimers = useCallback(() => {
    if (renewTimerRef.current) {
      clearInterval(renewTimerRef.current);
      renewTimerRef.current = null;
    }
    if (txLevelTimerRef.current) {
      clearInterval(txLevelTimerRef.current);
      txLevelTimerRef.current = null;
    }
  }, []);

  const pressPtt = useCallback(() => {
    const cur = stateRef.current;
    if (cur.floorPhase === 'TRANSMITTING' || cur.floorPhase === 'REQUESTING') return;
    if (cur.floorPhase === 'RECEIVING') {
      NativePttBridge.triggerHaptic('ptt_denied');
      void NativePttBridge.playToneBase64(getTacticalToneWavBase64('FLOOR_BUSY'));
      return;
    }

    NativePttBridge.triggerHaptic('ptt_down');
    setState((prev) => ({ ...prev, floorPhase: 'REQUESTING', lastError: null }));

    const sent = signalingRef.current?.send({
      type: 'ptt:request_floor',
      reqId: `ptt-${Date.now()}`,
      roomKey: cur.roomKey,
      clientTsMs: Date.now(),
    });

    if (!sent) {
      setState((prev) => ({
        ...prev,
        floorPhase: 'IDLE',
        lastError: 'SIN CONEXIÓN AL SERVIDOR DE SEÑALIZACIÓN',
      }));
    }
  }, []);

  const releasePtt = useCallback(() => {
    const cur = stateRef.current;
    stopTxTimers();
    webrtcRef.current?.setTransmitEnabled(false);

    if (cur.floorPhase === 'TRANSMITTING' || cur.floorPhase === 'REQUESTING') {
      const durationMs = txStartedAtRef.current ? Date.now() - txStartedAtRef.current : 0;
      txStartedAtRef.current = 0;

      signalingRef.current?.send({
        type: 'ptt:release_floor',
        reqId: `rel-${Date.now()}`,
        roomKey: cur.roomKey,
        floorEpoch: cur.floorEpoch,
        durationMs,
      });

      NativePttBridge.triggerHaptic('ptt_up');
      void NativePttBridge.playToneBase64(getTacticalToneWavBase64('ROGER_BEEP'));
      setState((prev) => ({
        ...prev,
        floorPhase: 'IDLE',
        activeSpeaker: null,
        waveformBins: [...DEFAULT_WAVEFORM_BINS],
        liveLevel: 0,
      }));
    }
  }, [stopTxTimers]);

  const switchCoverageAndChannel = useCallback(
    async (coverageId: string, channelId: string, passcode = '') => {
      const cur = stateRef.current;
      if (cur.floorPhase === 'TRANSMITTING') {
        releasePtt();
      }
      const passcodeHash = passcode.trim()
        ? hashChannelPasscode(coverageId, channelId, passcode)
        : undefined;

      await saveRadioPrefs({ coverageId, channelId, channelPasscode: passcode });

      setState((prev) => ({
        ...prev,
        coverageId,
        channelId,
        channelPasscode: passcode,
        roomKey: composeRoomKey(coverageId, channelId, passcodeHash),
        floorPhase: 'IDLE',
        activeSpeaker: null,
      }));

      signalingRef.current?.updateJoinParams({
        coverageId,
        channelId,
        channelPasscodeHash: passcodeHash,
      });

      signalingRef.current?.send({
        type: 'channel:switch',
        reqId: `sw-${Date.now()}`,
        coverageId,
        channelId,
        channelPasscodeHash: passcodeHash,
      });

      void NativePttBridge.startForegroundSession({
        callsign: cur.profile.callsign,
        coverageCode: coverageId,
        channelCode: channelId,
        avatarDataUri: cur.profile.avatarDataUri,
      });
    },
    [releasePtt]
  );

  const updateProfile = useCallback(
    async (callsign: string, avatarDataUri?: string, nextServerUrl?: string) => {
      const nextProfile: PeerProfile = {
        peerId: stateRef.current.profile.peerId,
        callsign:
          callsign.trim().toUpperCase().slice(0, 20) || stateRef.current.profile.callsign,
        avatarDataUri,
      };
      await saveOperatorProfile(nextProfile);
      let resolvedUrl = stateRef.current.serverUrl;
      if (nextServerUrl && nextServerUrl.trim() !== resolvedUrl) {
        resolvedUrl = await saveServerUrl(nextServerUrl);
      }
      setState((prev) => ({
        ...prev,
        profile: nextProfile,
        serverUrl: resolvedUrl,
      }));
      signalingRef.current?.updateJoinParams({ profile: nextProfile });
      if (resolvedUrl !== stateRef.current.serverUrl) {
        signalingRef.current?.setServerUrl(resolvedUrl);
      } else {
        signalingRef.current?.send({ type: 'profile:update', profile: nextProfile });
      }
    },
    []
  );

  useEffect(() => {
    let mounted = true;
    let unsubNet: (() => void) | undefined;
    let unsubNative: (() => void) | undefined;

    const webrtc = new WebRtcAudioEngine({
      onSendOffer: (targetPeerId, description, iceRestart) => {
        signalingRef.current?.send({
          type: 'rtc:offer',
          roomKey: stateRef.current.roomKey,
          targetPeerId,
          description,
          iceRestart,
        });
      },
      onSendAnswer: (targetPeerId, description) => {
        signalingRef.current?.send({
          type: 'rtc:answer',
          roomKey: stateRef.current.roomKey,
          targetPeerId,
          description,
        });
      },
      onSendIceCandidate: (targetPeerId, candidate) => {
        signalingRef.current?.send({
          type: 'rtc:ice_candidate',
          roomKey: stateRef.current.roomKey,
          targetPeerId,
          candidate,
        });
      },
      onTelemetryStats: (stats) => {
        setState((prev) => ({
          ...prev,
          telemetry: {
            ...prev.telemetry,
            rttMs: stats.rttMs || prev.telemetry.rttMs,
            packetLossPct: stats.packetLossPct,
            activeBitrateBps: stats.activeBitrateBps,
          },
        }));
      },
      onRemoteAudioLevel: (level) => {
        if (stateRef.current.floorPhase !== 'RECEIVING') return;
        const bins = buildFakeSpeechBins(Math.min(1, level * 2.2), Date.now() / 120);
        setState((prev) => ({ ...prev, liveLevel: level, waveformBins: bins }));
        void NativePttBridge.updateLiveWaveform({
          level,
          waveformBins: bins,
          isTransmitting: false,
          speakerCallsign: stateRef.current.activeSpeaker?.callsign,
        });
      },
    });
    webrtcRef.current = webrtc;

    const signaling = new SignalingClient({
      serverUrl: stateRef.current.serverUrl,
      onStatusChange: (connectionStatus) => {
        if (mounted) setState((prev) => ({ ...prev, connectionStatus }));
      },
      onLatencySample: (rttMs) => {
        if (mounted) {
          setState((prev) => ({
            ...prev,
            telemetry: { ...prev.telemetry, rttMs },
          }));
        }
      },
      onMessage: (msg) => {
        if (!mounted) return;
        setState((prev) => applyServerMessageToState(prev, msg));

        if (msg.type === 'auth:joined' || msg.type === 'channel:switched') {
          webrtc.configure({
            localPeerId: stateRef.current.profile.peerId,
            iceServers:
              msg.type === 'auth:joined' ? msg.iceServers : [],
            opusConfig: msg.opusConfig,
            coverageId: msg.coverageId,
            networkType: stateRef.current.telemetry.networkType,
          });
          void webrtc.syncRoomPeers(msg.peers.map((p) => p.peerId));
        } else if (msg.type === 'presence:sync' && msg.roomKey === stateRef.current.roomKey) {
          void webrtc.syncRoomPeers(msg.peers.map((p) => p.peerId));
        } else if (msg.type === 'ptt:floor_granted') {
          if (msg.speakerPeerId === stateRef.current.profile.peerId) {
            txStartedAtRef.current = Date.now();
            webrtc.setTransmitEnabled(true);
            void NativePttBridge.playToneBase64(getTacticalToneWavBase64('TX_CHIRP'));

            stopTxTimers();
            renewTimerRef.current = setInterval(() => {
              signaling.send({
                type: 'ptt:renew_floor',
                roomKey: msg.roomKey,
                floorEpoch: msg.floorEpoch,
              });
            }, 15_000);

            let tick = 0;
            txLevelTimerRef.current = setInterval(() => {
              tick += 1;
              const simLevel = 0.45 + 0.35 * Math.abs(Math.sin(tick * 0.7));
              const bins = buildFakeSpeechBins(simLevel, tick);
              setState((prev) => ({ ...prev, liveLevel: simLevel, waveformBins: bins }));
              signaling.send({
                type: 'ptt:audio_level',
                roomKey: msg.roomKey,
                floorEpoch: msg.floorEpoch,
                rmsDb: -16,
                normalizedLevel: simLevel,
                waveformBins: bins,
              });
              void NativePttBridge.updateLiveWaveform({
                level: simLevel,
                waveformBins: bins,
                isTransmitting: true,
              });
            }, 120);
          } else {
            webrtc.setTransmitEnabled(false);
            void NativePttBridge.setSpeakerphoneRoute(true);
            void NativePttBridge.playToneBase64(getTacticalToneWavBase64('RX_SQUELCH'));
            NativePttBridge.triggerHaptic('rx_ping');
            void NativePttBridge.updateIncomingTransmission({
              speakerPeerId: msg.speakerPeerId,
              speakerCallsign: msg.speakerCallsign,
              speakerAvatarDataUri: msg.speakerAvatarDataUri,
              coverageCode: stateRef.current.coverageId,
              channelCode: stateRef.current.channelId,
              waveformBins: DEFAULT_WAVEFORM_BINS,
              active: true,
            });
          }
        } else if (msg.type === 'ptt:floor_denied') {
          NativePttBridge.triggerHaptic('ptt_denied');
          void NativePttBridge.playToneBase64(getTacticalToneWavBase64('FLOOR_BUSY'));
        } else if (msg.type === 'ptt:floor_released') {
          stopTxTimers();
          webrtc.setTransmitEnabled(false);
          if (msg.previousSpeakerId !== stateRef.current.profile.peerId) {
            void NativePttBridge.playToneBase64(getTacticalToneWavBase64('ROGER_BEEP'));
            void NativePttBridge.updateIncomingTransmission({
              speakerPeerId: msg.previousSpeakerId,
              speakerCallsign: '',
              coverageCode: stateRef.current.coverageId,
              channelCode: stateRef.current.channelId,
              waveformBins: DEFAULT_WAVEFORM_BINS,
              active: false,
            });
          }
        } else if (msg.type === 'rtc:offer') {
          void webrtc.handleRemoteOffer(msg.fromPeerId, msg.description);
        } else if (msg.type === 'rtc:answer') {
          void webrtc.handleRemoteAnswer(msg.fromPeerId, msg.description);
        } else if (msg.type === 'rtc:ice_candidate') {
          void webrtc.handleRemoteIceCandidate(msg.fromPeerId, msg.candidate);
        }
      },
    });
    signalingRef.current = signaling;

    async function boot() {
      const [profile, prefs, batteryPct, storedUrl] = await Promise.all([
        loadOrCreateOperatorProfile(),
        loadRadioPrefs(),
        NativePttBridge.getBatteryPct(),
        loadServerUrl(),
      ]);
      if (!mounted) return;

      const activeServerUrl = storedUrl || stateRef.current.serverUrl;
      signaling.setServerUrl(activeServerUrl, false);

      const passcodeHash = prefs.channelPasscode?.trim()
        ? hashChannelPasscode(prefs.coverageId, prefs.channelId, prefs.channelPasscode)
        : undefined;

      setState((prev) => ({
        ...prev,
        initialized: true,
        serverUrl: activeServerUrl,
        profile,
        coverageId: prefs.coverageId,
        channelId: prefs.channelId,
        channelPasscode: prefs.channelPasscode ?? '',
        roomKey: composeRoomKey(prefs.coverageId, prefs.channelId, passcodeHash),
        telemetry: {
          ...prev.telemetry,
          batteryPct: batteryPct ?? prev.telemetry.batteryPct,
        },
      }));

      await NativePttBridge.startForegroundSession({
        callsign: profile.callsign,
        coverageCode: prefs.coverageId,
        channelCode: prefs.channelId,
        avatarDataUri: profile.avatarDataUri,
      });

      const pushRegistration = await Promise.race([
        NativePttBridge.getPushRegistration().catch(() => undefined),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 2500)),
      ]);
      signaling.connectAndJoin({
        profile,
        coverageId: prefs.coverageId,
        channelId: prefs.channelId,
        channelPasscodeHash: passcodeHash,
        networkType: stateRef.current.telemetry.networkType,
        batteryPct,
        pushRegistration,
      });

      unsubNet = startNetworkMonitor((networkType, isConnected) => {
        if (!mounted) return;
        setState((prev) => ({
          ...prev,
          telemetry: { ...prev.telemetry, networkType },
        }));
        if (isConnected) {
          signaling.updateJoinParams({ networkType });
          signaling.send({
            type: 'rtc:ice_restart_notify',
            roomKey: stateRef.current.roomKey,
            networkType,
            reason: 'NETWORK_TRANSPORT_CHANGED',
          });
          void webrtc.triggerIceRestart(networkType);
        }
      });

      unsubNative = NativePttBridge.subscribeLockScreenEvents({
        onLockScreenPttDown: () => pressPtt(),
        onLockScreenPttUp: () => releasePtt(),
        onMicAmplitude: ({ level, bins }) => {
          if (stateRef.current.floorPhase === 'TRANSMITTING') {
            setState((prev) => ({ ...prev, liveLevel: level, waveformBins: bins }));
          }
        },
        onPushWakeReceived: () => {
          signaling.forceReconnect();
        },
      });
    }

    void boot();

    return () => {
      mounted = false;
      stopTxTimers();
      unsubNet?.();
      unsubNative?.();
      signaling.disconnect();
      webrtc.disposeAll();
    };
  }, [pressPtt, releasePtt, stopTxTimers]);

  return {
    state,
    pressPtt,
    releasePtt,
    switchCoverageAndChannel,
    updateProfile,
  };
}
