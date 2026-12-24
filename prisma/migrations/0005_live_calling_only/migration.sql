-- Additive, non-destructive migration for live-only multi-provider calling.
-- Preserves all existing rows; updates only column defaults and legacy sandbox flags.

ALTER TABLE "ProviderConnection"
  ALTER COLUMN "mode" SET DEFAULT 'live';

ALTER TABLE "ProviderConnection"
  ADD COLUMN IF NOT EXISTS "answerUrlPath" TEXT,
  ADD COLUMN IF NOT EXISTS "voiceCapabilitiesJson" JSONB;

UPDATE "ProviderConnection"
  SET "mode" = 'live',
      "answerUrlPath" = COALESCE("answerUrlPath", "webhookUrlPath" || '/answer')
  WHERE "mode" = 'sandbox' OR "answerUrlPath" IS NULL;

ALTER TABLE "CallerIdNumber"
  ALTER COLUMN "isSharedPool" SET DEFAULT true;

ALTER TABLE "CallerIdNumber"
  ADD COLUMN IF NOT EXISTS "providerNumberSid" TEXT,
  ADD COLUMN IF NOT EXISTS "webhookConfigured" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "voiceCapabilitiesJson" JSONB;

-- Make existing caller IDs globally available across workspace users (no individual assignments).
UPDATE "CallerIdNumber"
  SET "isSharedPool" = true,
      "assignedUserIds" = ARRAY[]::TEXT[]
  WHERE "isSharedPool" = false OR array_length("assignedUserIds", 1) > 0;

ALTER TABLE "WebhookEvent"
  ADD COLUMN IF NOT EXISTS "direction" TEXT,
  ADD COLUMN IF NOT EXISTS "contentType" TEXT;
