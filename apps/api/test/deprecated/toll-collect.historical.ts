import { ConfigService } from '@nestjs/config';
import { resolve } from 'node:path';
import { CanonicalAuthorityLoader as RealCanonicalAuthorityLoader } from '../../src/canonical-authority/canonical-authority.loader';
import {
  isApprovedReviewStatus,
  PremiumAssistantKnowledgeService,
} from '../../src/premium-assistant/premium-assistant-knowledge.service';

const NOW = new Date('2026-09-12T12:00:00.000Z');

describe('Premium Assistant canonical knowledge reuse (archived Toll Collect)', () => {
  it('loads the real registry and indexes only the two approved sources confirmed by controlled refresh', () => {
    const loader = new RealCanonicalAuthorityLoader(new ConfigService({ AGM_CANONICAL_LIBRARY_ROOT: resolve(__dirname, '..', '..', '..', '..') }));
    const service = new PremiumAssistantKnowledgeService(loader);
    expect(service.stats().canonicalSources).toBe(862);
    expect(service.stats().semanticEntries).toBe(2);
    const result = service.resolve('toll camion Germania Toll Collect', 'ro', false, NOW);
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.context.length).toBeGreaterThan(0);
    expect(result.context.every((item) => item.freshnessStatus === 'CURRENT')).toBe(true);
    expect(result.sources.every((item) => isApprovedReviewStatus(item.provenance.reviewStatus))).toBe(true);
  });
});
