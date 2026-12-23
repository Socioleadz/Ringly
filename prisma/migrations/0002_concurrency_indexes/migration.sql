-- Ringly PostgreSQL Concurrency Guarantees (Partial Unique Indexes)
-- Must execute AFTER 0001_init creates the Reservation and SuppressionEntry tables.

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_outbound_per_caller_id
  ON "Reservation" ("callerIdId")
  WHERE state IN ('reserved', 'initiating', 'active', 'uncertain');

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_outbound_per_workspace_destination
  ON "Reservation" ("workspaceId", "destinationE164")
  WHERE state IN ('reserved', 'initiating', 'active', 'uncertain');

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_outbound_per_contact
  ON "Reservation" ("contactId")
  WHERE "contactId" IS NOT NULL AND state IN ('reserved', 'initiating', 'active', 'uncertain');

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_outbound_per_user
  ON "Reservation" ("userId")
  WHERE state IN ('reserved', 'initiating', 'active', 'uncertain');

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_suppression_per_workspace_phone
  ON "SuppressionEntry" ("workspaceId", "phoneE164")
  WHERE active = true;
