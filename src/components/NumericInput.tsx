import React, { useEffect, useState } from 'react';

interface NumericInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  label?: string;
  helperText?: string;
  prefix?: string;
  suffix?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  onValidityChange?: (valid: boolean) => void;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  integer = true,
  label,
  helperText,
  prefix,
  suffix,
  disabled = false,
  className = '',
  id,
  onValidityChange,
}) => {
  const [raw, setRaw] = useState(String(Number.isFinite(value) ? value : ''));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const parsed = Number(raw);
    if (raw === '' || Number.isNaN(parsed) || parsed !== value) {
      if (Number.isFinite(value)) {
        setRaw(String(value));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const validate = (text: string): { valid: boolean; num: number | null; err: string | null } => {
    if (text.trim() === '') {
      return { valid: false, num: null, err: 'Please enter a valid number.' };
    }
    const num = Number(text);
    if (!Number.isFinite(num)) {
      return { valid: false, num: null, err: 'Must be a valid number.' };
    }
    if (integer && !Number.isInteger(num)) {
      return { valid: false, num, err: 'Enter a whole number.' };
    }
    if (num < min) {
      return { valid: false, num, err: min === 0 ? 'Cannot be negative.' : `Must be at least ${min}.` };
    }
    if (max !== undefined && num > max) {
      return { valid: false, num, err: `Cannot exceed ${max}.` };
    }
    return { valid: true, num, err: null };
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Prevent invalid exponent/plus/minus (block '-' whenever min >= 0)
    if (e.key === 'e' || e.key === 'E' || e.key === '+') {
      e.preventDefault();
    }
    if (e.key === '-' && min >= 0) {
      e.preventDefault();
    }
    if (e.key === '.' && integer) {
      e.preventDefault();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    if (min >= 0 && next.startsWith('-')) return;
    setRaw(next);
    const res = validate(next);
    setError(res.err);
    onValidityChange?.(res.valid);
    if (res.valid && res.num !== null) {
      onChange(res.num);
    }
  };

  const handleBlur = () => {
    const res = validate(raw);
    if (!res.valid) {
      setError(res.err);
      onValidityChange?.(false);
    } else if (res.num !== null) {
      setRaw(String(res.num));
      setError(null);
      onValidityChange?.(true);
      onChange(res.num);
    }
  };

  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {prefix && (
          <span className="absolute left-3 text-xs text-neutral-400 dark:text-neutral-500 select-none pointer-events-none">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type="number"
          inputMode={integer ? 'numeric' : 'decimal'}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          value={raw}
          onKeyDown={handleKeyDown}
          onChange={handleChange}
          onBlur={handleBlur}
          className={`w-full rounded-lg border py-2 text-xs font-mono tabular-nums text-neutral-900 dark:text-white bg-white dark:bg-[#0a0a0a] transition-colors disabled:opacity-50 ${
            prefix ? 'pl-6' : 'pl-3'
          } ${suffix ? 'pr-10' : 'pr-3'} ${
            error
              ? 'border-rose-500 dark:border-rose-600 focus:ring-rose-500/20'
              : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
          }`}
        />
        {suffix && (
          <span className="absolute right-3 text-[11px] text-neutral-400 dark:text-neutral-500 select-none pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
      {error ? (
        <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : helperText ? (
        <p className="mt-1 text-[11px] text-neutral-400 dark:text-neutral-500">{helperText}</p>
      ) : null}
    </div>
  );
};
