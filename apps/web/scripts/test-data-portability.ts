import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
import {
  createAgmDataExport,
  parseAndValidateAgmDataExport,
  previewAgmRestore,
  restoreAgmDataMergeOnly,
  serializeAgmDataExport,
} from '../src/data-portability/data-portability';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  [name: string]: unknown;
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const local = new MemoryStorage();
const session = new MemoryStorage();
local.setItem('agm.profile.settings', JSON.stringify({ displayName: 'Șofer 🚛', email: 'test@example.test' }));
local.setItem('agm.contact-manager.contacts', JSON.stringify([{ id: 'existing', name: 'Existing' }]));
local.setItem('agm.auth.accessToken', 'must-not-export');
session.setItem('agm.profile.preferredLanguage', 'ro');
session.setItem('agm.admin.session', 'must-not-export');

const exported = await createAgmDataExport(local, session, '2026-10-23T00:00:00.000Z');
if ('agm.auth.accessToken' in exported.included.localStorage) throw new Error('credential exported');
if ('agm.admin.session' in exported.included.sessionStorage) throw new Error('session credential exported');
const serialized = serializeAgmDataExport(exported);
const parsed = await parseAndValidateAgmDataExport(serialized);

function fakeIndexedDb(records: unknown[], withStore = true): IDBFactory {
  function request<T>(value: T): IDBRequest<T> {
    const result = { result: value, onsuccess: null, onerror: null } as IDBRequest<T>;
    queueMicrotask(() => result.onsuccess?.call(result, new Event('success')));
    return result;
  }
  const store = { getAll: () => request(records) } as IDBObjectStore;
  const transaction = { objectStore: () => store } as IDBTransaction;
  const database = {
    objectStoreNames: { contains: (name: string) => withStore && name === 'ocrDocuments' } as DOMStringList,
    transaction: () => transaction,
    close: () => {},
  } as IDBDatabase;
  return {
    databases: async () => [{ name: 'agm-cockpit', version: 1 }],
    open: () => request(database) as IDBOpenDBRequest,
  } as IDBFactory;
}

const ocrExport = await createAgmDataExport(local, session, '2026-10-23T00:00:00.000Z', fakeIndexedDb([{
  id: 'synthetic-ocr',
  image: new Blob(['image'], { type: 'image/png' }),
  thumbnail: new Blob(['thumbnail'], { type: 'image/png' }),
  source: { kind: 'camera', fileName: undefined },
}]));
const parsedOcr = await parseAndValidateAgmDataExport(serializeAgmDataExport(ocrExport));
assert.equal(parsedOcr.included.indexedDb?.records.length, 1);
assert.equal(parsedOcr.included.indexedDb.records[0].id, 'synthetic-ocr');
assert.equal(parsedOcr.included.indexedDb.records[0].imageData, 'data:image/png;base64,aW1hZ2U=');
assert.equal(parsedOcr.included.indexedDb.records[0].thumbnailData, 'data:image/png;base64,dGh1bWJuYWls');
const unavailableTarget = new MemoryStorage();
await assert.rejects(
  restoreAgmDataMergeOnly(parsedOcr, unavailableTarget, new MemoryStorage()),
  /OCR_ARCHIVE_RESTORE_DATABASE_UNAVAILABLE/,
);
assert.equal(unavailableTarget.length, 0);
await assert.rejects(
  restoreAgmDataMergeOnly(parsedOcr, new MemoryStorage(), new MemoryStorage(), undefined, fakeIndexedDb([], false)),
  /OCR_ARCHIVE_RESTORE_STORE_UNAVAILABLE/,
);
await assert.rejects(
  createAgmDataExport(local, session, '2026-10-23T00:00:00.000Z', fakeIndexedDb([{ id: 'invalid' }])),
  /OCR_ARCHIVE_EXPORT_UNSUPPORTED_RECORD/,
);
const noInventory = fakeIndexedDb([]);
Object.defineProperty(noInventory, 'databases', { value: undefined });
const partialExport = await createAgmDataExport(local, session, '2026-10-23T00:00:00.000Z', noInventory);
assert.ok(partialExport.excluded.includes('IndexedDB OCR archive (database inventory unavailable)'));
assert.ok(exported.excluded.includes('IndexedDB OCR archive (no database handle supplied)'));

let upgradeAborted = false;
const deletedAfterInventory = fakeIndexedDb([]);
deletedAfterInventory.open = () => {
  const request = {
    result: { objectStoreNames: { contains: () => false }, close: () => {} },
    transaction: { abort: () => { upgradeAborted = true; } },
    onupgradeneeded: null,
    onsuccess: null,
    onerror: null,
    error: null,
  } as unknown as IDBOpenDBRequest;
  queueMicrotask(() => {
    request.onupgradeneeded?.call(request, new Event('upgradeneeded') as IDBVersionChangeEvent);
    if (upgradeAborted) request.onerror?.call(request, new Event('error'));
    else request.onsuccess?.call(request, new Event('success'));
  });
  return request;
};
await assert.rejects(
  createAgmDataExport(local, session, '2026-10-23T00:00:00.000Z', deletedAfterInventory),
  /OCR_ARCHIVE_EXPORT_DATABASE_CHANGED/,
);
assert.ok(upgradeAborted);

let nativePrepared = false;
Object.assign(globalThis, {
  androidBridge: {},
  Capacitor: {
    PluginHeaders: [{
      name: 'AgmDataExport',
      methods: [
        { name: 'prepareJson', rtype: 'promise' },
        { name: 'savePreparedJson', rtype: 'promise' },
      ],
    }],
    nativePromise: async (_plugin: string, method: string, options: { content?: string; expectedSha256?: string; operationId?: string }) => {
      if (method === 'prepareJson') {
        const digest = createHash('sha256').update(options.content ?? '', 'utf8').digest('hex');
        if (options.expectedSha256 !== digest) throw new Error('native payload digest mismatch');
        nativePrepared = true;
        return { status: 'PREPARED', operationId: 'test-operation', sha256: digest, bytes: Buffer.byteLength(options.content ?? '') };
      }
      if (method === 'savePreparedJson' && options.operationId === 'test-operation') return { status: 'CANCELLED' };
      throw new Error('unexpected native export call');
    },
  },
});
const { saveJsonWithNativeAndroid } = await import('../src/native-data-export');
const nativeResult = await saveJsonWithNativeAndroid({ fileName: 'synthetic.json', content: serialized });
if (!nativePrepared || nativeResult.status !== 'CANCELLED') throw new Error('native export bridge did not complete');
const preview = previewAgmRestore(parsed, new MemoryStorage(), new MemoryStorage());
if (!preview.localKeysToAdd.includes('agm.profile.settings')) throw new Error('profile preview missing');

const targetLocal = new MemoryStorage();
const targetSession = new MemoryStorage();
targetLocal.setItem('agm.contact-manager.contacts', JSON.stringify([{ id: 'existing', name: 'Existing' }]));
const withNewContact = JSON.parse(serialized) as typeof exported;
withNewContact.included.localStorage['agm.contact-manager.contacts'] = JSON.stringify([
  { id: 'existing', name: 'Changed in source' },
  { id: 'new', name: 'New' },
]);
// Recreate the envelope through the public parser contract after changing synthetic data.
const synthetic = await createAgmDataExport(
  Object.assign(new MemoryStorage(), { getItem: (key: string) => withNewContact.included.localStorage[key] ?? null }),
  session,
  '2026-10-23T00:00:00.000Z',
);
await restoreAgmDataMergeOnly(synthetic, targetLocal, targetSession);
const restored = JSON.parse(targetLocal.getItem('agm.contact-manager.contacts') || '[]') as Array<{ id: string }>;
if (restored.length !== 2 || restored[0]?.id !== 'existing' || restored[1]?.id !== 'new') throw new Error('contact merge failed');

const tampered = serialized.replace('2026-10-23T00:00:00.000Z', '2026-10-23T00:00:01.000Z');
try {
  await parseAndValidateAgmDataExport(tampered);
  throw new Error('tampered export accepted');
} catch (error) {
  if (!(error instanceof Error) || !error.message.includes('Integritatea')) throw error;
}

console.log('AGM data portability: PASS (export, credential exclusion, integrity, preview, merge-only restore)');
