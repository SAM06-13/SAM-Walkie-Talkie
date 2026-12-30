"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeTacticalCode = normalizeTacticalCode;
exports.hashChannelPasscode = hashChannelPasscode;
exports.composeRoomKey = composeRoomKey;
const crypto_1 = require("crypto");
/**
 * Normalizes a coverage or channel code into an uppercase tactical identifier.
 */
function normalizeTacticalCode(raw) {
    return raw
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32);
}
/**
 * Produces a deterministic SHA-256 hex digest for optional closed-channel passcodes.
 * Used client-side and server-side to isolate closed rooms without exposing raw passcodes in room keys.
 */
function hashChannelPasscode(coverageId, channelId, passcode) {
    const normalizedCov = normalizeTacticalCode(coverageId);
    const normalizedChan = normalizeTacticalCode(channelId);
    return (0, crypto_1.createHash)('sha256')
        .update(`SAM-PTT-V1:${normalizedCov}:${normalizedChan}:${passcode.trim()}`)
        .digest('hex')
        .slice(0, 16);
}
/**
 * Composes the strict isolation key `(coverageId, channelId, passcodeHash)` used by the backend
 * to prevent any signaling, floor control, or media leakage across different coverages or closed channels.
 */
function composeRoomKey(coverageId, channelId, passcodeDigest) {
    const cov = normalizeTacticalCode(coverageId);
    const chan = normalizeTacticalCode(channelId);
    if (!cov || !chan) {
        throw new Error('coverageId and channelId must contain valid alphanumeric characters');
    }
    return passcodeDigest ? `${cov}::${chan}#${passcodeDigest}` : `${cov}::${chan}`;
}
