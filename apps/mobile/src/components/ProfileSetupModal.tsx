import { PeerProfile } from '@sam/protocol';
import React, { useEffect, useState } from 'react';
import {
  Image,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { pickAvatarPhoto } from '../services/ProfileStorage';
import { MONO_FONT, TACTICAL_COLORS } from '../theme/tacticalTheme';

interface Props {
  visible: boolean;
  profile: PeerProfile;
  serverUrl: string;
  onSave: (callsign: string, avatarDataUri?: string, serverUrl?: string) => void;
  onClose: () => void;
}

export const ProfileSetupModal: React.FC<Props> = ({
  visible,
  profile,
  serverUrl,
  onSave,
  onClose,
}) => {
  const [callsign, setCallsign] = useState(profile.callsign);
  const [avatar, setAvatar] = useState<string | undefined>(profile.avatarDataUri);
  const [draftServerUrl, setDraftServerUrl] = useState(serverUrl);

  useEffect(() => {
    setCallsign(profile.callsign);
    setAvatar(profile.avatarDataUri);
    setDraftServerUrl(serverUrl);
  }, [visible, profile.callsign, profile.avatarDataUri, serverUrl]);

  const choosePhoto = async (src: 'camera' | 'gallery') => {
    const uri = await pickAvatarPhoto(src);
    if (uri) setAvatar(uri);
  };

  return (
    <Modal visible={visible} animationType="fade" transparent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>PERFIL DE OPERADOR // CACHÉ LOCAL</Text>

          <View style={styles.avatarRow}>
            <View style={styles.avatarBox}>
              {avatar ? (
                <Image source={{ uri: avatar }} style={styles.avatarImg} />
              ) : (
                <Text style={styles.placeholderText}>FOTO</Text>
              )}
            </View>
            <View style={styles.photoBtns}>
              <TouchableOpacity style={styles.photoBtn} onPress={() => void choosePhoto('camera')}>
                <Text style={styles.photoBtnText}>TOMAR FOTO (CÁMARA)</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.photoBtn} onPress={() => void choosePhoto('gallery')}>
                <Text style={styles.photoBtnText}>ELEGIR DE GALERÍA</Text>
              </TouchableOpacity>
            </View>
          </View>

          <Text style={styles.label}>INDICATIVO / ALIAS DEL OPERADOR</Text>
          <TextInput
            value={callsign}
            onChangeText={setCallsign}
            maxLength={20}
            autoCapitalize="characters"
            placeholder="EJ: SAM-ALFA"
            placeholderTextColor={TACTICAL_COLORS.textMuted}
            style={styles.input}
          />

          <Text style={styles.label}>SERVIDOR DE SEÑALIZACIÓN (WSS / WS)</Text>
          <TextInput
            value={draftServerUrl}
            onChangeText={setDraftServerUrl}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="wss://ptt.tudominio.com/ws"
            placeholderTextColor={TACTICAL_COLORS.textMuted}
            style={styles.input}
          />

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelText}>CERRAR</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.saveBtn}
              onPress={() => {
                onSave(callsign, avatar, draftServerUrl);
                onClose();
              }}
            >
              <Text style={styles.saveText}>GUARDAR PERFIL</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: TACTICAL_COLORS.bgPanel,
    borderWidth: 1.5,
    borderColor: TACTICAL_COLORS.olivePrimary,
    borderRadius: 10,
    padding: 16,
    gap: 12,
  },
  title: {
    color: TACTICAL_COLORS.amberLed,
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '900',
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarBox: {
    width: 72,
    height: 72,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: TACTICAL_COLORS.borderHard,
    backgroundColor: TACTICAL_COLORS.bgInset,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  placeholderText: {
    color: TACTICAL_COLORS.textMuted,
    fontFamily: MONO_FONT,
    fontSize: 11,
  },
  photoBtns: {
    flex: 1,
    gap: 8,
  },
  photoBtn: {
    backgroundColor: TACTICAL_COLORS.bgInset,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  photoBtnText: {
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
  },
  label: {
    color: TACTICAL_COLORS.textSecondary,
    fontFamily: MONO_FONT,
    fontSize: 10,
  },
  input: {
    backgroundColor: TACTICAL_COLORS.blackHole,
    borderWidth: 1,
    borderColor: TACTICAL_COLORS.borderHard,
    color: TACTICAL_COLORS.textPrimary,
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '800',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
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
  },
  saveBtn: {
    backgroundColor: TACTICAL_COLORS.olivePrimary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 6,
  },
  saveText: {
    color: TACTICAL_COLORS.blackHole,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
  },
});
