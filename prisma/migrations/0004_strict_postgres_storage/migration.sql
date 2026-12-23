-- Additive migration 0004: strict PostgreSQL runtime persistence (zero local disk JSON / audio files).
-- Preserves all existing Neon data and NEVER modifies 0001_init, 0002_concurrency_indexes, or 0003_domain_expansion_and_checks.

-- AlterTable: Invitation
ALTER TABLE "Invitation"
  ADD COLUMN IF NOT EXISTS "lastError" TEXT;

-- AlterTable: PasswordResetToken
ALTER TABLE "PasswordResetToken"
  ADD COLUMN IF NOT EXISTS "mode" TEXT NOT NULL DEFAULT 'manual_link',
  ADD COLUMN IF NOT EXISTS "createdByUserId" TEXT;

-- AlterTable: Contact
ALTER TABLE "Contact"
  ADD COLUMN IF NOT EXISTS "mobileRaw" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "additionalNumbers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "sharedNotesJson" JSONB NOT NULL DEFAULT '[]'::jsonb;

-- AlterTable: ProviderConnection
ALTER TABLE "ProviderConnection"
  ADD COLUMN IF NOT EXISTS "credentialFieldsConfigured" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastError" TEXT;

-- AlterTable: CallerIdNumber
ALTER TABLE "CallerIdNumber"
  ADD COLUMN IF NOT EXISTS "approvedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rateVerified" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: SuppressionEntry
ALTER TABLE "SuppressionEntry"
  ADD COLUMN IF NOT EXISTS "addedByName" TEXT NOT NULL DEFAULT '';

-- AlterTable: Reservation
ALTER TABLE "Reservation"
  ADD COLUMN IF NOT EXISTS "providerConnectionId" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "callId" TEXT;

-- AlterTable: Call
ALTER TABLE "Call"
  ADD COLUMN IF NOT EXISTS "userName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "contactName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "companyName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "providerConnectionId" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "statusHistoryJson" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "estimatedRatePerMinuteUsd" DECIMAL(10,5) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "callbackRoutingReason" TEXT;

-- AlterTable: WebhookEvent
ALTER TABLE "WebhookEvent"
  ADD COLUMN IF NOT EXISTS "callId" TEXT,
  ADD COLUMN IF NOT EXISTS "reservationId" TEXT;

-- AlterTable: Notification
ALTER TABLE "Notification"
  ADD COLUMN IF NOT EXISTS "resourceType" TEXT,
  ADD COLUMN IF NOT EXISTS "resourceId" TEXT;

-- CreateTable: RecordingAudioSegment (stores recorded audio bytes directly in PostgreSQL BYTEA instead of local disk)
CREATE TABLE IF NOT EXISTS "RecordingAudioSegment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecordingAudioSegment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RecordingAudioSegment_callId_filename_key"
  ON "RecordingAudioSegment"("callId", "filename");
CREATE INDEX IF NOT EXISTS "RecordingAudioSegment_workspaceId_callId_idx"
  ON "RecordingAudioSegment"("workspaceId", "callId");

-- CreateTable: JobRun
CREATE TABLE IF NOT EXISTS "JobRun" (
    "id" TEXT NOT NULL,
    "jobName" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "processedCount" INTEGER NOT NULL DEFAULT 0,
    "detail" TEXT NOT NULL DEFAULT '',
    "ranAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "JobRun_jobName_ranAt_idx" ON "JobRun"("jobName", "ranAt");
