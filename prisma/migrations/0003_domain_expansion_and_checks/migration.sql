-- Additive migration 0003: domain expansion (Reminder, RefreshToken, PasswordResetToken, Voicemail),
-- immutable historical snapshot columns, independent CallScript ownership, company profile metadata,
-- and PostgreSQL-native CHECK constraints.
-- Does NOT modify already-applied 0001_init or 0002_concurrency_indexes.

-- CreateEnum
CREATE TYPE "ReminderType" AS ENUM ('personal_followup', 'callback', 'task', 'target_goal', 'activity', 'custom');

-- AlterTable: Workspace
ALTER TABLE "Workspace"
  ADD COLUMN IF NOT EXISTS "companyProfileJson" JSONB;

-- AlterTable: User
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "defaultCallerIdId" TEXT,
  ADD COLUMN IF NOT EXISTS "dailyMeetingTarget" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS "notificationsEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: Contact
ALTER TABLE "Contact"
  ADD COLUMN IF NOT EXISTS "categoryNameSnapshot" TEXT;

-- AlterTable: FollowUp
ALTER TABLE "FollowUp"
  ADD COLUMN IF NOT EXISTS "ownerNameSnapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "contactName" TEXT,
  ADD COLUMN IF NOT EXISTS "companyName" TEXT,
  ADD COLUMN IF NOT EXISTS "phoneE164" TEXT,
  ADD COLUMN IF NOT EXISTS "categoryId" TEXT,
  ADD COLUMN IF NOT EXISTS "categoryNameSnapshot" TEXT;

-- AlterTable: CallScript
ALTER TABLE "CallScript"
  ADD COLUMN IF NOT EXISTS "ownerUserId" TEXT;

-- AlterTable: Call
ALTER TABLE "Call"
  ADD COLUMN IF NOT EXISTS "userNameSnapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "contactNameSnapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "companyNameSnapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "categoryId" TEXT,
  ADD COLUMN IF NOT EXISTS "categoryNameSnapshot" TEXT;

-- CreateTable: RefreshToken
CREATE TABLE IF NOT EXISTS "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "sessionVersion" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable: PasswordResetToken
CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Reminder
CREATE TABLE IF NOT EXISTS "Reminder" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "type" "ReminderType" NOT NULL DEFAULT 'personal_followup',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "contactId" TEXT,
    "contactNameSnapshot" TEXT,
    "completedAt" TIMESTAMP(3),
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Voicemail
CREATE TABLE IF NOT EXISTS "Voicemail" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "providerId" "ProviderId" NOT NULL,
    "callerIdId" TEXT NOT NULL,
    "callerIdE164" TEXT NOT NULL,
    "fromE164" TEXT NOT NULL,
    "contactId" TEXT,
    "contactName" TEXT,
    "routedUserId" TEXT,
    "routingReason" TEXT NOT NULL DEFAULT '',
    "durationSeconds" INTEGER NOT NULL DEFAULT 0,
    "transcript" TEXT NOT NULL DEFAULT '',
    "listened" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Voicemail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "RefreshToken_userId_expiresAt_idx" ON "RefreshToken"("userId", "expiresAt");
CREATE INDEX IF NOT EXISTS "RefreshToken_workspaceId_revokedAt_idx" ON "RefreshToken"("workspaceId", "revokedAt");

CREATE UNIQUE INDEX IF NOT EXISTS "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "PasswordResetToken_userId_expiresAt_idx" ON "PasswordResetToken"("userId", "expiresAt");

CREATE INDEX IF NOT EXISTS "Reminder_workspaceId_ownerUserId_status_dueAt_idx" ON "Reminder"("workspaceId", "ownerUserId", "status", "dueAt");
CREATE INDEX IF NOT EXISTS "CallScript_workspaceId_ownerUserId_archived_idx" ON "CallScript"("workspaceId", "ownerUserId", "archived");
CREATE INDEX IF NOT EXISTS "Voicemail_workspaceId_routedUserId_createdAt_idx" ON "Voicemail"("workspaceId", "routedUserId", "createdAt");
CREATE INDEX IF NOT EXISTS "Target_workspaceId_scope_userId_period_idx" ON "Target"("workspaceId", "scope", "userId", "period");
CREATE INDEX IF NOT EXISTS "WebhookEvent_workspaceId_providerId_receivedAt_idx" ON "WebhookEvent"("workspaceId", "providerId", "receivedAt");

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CallScript" ADD CONSTRAINT "CallScript_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Voicemail" ADD CONSTRAINT "Voicemail_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- PostgreSQL-native CHECK constraints for data integrity
ALTER TABLE "User"
  ADD CONSTRAINT "User_dailyTarget_non_negative" CHECK ("dailyTarget" >= 0),
  ADD CONSTRAINT "User_dailyMeetingTarget_non_negative" CHECK ("dailyMeetingTarget" >= 0),
  ADD CONSTRAINT "User_sessionVersion_positive" CHECK ("sessionVersion" >= 1);

ALTER TABLE "Reservation"
  ADD CONSTRAINT "Reservation_maxDurationSeconds_positive" CHECK ("maxDurationSeconds" > 0),
  ADD CONSTRAINT "Reservation_heldAmountUsd_non_negative" CHECK ("heldAmountUsd" >= 0),
  ADD CONSTRAINT "Reservation_estimatedRatePerMinuteUsd_non_negative" CHECK ("estimatedRatePerMinuteUsd" >= 0);

ALTER TABLE "Call"
  ADD CONSTRAINT "Call_durationSeconds_non_negative" CHECK ("durationSeconds" >= 0),
  ADD CONSTRAINT "Call_heldAmountUsd_non_negative" CHECK ("heldAmountUsd" >= 0);

ALTER TABLE "Target"
  ADD CONSTRAINT "Target_callTarget_positive" CHECK ("callTarget" >= 1),
  ADD CONSTRAINT "Target_meetingTarget_non_negative" CHECK ("meetingTarget" >= 0);

ALTER TABLE "Voicemail"
  ADD CONSTRAINT "Voicemail_durationSeconds_non_negative" CHECK ("durationSeconds" >= 0);
