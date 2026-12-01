BEGIN;

INSERT INTO "AuthorityMandate" (
  "id",
  "companyId",
  "mandateKey",
  "scopeId",
  "agentId",
  "mode",
  "status",
  "contractHash",
  "readSet",
  "writeSet",
  "resourceSelectors",
  "prohibitedActions",
  "approvedByUserId",
  "issuedAt",
  "expiresAt",
  "revokedAt",
  "version"
)
SELECT
  values_table."id",
  '00000000-0000-0000-0000-000000000001',
  values_table."mandateKey",
  values_table."scopeId",
  values_table."agentId",
  'READ_ONLY',
  'APPROVED',
  repeat('b', 64),
  '["i18n.catalog.read"]'::jsonb,
  '[]'::jsonb,
  jsonb_build_array(values_table."agentId"),
  '["dictionary.write","self.grant-authority","scope.expand","guardian.takeover"]'::jsonb,
  (
    SELECT "id"
    FROM "User"
    WHERE "companyId" = '00000000-0000-0000-0000-000000000001'
    ORDER BY "createdAt", "id"
    LIMIT 1
  ),
  CURRENT_TIMESTAMP,
  NULL,
  NULL,
  1
FROM (
  VALUES
    ('a6520000-0000-4000-8000-000000000004'::uuid, 'operational-acp-control-plane-v1', 'premium.authority', 'agm.authority.control-plane'),
    ('a6520000-0000-4000-8000-000000000001'::uuid, 'operational-linguist-it-v1', 'premium.linguistic.it', 'premium-linguist-it'),
    ('a6520000-0000-4000-8000-000000000002'::uuid, 'operational-linguist-es-v1', 'premium.linguistic.es', 'premium-linguist-es'),
    ('a6520000-0000-4000-8000-000000000003'::uuid, 'operational-linguist-sv-v1', 'premium.linguistic.sv', 'premium-linguist-sv')
) AS values_table("id", "mandateKey", "scopeId", "agentId")
WHERE EXISTS (
  SELECT 1
  FROM "User"
  WHERE "companyId" = '00000000-0000-0000-0000-000000000001'
)
ON CONFLICT ("companyId", "mandateKey") DO UPDATE SET
  "scopeId" = EXCLUDED."scopeId",
  "agentId" = EXCLUDED."agentId",
  "mode" = EXCLUDED."mode",
  "status" = 'APPROVED',
  "contractHash" = EXCLUDED."contractHash",
  "readSet" = EXCLUDED."readSet",
  "writeSet" = EXCLUDED."writeSet",
  "resourceSelectors" = EXCLUDED."resourceSelectors",
  "prohibitedActions" = EXCLUDED."prohibitedActions",
  "approvedByUserId" = EXCLUDED."approvedByUserId",
  "expiresAt" = NULL,
  "revokedAt" = NULL,
  "version" = "AuthorityMandate"."version" + 1;

COMMIT;
