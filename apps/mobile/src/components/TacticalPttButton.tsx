import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RadioFloorPhase } from '../state/useSamRadioStore';
import { MONO_FONT, TACTICAL_COLORS } from '../theme/tacticalTheme';

interface Props {
  floorPhase: RadioFloorPhase;
  disabled?: boolean;
  compact?: boolean;
  onPressIn: () => void;
  onPressOut: () => void;
}

/**
 * Large military rugged Push-to-Talk trigger.
 * Press-and-hold acquires atomic floor control; release emits Roger Beep and drops floor.
 */
export const TacticalPttButton: React.FC<Props> = ({
  floorPhase,
  disabled = false,
  compact = false,
  onPressIn,
  onPressOut,
}) => {
  const isTx = floorPhase === 'TRANSMITTING';
  const isReq = floorPhase === 'REQUESTING';
  const isRx = floorPhase === 'RECEIVING';

  const ringColor = isTx
    ? TACTICAL_COLORS.txCrimson
    : isReq
      ? TACTICAL_COLORS.amberLed
      : isRx
        ? TACTICAL_COLORS.industrialGray
        : TACTICAL_COLORS.oliveBright;

  const coreBg = isTx
    ? TACTICAL_COLORS.txCrimsonGlow
    : isReq
      ? '#3D2B07'
      : TACTICAL_COLORS.bgElevated;

  const mainLabel = isTx
    ? 'TRANSMITIENDO'
    : isReq
      ? 'SOLICITANDO TURNO...'
      : isRx
        ? 'CANAL OCUPADO (RX)'
        : 'PULSAR PARA HABLAR';

  const subLabel = isTx
    ? 'SUELTE PARA TERMINAR (ROGER)'
    : isRx
      ? 'ESCUCHANDO EN VIVO · HALF-DUPLEX'
      : 'MANTENER PRESIONADO · PTT';

  return (
    <View style={styles.outerWrap}>
      <Pressable
        disabled={disabled}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={({ pressed }) => [
          styles.bezel,
          compact && styles.bezelCompact,
          { borderColor: ringColor, backgroundColor: coreBg },
          pressed && styles.bezelPressed,
        ]}
      >
        <View style={[styles.innerRing, { borderColor: ringColor }]}>
          <Text style={[styles.micGlyph, { color: ringColor }]}>
            {isTx ? '(( TX ))' : isRx ? '[ RX ]' : '[ PTT ]'}
          </Text>
          <Text style={styles.mainText}>{mainLabel}</Text>
          <Text style={styles.subText}>{subLabel}</Text>
        </View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bezel: {
    width: 210,
    height: 210,
    borderRadius: 105,
    borderWidth: 5,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.7,
    shadowRadius: 12,
    elevation: 10,
  },
  bezelCompact: {
    width: 156,
    height: 156,
    borderRadius: 78,
    borderWidth: 4,
    padding: 8,
  },
  bezelPressed: {
    transform: [{ scale: 0.96 }],
  },
  innerRing: {
    width: '100%',
    height: '100%',
    borderRadius: 95,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    gap: 6,
  },
  micGlyph: {
    fontFamily: MONO_FONT,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  mainText: {
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.8,
  },
  subText: {
    color: TACTICAL_COLORS.textSecondary,
    fontFamily: MONO_FONT,
    fontSize: 9,
    textAlign: 'center',
    letterSpacing: 0.6,
  },
});
