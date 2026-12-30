import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { RadioTelemetryState } from '../state/useSamRadioStore';
import { SignalingConnectionStatus } from '../services/SignalingClient';
import { MONO_FONT, TACTICAL_COLORS } from '../theme/tacticalTheme';

interface Props {
  callsign: string;
  connectionStatus: SignalingConnectionStatus;
  telemetry: RadioTelemetryState;
  onOpenProfile: () => void;
  onOpenLockPreview: () => void;
}

export const TacticalHudHeader: React.FC<Props> = ({
  callsign,
  connectionStatus,
  telemetry,
  onOpenProfile,
  onOpenLockPreview,
}) => {
  const isOnline = connectionStatus === 'CONNECTED';
  const statusColor = isOnline
    ? TACTICAL_COLORS.oliveBright
    : connectionStatus === 'CONNECTING'
      ? TACTICAL_COLORS.amberLed
      : TACTICAL_COLORS.txCrimson;

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <View style={styles.brandBlock}>
          <View style={[styles.ledDot, { backgroundColor: statusColor }]} />
          <Text style={styles.brandTitle}>SAM // TACTICAL PTT</Text>
        </View>
        <View style={styles.actionsRow}>
          <TouchableOpacity style={styles.hudChip} onPress={onOpenLockPreview}>
            <Text style={styles.hudChipText}>LOCK UI</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.profileChip} onPress={onOpenProfile}>
            <Text style={styles.profileChipText}>{callsign}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.metricsGrid}>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>RED</Text>
          <Text style={styles.metricValue}>{telemetry.networkType}</Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>LATENCIA</Text>
          <Text style={[styles.metricValue, telemetry.rttMs > 280 && styles.warnText]}>
            {telemetry.rttMs > 0 ? `${telemetry.rttMs}ms` : '--'}
          </Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>OPUS</Text>
          <Text style={styles.metricValue}>
            {Math.round(telemetry.activeBitrateBps / 1000)}kbps
          </Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>BAT</Text>
          <Text style={styles.metricValue}>{telemetry.batteryPct}%</Text>
        </View>
        <View style={[styles.metricCell, styles.cryptoCell]}>
          <Text style={styles.metricLabel}>CIFRADO</Text>
          <Text style={styles.cryptoValue}>DTLS-SRTP</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: TACTICAL_COLORS.bgPanel,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
    borderRadius: 8,
    padding: 10,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ledDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  brandTitle: {
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  hudChip: {
    backgroundColor: TACTICAL_COLORS.bgInset,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  hudChipText: {
    color: TACTICAL_COLORS.textSecondary,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
  },
  profileChip: {
    backgroundColor: TACTICAL_COLORS.oliveDim,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.olivePrimary,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 4,
  },
  profileChipText: {
    color: TACTICAL_COLORS.oliveBright,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
  },
  metricsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: TACTICAL_COLORS.borderSubtle,
    paddingTop: 8,
  },
  metricCell: {
    alignItems: 'flex-start',
  },
  cryptoCell: {
    alignItems: 'flex-end',
  },
  metricLabel: {
    color: TACTICAL_COLORS.textMuted,
    fontFamily: MONO_FONT,
    fontSize: 9,
    letterSpacing: 0.8,
  },
  metricValue: {
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
  },
  warnText: {
    color: TACTICAL_COLORS.amberLed,
  },
  cryptoValue: {
    color: TACTICAL_COLORS.amberLed,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
  },
});
