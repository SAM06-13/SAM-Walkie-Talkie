import React from 'react';
import { Image, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LiveVoiceTracker } from '../components/LiveVoiceTracker';
import { TacticalPttButton } from '../components/TacticalPttButton';
import { RadioAppState } from '../state/useSamRadioStore';
import { MONO_FONT, TACTICAL_COLORS } from '../theme/tacticalTheme';

interface Props {
  state: RadioAppState;
  onPressPtt: () => void;
  onReleasePtt: () => void;
  onExitLockOverlay: () => void;
}

/**
 * Lock-Screen Tactical Overlay UI:
 * Rendered over Android lock screen (via LockScreenPttActivity) or previewed from HUD.
 * Displays the active speaker's photo, callsign, live voice waveform tracker,
 * and a direct Hold-to-Talk microphone trigger without unlocking the device.
 */
export const LockScreenMirrorScreen: React.FC<Props> = ({
  state,
  onPressPtt,
  onReleasePtt,
  onExitLockOverlay,
}) => {
  const displaySpeaker = state.activeSpeaker ?? {
    peerId: state.profile.peerId,
    callsign: state.profile.callsign,
    avatarDataUri: state.profile.avatarDataUri,
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.topBanner}>
        <Text style={styles.lockTag}>MODO PANTALLA BLOQUEADA // SAM PTT</Text>
        <TouchableOpacity style={styles.closeBtn} onPress={onExitLockOverlay}>
          <Text style={styles.closeText}>CONSOLA</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.senderHero}>
        <View style={styles.avatarRing}>
          {displaySpeaker.avatarDataUri ? (
            <Image source={{ uri: displaySpeaker.avatarDataUri }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.initials}>{displaySpeaker.callsign.slice(0, 2)}</Text>
            </View>
          )}
        </View>
        <Text style={styles.senderName}>{displaySpeaker.callsign}</Text>
        <Text style={styles.channelLine}>
          {state.coverageId} // {state.channelId} · {state.telemetry.encryptionProtocol}
        </Text>
      </View>

      <View style={styles.trackerBox}>
        <LiveVoiceTracker bins={state.waveformBins} floorPhase={state.floorPhase} />
      </View>

      <View style={styles.replyStage}>
        <TacticalPttButton
          floorPhase={state.floorPhase}
          compact
          onPressIn={onPressPtt}
          onPressOut={onReleasePtt}
        />
        <Text style={styles.hint}>
          PRESIONE Y MANTENGA EL MICRÓFONO PARA RESPONDER DIRECTO SIN DESBLOQUEAR
        </Text>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#050705',
    padding: 18,
    justifyContent: 'space-between',
  },
  topBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lockTag: {
    color: TACTICAL_COLORS.amberLed,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
  },
  closeBtn: {
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
  },
  closeText: {
    color: TACTICAL_COLORS.textSecondary,
    fontFamily: MONO_FONT,
    fontSize: 10,
  },
  senderHero: {
    alignItems: 'center',
    gap: 10,
  },
  avatarRing: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 3,
    borderColor: TACTICAL_COLORS.amberLed,
    overflow: 'hidden',
    backgroundColor: TACTICAL_COLORS.bgPanel,
  },
  avatar: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TACTICAL_COLORS.oliveDim,
  },
  initials: {
    color: TACTICAL_COLORS.oliveBright,
    fontFamily: MONO_FONT,
    fontSize: 34,
    fontWeight: '900',
  },
  senderName: {
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 22,
    fontWeight: '900',
  },
  channelLine: {
    color: TACTICAL_COLORS.oliveBright,
    fontFamily: MONO_FONT,
    fontSize: 11,
  },
  trackerBox: {
    marginVertical: 8,
  },
  replyStage: {
    alignItems: 'center',
    gap: 12,
    paddingBottom: 12,
  },
  hint: {
    color: TACTICAL_COLORS.textMuted,
    fontFamily: MONO_FONT,
    fontSize: 10,
    textAlign: 'center',
    lineHeight: 15,
  },
});
