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
export declare const COVERAGE_PRESETS: readonly CoverageNetworkPreset[];
export declare const CLOSED_CHANNEL_PRESETS: readonly ClosedChannelPreset[];
export declare function findCoveragePreset(coverageId: string): CoverageNetworkPreset | undefined;
