ALTER TABLE "OperationalLinguistBaseline"
  DROP CONSTRAINT IF EXISTS "OperationalLinguistBaseline_contract_check";

UPDATE "OperationalLinguistBaseline"
SET "digest" = 'sha256:4f702ac92e7ac042eddb916e65e0e621751742829932079486457f03984499aa'
WHERE "version" = 'agm.operational-linguist.v1'
  AND "digest" IN (
    'sha256:3888efd48d32036e9a0b0f9880859938c26519e1d190a863f04f50204e2fbdf4',
    'sha256:f5c9ffef6cdd240f7788f024942f00f606dfb208032fc3ed3d558bee69a22820'
  );

ALTER TABLE "OperationalLinguistBaseline"
  ADD CONSTRAINT "OperationalLinguistBaseline_contract_check"
  CHECK (
    "version" = 'agm.operational-linguist.v1'
    AND "digest" = 'sha256:4f702ac92e7ac042eddb916e65e0e621751742829932079486457f03984499aa'
    AND "status" IN ('PREPARED', 'ACTIVE', 'SUSPENDED')
    AND "authorityEpoch" >= 0
  );

ALTER TABLE "OperationalLinguistEvidence"
  DROP CONSTRAINT IF EXISTS "OperationalLinguistEvidence_canonical_check";

ALTER TABLE "OperationalLinguistEvidence"
  ADD CONSTRAINT "OperationalLinguistEvidence_canonical_check"
  CHECK (
    "schemaVersion" = 'agm.operational-linguist-evidence.v1'
    AND "baselineVersion" = 'agm.operational-linguist.v1'
    AND "baselineDigest" IN (
      'sha256:3888efd48d32036e9a0b0f9880859938c26519e1d190a863f04f50204e2fbdf4',
      'sha256:4f702ac92e7ac042eddb916e65e0e621751742829932079486457f03984499aa'
    )
    AND "operationalState" = 'ONLINE'
    AND "contractVersion" = 'agm.linguistic-resource-counts.v1'
    AND "contractDigest" IN (
      'sha256:8c2207d91a261c69af17eca9746867c14c603dcc0edc061d74c88330ceb721b1',
      'sha256:391e3b88b0c6fe156dd0349f6c8bba8dfcd826e645a509d2f7e41da602b0110b'
    )
    AND (
      ("appCount" = 1182 AND "operationalCount" = 308 AND "carMoverCount" = 37 AND "premiumCount" = 199 AND "totalCount" = 1726)
      OR ("appCount" = 1184 AND "operationalCount" = 308 AND "carMoverCount" = 37 AND "premiumCount" = 199 AND "totalCount" = 1728)
    )
    AND "errorCount" = 0
    AND jsonb_array_length("errorCodes") = 0
    AND "authorityEpoch" > 0
    AND "sequence" > 0
    AND "mandateVersion" > 0
    AND "payloadHash" ~ '^[0-9a-f]{64}$'
  ) NOT VALID;

ALTER TABLE "OperationalLinguistState"
  DROP CONSTRAINT IF EXISTS "OperationalLinguistState_canonical_check";

ALTER TABLE "OperationalLinguistState"
  ADD CONSTRAINT "OperationalLinguistState_canonical_check"
  CHECK (
    "contractVersion" = 'agm.linguistic-resource-counts.v1'
    AND "contractDigest" IN (
      'sha256:8c2207d91a261c69af17eca9746867c14c603dcc0edc061d74c88330ceb721b1',
      'sha256:391e3b88b0c6fe156dd0349f6c8bba8dfcd826e645a509d2f7e41da602b0110b'
    )
    AND (
      ("appCount" = 1182 AND "operationalCount" = 308 AND "carMoverCount" = 37 AND "premiumCount" = 199 AND "totalCount" = 1726)
      OR ("appCount" = 1184 AND "operationalCount" = 308 AND "carMoverCount" = 37 AND "premiumCount" = 199 AND "totalCount" = 1728)
    )
    AND "errorCount" = 0
    AND "authorityEpoch" > 0
    AND "sequence" > 0
    AND "revision" > 0
    AND "mandateVersion" > 0
  ) NOT VALID;
