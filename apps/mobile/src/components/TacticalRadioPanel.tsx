import { PeerPresence } from '@sam/protocol';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MONO_FONT, TACTICAL_COLORS } from '../theme/tacticalTheme';

interface Props {
  peers: PeerPresence[];
  localPeerId: string;
}

export const TacticalRadioPanel: React.FC<Props> = ({ peers, localPeerId }) => {
  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>UNIDADES ACTIVAS EN ESTE CANAL ({peers.length})</Text>
        <Text style={styles.halfDuplexTag}>HALF-DUPLEX</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.list}>
        {peers.map((peer) => {
          const isSelf = peer.peerId === localPeerId;
          return (
            <View
              key={peer.peerId}
              style={[
                styles.peerChip,
                peer.isTransmitting && styles.peerTx,
              ]}
            >
              <View style={[styles.dot, peer.isTransmitting ? styles.dotTx : styles.dotIdle]} />
              <Text style={styles.peerName}>
                {peer.callsign}{isSelf ? ' (TÚ)' : ''}
              </Text>
              <Text style={styles.peerNet}>{peer.networkType}</Text>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  panel: {
    backgroundColor: TACTICAL_COLORS.bgPanel,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderSubtle,
    borderRadius: 8,
    padding: 10,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heading: {
    color: TACTICAL_COLORS.textSecondary,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
  },
  halfDuplexTag: {
    color: TACTICAL_COLORS.oliveBright,
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '800',
  },
  list: {
    gap: 8,
  },
  peerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TACTICAL_COLORS.bgInset,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
    borderRadius: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 6,
  },
  peerTx: {
    borderColor: TACTICAL_COLORS.txCrimson,
    backgroundColor: TACTICAL_COLORS.txCrimsonGlow,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  dotIdle: {
    backgroundColor: TACTICAL_COLORS.oliveBright,
  },
  dotTx: {
    backgroundColor: TACTICAL_COLORS.txCrimson,
  },
  peerName: {
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
  },
  peerNet: {
    color: TACTICAL_COLORS.textMuted,
    fontFamily: MONO_FONT,
    fontSize: 9,
  },
});
