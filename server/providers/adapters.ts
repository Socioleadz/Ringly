import { CapabilityRegistryEntry, ProviderId } from '../database/types.ts';
import { PLIVO_CAPABILITY, plivoProvider } from './plivo.provider.ts';
import { SIGNALWIRE_CAPABILITY, signalwireProvider } from './signalwire.provider.ts';
import { TELNYX_CAPABILITY, telnyxProvider } from './telnyx.provider.ts';
import { TWILIO_CAPABILITY, twilioProvider } from './twilio.provider.ts';
import { TelephonyProviderAdapter } from './types.ts';
import { VONAGE_CAPABILITY, vonageProvider } from './vonage.provider.ts';

// Verified Live Capability Registry (grounded in official documentation for all 5 providers).
export const CAPABILITY_REGISTRY: CapabilityRegistryEntry[] = [
  SIGNALWIRE_CAPABILITY,
  TWILIO_CAPABILITY,
  TELNYX_CAPABILITY,
  PLIVO_CAPABILITY,
  VONAGE_CAPABILITY,
];

export const PROVIDER_ADAPTERS: Record<ProviderId, TelephonyProviderAdapter> = {
  signalwire: signalwireProvider,
  twilio: twilioProvider,
  telnyx: telnyxProvider,
  plivo: plivoProvider,
  vonage: vonageProvider,
};

export function getProviderAdapter(providerId: ProviderId): TelephonyProviderAdapter {
  const adapter = PROVIDER_ADAPTERS[providerId];
  if (!adapter) {
    throw new Error(`Unsupported telephony provider: ${providerId}`);
  }
  return adapter;
}
