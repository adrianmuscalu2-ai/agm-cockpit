import assert from 'node:assert/strict';
import { synchronizeCarMoverOffers, CarMoverSyncError } from '../src/car-mover/car-mover-sync';
import { carMoverClient } from '../src/car-mover/car-mover.client';
import { bindCarMoverRuntime } from '../src/car-mover/car-mover.runtime';

const endpoints = ['/communications/sync/email', '/car-mover/jobs/platform-offers/analyze', '/opportunity-intelligence/intake/import-existing'];
const responses = [{ scanned: 3, ingested: 2, duplicates: 1 }, { scanned: 2, created: 1, duplicates: 1 }, { scanned: 1, ingested: 1, duplicates: 0 }];
const calls: string[] = [];
const result = await synchronizeCarMoverOffers(async <T>(path: string, init: RequestInit) => {
  assert.equal(init.method, 'POST');
  assert.equal(path, endpoints[calls.length]);
  calls.push(path);
  return responses[calls.length - 1] as T;
});
assert.deepEqual(calls, endpoints);
assert.equal(result.created, 1);
assert.equal(result.intake.ingested, 1);
for (let failedStage = 0; failedStage < endpoints.length; failedStage += 1) {
  let requested = 0;
  await assert.rejects(() => synchronizeCarMoverOffers(async <T>() => {
    if (requested++ === failedStage) throw new Error('FIXTURE_FAILURE');
    return responses[requested - 1] as T;
  }), (error) => error instanceof CarMoverSyncError && error.completed.length === failedStage && error.message.includes('FIXTURE_FAILURE'));
  assert.equal(requested, failedStage + 1, 'a failure must stop downstream writes');
}

let click: (() => Promise<void>) | undefined;
const button = {
  disabled: false,
  busy: false,
  addEventListener: (_name: string, listener: () => Promise<void>) => { click = listener; },
  setAttribute: () => { button.busy = true; },
  removeAttribute: () => { button.busy = false; },
};
const status = { textContent: '' };
const offers = { innerHTML: '', textContent: '', addEventListener: () => {} };
const planning = { innerHTML: '', textContent: '', addEventListener: () => {}, querySelectorAll: () => [] };
const copilot = { textContent: '' };
const selectors: Record<string, unknown> = {
  '[data-car-mover-analyze]': button, '[data-car-mover-status]': status,
  '[data-car-mover-offers]': offers, '[data-opportunity-planning]': planning,
  '[data-opportunity-copilot]': copilot,
};
const root = { dataset: { language: 'ro', carMoverSection: 'planning' }, querySelector: (selector: string) => selectors[selector] ?? null };
Object.defineProperty(globalThis, 'document', { configurable: true, value: { querySelector: () => root } });
let offerReads = 0;
let planningReads = 0;
let syncCalls = 0;
let finishSync: (value: typeof result) => void = () => {};
carMoverClient.offers = async () => { offerReads += 1; return []; };
carMoverClient.planning = async () => { planningReads += 1; return []; };
carMoverClient.copilot = async () => ({ variantCount: 0, variants: [], recommendation: '', canAcceptAutomatically: false });
carMoverClient.analyzeOffers = () => { syncCalls += 1; return new Promise((resolve) => { finishSync = resolve; }); };
bindCarMoverRuntime();
await new Promise((resolve) => setImmediate(resolve));
assert.ok(click);
const running = click();
assert.equal(button.disabled, true);
assert.equal(button.busy, true);
await click();
assert.equal(syncCalls, 1, 'a second click cannot issue another write chain');
finishSync(result);
await running;
assert.equal(offerReads, 2);
assert.equal(planningReads, 2);
assert.equal(button.disabled, false);
assert.equal(button.busy, false);
assert.match(status.textContent, /1 oferte noi/);
assert.match(status.textContent, /1 oportunități importate/);

carMoverClient.analyzeOffers = async () => { throw new CarMoverSyncError('Import Opportunity Intelligence', ['Sincronizare Gmail', 'Extragere oferte'], new Error('FIXTURE_FAILURE')); };
await click();
assert.equal(offerReads, 3, 'partial writes must be displayed after a later failure');
assert.equal(planningReads, 3);
assert.equal(button.disabled, false);
assert.match(status.textContent, /Etape finalizate/);

carMoverClient.analyzeOffers = async () => result;
carMoverClient.offers = async () => { throw new Error('FIXTURE_READ_FAILURE'); };
await click();
assert.match(status.textContent, /Actualizarea rezultatelor afișate este incompletă/);
assert.equal(button.disabled, false);
console.log('Car Mover sync regression PASS: ordered requests, stop on each failed stage, single flight, refresh after partial failure, truthful display errors. Synthetic data only.');
