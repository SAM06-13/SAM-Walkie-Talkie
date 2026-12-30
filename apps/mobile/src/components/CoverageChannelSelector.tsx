import {
  CLOSED_CHANNEL_PRESETS,
  COVERAGE_PRESETS,
  findCoveragePreset,
} from '@sam/protocol';
import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MONO_FONT, TACTICAL_COLORS } from '../theme/tacticalTheme';

interface Props {
  coverageId: string;
  channelId: string;
  channelPasscode: string;
  onSelect: (coverageId: string, channelId: string, passcode: string) => void;
}

/**
 * Coverage & Closed-Channel Selector:
 * Ensures operators only communicate with peers connected on the exact same
 * coverage/carrier/network profile and closed channel (+ optional tactical PIN).
 */
export const CoverageChannelSelector: React.FC<Props> = ({
  coverageId,
  channelId,
  channelPasscode,
  onSelect,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [draftCoverage, setDraftCoverage] = useState(coverageId);
  const [draftChannel, setDraftChannel] = useState(channelId);
  const [customCoverage, setCustomCoverage] = useState('');
  const [customChannel, setCustomChannel] = useState('');
  const [draftPasscode, setDraftPasscode] = useState(channelPasscode);

  const activeCoverage = findCoveragePreset(coverageId);
  const activeChannel = CLOSED_CHANNEL_PRESETS.find((c) => c.id === channelId || c.code === channelId);

  const applySelection = () => {
    const finalCov = customCoverage.trim() ? customCoverage.trim() : draftCoverage;
    const finalChan = customChannel.trim() ? customChannel.trim() : draftChannel;
    onSelect(finalCov, finalChan, draftPasscode.trim());
    setModalOpen(false);
  };

  return (
    <>
      <TouchableOpacity style={styles.selectorBar} onPress={() => setModalOpen(true)}>
        <View style={styles.selectorCol}>
          <Text style={styles.barLabel}>COBERTURA / PROVEEDOR</Text>
          <Text style={styles.barValue}>
            {activeCoverage ? `${activeCoverage.code} · ${activeCoverage.provider}` : coverageId}
          </Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.selectorCol}>
          <Text style={styles.barLabel}>CANAL CERRADO</Text>
          <Text style={styles.barChannelValue}>
            {activeChannel ? `${activeChannel.code} (${activeChannel.frequencyDisplay})` : channelId}
            {channelPasscode ? ' [PIN]' : ''}
          </Text>
        </View>
        <Text style={styles.editTag}>CAMBIAR</Text>
      </TouchableOpacity>

      <Modal visible={modalOpen} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>SELECTOR DE COBERTURA Y CANAL CERRADO</Text>
            <Text style={styles.modalSubtitle}>
              El audio y señalización se aíslan estrictamente a usuarios en esta misma cobertura y canal.
            </Text>

            <ScrollView style={styles.scrollBody}>
              <Text style={styles.sectionHeading}>1. RED / PROVEEDOR DE COBERTURA</Text>
              {COVERAGE_PRESETS.map((cov) => {
                const selected = draftCoverage === cov.id && !customCoverage.trim();
                return (
                  <TouchableOpacity
                    key={cov.id}
                    style={[styles.optionCard, selected && styles.optionSelected]}
                    onPress={() => {
                      setDraftCoverage(cov.id);
                      setCustomCoverage('');
                    }}
                  >
                    <View style={styles.optionHeader}>
                      <Text style={styles.optionTitle}>{cov.code} — {cov.label}</Text>
                      <Text style={styles.optionMeta}>{Math.round(cov.recommendedBitrateBps / 1000)} kbps</Text>
                    </View>
                    <Text style={styles.optionDesc}>{cov.provider} · {cov.description}</Text>
                  </TouchableOpacity>
                );
              })}

              <Text style={styles.inputLabel}>O CÓDIGO DE COBERTURA PERSONALIZADO:</Text>
              <TextInput
                value={customCoverage}
                onChangeText={setCustomCoverage}
                placeholder="EJ: STARLINK-OPS / RED-PRIVADA-01"
                placeholderTextColor={TACTICAL_COLORS.textMuted}
                style={styles.input}
                autoCapitalize="characters"
              />

              <Text style={styles.sectionHeading}>2. CANAL CERRADO</Text>
              {CLOSED_CHANNEL_PRESETS.map((ch) => {
                const selected = draftChannel === ch.id && !customChannel.trim();
                return (
                  <TouchableOpacity
                    key={ch.id}
                    style={[styles.optionCard, selected && styles.optionSelected]}
                    onPress={() => {
                      setDraftChannel(ch.id);
                      setCustomChannel('');
                    }}
                  >
                    <View style={styles.optionHeader}>
                      <Text style={styles.optionTitle}>{ch.code} — {ch.name}</Text>
                      <Text style={styles.optionMeta}>{ch.frequencyDisplay}</Text>
                    </View>
                    <Text style={styles.optionDesc}>SEGURIDAD: {ch.securityTag}</Text>
                  </TouchableOpacity>
                );
              })}

              <Text style={styles.inputLabel}>O CANAL PERSONALIZADO:</Text>
              <TextInput
                value={customChannel}
                onChangeText={setCustomChannel}
                placeholder="EJ: ESCUADRA-ZULU-9"
                placeholderTextColor={TACTICAL_COLORS.textMuted}
                style={styles.input}
                autoCapitalize="characters"
              />

              <Text style={styles.inputLabel}>CLAVE / PIN DE CANAL CERRADO (OPCIONAL):</Text>
              <TextInput
                value={draftPasscode}
                onChangeText={setDraftPasscode}
                placeholder="Dejar vacío para canal abierto del grupo"
                placeholderTextColor={TACTICAL_COLORS.textMuted}
                style={styles.input}
                secureTextEntry
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalOpen(false)}>
                <Text style={styles.cancelText}>CANCELAR</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.applyBtn} onPress={applySelection}>
                <Text style={styles.applyText}>SINTONIZAR CANAL</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  selectorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TACTICAL_COLORS.bgInset,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
    borderRadius: 8,
    padding: 10,
    gap: 10,
  },
  selectorCol: {
    flex: 1,
    gap: 2,
  },
  divider: {
    width: 1,
    height: 28,
    backgroundColor: TACTICAL_COLORS.borderHard,
  },
  barLabel: {
    color: TACTICAL_COLORS.textMuted,
    fontFamily: MONO_FONT,
    fontSize: 9,
  },
  barValue: {
    color: TACTICAL_COLORS.oliveBright,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
  },
  barChannelValue: {
    color: TACTICAL_COLORS.amberLed,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
  },
  editTag: {
    color: TACTICAL_COLORS.textPrimary,
    backgroundColor: TACTICAL_COLORS.industrialGray,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 4,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    maxHeight: '88%',
    backgroundColor: TACTICAL_COLORS.bgPanel,
    borderWidth: 1.5,
    borderColor: TACTICAL_COLORS.olivePrimary,
    borderRadius: 10,
    padding: 14,
    gap: 10,
  },
  modalTitle: {
    color: TACTICAL_COLORS.amberLed,
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '900',
  },
  modalSubtitle: {
    color: TACTICAL_COLORS.textSecondary,
    fontFamily: MONO_FONT,
    fontSize: 11,
  },
  scrollBody: {
    maxHeight: 430,
  },
  sectionHeading: {
    color: TACTICAL_COLORS.oliveBright,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 6,
  },
  optionCard: {
    backgroundColor: TACTICAL_COLORS.bgInset,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderSubtle,
    borderRadius: 6,
    padding: 10,
    marginBottom: 6,
    gap: 3,
  },
  optionSelected: {
    borderColor: TACTICAL_COLORS.amberLed,
    backgroundColor: '#212618',
  },
  optionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  optionTitle: {
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
  },
  optionMeta: {
    color: TACTICAL_COLORS.amberLed,
    fontFamily: MONO_FONT,
    fontSize: 10,
  },
  optionDesc: {
    color: TACTICAL_COLORS.textMuted,
    fontFamily: MONO_FONT,
    fontSize: 10,
  },
  inputLabel: {
    color: TACTICAL_COLORS.textSecondary,
    fontFamily: MONO_FONT,
    fontSize: 10,
    marginTop: 8,
    marginBottom: 4,
  },
  input: {
    backgroundColor: TACTICAL_COLORS.blackHole,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 12,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 6,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingTop: 6,
  },
  cancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
  },
  cancelText: {
    color: TACTICAL_COLORS.textSecondary,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
  },
  applyBtn: {
    backgroundColor: TACTICAL_COLORS.olivePrimary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 6,
  },
  applyText: {
    color: TACTICAL_COLORS.blackHole,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
  },
});
