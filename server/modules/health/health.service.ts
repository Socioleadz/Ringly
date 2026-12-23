import { env } from '../../config/env.ts';
import { getNeonConnectionConfig, pingDatabase } from '../../database/index.ts';
import { CAPABILITY_REGISTRY } from '../../providers/adapters.ts';
import { VERIFIED_RATE_TABLE } from '../../utils/phone.ts';

export const healthService = {
  async getHealth() {
    const dbConfig = getNeonConnectionConfig();
    const dbPing = await pingDatabase();
    return {
      statusCode: dbPing.ok ? 200 : 503,
      body: {
        status: dbPing.ok ? 'ok' : 'unavailable',
        service: 'ringly',
        email: env.emailMode,
        database: {
          mode: dbConfig.mode,
          connected: dbPing.ok,
          latencyMs: dbPing.latencyMs,
          ...(dbPing.error ? { error: dbPing.error } : {}),
        },
        timestamp: new Date().toISOString(),
        providersSupported: CAPABILITY_REGISTRY.length,
      },
    };
  },

  async getReadiness() {
    const dbPing = await pingDatabase();
    return {
      statusCode: dbPing.ok ? 200 : 503,
      body: {
        ready: dbPing.ok,
        database: dbPing.ok ? 'connected' : 'unavailable',
        latencyMs: dbPing.latencyMs,
        ...(dbPing.error ? { error: dbPing.error } : {}),
        timestamp: new Date().toISOString(),
      },
    };
  },

  getCapabilities() {
    return {
      capabilities: CAPABILITY_REGISTRY,
      rates: VERIFIED_RATE_TABLE,
      email: env.emailMode,
    };
  },
};
