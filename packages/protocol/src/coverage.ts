export type NetworkTransportType = 'WIFI' | '5G' | '4G_LTE' | '3G' | '2G_EDGE' | 'UNKNOWN';

export interface CoverageNetworkPreset {
  id: string;
  code: string;
  label: string;
  provider: string;
  description: string;
  recommendedBitrateBps: number;
  maxBitrateBps: number;
  minBitrateBps: number;
  preferTcpTurnFallback: boolean;
}

export interface ClosedChannelPreset {
  id: string;
  code: string;
  name: string;
  frequencyDisplay: string;
  securityTag: string;
  requiresPasscode: boolean;
}

/**
 * Predefined coverage/provider profiles. Users can select a specific carrier/coverage zone
 * so they communicate strictly with peers operating in the same coverage profile and closed channel.
 */
export const COVERAGE_PRESETS: readonly CoverageNetworkPreset[] = [
  {
    id: 'COV-AUTO-GLOBAL',
    code: 'AUTO-LINK',
    label: 'Enlace Multi-Red Adaptativo',
    provider: 'MULTI-CARRIER / WI-FI',
    description: 'Ajuste dinámico Opus 16–32 kbps con cambio transparente Wi-Fi ↔ Datos Móviles',
    recommendedBitrateBps: 24000,
    maxBitrateBps: 32000,
    minBitrateBps: 16000,
    preferTcpTurnFallback: false,
  },
  {
    id: 'COV-CLARO-TAC',
    code: 'CLARO-TAC',
    label: 'Cobertura Claro Móvil',
    provider: 'CLARO 2G/3G/4G/5G',
    description: 'Aislamiento para operadores en red móvil Claro con FEC reforzado',
    recommendedBitrateBps: 20000,
    maxBitrateBps: 28000,
    minBitrateBps: 16000,
    preferTcpTurnFallback: true,
  },
  {
    id: 'COV-MOVISTAR-OPS',
    code: 'MOV-OPS',
    label: 'Cobertura Movistar Datos',
    provider: 'MOVISTAR 2G/3G/4G/5G',
    description: 'Canal dedicado para flota en cobertura Movistar con TURN TLS 443',
    recommendedBitrateBps: 20000,
    maxBitrateBps: 28000,
    minBitrateBps: 16000,
    preferTcpTurnFallback: true,
  },
  {
    id: 'COV-TELCEL-ALPHA',
    code: 'TEL-ALPHA',
    label: 'Cobertura Telcel / América Móvil',
    provider: 'TELCEL 3G/4G/5G',
    description: 'Enrutamiento optimizado sobre portadoras LTE/3G con DTX activo',
    recommendedBitrateBps: 22000,
    maxBitrateBps: 32000,
    minBitrateBps: 16000,
    preferTcpTurnFallback: false,
  },
  {
    id: 'COV-TIGO-REG',
    code: 'TIGO-MESH',
    label: 'Cobertura Tigo / Enlace Regional',
    provider: 'TIGO 2G/3G/4G',
    description: 'Perfil resiliente a pérdidas de paquetes y jitter en zonas rurales',
    recommendedBitrateBps: 18000,
    maxBitrateBps: 24000,
    minBitrateBps: 16000,
    preferTcpTurnFallback: true,
  },
  {
    id: 'COV-WIFI-CQB',
    code: 'WIFI-CQB',
    label: 'Red Wi-Fi Privada / Base',
    provider: 'WI-FI / FIBRA',
    description: 'Máxima claridad de voz 32 kbps con latencia ultrabaja (<120 ms)',
    recommendedBitrateBps: 32000,
    maxBitrateBps: 32000,
    minBitrateBps: 20000,
    preferTcpTurnFallback: false,
  },
  {
    id: 'COV-2G-SURVIVAL',
    code: '2G-LOWBW',
    label: 'Modo Supervivencia 2G / EDGE',
    provider: 'CUALQUIER RED (16 KBPS)',
    description: 'Compresión extrema Opus 16 kbps + DTX + FEC para señal débil',
    recommendedBitrateBps: 16000,
    maxBitrateBps: 16000,
    minBitrateBps: 16000,
    preferTcpTurnFallback: true,
  },
];

export const CLOSED_CHANNEL_PRESETS: readonly ClosedChannelPreset[] = [
  {
    id: 'CH-ALPHA-01',
    code: 'ALPHA-01',
    name: 'ESCUADRA ALFA (GENERAL)',
    frequencyDisplay: '148.550 MHz',
    securityTag: 'AES-DTLS-SRTP',
    requiresPasscode: false,
  },
  {
    id: 'CH-CMD-02',
    code: 'CMD-02',
    name: 'COMANDO DE OPERACIONES',
    frequencyDisplay: '152.125 MHz',
    securityTag: 'CLOSED-TAC',
    requiresPasscode: true,
  },
  {
    id: 'CH-RECON-03',
    code: 'RECON-03',
    name: 'PATRULLA / RECONOCIMIENTO',
    frequencyDisplay: '156.800 MHz',
    securityTag: 'AES-DTLS-SRTP',
    requiresPasscode: false,
  },
  {
    id: 'CH-SAR-04',
    code: 'RESCUE-04',
    name: 'EXTRACCIÓN Y EMERGENCIA',
    frequencyDisplay: '161.425 MHz',
    securityTag: 'PRIORITY-PTT',
    requiresPasscode: false,
  },
];

export function findCoveragePreset(coverageId: string): CoverageNetworkPreset | undefined {
  return COVERAGE_PRESETS.find((item) => item.id === coverageId || item.code === coverageId);
}
