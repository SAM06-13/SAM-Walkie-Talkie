/**
 * Synthesizes crisp 16-bit PCM WAV tactical radio tones (Chirp, Roger Beep, Squelch, Busy)
 * directly in memory so there are zero external binary audio dependencies or decode stalls.
 */
const SAMPLE_RATE = 16_000;

interface ToneSegment {
  freqHz: number;
  durationMs: number;
  gain: number;
}

function encodeMonoPcmWavBase64(samples: Int16Array, sampleRate: number): string {
  const dataBytes = samples.length * 2;
  const buffer = new Uint8Array(44 + dataBytes);
  const view = new DataView(buffer.buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      buffer[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i += 1) {
    view.setInt16(44 + i * 2, samples[i] ?? 0, true);
  }

  // Pure JS base64 encoding (works in Hermes/JSC and Node without Buffer polyfill assumptions)
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < buffer.length; i += 3) {
    const b0 = buffer[i] ?? 0;
    const b1 = buffer[i + 1];
    const b2 = buffer[i + 2];
    const triple = (b0 << 16) | ((b1 ?? 0) << 8) | (b2 ?? 0);
    out += chars[(triple >> 18) & 63];
    out += chars[(triple >> 12) & 63];
    out += b1 === undefined ? '=' : chars[(triple >> 6) & 63];
    out += b2 === undefined ? '=' : chars[triple & 63];
  }
  return out;
}

function synthesizeSegments(segments: ToneSegment[]): string {
  const totalSamples = segments.reduce(
    (acc, seg) => acc + Math.floor((SAMPLE_RATE * seg.durationMs) / 1000),
    0
  );
  const pcm = new Int16Array(totalSamples);
  let cursor = 0;

  for (const seg of segments) {
    const count = Math.floor((SAMPLE_RATE * seg.durationMs) / 1000);
    const fadeSamples = Math.min(80, Math.floor(count / 4));

    for (let i = 0; i < count; i += 1) {
      if (seg.freqHz <= 0) {
        pcm[cursor + i] = 0;
        continue;
      }
      let env = 1;
      if (i < fadeSamples) env = i / fadeSamples;
      else if (i > count - fadeSamples) env = (count - i) / fadeSamples;

      const phase = (2 * Math.PI * seg.freqHz * i) / SAMPLE_RATE;
      const sample = Math.sin(phase) * seg.gain * env;
      pcm[cursor + i] = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    }
    cursor += count;
  }

  return encodeMonoPcmWavBase64(pcm, SAMPLE_RATE);
}

export type TacticalToneKind = 'TX_CHIRP' | 'ROGER_BEEP' | 'RX_SQUELCH' | 'FLOOR_BUSY';

const cachedTones: Partial<Record<TacticalToneKind, string>> = {};

export function getTacticalToneWavBase64(kind: TacticalToneKind): string {
  const existing = cachedTones[kind];
  if (existing) return existing;

  let wav: string;
  switch (kind) {
    case 'TX_CHIRP':
      wav = synthesizeSegments([
        { freqHz: 1320, durationMs: 32, gain: 0.48 },
        { freqHz: 1860, durationMs: 42, gain: 0.55 },
      ]);
      break;
    case 'ROGER_BEEP':
      wav = synthesizeSegments([
        { freqHz: 1580, durationMs: 42, gain: 0.5 },
        { freqHz: 0, durationMs: 16, gain: 0 },
        { freqHz: 1180, durationMs: 58, gain: 0.52 },
      ]);
      break;
    case 'RX_SQUELCH':
      wav = synthesizeSegments([{ freqHz: 980, durationMs: 38, gain: 0.35 }]);
      break;
    case 'FLOOR_BUSY':
      wav = synthesizeSegments([
        { freqHz: 420, durationMs: 55, gain: 0.45 },
        { freqHz: 0, durationMs: 30, gain: 0 },
        { freqHz: 340, durationMs: 65, gain: 0.45 },
      ]);
      break;
  }

  cachedTones[kind] = wav;
  return wav;
}
