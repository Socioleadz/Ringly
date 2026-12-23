import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware.ts';
import { RecordingService } from './recording.service.ts';
import { recordingActionSchema } from './recording.validation.ts';

export class RecordingController {
  constructor(private readonly service: RecordingService) {}

  control = async (req: AuthRequest, res: Response) => {
    const parsed = recordingActionSchema.parse(req.body);
    const call = await this.service.control(
      req.authWorkspaceId!,
      req.authUser!,
      req.params.id,
      parsed.action,
      parsed.dtmfDigit
    );
    res.json({ call });
  };

  uploadSegment = async (req: AuthRequest, res: Response) => {
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const rawMime = String(req.headers['content-type'] || req.query.mimeType || 'audio/webm').split(';')[0].trim();
    const durationSecRaw = Number(req.query.durationSeconds ?? req.headers['x-segment-duration'] ?? 0);
    const out = await this.service.uploadSegment({
      workspaceId: req.authWorkspaceId!,
      user: req.authUser!,
      callId: req.params.id,
      buffer: buf,
      rawMime,
      durationSecRaw,
      startedAtRaw: typeof req.query.startedAt === 'string' ? req.query.startedAt : undefined,
      endedAtRaw: typeof req.query.endedAt === 'string' ? req.query.endedAt : undefined,
      finalizeStatus: req.query.finalize === '1' || req.query.finalize === 'true',
    });
    res.status(201).json(out);
  };

  issueAccess = async (req: AuthRequest, res: Response) => {
    res.json(await this.service.issuePlaybackGrant(req.authWorkspaceId!, req.authUser!, req.params.id));
  };

  stream = async (req: AuthRequest, res: Response) => {
    const grantToken = typeof req.query.grant === 'string' ? req.query.grant.trim() : '';
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const segParam = req.query.segment !== undefined ? Number(req.query.segment) : 0;

    const { buffer, contentType, ext, safeFileLabel } = await this.service.resolveStream({
      callId: req.params.id,
      grantToken,
      bearerToken,
      segmentIndex: segParam,
    });

    const total = buffer.length;
    const isDownload = req.query.download === '1';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="recording-${safeFileLabel}.${ext}"`
    );

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
        if (start >= 0 && start <= end && start < total) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          res.end(buffer.subarray(start, end + 1));
          return;
        }
      }
    }

    res.status(200);
    res.setHeader('Content-Length', String(total));
    res.end(buffer);
  };
}
