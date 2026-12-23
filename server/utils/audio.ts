// Generates deterministic, playable PCM WAV audio for sandbox call recordings so Admin and owning reps
// can verify real HTML5 playback, seeking (Range requests), speed controls, and RBAC download streaming
// without exposing any public recording URLs or requiring live PSTN credentials.

export function synthesizeCallRecordingWav(seed: string, requestedDurationSec: number): Buffer {
  const sampleRate = 8000;
  // Cap synthesized preview length cleanly between 6s and 24s for crisp instant playback
  const durationSec = Math.max(6, Math.min(24, Math.round(requestedDurationSec || 12)));
  const numSamples = sampleRate * durationSec;
  const bytesPerSample = 2; // 16-bit mono PCM
  const dataSize = numSamples * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);

  // Simple deterministic hash from call ID
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rng = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };

  // Build alternating conversational cadence segments (rep / prospect / brief pause)
  const segments: Array<{ start: number; end: number; baseFreq: number; gain: number }> = [];
  let cursor = 0.25;
  let speakerA = true;
  while (cursor < durationSec - 0.3) {
    const segLen = 0.8 + rng() * 1.9;
    const end = Math.min(durationSec - 0.2, cursor + segLen);
    segments.push({
      start: cursor,
      end,
      baseFreq: speakerA ? 165 + rng() * 35 : 225 + rng() * 45,
      gain: speakerA ? 0.16 : 0.13,
    });
    speakerA = !speakerA;
    cursor = end + 0.25 + rng() * 0.45;
  }

  // RIFF/WAVE header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * bytesPerSample, 28);
  buffer.writeUInt16LE(bytesPerSample, 32);
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  let segIdx = 0;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    while (segIdx < segments.length && t > segments[segIdx].end) {
      segIdx++;
    }
    let sample = 0;
    // Soft consent beep at t=0.05..0.20s
    if (t >= 0.05 && t <= 0.19) {
      const env = Math.sin(((t - 0.05) / 0.14) * Math.PI);
      sample = Math.sin(2 * Math.PI * 520 * t) * 0.15 * env;
    } else if (segIdx < segments.length) {
      const seg = segments[segIdx];
      if (t >= seg.start && t <= seg.end) {
        const local = t - seg.start;
        const len = seg.end - seg.start;
        const fade = Math.min(1, local / 0.06) * Math.min(1, (len - local) / 0.06);
        const syllableMod = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4.2 * local);
        const pitchDrift = seg.baseFreq + 14 * Math.sin(2 * Math.PI * 1.4 * local);
        // Warm soft harmonic blend
        sample =
          (0.65 * Math.sin(2 * Math.PI * pitchDrift * t) +
            0.25 * Math.sin(2 * Math.PI * pitchDrift * 2 * t) +
            0.1 * Math.sin(2 * Math.PI * pitchDrift * 3 * t)) *
          seg.gain *
          syllableMod *
          fade;
      }
    }
    // Very faint room tone so waveform never feels dead
    sample += (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.002;
    const pcm = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    buffer.writeInt16LE(pcm, 44 + i * 2);
  }

  return buffer;
}
