import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PauseCircle, AlertCircle } from 'lucide-react';

interface LiveWaveformProps {
  stream: MediaStream | null;
  muted: boolean;
  onHold: boolean;
  micError?: string | null;
  height?: number;
}

export const LiveWaveform: React.FC<LiveWaveformProps> = ({
  stream,
  muted,
  onHold,
  micError,
  height = 84,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = canvas.clientWidth || 320;
    const cssHeight = height;
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const barCount = 44;
    const barGap = 3;
    const barWidth = Math.max(2, (cssWidth - (barCount - 1) * barGap) / barCount);

    let rafId = 0;
    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let freqData: Uint8Array<ArrayBuffer> | null = null;
    let smoothed = new Float32Array(barCount).fill(0.08);
    let lastSpeakState = false;
    let silenceFrames = 0;

    if (stream && !muted && !onHold && stream.getAudioTracks().length > 0) {
      try {
        const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtx = new AudioContextCtor();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.78;
        source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
        freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        analyser = null;
      }
    }

    const render = (t: number) => {
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      let rms = 0;
      if (analyser && freqData && !muted && !onHold) {
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i++) {
          const v = freqData[i] / 255;
          sum += v * v;
        }
        rms = Math.sqrt(sum / freqData.length);
        const nowSpeaking = rms > 0.045;
        if (nowSpeaking) {
          silenceFrames = 0;
          if (!lastSpeakState) {
            lastSpeakState = true;
            setSpeaking(true);
          }
        } else {
          silenceFrames += 1;
          if (silenceFrames > 18 && lastSpeakState) {
            lastSpeakState = false;
            setSpeaking(false);
          }
        }
      } else if (lastSpeakState) {
        lastSpeakState = false;
        setSpeaking(false);
      }

      const centerY = cssHeight / 2;

      for (let i = 0; i < barCount; i++) {
        let target = 0.06;

        if (onHold) {
          target = 0.09 + 0.07 * Math.sin(t * 0.0025 + i * 0.35);
        } else if (muted || micError) {
          target = 0.05;
        } else if (analyser && freqData) {
          const centerDist = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
          const binIdx = Math.min(freqData.length - 1, Math.floor((1 - centerDist) * 18) + (i % 6));
          const energy = freqData[binIdx] / 255;
          const idle = 0.05 + 0.025 * Math.sin(t * 0.004 + i * 0.45);
          target = Math.max(idle, energy * 0.92 * (1 - centerDist * 0.35));
        } else {
          target = 0.06 + 0.02 * Math.sin(t * 0.003 + i * 0.5);
        }

        smoothed[i] = smoothed[i] * 0.72 + target * 0.28;
        const barH = Math.max(3, smoothed[i] * (cssHeight - 10));
        const x = i * (barWidth + barGap);
        const y = centerY - barH / 2;

        if (onHold) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.72)';
        } else if (muted) {
          ctx.fillStyle = 'rgba(115, 115, 115, 0.42)';
        } else if (micError) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
        } else if (rms > 0.045) {
          ctx.fillStyle = smoothed[i] > 0.42 ? '#34d399' : '#10b981';
        } else {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.48)';
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 999);
        ctx.fill();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      try {
        source?.disconnect();
        analyser?.disconnect();
        void audioCtx?.close();
      } catch {
        // ignore close errors
      }
    };
  }, [stream, muted, onHold, micError, height]);

  const statusMeta = onHold
    ? { label: 'Call on hold — audio paused', color: 'text-amber-500 dark:text-amber-400', Icon: PauseCircle }
    : muted
    ? { label: 'Microphone muted', color: 'text-neutral-500 dark:text-neutral-400', Icon: MicOff }
    : micError
    ? { label: micError, color: 'text-amber-600 dark:text-amber-400', Icon: AlertCircle }
    : speaking
    ? { label: 'Voice detected — live mic input', color: 'text-emerald-600 dark:text-emerald-400', Icon: Mic }
    : { label: 'Listening — waiting for voice', color: 'text-emerald-700/80 dark:text-emerald-400/80', Icon: Mic };

  const Icon = statusMeta.Icon;

  return (
    <div className="w-full rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0a0a0a] px-4 py-3 space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
        <span className={`inline-flex items-center gap-1.5 ${statusMeta.color}`}>
          <Icon className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{statusMeta.label}</span>
        </span>
        {!muted && !onHold && !micError && (
          <span
            className={`w-2 h-2 rounded-full ${
              speaking ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)]' : 'bg-emerald-500/40'
            }`}
          />
        )}
      </div>
      <canvas
        ref={canvasRef}
        className="w-full block"
        style={{ height }}
        aria-label="Live microphone voice waveform"
      />
    </div>
  );
};
