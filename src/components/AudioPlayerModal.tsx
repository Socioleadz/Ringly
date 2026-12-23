import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Download,
  ShieldCheck,
  X,
  Loader2,
  RotateCcw,
  Layers,
  Clock,
} from 'lucide-react';
import { formatDuration, OUTCOME_LABELS } from '../lib/dtmf';
import { CallRecord, RecordingEvent, RecordingSegment } from '../lib/types';

export interface RecordingGrant {
  call: CallRecord;
  token: string;
  streamUrl: string;
  downloadUrl: string;
  hasRealAudio?: boolean;
  segments?: RecordingSegment[];
  events?: RecordingEvent[];
  note: string;
}

interface AudioPlayerModalProps {
  grant: RecordingGrant;
  onClose: () => void;
}

function buildWaveformBars(seed: string, count = 60): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const raw = ((h >>> 0) % 1000) / 1000;
    const cadence = Math.sin(i * 0.42) * 0.35 + 0.65;
    const pause = i % 13 === 0 || i % 13 === 1 ? 0.22 : 1;
    bars.push(Math.max(0.14, Math.min(1, (0.28 + raw * 0.72) * cadence * pause)));
  }
  return bars;
}

const SPEEDS = [1, 1.25, 1.5, 2];

export const AudioPlayerModal: React.FC<AudioPlayerModalProps> = ({ grant, onClose }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const segments = grant.segments || [];
  const hasMultiSegments = segments.length > 0;
  const [activeSegIdx, setActiveSegIdx] = useState(0);

  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(false);

  const activeSeg = hasMultiSegments ? segments[activeSegIdx] || segments[0] : null;
  const activeStreamUrl = activeSeg?.streamUrl || grant.streamUrl;
  const activeDownloadUrl = activeSeg?.downloadUrl || grant.downloadUrl;

  const waveform = useMemo(
    () => buildWaveformBars(`${grant.call.id}-${activeSegIdx}`, 60),
    [grant.call.id, activeSegIdx]
  );
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = speed;
  }, [speed, activeStreamUrl]);

  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
    setLoading(true);
    setError(null);
  }, [activeStreamUrl]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
    } else {
      try {
        await audio.play();
      } catch {
        setError('Unable to play recording stream in this browser.');
      }
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    audio.currentTime = clamped * duration;
    setCurrentTime(audio.currentTime);
  };

  const handleEnded = () => {
    if (hasMultiSegments && activeSegIdx < segments.length - 1) {
      setActiveSegIdx((i) => i + 1);
      setTimeout(() => {
        void audioRef.current?.play().catch(() => setPlaying(false));
      }, 150);
    } else {
      setPlaying(false);
    }
  };

  const cycleSpeed = () => {
    const nextIdx = (SPEEDS.indexOf(speed) + 1) % SPEEDS.length;
    setSpeed(SPEEDS[nextIdx]);
  };

  const events = grant.events || grant.call.recording?.events || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white truncate">
              {grant.call.contactNameSnapshot || grant.call.contactName}
              <span className="ml-2 text-xs font-normal font-mono text-neutral-500 dark:text-neutral-400">
                {grant.call.destinationE164}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {grant.call.userNameSnapshot || grant.call.userName} · {grant.call.providerId} · {grant.call.outcome ? OUTCOME_LABELS[grant.call.outcome] : grant.call.status} · {new Date(grant.call.startedAt).toLocaleString()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <audio
            ref={audioRef}
            key={activeStreamUrl}
            src={activeStreamUrl}
            preload="metadata"
            muted={muted}
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur)) setDuration(dur);
              setLoading(false);
            }}
            onCanPlay={() => setLoading(false)}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={handleEnded}
            onError={() => {
              setLoading(false);
              setError('Recording stream expired or unauthorized. Re-open to generate a fresh 2-minute access grant.');
            }}
          />

          {/* Segment Selector for Pause/Resume Recordings */}
          {segments.length > 1 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-neutral-500 inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-500" />
                {segments.length} saved recording segments (auto-plays sequentially)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {segments.map((seg, idx) => (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => setActiveSegIdx(idx)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                      idx === activeSegIdx
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    Part {idx + 1} · {formatDuration(seg.durationSeconds || 0)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Waveform Player */}
          <div className="rounded-xl bg-neutral-50 dark:bg-[#080808] border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
            <div
              role="slider"
              tabIndex={0}
              aria-label="Seek recording"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                handleSeek((e.clientX - rect.left) / rect.width);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') handleSeek((currentTime + 2) / Math.max(1, duration));
                if (e.key === 'ArrowLeft') handleSeek((currentTime - 2) / Math.max(1, duration));
              }}
              className="h-16 flex items-center gap-[3px] cursor-pointer select-none"
            >
              {waveform.map((amp, i) => {
                const barRatio = i / waveform.length;
                const active = barRatio <= progress;
                return (
                  <div
                    key={i}
                    className={`flex-1 rounded-full transition-colors ${
                      active
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : 'bg-neutral-300 dark:bg-neutral-700 hover:bg-neutral-400 dark:hover:bg-neutral-600'
                    }`}
                    style={{ height: `${Math.round(amp * 100)}%` }}
                  />
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={Boolean(error)}
                  onClick={togglePlay}
                  className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                  aria-label={playing ? 'Pause recording' : 'Play recording'}
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : playing ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleSeek(0)}
                  title="Restart"
                  className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/70 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <span className="text-xs font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                  {formatDuration(Math.floor(currentTime))} <span className="text-neutral-400">/</span>{' '}
                  {formatDuration(Math.floor(duration || activeSeg?.durationSeconds || grant.call.recording?.durationSeconds || grant.call.durationSeconds || 0))}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={cycleSpeed}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-mono font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  {speed}x
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/70 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <a
                  href={activeDownloadUrl}
                  download
                  title="Download recording"
                  className="p-2 rounded-lg text-neutral-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                </a>
              </div>
            </div>

            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
            )}
          </div>

          {/* Metadata */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              {grant.hasRealAudio ? 'Persisted microphone recording' : 'Signed 2-minute access grant'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Jurisdiction: {grant.call.consent?.jurisdiction || 'Standard'}</span>
            <span aria-hidden="true">·</span>
            <span>Consent: {grant.call.consent?.consentStatus || 'granted'}</span>
          </div>

          {/* Recording Events Timeline */}
          {events.length > 0 && (
            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
              <p className="text-[11px] font-medium text-neutral-500 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Recording timeline
              </p>
              <div className="flex flex-wrap gap-1.5">
                {events.slice(-10).map((ev, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808] px-2 py-1 text-[10px] text-neutral-600 dark:text-neutral-400"
                  >
                    <span className="capitalize font-medium text-neutral-800 dark:text-neutral-200">{ev.type.replace('_', ' ')}</span>
                    <span className="font-mono text-neutral-400">{new Date(ev.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {grant.call.privateNotes && (
            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">Private Call Notes</p>
              <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
                {grant.call.privateNotes}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Reusable helper avatar initials component
export const UserAvatar: React.FC<{ name: string; size?: 'sm' | 'md' | 'lg'; tone?: 'indigo' | 'slate' | 'emerald' }> = ({
  name,
  size = 'md',
  tone = 'emerald',
}) => {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '?';

  const dims =
    size === 'sm' ? 'w-7 h-7 text-[11px]' : size === 'lg' ? 'w-14 h-14 text-lg' : 'w-9 h-9 text-xs';
  const colors =
    tone === 'slate'
      ? 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700'
      : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-800/70';

  return (
    <div
      className={`${dims} ${colors} shrink-0 rounded-full border font-semibold flex items-center justify-center select-none`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
};
