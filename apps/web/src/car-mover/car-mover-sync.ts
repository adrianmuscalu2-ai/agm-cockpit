export type GmailSyncResult = { scanned: number; ingested: number; duplicates: number };
export type OfferAnalysisResult = { scanned: number; created: number; duplicates: number };
export type OpportunityIntakeResult = { scanned: number; ingested: number; duplicates: number };
type ApiRequest = <T>(path: string, init: RequestInit) => Promise<T>;

export class CarMoverSyncError extends Error {
  constructor(readonly stage: string, readonly completed: string[], cause: unknown) {
    const detail = cause instanceof Error ? cause.message : 'Solicitarea a eșuat.';
    super(`${stage}: ${detail}${completed.length ? ` Etape finalizate: ${completed.join(', ')}.` : ''}`);
    this.name = 'CarMoverSyncError';
  }
}

export async function synchronizeCarMoverOffers(request: ApiRequest) {
  const completed: string[] = [];
  let stage = 'Sincronizare Gmail';
  try {
    const sync = await request<GmailSyncResult>('/communications/sync/email', { method: 'POST' });
    completed.push(stage);
    stage = 'Extragere oferte';
    const analysis = await request<OfferAnalysisResult>('/car-mover/jobs/platform-offers/analyze', { method: 'POST' });
    completed.push(stage);
    stage = 'Import Opportunity Intelligence';
    const intake = await request<OpportunityIntakeResult>('/opportunity-intelligence/intake/import-existing', { method: 'POST' });
    return { ...analysis, sync, intake };
  } catch (error) {
    throw new CarMoverSyncError(stage, completed, error);
  }
}
