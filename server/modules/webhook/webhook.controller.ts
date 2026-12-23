import { Request, Response } from 'express';
import type { ProviderId } from '../../database/types.ts';
import { WebhookService } from './webhook.service.ts';

const VALID_PROVIDERS = new Set(['signalwire', 'twilio', 'telnyx', 'plivo', 'vonage']);

export class WebhookController {
  constructor(private readonly service: WebhookService) {}

  ingest = async (req: Request, res: Response) => {
    const providerId = req.params.providerId as ProviderId;
    if (!VALID_PROVIDERS.has(providerId)) {
      res.status(404).json({ error: 'Unknown provider webhook' });
      return;
    }
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body || {});
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(rawBody || '{}') as Record<string, unknown>;
    } catch {
      payload = {};
    }
    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      headers[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
    }
    const signingSecret = process.env[`${providerId.toUpperCase()}_WEBHOOK_SECRET`] || '';
    const publicKeyBase64 = process.env[`${providerId.toUpperCase()}_PUBLIC_KEY`] || undefined;
    const fullUrl = `${req.protocol}://${req.get('host')}${req.originalUrl}`;

    const result = await this.service.process({
      providerId,
      url: fullUrl,
      rawBody,
      headers,
      payload,
      signingSecret,
      publicKeyBase64,
    });

    if (!result.accepted) {
      res.status(403).json({ error: result.reason });
      return;
    }
    res.status(200).json(result);
  };
}
