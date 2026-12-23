import { env } from '../config/env.ts';

export interface NeonConnectionConfig {
  configured: boolean;
  pooledUrlConfigured: boolean;
  directUrlConfigured: boolean;
  mode: 'postgres';
}

/**
 * Reports Neon PostgreSQL connection configuration without exposing secret URLs.
 * Ringly strictly runs in PostgreSQL mode — disk/JSON fallback has been permanently removed.
 */
export function getNeonConnectionConfig(): NeonConnectionConfig {
  const pooled = Boolean(env.databaseUrl);
  const direct = Boolean(env.directDatabaseUrl);
  return {
    configured: pooled,
    pooledUrlConfigured: pooled,
    directUrlConfigured: direct,
    mode: 'postgres',
  };
}
