import express from 'express';
import { RinglyStore } from '../database/index.ts';
import { errorHandler } from '../middleware/error.middleware.ts';
import { createAuthRoutes } from '../modules/auth/auth.routes.ts';
import { createBootstrapRoutes } from '../modules/bootstrap/bootstrap.routes.ts';
import { createCallRoutes } from '../modules/call/call.routes.ts';
import { createCategoryRoutes } from '../modules/category/category.routes.ts';
import { createCompanyRoutes } from '../modules/company/company.routes.ts';
import { createComplianceRoutes } from '../modules/compliance/compliance.routes.ts';
import { createContactRoutes } from '../modules/contact/contact.routes.ts';
import { createFollowUpRoutes } from '../modules/followup/followup.routes.ts';
import { createHealthRoutes } from '../modules/health/health.routes.ts';
import { createNotificationRoutes } from '../modules/notification/notification.routes.ts';
import { createProviderRoutes } from '../modules/provider/provider.routes.ts';
import { createRecordingRoutes } from '../modules/recording/recording.routes.ts';
import { createReminderRoutes } from '../modules/reminder/reminder.routes.ts';
import { createScriptRoutes } from '../modules/script/script.routes.ts';
import { createSessionRoutes } from '../modules/session/session.routes.ts';
import { createSuppressionRoutes } from '../modules/suppression/suppression.routes.ts';
import { createTargetRoutes } from '../modules/target/target.routes.ts';
import { createUserRoutes } from '../modules/user/user.routes.ts';
import { createWebhookRoutes } from '../modules/webhook/webhook.routes.ts';

export function createApiRouter(store: RinglyStore) {
  const router = express.Router();

  // Never allow browsers, proxies, or service workers to serve stale authoritative API data.
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  router.use(createHealthRoutes());
  router.use(createCompanyRoutes(store));
  router.use(createAuthRoutes(store));
  router.use(createSessionRoutes(store));
  router.use(createWebhookRoutes(store));
  router.use(createBootstrapRoutes(store));
  router.use(createUserRoutes(store));
  router.use(createCategoryRoutes(store));
  router.use(createContactRoutes(store));
  router.use(createCallRoutes(store));
  router.use(createRecordingRoutes(store));
  router.use(createSuppressionRoutes(store));
  router.use(createFollowUpRoutes(store));
  router.use(createReminderRoutes(store));
  router.use(createNotificationRoutes(store));
  router.use(createProviderRoutes(store));
  router.use(createComplianceRoutes(store));
  router.use(createScriptRoutes(store));
  router.use(createTargetRoutes(store));

  router.use(errorHandler);

  return router;
}
