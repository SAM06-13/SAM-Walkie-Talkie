import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { RadioFloorPhase } from '../state/useSamRadioStore';
import { MONO_FONT, TACTICAL_COLORS } from '../theme/tacticalTheme';

interface Props {
  floorPhase: RadioFloorPhase;
  speaker: {
    peerId: string;
    callsign: string;
    avatarDataUri?: string;
  } | null;
  coverageCode: string;
  channelCode: string;
  peerCount: number;
}

export const ActiveSpeakerCard: React.FC<Props> = ({
  floorPhase,
  speaker,
  coverageCode,
  channelCode,
  peerCount,
}) => {
  const isTx = floorPhase === 'TRANSMITTING';
  const isRx = floorPhase === 'RECEIVING';

  const borderColor = isTx
    ? TACTICAL_COLORS.txCrimson
    : isRx
      ? TACTICAL_COLORS.amberLed
      : TACTICAL_COLORS.borderHard;

  return (
    <View style={[styles.card, { borderColor }]}>
      <View style={styles.avatarFrame}>
        {speaker?.avatarDataUri ? (
          <Image source={{ uri: speaker.avatarDataUri }} style={styles.avatarImg} />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.avatarInitials}>
              {(speaker?.callsign ?? 'SAM').slice(0, 2).toUpperCase()}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.infoCol}>
        <Text style={styles.roleLabel}>
          {isTx
            ? 'TRANSMITIENDO AL CANAL'
            : isRx
              ? 'EMISOR ACTIVO EN PANTALLA'
              : 'MODO ESCUCHA CONTINUA'}
        </Text>
        <Text style={styles.speakerName}>
          {speaker ? speaker.callsign : `${coverageCode} // ${channelCode}`}
        </Text>
        <Text style={styles.subLine}>
          {speaker
            ? `COBERTURA ${coverageCode} · CANAL ${channelCode}`
            : `${peerCount} OPERADORES ENLAZADOS EN ESTE CANAL`}
        </Text>
      </View>

      <View
        style={[
          styles.badge,
          isTx && styles.badgeTx,
          isRx && styles.badgeRx,
        ]}
      >
        <Text style={styles.badgeText}>
          {isTx ? 'TX' : isRx ? 'RX' : 'STBY'}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TACTICAL_COLORS.bgPanel,
    borderWidth: 1.5,
    borderRadius: 8,
    padding: 12,
    gap: 12,
  },
  avatarFrame: {
    width: 54,
    height: 54,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.olivePrimary,
    overflow: 'hidden',
    backgroundColor: TACTICAL_COLORS.bgInset,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TACTICAL_COLORS.oliveDim,
  },
  avatarInitials: {
    color: TACTICAL_COLORS.oliveBright,
    fontFamily: MONO_FONT,
    fontSize: 18,
    fontWeight: '800',
  },
  infoCol: {
    flex: 1,
    gap: 3,
  },
  roleLabel: {
    color: TACTICAL_COLORS.textMuted,
    fontFamily: MONO_FONT,
    fontSize: 10,
    letterSpacing: 0.8,
  },
  speakerName: {
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '800',
  },
  subLine: {
    color: TACTICAL_COLORS.textSecondary,
    fontFamily: MONO_FONT,
    fontSize: 10,
  },
  badge: {
    backgroundColor: TACTICAL_COLORS.industrialGray,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
  },
  badgeTx: {
    backgroundColor: TACTICAL_COLORS.txCrimson,
  },
  badgeRx: {
    backgroundColor: TACTICAL_COLORS.amberHot,
  },
  badgeText: {
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
  },
});
