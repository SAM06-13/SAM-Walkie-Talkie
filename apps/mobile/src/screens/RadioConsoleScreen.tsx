import React, { useState } from 'react';
import { SafeAreaView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { ActiveSpeakerCard } from '../components/ActiveSpeakerCard';
import { CoverageChannelSelector } from '../components/CoverageChannelSelector';
import { LiveVoiceTracker } from '../components/LiveVoiceTracker';
import { ProfileSetupModal } from '../components/ProfileSetupModal';
import { TacticalHudHeader } from '../components/TacticalHudHeader';
import { TacticalPttButton } from '../components/TacticalPttButton';
import { TacticalRadioPanel } from '../components/TacticalRadioPanel';
import { RadioAppState } from '../state/useSamRadioStore';
import { MONO_FONT, TACTICAL_COLORS } from '../theme/tacticalTheme';

interface Props {
  state: RadioAppState;
  onPressPtt: () => void;
  onReleasePtt: () => void;
  onSelectChannel: (coverageId: string, channelId: string, passcode: string) => void;
  onSaveProfile: (callsign: string, avatarDataUri?: string, serverUrl?: string) => void;
  onOpenLockPreview: () => void;
}

export const RadioConsoleScreen: React.FC<Props> = ({
  state,
  onPressPtt,
  onReleasePtt,
  onSelectChannel,
  onSaveProfile,
  onOpenLockPreview,
}) => {
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor={TACTICAL_COLORS.bgMatte} />
      <View style={styles.container}>
        <TacticalHudHeader
          callsign={state.profile.callsign}
          connectionStatus={state.connectionStatus}
          telemetry={state.telemetry}
          onOpenProfile={() => setProfileModalOpen(true)}
          onOpenLockPreview={onOpenLockPreview}
        />

        <CoverageChannelSelector
          coverageId={state.coverageId}
          channelId={state.channelId}
          channelPasscode={state.channelPasscode}
          onSelect={onSelectChannel}
        />

        <ActiveSpeakerCard
          floorPhase={state.floorPhase}
          speaker={state.activeSpeaker}
          coverageCode={state.coverageId}
          channelCode={state.channelId}
          peerCount={state.peers.length}
        />

        <LiveVoiceTracker bins={state.waveformBins} floorPhase={state.floorPhase} />

        {state.lastError ? (
          <View style={styles.alertStrip}>
            <Text style={styles.alertText}>{state.lastError}</Text>
          </View>
        ) : null}

        <View style={styles.pttStage}>
          <TacticalPttButton
            floorPhase={state.floorPhase}
            onPressIn={onPressPtt}
            onPressOut={onReleasePtt}
          />
        </View>

        <TacticalRadioPanel peers={state.peers} localPeerId={state.profile.peerId} />

        <ProfileSetupModal
          visible={profileModalOpen}
          profile={state.profile}
          serverUrl={state.serverUrl}
          onSave={onSaveProfile}
          onClose={() => setProfileModalOpen(false)}
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: TACTICAL_COLORS.bgMatte,
  },
  container: {
    flex: 1,
    backgroundColor: TACTICAL_COLORS.bgMatte,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  alertStrip: {
    backgroundColor: '#3A2306',
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.amberLed,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  alertText: {
    color: TACTICAL_COLORS.amberLed,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  pttStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 220,
  },
});
