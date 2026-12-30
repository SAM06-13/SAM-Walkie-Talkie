import AsyncStorage from '@react-native-async-storage/async-storage';
import { PeerProfile } from '@sam/protocol';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';

const PROFILE_KEY = '@sam/operator_profile_v1';
const RADIO_PREFS_KEY = '@sam/radio_channel_prefs_v1';
const SERVER_URL_KEY = '@sam/signaling_server_url_v1';

export const DEFAULT_SIGNALING_SERVER_URL = 'wss://sam-walkie-talkie-signaling.onrender.com/ws';

const OBSOLETE_SIGNALING_HOSTS = [
  'ptt.samwalkie.example',
  '.app.lhr.life',
  '.trycloudflare.com',
];

function isObsoleteServerUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return OBSOLETE_SIGNALING_HOSTS.some((suffix) => lower.includes(suffix));
}

function normalizeServerUrl(raw: string): string | null {
  let cleaned = raw.trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('https://')) {
    cleaned = `wss://${cleaned.slice('https://'.length)}`;
  } else if (cleaned.startsWith('http://')) {
    cleaned = `ws://${cleaned.slice('http://'.length)}`;
  }
  if (!cleaned.startsWith('wss://') && !cleaned.startsWith('ws://')) {
    return null;
  }
  // Ensure bare host URLs include the /ws signaling path expected by backend
  const schemeEnd = cleaned.indexOf('://') + 3;
  const pathStart = cleaned.indexOf('/', schemeEnd);
  if (pathStart === -1) {
    return `${cleaned}/ws`;
  }
  if (pathStart === cleaned.length - 1) {
    return `${cleaned}ws`;
  }
  return cleaned;
}

export interface StoredRadioPrefs {
  coverageId: string;
  channelId: string;
  channelPasscode?: string;
}

export async function loadServerUrl(): Promise<string> {
  try {
    const raw = await AsyncStorage.getItem(SERVER_URL_KEY);
    if (raw) {
      if (isObsoleteServerUrl(raw)) {
        await AsyncStorage.setItem(SERVER_URL_KEY, DEFAULT_SIGNALING_SERVER_URL).catch(() => undefined);
        return DEFAULT_SIGNALING_SERVER_URL;
      }
      const normalized = normalizeServerUrl(raw);
      if (normalized) {
        return normalized;
      }
    }
  } catch {
    // Fallback
  }
  return DEFAULT_SIGNALING_SERVER_URL;
}

export async function saveServerUrl(url: string): Promise<string> {
  const safe = normalizeServerUrl(url) ?? DEFAULT_SIGNALING_SERVER_URL;
  await AsyncStorage.setItem(SERVER_URL_KEY, safe);
  return safe;
}

function generateLocalPeerId(): string {
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `OP-${ts}-${rand}`;
}

export async function loadOrCreateOperatorProfile(): Promise<PeerProfile> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PeerProfile;
      if (parsed.peerId && parsed.callsign) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean profile
  }

  const initial: PeerProfile = {
    peerId: generateLocalPeerId(),
    callsign: `SAM-${Math.floor(100 + Math.random() * 899)}`,
  };
  await saveOperatorProfile(initial);
  return initial;
}

export async function saveOperatorProfile(profile: PeerProfile): Promise<void> {
  const safe: PeerProfile = {
    peerId: profile.peerId,
    callsign: profile.callsign.trim().toUpperCase().slice(0, 20) || 'SAM-UNIT',
    // Keep lightweight cached data URI <= 24 KB so WSS presence sync & FCM wake payloads stay crisp
    avatarDataUri:
      profile.avatarDataUri && profile.avatarDataUri.length <= 24_000
        ? profile.avatarDataUri
        : undefined,
  };
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(safe));
}

export async function loadRadioPrefs(): Promise<StoredRadioPrefs> {
  try {
    const raw = await AsyncStorage.getItem(RADIO_PREFS_KEY);
    if (raw) {
      return JSON.parse(raw) as StoredRadioPrefs;
    }
  } catch {
    // Use default tactical channel
  }
  return {
    coverageId: 'COV-AUTO-GLOBAL',
    channelId: 'CH-ALPHA-01',
  };
}

export async function saveRadioPrefs(prefs: StoredRadioPrefs): Promise<void> {
  await AsyncStorage.setItem(RADIO_PREFS_KEY, JSON.stringify(prefs));
}

/**
 * Picks or captures a lightweight operator avatar (160x160 JPEG quality 0.55)
 * encoded directly for instant local cache, WSS peer sharing, and lock-screen display.
 */
export async function pickAvatarPhoto(source: 'camera' | 'gallery'): Promise<string | null> {
  const opts = {
    mediaType: 'photo' as const,
    maxWidth: 160,
    maxHeight: 160,
    quality: 0.5 as const,
    includeBase64: true,
    cameraType: 'front' as const,
  };

  const res =
    source === 'camera' ? await launchCamera(opts) : await launchImageLibrary(opts);

  if (res.didCancel || res.errorMessage || !res.assets?.length) {
    return null;
  }
  const asset = res.assets[0];
  if (asset?.base64) {
    const mime = asset.type || 'image/jpeg';
    const dataUri = `data:${mime};base64,${asset.base64}`;
    if (dataUri.length <= 24_000) {
      return dataUri;
    }
  }
  return asset?.uri ?? null;
}
