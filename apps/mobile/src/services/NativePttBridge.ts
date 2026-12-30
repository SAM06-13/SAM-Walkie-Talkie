import { DevicePushRegistration } from '@sam/protocol';
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import HapticFeedback from 'react-native-haptic-feedback';

export interface NativePttSessionParams {
  callsign: string;
  coverageCode: string;
  channelCode: string;
  avatarDataUri?: string;
}

export interface NativeIncomingTxParams {
  speakerPeerId: string;
  speakerCallsign: string;
  speakerAvatarDataUri?: string;
  coverageCode: string;
  channelCode: string;
  waveformBins: number[];
  active: boolean;
}

export interface NativeWaveformParams {
  level: number;
  waveformBins: number[];
  isTransmitting: boolean;
  speakerCallsign?: string;
}

interface SamPttNativeSpec {
  startForegroundSession(params: NativePttSessionParams): Promise<void>;
  stopForegroundSession(): Promise<void>;
  updateIncomingTransmission(params: NativeIncomingTxParams): Promise<void>;
  updateLiveWaveform(params: NativeWaveformParams): Promise<void>;
  playTacticalToneBase64(wavBase64: string): Promise<void>;
  setSpeakerphoneRoute(enabled: boolean): Promise<void>;
  requestBatteryOptimizationExemption?(): Promise<void>;
  getBatteryLevel?(): Promise<number>;
}

const NativeSamPtt: SamPttNativeSpec | undefined = NativeModules.SamPttModule;
const emitter = NativeSamPtt ? new NativeEventEmitter(NativeModules.SamPttModule) : null;

export type HapticEventType = 'ptt_down' | 'ptt_up' | 'ptt_denied' | 'rx_ping';

/**
 * Unified TypeScript bridge over the thin Kotlin (`SamPttModule.kt`) and Swift (`SamPttModule.swift`)
 * native engines for foreground/background continuity, AudioFocus/AVAudioSession, and Lock-Screen PTT UI.
 */
export const NativePttBridge = {
  isAvailable(): boolean {
    return Boolean(NativeSamPtt);
  },

  async startForegroundSession(params: NativePttSessionParams): Promise<void> {
    if (NativeSamPtt) {
      await NativeSamPtt.startForegroundSession(params);
    }
  },

  async stopForegroundSession(): Promise<void> {
    if (NativeSamPtt) {
      await NativeSamPtt.stopForegroundSession();
    }
  },

  async updateIncomingTransmission(params: NativeIncomingTxParams): Promise<void> {
    if (NativeSamPtt) {
      await NativeSamPtt.updateIncomingTransmission(params);
    }
  },

  async updateLiveWaveform(params: NativeWaveformParams): Promise<void> {
    if (NativeSamPtt) {
      await NativeSamPtt.updateLiveWaveform(params);
    }
  },

  async playToneBase64(wavBase64: string): Promise<void> {
    if (NativeSamPtt) {
      await NativeSamPtt.playTacticalToneBase64(wavBase64);
    }
  },

  async setSpeakerphoneRoute(enabled: boolean): Promise<void> {
    if (NativeSamPtt) {
      await NativeSamPtt.setSpeakerphoneRoute(enabled);
    }
  },

  async getBatteryPct(): Promise<number | undefined> {
    try {
      if (NativeSamPtt?.getBatteryLevel) {
        return await NativeSamPtt.getBatteryLevel();
      }
    } catch {
      // Ignore unsupported telemetry
    }
    return undefined;
  },

  async requestIgnoreBatteryOptimizations(): Promise<void> {
    if (Platform.OS === 'android' && NativeSamPtt?.requestBatteryOptimizationExemption) {
      await NativeSamPtt.requestBatteryOptimizationExemption();
    }
  },

  async getPushRegistration(): Promise<DevicePushRegistration | undefined> {
    try {
      if (Platform.OS === 'android') {
        // Dynamic require keeps @react-native-firebase/messaging isolated from Node test runners
        const messagingMod = require('@react-native-firebase/messaging');
        const messagingFn = messagingMod?.default ?? messagingMod;
        if (typeof messagingFn === 'function') {
          const instance = messagingFn();
          if (typeof instance.hasPermission === 'function') {
            const authStatus = await instance.hasPermission();
            if (authStatus === -1 && typeof instance.requestPermission === 'function') {
              await instance.requestPermission().catch(() => undefined);
            }
          }
          if (typeof instance.getToken === 'function') {
            const fcmToken = await instance.getToken();
            if (typeof fcmToken === 'string' && fcmToken.trim().length > 0) {
              return {
                platform: 'android',
                fcmToken: fcmToken.trim(),
              };
            }
          }
        }
      } else if (Platform.OS === 'ios') {
        return {
          platform: 'ios',
        };
      }
    } catch {
      // Non-fatal if Firebase/Play Services is unavailable on device or simulator
    }
    return undefined;
  },

  triggerHaptic(type: HapticEventType): void {
    try {
      const mapping = {
        ptt_down: Platform.OS === 'ios' ? 'impactHeavy' : 'impactMedium',
        ptt_up: 'impactLight',
        ptt_denied: 'notificationError',
        rx_ping: 'selection',
      } as const;
      HapticFeedback.trigger(mapping[type], {
        enableVibrateFallback: true,
        ignoreAndroidSystemSettings: false,
      });
    } catch {
      // Non-fatal on simulators
    }
  },

  subscribeLockScreenEvents(handlers: {
    onLockScreenPttDown?: () => void;
    onLockScreenPttUp?: () => void;
    onMicAmplitude?: (payload: { rmsDb: number; level: number; bins: number[] }) => void;
    onPushWakeReceived?: (payload: Record<string, string>) => void;
  }): () => void {
    if (!emitter) return () => {};
    const subs = [
      handlers.onLockScreenPttDown
        ? emitter.addListener('SamLockScreenPttDown', handlers.onLockScreenPttDown)
        : null,
      handlers.onLockScreenPttUp
        ? emitter.addListener('SamLockScreenPttUp', handlers.onLockScreenPttUp)
        : null,
      handlers.onMicAmplitude
        ? emitter.addListener('SamMicAmplitude', handlers.onMicAmplitude)
        : null,
      handlers.onPushWakeReceived
        ? emitter.addListener('SamPushWakeReceived', handlers.onPushWakeReceived)
        : null,
    ].filter(Boolean);

    return () => {
      for (const s of subs) {
        s?.remove();
      }
    };
  },
};
