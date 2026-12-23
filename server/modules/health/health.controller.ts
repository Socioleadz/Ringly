import { Request, Response } from 'express';
import { healthService } from './health.service.ts';

export const healthController = {
  health: async (_req: Request, res: Response) => {
    const result = await healthService.getHealth();
    res.status(result.statusCode).json(result.body);
  },

  ready: async (_req: Request, res: Response) => {
    const result = await healthService.getReadiness();
    res.status(result.statusCode).json(result.body);
  },

  capabilities(_req: Request, res: Response) {
    res.json(healthService.getCapabilities());
  },
};
