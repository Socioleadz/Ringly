import 'dotenv/config';

export interface StartupEnvValidationResult {
  databaseUrl: string;
  directDatabaseUrl: string;
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  warnings: string[];
}

function isValidPostgresUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:';
  } catch {
    return false;
  }
}

export const env = {
  get port(): number {
    return Number(process.env.PORT || 3000);
  },
  get nodeEnv(): string {
    return process.env.NODE_ENV || 'development';
  },
  get isProduction(): boolean {
    return process.env.NODE_ENV === 'production';
  },
  get isStaging(): boolean {
    return process.env.NODE_ENV === 'staging';
  },
  get isTest(): boolean {
    return process.env.NODE_ENV === 'test';
  },
  get appUrl(): string {
    return process.env.APP_URL || `http://localhost:${this.port}`;
  },
  get databaseUrl(): string {
    return (process.env.DATABASE_URL || '').trim();
  },
  get directDatabaseUrl(): string {
    return (process.env.DIRECT_URL || process.env.DATABASE_URL || '').trim();
  },
  get emailMode(): { configured: boolean; mode: 'resend' | 'manual_link' } {
    const configured = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
    return { configured, mode: configured ? 'resend' : 'manual_link' };
  },
  refreshCookieName: 'ringly_rt',
  accessTokenTtlSeconds: 900, // 15 min
  refreshTokenTtlSeconds: 7 * 86400, // 7 days
};

export function getEmailMode(): { configured: boolean; mode: 'resend' | 'manual_link' } {
  return env.emailMode;
}

/**
 * Strictly validates all required environment variables during backend startup.
 * Fails fast if DATABASE_URL is missing or invalid in ANY non-test environment.
 * In production/staging, also enforces persistent cryptographic secrets.
 */
export function validateStartupEnv(): StartupEnvValidationResult {
  const warnings: string[] = [];

  if (!env.databaseUrl) {
    throw new Error(
      'FATAL: DATABASE_URL is missing. Ringly requires a valid Neon PostgreSQL connection string and refuses to fall back to disk or in-memory storage.'
    );
  }
  if (!isValidPostgresUrl(env.databaseUrl)) {
    throw new Error(
      'FATAL: DATABASE_URL is invalid. Expected a postgres:// or postgresql:// connection URL.'
    );
  }
  if (env.directDatabaseUrl && !isValidPostgresUrl(env.directDatabaseUrl)) {
    throw new Error(
      'FATAL: DIRECT_URL is invalid. Expected a postgres:// or postgresql:// connection URL.'
    );
  }

  const missingSecrets: string[] = [];
  if (!process.env.ENCRYPTION_KEY || process.env.ENCRYPTION_KEY.length < 32) {
    missingSecrets.push('ENCRYPTION_KEY (min 32 chars)');
  }
  if (!process.env.JWT_ACCESS_SECRET || process.env.JWT_ACCESS_SECRET.length < 32) {
    missingSecrets.push('JWT_ACCESS_SECRET (min 32 chars)');
  }
  if (!process.env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET.length < 32) {
    missingSecrets.push('JWT_REFRESH_SECRET (min 32 chars)');
  }

  if (missingSecrets.length > 0) {
    if (env.isProduction || env.isStaging) {
      throw new Error(
        `FATAL: Missing or too-short required secrets in ${env.nodeEnv}: ${missingSecrets.join(', ')}.`
      );
    }
    warnings.push(
      `Non-production warning: missing strong env secret(s): ${missingSecrets.join(', ')}. Sessions and encrypted credentials will reset on restart until configured in .env.`
    );
  }

  if (!Number.isInteger(env.port) || env.port <= 0 || env.port > 65535) {
    throw new Error(`FATAL: Invalid PORT value "${process.env.PORT}".`);
  }

  return {
    databaseUrl: env.databaseUrl,
    directDatabaseUrl: env.directDatabaseUrl,
    port: env.port,
    nodeEnv: env.nodeEnv,
    isProduction: env.isProduction,
    warnings,
  };
}
