import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';

interface DateTimePickerProps {
  value: string; // ISO UTC string or ''
  onChange: (isoUtc: string) => void;
  timezone?: string;
  label?: string;
  placeholder?: string;
  includeTime?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  error?: string;
  className?: string;
}

function safeTz(tz?: string): string {
  const candidate = tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

interface ZonedParts {
  year: number;
  month: number; // 0-indexed
  day: number;
  hour: number; // 0-23
  minute: number;
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const pick = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0');
  const rawHour = pick('hour');
  return {
    year: pick('year'),
    month: pick('month') - 1,
    day: pick('day'),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: pick('minute'),
  };
}

// Convert wall-clock date/time in `timeZone` -> accurate UTC Date without off-by-one-day drift
function zonedToUtcIso(parts: ZonedParts, timeZone: string): string {
  const utcGuess = Date.UTC(parts.year, parts.month, parts.day, parts.hour, parts.minute, 0, 0);
  const observed = getZonedParts(new Date(utcGuess), timeZone);
  const observedAsUtc = Date.UTC(
    observed.year,
    observed.month,
    observed.day,
    observed.hour,
    observed.minute,
    0,
    0
  );
  const offsetMs = observedAsUtc - utcGuess;
  const corrected = new Date(utcGuess - offsetMs);
  return corrected.toISOString();
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatZonedDisplay(iso: string, timeZone?: string, includeTime = true): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return '';
  const tz = safeTz(timeZone);
  const d = new Date(iso);
  return new Intl.DateTimeFormat(undefined, {
    timeZone: tz,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    ...(includeTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  }).format(d);
}

export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  value,
  onChange,
  timezone,
  label,
  placeholder = 'Select date & time',
  includeTime = true,
  clearable = true,
  disabled = false,
  error,
  className = '',
}) => {
  const tz = useMemo(() => safeTz(timezone), [timezone]);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const parsedParts = useMemo<ZonedParts | null>(() => {
    if (!value || Number.isNaN(Date.parse(value))) return null;
    return getZonedParts(new Date(value), tz);
  }, [value, tz]);

  const nowParts = useMemo(() => getZonedParts(new Date(), tz), [tz, open]);

  const [viewYear, setViewYear] = useState(parsedParts?.year ?? nowParts.year);
  const [viewMonth, setViewMonth] = useState(parsedParts?.month ?? nowParts.month);
  const [selHour, setSelHour] = useState(parsedParts?.hour ?? 10);
  const [selMinute, setSelMinute] = useState(parsedParts?.minute ?? 0);

  useEffect(() => {
    if (open) {
      const base = parsedParts ?? nowParts;
      setViewYear(base.year);
      setViewMonth(base.month);
      setSelHour(parsedParts ? parsedParts.hour : Math.min(23, (nowParts.hour + 1) % 24));
      setSelMinute(parsedParts ? parsedParts.minute : 0);
    }
  }, [open, parsedParts, nowParts]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d });
    return cells;
  }, [viewYear, viewMonth]);

  const applySelection = (year: number, month: number, day: number, hour = selHour, minute = selMinute) => {
    const iso = zonedToUtcIso({ year, month, day, hour: includeTime ? hour : 9, minute: includeTime ? minute : 0 }, tz);
    onChange(iso);
  };

  const handleDayClick = (day: number) => {
    applySelection(viewYear, viewMonth, day, selHour, selMinute);
    if (!includeTime) setOpen(false);
  };

  const handleTimeChange = (hour24: number, minute: number) => {
    setSelHour(hour24);
    setSelMinute(minute);
    const target = parsedParts ?? { year: viewYear, month: viewMonth, day: nowParts.day, hour: hour24, minute };
    applySelection(target.year, target.month, target.day, hour24, minute);
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const setQuickDay = (offsetDays: number) => {
    const base = new Date(Date.now() + offsetDays * 86400_000);
    const p = getZonedParts(base, tz);
    setViewYear(p.year);
    setViewMonth(p.month);
    applySelection(p.year, p.month, p.day, selHour, selMinute);
  };

  const displayText = value ? formatZonedDisplay(value, tz, includeTime) : '';
  const is12Pm = selHour >= 12;
  const hour12 = selHour % 12 === 0 ? 12 : selHour % 12;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label && (
        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          className={`w-full flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer disabled:opacity-50 ${
            error
              ? 'border-rose-400 dark:border-rose-700 bg-rose-50/40 dark:bg-rose-950/20'
              : open
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 bg-white dark:bg-[#111111]'
              : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0a0a0a] hover:border-neutral-300 dark:hover:border-neutral-700'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <CalendarIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className={`truncate ${displayText ? 'text-neutral-900 dark:text-neutral-100 font-medium' : 'text-neutral-400 dark:text-neutral-500'}`}>
              {displayText || placeholder}
            </span>
          </span>
          {value && clearable && !disabled && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear date"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            >
              <X className="w-3 h-3" />
            </span>
          )}
        </button>
      </div>
      {error && <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{error}</p>}

      {open && (
        <div
          role="dialog"
          aria-label="Choose date and time"
          className="absolute left-0 right-0 sm:right-auto z-50 mt-2 w-[300px] max-w-[calc(100vw-2rem)] rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] shadow-2xl p-4 space-y-3"
        >
          {/* Month Header */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Previous month"
              className="p-1.5 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-neutral-900 dark:text-white">
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next month"
              className="p-1.5 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-neutral-400 dark:text-neutral-500">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">{w}</div>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell.day) return <div key={idx} className="h-8" />;
              const isSelected =
                parsedParts?.year === viewYear &&
                parsedParts?.month === viewMonth &&
                parsedParts?.day === cell.day;
              const isToday =
                nowParts.year === viewYear &&
                nowParts.month === viewMonth &&
                nowParts.day === cell.day;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleDayClick(cell.day!)}
                  className={`h-8 w-8 mx-auto rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                      : isToday
                      ? 'border border-emerald-500/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                      : 'text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Time Selector */}
          {includeTime && (
            <div className="pt-2.5 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                <Clock className="w-3.5 h-3.5" /> Time
              </span>
              <div className="flex items-center gap-1">
                <select
                  aria-label="Hour"
                  value={hour12}
                  onChange={(e) => {
                    const h12 = Number(e.target.value);
                    const h24 = is12Pm ? (h12 === 12 ? 12 : h12 + 12) : h12 === 12 ? 0 : h12;
                    handleTimeChange(h24, selMinute);
                  }}
                  className="rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-black px-2 py-1 text-xs font-mono text-neutral-900 dark:text-white"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                    <option key={h} value={h}>{String(h).padStart(2, '0')}</option>
                  ))}
                </select>
                <span className="text-neutral-400 text-xs font-mono">:</span>
                <select
                  aria-label="Minute"
                  value={selMinute - (selMinute % 5)}
                  onChange={(e) => handleTimeChange(selHour, Number(e.target.value))}
                  className="rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-black px-2 py-1 text-xs font-mono text-neutral-900 dark:text-white"
                >
                  {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
                    <option key={m} value={m}>{String(m).padStart(2, '0')}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleTimeChange(is12Pm ? selHour - 12 : selHour + 12, selMinute)}
                  className="px-2 py-1 rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-black text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                >
                  {is12Pm ? 'PM' : 'AM'}
                </button>
              </div>
            </div>
          )}

          {/* Footer Quick Actions */}
          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setQuickDay(0)}
                className="px-2 py-1 rounded-md text-[11px] font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setQuickDay(1)}
                className="px-2 py-1 rounded-md text-[11px] font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                Tomorrow
              </button>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
          <p className="text-[10px] text-neutral-400 dark:text-neutral-500 text-center">
            Timezone: {tz}
          </p>
        </div>
      )}
    </div>
  );
};
