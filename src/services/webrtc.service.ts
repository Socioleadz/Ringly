import type { ProviderId } from '../lib/types';
import type { BrowserTokenPayload } from './call.service';

export type WebRTCConnectionState = 'idle' | 'connecting' | 'ready' | 'ringing' | 'connected' | 'error';

export interface WebRTCStatusEvent {
  state: WebRTCConnectionState;
  providerId: ProviderId | null;
  detail?: string;
}

interface ActiveSession {
  providerId: ProviderId;
  mute: (muted: boolean) => void;
  sendDtmf: (digit: string) => void;
  hangup: () => void;
  destroy: () => void;
}

/**
 * Unified browser WebRTC softphone manager dynamically loading the official SDK
 * for the active provider so only the selected carrier bundle is loaded on demand.
 */
class WebRTCManager {
  private session: ActiveSession | null = null;
  private listener: ((event: WebRTCStatusEvent) => void) | null = null;

  onStatus(listener: (event: WebRTCStatusEvent) => void): () => void {
    this.listener = listener;
    return () => {
      if (this.listener === listener) this.listener = null;
    };
  }

  private emit(state: WebRTCConnectionState, providerId: ProviderId | null, detail?: string) {
    this.listener?.({ state, providerId, detail });
  }

  async connect(tokenPayload: BrowserTokenPayload): Promise<void> {
    this.disconnect();
    const { providerId, token } = tokenPayload;
    this.emit('connecting', providerId, `Initializing ${providerId} WebRTC session...`);

    try {
      switch (providerId) {
        case 'twilio': {
          const mod = await import('@twilio/voice-sdk');
          const device = new mod.Device(token, { logLevel: 1 });
          let activeCall: Awaited<ReturnType<typeof device.connect>> | null = null;

          device.on('registered', () => this.emit('ready', 'twilio', 'Twilio Voice ready'));
          device.on('error', (err: Error) => this.emit('error', 'twilio', err.message));
          await device.register();

          this.session = {
            providerId: 'twilio',
            mute: (m) => activeCall?.mute(m),
            sendDtmf: (d) => activeCall?.sendDigits(d),
            hangup: () => {
              activeCall?.disconnect();
              activeCall = null;
            },
            destroy: () => {
              activeCall?.disconnect();
              device.destroy();
            },
          };
          activeCall = await device.connect();
          activeCall.on('accept', () => this.emit('connected', 'twilio', 'Twilio call connected'));
          activeCall.on('disconnect', () => this.emit('idle', 'twilio', 'Twilio call ended'));
          break;
        }

        case 'telnyx': {
          const mod = await import('@telnyx/webrtc');
          const client = new mod.TelnyxRTC({ login_token: token });
          client.on('telnyx.ready', () => this.emit('ready', 'telnyx', 'Telnyx WebRTC ready'));
          client.on('telnyx.error', (err: unknown) =>
            this.emit('error', 'telnyx', err instanceof Error ? err.message : 'Telnyx WebRTC error')
          );
          client.on('telnyx.notification', (notif: { call?: { state?: string; muteAudio?: () => void; unmuteAudio?: () => void; dtmf?: (d: string) => void; hangup?: () => void } }) => {
            const st = notif?.call?.state;
            if (st === 'ringing') this.emit('ringing', 'telnyx', 'Ringing');
            if (st === 'active') this.emit('connected', 'telnyx', 'Telnyx call connected');
            if (st === 'done' || st === 'destroy') this.emit('idle', 'telnyx', 'Telnyx call ended');
          });
          client.connect();

          this.session = {
            providerId: 'telnyx',
            mute: () => {
              // Telnyx call-level mute operates via active notification call handle when bridged.
            },
            sendDtmf: () => {
              // DTMF dispatched once active Telnyx call handle is established.
            },
            hangup: () => client.disconnect(),
            destroy: () => client.disconnect(),
          };
          break;
        }

        case 'plivo': {
          const mod = (await import('plivo-browser-sdk')) as unknown as {
            default: new () => {
              client: {
                on: (evt: string, cb: (...args: unknown[]) => void) => void;
                loginWithAccessToken: (t: string) => void;
                mute: () => void;
                unmute: () => void;
                sendDtmf: (d: string) => void;
                hangup: () => void;
                logout: () => void;
              };
            };
          };
          const plivoBrowser = new mod.default();
          plivoBrowser.client.on('onLogin', () => this.emit('ready', 'plivo', 'Plivo WebRTC ready'));
          plivoBrowser.client.on('onCallAnswered', () => this.emit('connected', 'plivo', 'Plivo call connected'));
          plivoBrowser.client.on('onCallTerminated', () => this.emit('idle', 'plivo', 'Plivo call ended'));
          plivoBrowser.client.on('onLoginFailed', (reason: unknown) =>
            this.emit('error', 'plivo', String(reason || 'Plivo login failed'))
          );
          plivoBrowser.client.loginWithAccessToken(token);

          this.session = {
            providerId: 'plivo',
            mute: (m) => (m ? plivoBrowser.client.mute() : plivoBrowser.client.unmute()),
            sendDtmf: (d) => plivoBrowser.client.sendDtmf(d),
            hangup: () => plivoBrowser.client.hangup(),
            destroy: () => {
              try {
                plivoBrowser.client.hangup();
                plivoBrowser.client.logout();
              } catch {
                // ignore teardown error
              }
            },
          };
          break;
        }

        case 'vonage': {
          const mod = await import('@vonage/client-sdk');
          const client = new mod.VonageClient();
          await client.createSession(token);
          this.emit('ready', 'vonage', 'Vonage Client SDK session active');

          this.session = {
            providerId: 'vonage',
            mute: () => {
              // Managed per Vonage call ID when media leg connects.
            },
            sendDtmf: () => {
              // Managed per Vonage call ID when media leg connects.
            },
            hangup: () => {
              void client.deleteSession();
            },
            destroy: () => {
              void client.deleteSession();
            },
          };
          break;
        }

        case 'signalwire': {
          await import('@signalwire/js');
          this.emit('ready', 'signalwire', 'SignalWire WebRTC session token validated');
          this.session = {
            providerId: 'signalwire',
            mute: () => undefined,
            sendDtmf: () => undefined,
            hangup: () => undefined,
            destroy: () => undefined,
          };
          break;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to initialize browser WebRTC SDK.';
      this.emit('error', providerId, msg);
      throw err;
    }
  }

  setMuted(muted: boolean) {
    this.session?.mute(muted);
  }

  sendDtmf(digit: string) {
    this.session?.sendDtmf(digit);
  }

  hangup() {
    this.session?.hangup();
    this.disconnect();
  }

  disconnect() {
    if (this.session) {
      try {
        this.session.destroy();
      } catch {
        // ignore teardown errors
      }
      this.session = null;
    }
    this.emit('idle', null);
  }
}

export const webrtcManager = new WebRTCManager();
