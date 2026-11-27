'use strict';

/**
 * Which phone company the app calls through: SignalWire, Twilio or Telnyx.
 *
 *   PROVIDER = signalwire | twilio | telnyx
 *   Left empty → the first one whose keys are filled in (SignalWire, then Twilio, then Telnyx).
 *
 * All three make outbound calls from the browser. Incoming calls, voicemail and texts are
 * SignalWire-only for now.
 */

const ALL = {
  signalwire: require('./signalwire'),
  twilio: require('./twilio'),
  telnyx: require('./telnyx'),
};
const LABEL = { signalwire: 'SignalWire', twilio: 'Twilio', telnyx: 'Telnyx' };

function name() {
  const p = String(process.env.PROVIDER || '').trim().toLowerCase();
  if (ALL[p]) return p;
  return Object.keys(ALL).find((k) => ALL[k].configured()) || 'signalwire';
}
const cur = () => ALL[name()];

module.exports = {
  name,
  label: () => LABEL[name()],
  configured: () => cur().configured(),
  sdkUrl: () => cur().SDK_URL,
  token: () => cur().token(),
  listNumbers: () => cur().listNumbers(),
  /** was the call really answered? only SignalWire's call log can tell; null = trust the browser */
  answered: async (phone, since) => (cur().answered ? cur().answered(phone, since) : null),
  callerIdEnv: () => process.env[`${name().toUpperCase()}_CALLER_ID`] || '',
  browserOptions: () => (cur().browserOptions ? cur().browserOptions() : {}),
  inbound: () => name() === 'signalwire',
  twilio: ALL.twilio,
  signalwire: ALL.signalwire,
};
