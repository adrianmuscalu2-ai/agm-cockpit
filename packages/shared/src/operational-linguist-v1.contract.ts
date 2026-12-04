import {
  canonicalLinguisticResourceCounts,
  LINGUISTIC_RESOURCE_CONTRACT_DIGEST,
  LINGUISTIC_RESOURCE_CONTRACT_VERSION,
  type LinguisticResourceCounts,
} from './linguistic-resource-contract';

export const OPERATIONAL_LINGUIST_V1_SCHEMA_VERSION = 'agm.operational-linguist-evidence.v1';
export const OPERATIONAL_LINGUIST_V1_BASELINE_VERSION = 'agm.operational-linguist.v1';
export const OPERATIONAL_LINGUIST_V1_PUBLISHER_POLICY = 'github-actions-oidc.v1';
export const OPERATIONAL_LINGUIST_V1_WRITER_ID = 'agm.operational-linguist.workflow-auditor';
export const OPERATIONAL_LINGUIST_V1_WRITER_VERSION = '1.0.0';
export const OPERATIONAL_LINGUIST_V1_BASELINE_DIGEST = 'sha256:4f702ac92e7ac042eddb916e65e0e621751742829932079486457f03984499aa';

export const OPERATIONAL_LINGUIST_V1_LANGUAGES = ['it', 'es', 'sv'] as const;
export type OperationalLinguistV1Language = (typeof OPERATIONAL_LINGUIST_V1_LANGUAGES)[number];

export const OPERATIONAL_LINGUIST_V1_COMPONENTS = {
  it: { componentId: 'premium-linguist-it', authorityScope: 'premium.linguistic.it', catalogDigest: 'sha256:aa6f2d44e2fa92aafd7ea5fcd89e920b74f4510f969c6d3378269e62152f8442' },
  es: { componentId: 'premium-linguist-es', authorityScope: 'premium.linguistic.es', catalogDigest: 'sha256:2135e6ab41825f44491219d8665b64d01b35d19e436a44bc0f600a7b059e6dec' },
  sv: { componentId: 'premium-linguist-sv', authorityScope: 'premium.linguistic.sv', catalogDigest: 'sha256:2022c57c853c29bb80f1f7529a48d34b21ed1856ef115a218692ba588391b5fe' },
} as const;

export type OperationalLinguistV1ComponentId =
  (typeof OPERATIONAL_LINGUIST_V1_COMPONENTS)[OperationalLinguistV1Language]['componentId'];

export const OPERATIONAL_LINGUIST_V1_COMPONENT_IDS = OPERATIONAL_LINGUIST_V1_LANGUAGES.map(
  (language) => OPERATIONAL_LINGUIST_V1_COMPONENTS[language].componentId,
) as readonly OperationalLinguistV1ComponentId[];

export const OPERATIONAL_LINGUIST_V1_BASELINE_CANONICAL = [
  OPERATIONAL_LINGUIST_V1_BASELINE_VERSION,
  `schema=${OPERATIONAL_LINGUIST_V1_SCHEMA_VERSION}`,
  `publisherPolicy=${OPERATIONAL_LINGUIST_V1_PUBLISHER_POLICY}`,
  `writer=${OPERATIONAL_LINGUIST_V1_WRITER_ID}@${OPERATIONAL_LINGUIST_V1_WRITER_VERSION}`,
  ...OPERATIONAL_LINGUIST_V1_LANGUAGES.map((language) => {
    const component = OPERATIONAL_LINGUIST_V1_COMPONENTS[language];
    return `${language}=${component.componentId}@${component.authorityScope}@${component.catalogDigest}`;
  }),
  `resourceContract=${LINGUISTIC_RESOURCE_CONTRACT_VERSION}`,
  `resourceDigest=${LINGUISTIC_RESOURCE_CONTRACT_DIGEST}`,
  ...Object.entries(canonicalLinguisticResourceCounts()).map(([key, value]) => `${key}=${value}`),
].join('|');

export type OperationalLinguistV1Definition = {
  componentId: OperationalLinguistV1ComponentId;
  language: OperationalLinguistV1Language;
  authorityScope: `premium.linguistic.${OperationalLinguistV1Language}`;
  mandateOwner: 'premium.orchestrator';
  mandatePermission: 'i18n.catalog.read';
  schemaVersion: typeof OPERATIONAL_LINGUIST_V1_SCHEMA_VERSION;
  baselineVersion: typeof OPERATIONAL_LINGUIST_V1_BASELINE_VERSION;
  baselineDigest: typeof OPERATIONAL_LINGUIST_V1_BASELINE_DIGEST;
  publisherPolicy: typeof OPERATIONAL_LINGUIST_V1_PUBLISHER_POLICY;
  resourceContractVersion: typeof LINGUISTIC_RESOURCE_CONTRACT_VERSION;
  resourceContractDigest: typeof LINGUISTIC_RESOURCE_CONTRACT_DIGEST;
  resourceCatalogDigest: string;
  resourceCounts: LinguisticResourceCounts;
};

export function createCanonicalOperationalLinguist(
  language: OperationalLinguistV1Language,
): OperationalLinguistV1Definition {
  const component = OPERATIONAL_LINGUIST_V1_COMPONENTS[language];
  return Object.freeze({
    componentId: component.componentId,
    language,
    authorityScope: component.authorityScope,
    mandateOwner: 'premium.orchestrator',
    mandatePermission: 'i18n.catalog.read',
    schemaVersion: OPERATIONAL_LINGUIST_V1_SCHEMA_VERSION,
    baselineVersion: OPERATIONAL_LINGUIST_V1_BASELINE_VERSION,
    baselineDigest: OPERATIONAL_LINGUIST_V1_BASELINE_DIGEST,
    publisherPolicy: OPERATIONAL_LINGUIST_V1_PUBLISHER_POLICY,
    resourceContractVersion: LINGUISTIC_RESOURCE_CONTRACT_VERSION,
    resourceContractDigest: LINGUISTIC_RESOURCE_CONTRACT_DIGEST,
    resourceCatalogDigest: component.catalogDigest,
    resourceCounts: Object.freeze(canonicalLinguisticResourceCounts()),
  });
}

export type OperationalLinguistV1Evidence = {
  schemaVersion: string;
  baselineVersion: string;
  baselineDigest: string;
  componentId: string;
  language: string;
  operationalState: string;
  observedAt: string;
  publisher: {
    registrationId: string;
    authorityEpoch: number;
    sequence: number;
  };
  resources: {
    contractVersion: string;
    contractDigest: string;
    catalogDigest: string;
    app: number;
    operational: number;
    carMover: number;
    premium: number;
    total: number;
  };
  errors: {
    count: number;
    codes: string[];
  };
};

export type OperationalLinguistV1Audit = {
  componentId: OperationalLinguistV1ComponentId;
  language: OperationalLinguistV1Language;
  operationalState: 'ONLINE' | 'DEGRADED';
  resources: OperationalLinguistV1Evidence['resources'];
  errors: OperationalLinguistV1Evidence['errors'];
  resourceEvidenceDigest: string;
};
