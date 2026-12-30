/**
 * Pure TypeScript FIPS 180-4 SHA-256 implementation compatible with both Node.js and Hermes/React Native.
 */
export declare function sha256Hex(input: string): string;
/**
 * Normalizes a coverage or channel code into an uppercase tactical identifier.
 */
export declare function normalizeTacticalCode(raw: string): string;
/**
 * Produces a deterministic SHA-256 hex digest for optional closed-channel passcodes.
 * Used client-side and server-side to isolate closed rooms without exposing raw passcodes in room keys.
 */
export declare function hashChannelPasscode(coverageId: string, channelId: string, passcode: string): string;
/**
 * Composes the strict isolation key `(coverageId, channelId, passcodeHash)` used by the backend
 * to prevent any signaling, floor control, or media leakage across different coverages or closed channels.
 */
export declare function composeRoomKey(coverageId: string, channelId: string, passcodeDigest?: string): string;
