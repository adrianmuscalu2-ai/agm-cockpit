CREATE TABLE IF NOT EXISTS "GmailReplaySuppression" (
  "companyId" UUID NOT NULL,
  "messageId" UUID NOT NULL,
  "digest" VARCHAR(64) NOT NULL CHECK ("digest" ~ '^[a-f0-9]{64}$'),
  "keyId" VARCHAR(64) NOT NULL CHECK ("keyId" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "GmailReplaySuppression_pkey" PRIMARY KEY ("companyId", "digest")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GmailReplaySuppression_companyId_messageId_key"
  ON "GmailReplaySuppression" ("companyId", "messageId");
CREATE INDEX IF NOT EXISTS "GmailReplaySuppression_keyId_idx" ON "GmailReplaySuppression" ("keyId");
