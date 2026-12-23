// E.164 normalization, country & timezone detection, emergency/premium-rate blocking,
// calling hours checks, and known rate table (blocks unknown rates per spec section 8).

export interface NormalizedPhoneResult {
  valid: boolean;
  e164: string;
  country: string; // ISO-2
  timezone: string;
  jurisdiction: string;
  error?: string;
}

export interface RateInfo {
  country: string;
  ratePerMinuteUsd: number;
  label: string;
  legalNote: string;
}

const EMERGENCY_NUMBERS = new Set([
  '911', '112', '999', '000', '100', '101', '102', '108', '110', '118', '119', '998', '997', '9999',
]);

// Known verified outbound rates per minute (USD). Destinations outside this map are blocked as unknown rates.
export const VERIFIED_RATE_TABLE: Record<string, RateInfo> = {
  US: { country: 'US', ratePerMinuteUsd: 0.015, label: 'United States', legalNote: 'TCPA calling hours 08:00–21:00 recipient local time; state-level consent applies.' },
  CA: { country: 'CA', ratePerMinuteUsd: 0.018, label: 'Canada', legalNote: 'CRTC DNCL & provincial calling windows; 1-party consent federally.' },
  GB: { country: 'GB', ratePerMinuteUsd: 0.025, label: 'United Kingdom', legalNote: 'TPS/CTPS screening required; announcement recommended for recording.' },
  AU: { country: 'AU', ratePerMinuteUsd: 0.032, label: 'Australia', legalNote: 'DNCR checks & ACMA calling windows apply.' },
  DE: { country: 'DE', ratePerMinuteUsd: 0.038, label: 'Germany', legalNote: 'GDPR & strict two-party express consent required before recording.' },
  IE: { country: 'IE', ratePerMinuteUsd: 0.029, label: 'Ireland', legalNote: 'GDPR & clear disclosure before recording.' },
  SG: { country: 'SG', ratePerMinuteUsd: 0.045, label: 'Singapore', legalNote: 'PDPA DNC Registry verification required.' },
  IN: { country: 'IN', ratePerMinuteUsd: 0.055, label: 'India', legalNote: 'Restricted: TRAI DLT / telecom compliance & local legal review required before enabling.' },
  AE: { country: 'AE', ratePerMinuteUsd: 0.14, label: 'United Arab Emirates', legalNote: 'Restricted: TDRA VoIP licensing & explicit legal approval required before enabling.' },
};

// US two-party (all-party) recording consent area codes (representative major set)
const US_TWO_PARTY_AREA_CODES = new Set([
  // California
  '209', '213', '310', '323', '408', '415', '510', '530', '559', '562', '619', '626', '650', '661', '707', '714', '760', '805', '818', '831', '858', '909', '916', '925', '949', '951',
  // Florida
  '239', '305', '321', '352', '386', '407', '561', '727', '754', '772', '786', '813', '850', '863', '904', '941', '954',
  // Illinois
  '217', '224', '309', '312', '331', '618', '630', '708', '773', '815', '847',
  // Massachusetts
  '339', '351', '413', '508', '617', '774', '781', '857', '978',
  // Washington
  '206', '253', '360', '425', '509',
  // Pennsylvania
  '215', '267', '412', '484', '570', '610', '717', '724', '814',
  // Maryland
  '240', '301', '410', '443',
  // Connecticut
  '203', '475', '860',
]);

// Canadian area codes (NANP +1)
const CA_AREA_CODES = new Set([
  '204', '226', '236', '249', '250', '289', '306', '343', '365', '403', '416', '418', '431', '437', '438', '450', '506', '514', '519', '548', '579', '581', '587', '604', '613', '639', '647', '672', '705', '709', '778', '780', '782', '807', '819', '825', '867', '873', '902', '905',
]);

// US timezone heuristic by area code prefix
function guessUsTimezone(areaCode: string): string {
  if (['206', '213', '310', '323', '408', '415', '425', '503', '510', '619', '650', '702', '805', '818', '858', '949', '971'].includes(areaCode)) {
    return 'America/Los_Angeles';
  }
  if (['303', '406', '480', '505', '602', '720', '801', '970'].includes(areaCode)) {
    return 'America/Denver';
  }
  if (['214', '312', '404', '469', '512', '612', '615', '713', '817', '832', '972'].includes(areaCode)) {
    return 'America/Chicago';
  }
  return 'America/New_York';
}

export function isEmergencyNumber(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (EMERGENCY_NUMBERS.has(digits)) return true;
  if (digits.startsWith('1') && EMERGENCY_NUMBERS.has(digits.slice(1))) return true;
  return false;
}

export function isPremiumRateNumber(e164: string): boolean {
  // Block common NANP 900/976, UK 09xx, AU 190x, UAE 900, and international premium prefixes
  return (
    /^\+1(900|976|5550199)/.test(e164) ||
    /^\+44(9|09)/.test(e164) ||
    /^\+61190/.test(e164) ||
    /^\+971900/.test(e164) ||
    /^\+49900/.test(e164) ||
    /^\+900/.test(e164)
  );
}

export function normalizePhoneE164(raw: string, defaultCountry = 'US'): NormalizedPhoneResult {
  if (!raw || typeof raw !== 'string') {
    return { valid: false, e164: '', country: '', timezone: 'UTC', jurisdiction: 'DEFAULT', error: 'Phone number is required.' };
  }

  const trimmed = raw.trim();
  if (isEmergencyNumber(trimmed)) {
    return {
      valid: false,
      e164: trimmed.replace(/\D/g, ''),
      country: '',
      timezone: 'UTC',
      jurisdiction: 'DEFAULT',
      error: 'Emergency calling is blocked. Ringly cannot place calls to emergency services (911/112/999).',
    };
  }

  const digits = trimmed.replace(/\D/g, '');
  let e164 = '';

  if (trimmed.startsWith('+')) {
    e164 = `+${digits}`;
  } else if (trimmed.startsWith('00') && digits.length > 8) {
    e164 = `+${digits.slice(2)}`;
  } else if (defaultCountry === 'US' || defaultCountry === 'CA') {
    if (digits.length === 10) e164 = `+1${digits}`;
    else if (digits.length === 11 && digits.startsWith('1')) e164 = `+${digits}`;
  } else if (defaultCountry === 'GB' && digits.length >= 10 && digits.startsWith('0')) {
    e164 = `+44${digits.slice(1)}`;
  } else if (digits.length >= 7 && digits.length <= 15) {
    e164 = `+${digits}`;
  }

  if (!/^\+[1-9]\d{6,14}$/.test(e164)) {
    return {
      valid: false,
      e164: '',
      country: '',
      timezone: 'UTC',
      jurisdiction: 'DEFAULT',
      error: `Invalid phone number format "${raw}". Provide a valid E.164 number (e.g. +14155550142).`,
    };
  }

  if (isPremiumRateNumber(e164)) {
    return {
      valid: false,
      e164,
      country: '',
      timezone: 'UTC',
      jurisdiction: 'DEFAULT',
      error: `Premium-rate destination ${e164} is blocked by fraud prevention policy.`,
    };
  }

  // Country & timezone resolution
  let country = 'UNKNOWN';
  let timezone = 'UTC';
  let jurisdiction = 'DEFAULT';

  if (e164.startsWith('+1') && e164.length === 12) {
    const areaCode = e164.slice(2, 5);
    if (CA_AREA_CODES.has(areaCode)) {
      country = 'CA';
      timezone = areaCode === '604' || areaCode === '778' || areaCode === '250' ? 'America/Vancouver' : 'America/Toronto';
      jurisdiction = 'CA';
    } else {
      country = 'US';
      timezone = guessUsTimezone(areaCode);
      jurisdiction = US_TWO_PARTY_AREA_CODES.has(areaCode) ? 'US-TWO-PARTY' : 'US-ONE-PARTY';
    }
  } else if (e164.startsWith('+44')) {
    country = 'GB';
    timezone = 'Europe/London';
    jurisdiction = 'GB';
  } else if (e164.startsWith('+61')) {
    country = 'AU';
    timezone = 'Australia/Sydney';
    jurisdiction = 'AU';
  } else if (e164.startsWith('+49')) {
    country = 'DE';
    timezone = 'Europe/Berlin';
    jurisdiction = 'DE';
  } else if (e164.startsWith('+353')) {
    country = 'IE';
    timezone = 'Europe/Dublin';
    jurisdiction = 'GB';
  } else if (e164.startsWith('+65')) {
    country = 'SG';
    timezone = 'Asia/Singapore';
    jurisdiction = 'SG';
  } else if (e164.startsWith('+91')) {
    country = 'IN';
    timezone = 'Asia/Kolkata';
    jurisdiction = 'IN';
  } else if (e164.startsWith('+971')) {
    country = 'AE';
    timezone = 'Asia/Dubai';
    jurisdiction = 'AE';
  }

  return { valid: true, e164, country, timezone, jurisdiction };
}

export function getRateForCountry(country: string): RateInfo | null {
  return VERIFIED_RATE_TABLE[country] || null;
}

export function checkCallingHours(
  timezone: string,
  startHHMM: string,
  endHHMM: string,
  allowedDays: number[],
  now: Date = new Date()
): { allowed: boolean; localTimeLabel: string; localDay: number; reason?: string } {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'UTC',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const weekdayStr = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    const hourStr = parts.find((p) => p.type === 'hour')?.value || '12';
    const minStr = parts.find((p) => p.type === 'minute')?.value || '00';
    const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const localDay = dayMap[weekdayStr] ?? 1;
    const hourNum = Number(hourStr) === 24 ? 0 : Number(hourStr);
    const minNum = Number(minStr);
    const currentMinutes = hourNum * 60 + minNum;

    const [sH, sM] = startHHMM.split(':').map(Number);
    const [eH, eM] = endHHMM.split(':').map(Number);
    const startMinutes = (Number.isFinite(sH) ? sH : 8) * 60 + (Number.isFinite(sM) ? sM : 0);
    const endMinutes = (Number.isFinite(eH) ? eH : 20) * 60 + (Number.isFinite(eM) ? eM : 0);
    const localTimeLabel = `${String(hourNum).padStart(2, '0')}:${String(minNum).padStart(2, '0')} (${weekdayStr}, ${timezone})`;

    if (!allowedDays.includes(localDay)) {
      return {
        allowed: false,
        localTimeLabel,
        localDay,
        reason: `Outside permitted calling days in ${timezone} (${localTimeLabel}).`,
      };
    }
    if (currentMinutes < startMinutes || currentMinutes > endMinutes) {
      return {
        allowed: false,
        localTimeLabel,
        localDay,
        reason: `Outside calling hours (${startHHMM}–${endHHMM}) in destination timezone ${timezone}. Current local time is ${localTimeLabel}.`,
      };
    }
    return { allowed: true, localTimeLabel, localDay };
  } catch {
    return {
      allowed: false,
      localTimeLabel: 'Unknown',
      localDay: 0,
      reason: `Unable to verify calling hours for timezone "${timezone}". Call blocked safely.`,
    };
  }
}
