import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RadioFloorPhase } from '../state/useSamRadioStore';
import { MONO_FONT, TACTICAL_COLORS } from '../theme/tacticalTheme';

interface Props {
  bins: number[];
  floorPhase: RadioFloorPhase;
  compact?: boolean;
}

/**
 * Real-time tactical voice amplitude tracker (16 bars) rendered in matte LED style
 * both on the console screen and on the Lock-Screen reply overlay.
 */
export const LiveVoiceTracker: React.FC<Props> = ({ bins, floorPhase, compact = false }) => {
  const isTx = floorPhase === 'TRANSMITTING';
  const isRx = floorPhase === 'RECEIVING';
  const barColor = isTx
    ? TACTICAL_COLORS.txCrimson
    : isRx
      ? TACTICAL_COLORS.amberLed
      : TACTICAL_COLORS.industrialGray;

  const statusText = isTx
    ? 'TX AUDIO EN VIVO // CANAL BLOQUEADO PARA TRANSMISIÓN'
    : isRx
      ? 'RX ENTRANTE EN VIVO // AUDIO DESENCRIPTADO'
      : 'SQUELCH SILENCIOSO // CANAL DESPEJADO';

  return (
    <View style={[styles.wrapper, compact && styles.wrapperCompact]}>
      <View style={styles.barsRow}>
        {bins.map((val, idx) => {
          const heightPct = Math.round(Math.max(0.1, Math.min(1, val)) * 100);
          return (
            <View key={idx} style={[styles.barTrack, compact && styles.barTrackCompact]}>
              <View
                style={[
                  styles.barFill,
                  {
                    height: `${heightPct}%`,
                    backgroundColor: barColor,
                    opacity: isTx || isRx ? 0.95 : 0.45,
                  },
                ]}
              />
            </View>
          );
        })}
      </View>
      <Text style={[styles.statusCaption, isTx && styles.txText, isRx && styles.rxText]}>
        {statusText}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: TACTICAL_COLORS.blackHole,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  wrapperCompact: {
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
    gap: 4,
  },
  barTrack: {
    flex: 1,
    height: 44,
    backgroundColor: '#131713',
    borderRadius: 2,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barTrackCompact: {
    height: 32,
  },
  barFill: {
    width: '100%',
    borderRadius: 2,
  },
  statusCaption: {
    color: TACTICAL_COLORS.textMuted,
    fontFamily: MONO_FONT,
    fontSize: 10,
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  txText: {
    color: TACTICAL_COLORS.txCrimson,
    fontWeight: '700',
  },
  rxText: {
    color: TACTICAL_COLORS.amberLed,
    fontWeight: '700',
  },
});
