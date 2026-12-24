import { Request, Response } from 'express';
import type { ProviderId } from '../../database/types.ts';
import { WebhookService } from './webhook.service.ts';

const VALID_PROVIDERS = new Set(['signalwire', 'twilio', 'telnyx', 'plivo', 'vonage']);

function extractRawAndParsed(req: Request): {
  rawBody: string;
  contentType: string;
  params: Record<string, string>;
  payload: Record<string, unknown>;
} {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  const rawBody = Buffer.isBuffer(req.body)
    ? req.body.toString('utf8')
    : typeof req.body === 'string'
    ? req.body
    : '';
  const params: Record<string, string> = {};
  let payload: Record<string, unknown> = {};

  if (contentType.includes('application/x-www-form-urlencoded')) {
    const usp = new URLSearchParams(rawBody);
    for (const [k, v] of usp.entries()) {
      params[k] = v;
      payload[k] = v;
    }
  } else if (rawBody) {
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      payload = {};
    }
  }

  // Merge query parameters (e.g., reservationId) without overwriting explicit body fields
  for (const [k, v] of Object.entries(req.query)) {
    if (payload[k] === undefined && typeof v === 'string') {
      payload[k] = v;
    }
  }

  return { rawBody, contentType, params, payload };
}

function normalizeHeaders(req: Request): Record<string, string | undefined> {
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    headers[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
  }
  return headers;
}

function buildWebhookBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  return `${req.protocol}://${req.get('host')}`;
}

export class WebhookController {
  constructor(private readonly service: WebhookService) {}

  ingest = async (req: Request, res: Response) => {
    const providerId = req.params.providerId as ProviderId;
    if (!VALID_PROVIDERS.has(providerId)) {
      res.status(404).json({ error: 'Unknown provider webhook' });
      return;
    }
    const { rawBody, contentType, params, payload } = extractRawAndParsed(req);
    const headers = normalizeHeaders(req);
    const fullUrl = `${buildWebhookBaseUrl(req)}${req.originalUrl}`;

    const result = await this.service.process({
      providerId,
      url: fullUrl,
      rawBody,
      contentType,
      params,
      headers,
      payload,
      direction: 'event',
    });

    if (!result.accepted) {
      res.status(403).json({ error: result.reason });
      return;
    }
    res.status(200).json(result);
  };

  answer = async (req: Request, res: Response) => {
    const providerId = req.params.providerId as ProviderId;
    if (!VALID_PROVIDERS.has(providerId)) {
      res.status(404).json({ error: 'Unknown provider webhook' });
      return;
    }
    const { rawBody, contentType, params, payload } = extractRawAndParsed(req);
    const headers = normalizeHeaders(req);
    const webhookBaseUrl = buildWebhookBaseUrl(req);
    const fullUrl = `${webhookBaseUrl}${req.originalUrl}`;

    const response = await this.service.handleAnswer({
      providerId,
      url: fullUrl,
      webhookBaseUrl,
      rawBody,
      contentType,
      params,
      headers,
      payload,
    });

    res.status(response.status).type(response.contentType).send(response.body);
  };

  recording = async (req: Request, res: Response) => {
    const providerId = req.params.providerId as ProviderId;
    if (!VALID_PROVIDERS.has(providerId)) {
      res.status(404).json({ error: 'Unknown provider webhook' });
      return;
    }
    const { rawBody, contentType, params, payload } = extractRawAndParsed(req);
    const headers = normalizeHeaders(req);
    const fullUrl = `${buildWebhookBaseUrl(req)}${req.originalUrl}`;

    const result = await this.service.process({
      providerId,
      url: fullUrl,
      rawBody,
      contentType,
      params,
      headers,
      payload,
      direction: 'recording',
    });

    if (!result.accepted) {
      res.status(403).json({ error: result.reason });
      return;
    }
    res.status(200).json(result);
  };
}
