import { Platform } from 'react-native';

export const TACTICAL_COLORS = {
  bgMatte: '#0D100D',
  bgPanel: '#151A15',
  bgInset: '#1C221B',
  bgElevated: '#232B22',
  olivePrimary: '#6B8E23',
  oliveBright: '#8CB830',
  oliveDim: '#374719',
  amberLed: '#FFB000',
  amberHot: '#FF6A00',
  txCrimson: '#E63946',
  txCrimsonGlow: '#521419',
  industrialGray: '#3B423B',
  borderHard: '#495647',
  borderSubtle: '#2A3329',
  textPrimary: '#EEF2E9',
  textSecondary: '#A8B3A2',
  textMuted: '#6E786A',
  blackHole: '#070907',
} as const;

export const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export const TACTICAL_SPACING = {
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
} as const;
