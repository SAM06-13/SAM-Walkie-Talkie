import * as NetInfo from '@react-native-community/netinfo';
import { NetworkTransportType } from '@sam/protocol';

export function classifyNetInfoState(state: NetInfo.NetInfoState): NetworkTransportType {
  if (!state.isConnected) return 'UNKNOWN';
  if (state.type === 'wifi' || state.type === 'ethernet') return 'WIFI';
  if (state.type === 'cellular') {
    const gen = state.details?.cellularGeneration;
    if (gen === '5g') return '5G';
    if (gen === '4g') return '4G_LTE';
    if (gen === '3g') return '3G';
    if (gen === '2g') return '2G_EDGE';
  }
  return 'UNKNOWN';
}

/**
 * Watches Wi-Fi ↔ 2G/3G/4G/5G transitions so WebRTC immediately initiates ICE restart
 * and adjusts Opus target bitrate without dropping the tactical channel.
 */
export function startNetworkMonitor(
  onChange: (networkType: NetworkTransportType, isConnected: boolean) => void
): () => void {
  let lastKey = '';

  const handleState = (state: NetInfo.NetInfoState) => {
    const transport = classifyNetInfoState(state);
    const connected = Boolean(state.isConnected);
    const key = `${connected}:${transport}`;
    if (key !== lastKey) {
      lastKey = key;
      onChange(transport, connected);
    }
  };

  void NetInfo.fetch().then(handleState);
  return NetInfo.addEventListener(handleState);
}
