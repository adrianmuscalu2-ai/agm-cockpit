import { app009StorageRegistry } from '../storage/storage-registry';

export const AGM_DATA_EXPORT_FORMAT = 'agm-cockpit-local-data';
export const AGM_DATA_EXPORT_SCHEMA_VERSION = 1 as const;

const explicitSafeKeys = ['agm.profile.application-access.v1'] as const;
const excludedKeys = new Set([
  'agm.admin.session',
  'agm.auth.accessToken',
]);

const safeKeys = Array.from(new Set([
  ...app009StorageRegistry
    .filter((entry) => entry.sensitivity !== 'credential')
    .map((entry) => entry.key),
  ...explicitSafeKeys,
])).filter((key) => !excludedKeys.has(key));

export type StorageSnapshot = Record<string, string>;

export type AgmDataExport = {
  format: typeof AGM_DATA_EXPORT_FORMAT;
  schemaVersion: typeof AGM_DATA_EXPORT_SCHEMA_VERSION;
  createdAt: string;
  included: {
    localStorage: StorageSnapshot;
    sessionStorage: StorageSnapshot;
    indexedDb: IndexedDbSnapshot | null;
  };
  excluded: string[];
  integrity: {
    algorithm: 'SHA-256';
    digest: string;
  };
};

export type IndexedDbSnapshot = {
  database: 'agm-cockpit';
  version: 1;
  store: 'ocrDocuments';
  records: SerializedOcrRecord[];
};

type SerializedOcrRecord = Record<string, unknown> & {
  imageData: string;
  thumbnailData: string;
};

export type RestorePreview = {
  localKeysToAdd: string[];
  sessionKeysToAdd: string[];
  localKeysSkipped: string[];
  sessionKeysSkipped: string[];
  contactsToAdd: number;
  contactsSkipped: number;
  profileSkipped: boolean;
};

export type RestoreResult = RestorePreview & { restoredAt: string };

export async function createAgmDataExport(
  localStorage: Pick<Storage, 'getItem'>,
  sessionStorage: Pick<Storage, 'getItem'>,
  now = new Date().toISOString(),
  indexedDb?: IDBFactory,
): Promise<AgmDataExport> {
  const included = {
    localStorage: snapshotStorage(localStorage),
    sessionStorage: snapshotStorage(sessionStorage),
    indexedDb: indexedDb ? await snapshotIndexedDb(indexedDb) : null,
  };
  const unsigned: Omit<AgmDataExport, 'integrity'> = {
    format: AGM_DATA_EXPORT_FORMAT,
    schemaVersion: AGM_DATA_EXPORT_SCHEMA_VERSION,
    createdAt: now,
    included,
    excluded: [
      'agm.admin.session (session credential)',
      'agm.auth.accessToken (authentication credential)',
      'Android app-private databases and WebView cache (not part of the export contract)',
      ...(indexedDb
        ? typeof indexedDb.databases === 'function' ? [] : ['IndexedDB OCR archive (database inventory unavailable)']
        : ['IndexedDB OCR archive (no database handle supplied)']),
    ],
  };

  return {
    ...unsigned,
    integrity: {
      algorithm: 'SHA-256',
      digest: await sha256(canonicalJson(JSON.parse(JSON.stringify(unsigned)))),
    },
  };
}

export function serializeAgmDataExport(value: AgmDataExport): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export async function parseAndValidateAgmDataExport(text: string): Promise<AgmDataExport> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Fișierul nu este JSON valid.');
  }
  if (!isExportEnvelope(parsed)) throw new Error('Format AGM de export necunoscut sau incomplet.');

  const { integrity, ...unsigned } = parsed;
  const digest = await sha256(canonicalJson(unsigned));
  if (digest !== integrity.digest.toLowerCase()) throw new Error('Integritatea exportului nu corespunde hash-ului SHA-256.');
  return parsed;
}

export function previewAgmRestore(
  data: AgmDataExport,
  localStorage: Pick<Storage, 'getItem'>,
  sessionStorage: Pick<Storage, 'getItem'>,
): RestorePreview {
  const local = previewStorage(data.included.localStorage, localStorage);
  const session = previewStorage(data.included.sessionStorage, sessionStorage);
  const incomingContacts = contactsFrom(data.included.localStorage, data.included.sessionStorage);
  const existingContacts = contactsFromStorage(localStorage, sessionStorage);
  const existingIds = new Set(existingContacts.map((contact) => contact.id));
  const contactsToAdd = incomingContacts.filter((contact) => !existingIds.has(contact.id)).length;

  return {
    localKeysToAdd: local.toAdd,
    sessionKeysToAdd: session.toAdd,
    localKeysSkipped: local.skipped,
    sessionKeysSkipped: session.skipped,
    contactsToAdd,
    contactsSkipped: incomingContacts.length - contactsToAdd,
    profileSkipped: Boolean(
      (data.included.localStorage['agm.profile.settings'] || data.included.sessionStorage['agm.profile.settings'])
      && (localStorage.getItem('agm.profile.settings') || sessionStorage.getItem('agm.profile.settings')),
    ),
  };
}

export async function restoreAgmDataMergeOnly(
  data: AgmDataExport,
  localStorage: Pick<Storage, 'getItem' | 'setItem'>,
  sessionStorage: Pick<Storage, 'getItem' | 'setItem'>,
  now = new Date().toISOString(),
  indexedDb?: IDBFactory,
): Promise<RestoreResult> {
  if (data.included.indexedDb && !indexedDb) {
    throw new Error('OCR_ARCHIVE_RESTORE_DATABASE_UNAVAILABLE');
  }
  const preview = previewAgmRestore(data, localStorage, sessionStorage);
  restoreStorage(data.included.localStorage, localStorage, preview.localKeysToAdd);
  restoreStorage(data.included.sessionStorage, sessionStorage, preview.sessionKeysToAdd);

  const incomingContacts = contactsFrom(data.included.localStorage, data.included.sessionStorage);
  if (incomingContacts.length > 0) {
    const existingContacts = contactsFromStorage(localStorage, sessionStorage);
    const merged = [...existingContacts, ...incomingContacts.filter((incoming) => !existingContacts.some((existing) => existing.id === incoming.id))];
    if (merged.length > existingContacts.length) localStorage.setItem('agm.contact-manager.contacts', JSON.stringify(merged));
  }
  // IndexedDB restore is intentionally opt-in and additive. Existing OCR ids
  // are retained; malformed records are rejected by the database layer.
  if (indexedDb && data.included.indexedDb) {
    await restoreIndexedDbMergeOnly(indexedDb, data.included.indexedDb);
  }

  return { ...preview, restoredAt: now };
}

export async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function snapshotStorage(storage: Pick<Storage, 'getItem'>): StorageSnapshot {
  return Object.fromEntries(safeKeys.flatMap((key) => {
    const value = storage.getItem(key);
    return value === null ? [] : [[key, value]];
  }));
}

async function snapshotIndexedDb(indexedDb: IDBFactory): Promise<IndexedDbSnapshot | null> {
  if (!indexedDb.databases) return null;
  const databases = await indexedDb.databases();
  if (!databases.some((database) => database.name === 'agm-cockpit')) return null;
  const db = await openExistingDatabase(indexedDb, 'agm-cockpit');
  try {
    if (!db.objectStoreNames.contains('ocrDocuments')) return { database: 'agm-cockpit', version: 1, store: 'ocrDocuments', records: [] };
    const records = await requestResult<unknown[]>(db.transaction('ocrDocuments').objectStore('ocrDocuments').getAll());
    const serialized: SerializedOcrRecord[] = [];
    for (const record of records) {
      if (!record || typeof record !== 'object') throw new Error('OCR_ARCHIVE_EXPORT_UNSUPPORTED_RECORD');
      const candidate = record as Record<string, unknown>;
      const image = candidate.image instanceof Blob ? await blobToBase64(candidate.image) : '';
      const thumbnail = candidate.thumbnail instanceof Blob ? await blobToBase64(candidate.thumbnail) : '';
      if (!image || !thumbnail) throw new Error('OCR_ARCHIVE_EXPORT_UNSUPPORTED_RECORD');
      const { image: _image, thumbnail: _thumbnail, ...metadata } = candidate;
      serialized.push({ ...metadata, imageData: image, thumbnailData: thumbnail });
    }
    return { database: 'agm-cockpit', version: 1, store: 'ocrDocuments', records: serialized };
  } finally {
    db.close();
  }
}

async function restoreIndexedDbMergeOnly(indexedDb: IDBFactory, snapshot: IndexedDbSnapshot) {
  const db = await openExistingOrCreateDatabase(indexedDb, snapshot.database);
  try {
    if (!db.objectStoreNames.contains(snapshot.store)) throw new Error('OCR_ARCHIVE_RESTORE_STORE_UNAVAILABLE');
    const transaction = db.transaction(snapshot.store, 'readwrite');
    const store = transaction.objectStore(snapshot.store);
    for (const record of snapshot.records) {
      const existing = await requestResult<unknown>(store.get(String(record.id ?? '')));
      if (existing) continue;
      const { imageData, thumbnailData, image: _image, thumbnail: _thumbnail, ...metadata } = record;
      store.put({ ...metadata, image: base64ToBlob(imageData), thumbnail: base64ToBlob(thumbnailData) });
    }
    await transactionComplete(transaction);
  } finally {
    db.close();
  }
}

function openExistingDatabase(indexedDb: IDBFactory, name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDb.open(name);
    let creationAttempted = false;
    request.onupgradeneeded = () => {
      creationAttempted = true;
      if (request.transaction) request.transaction.abort();
      else reject(new Error('OCR_ARCHIVE_EXPORT_DATABASE_CHANGED'));
    };
    request.onsuccess = () => {
      if (creationAttempted) {
        request.result.close();
        reject(new Error('OCR_ARCHIVE_EXPORT_DATABASE_CHANGED'));
      } else {
        resolve(request.result);
      }
    };
    request.onerror = () => reject(creationAttempted
      ? new Error('OCR_ARCHIVE_EXPORT_DATABASE_CHANGED')
      : request.error ?? new Error('IndexedDB open failed.'));
  });
}

function openExistingOrCreateDatabase(indexedDb: IDBFactory, name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDb.open(name, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('ocrDocuments')) {
        const store = db.createObjectStore('ocrDocuments', { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
        store.createIndex('updatedAt', 'updatedAt');
        store.createIndex('status', 'status');
        store.createIndex('pinned', 'pinned');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB create failed.'));
  });
}

function requestResult<Result>(request: IDBRequest<Result>): Promise<Result> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

function base64ToBlob(value: string): Blob {
  const match = /^data:([^;]+);base64,(.*)$/.exec(value);
  if (!match) throw new Error('Invalid IndexedDB blob export.');
  const binary = atob(match[2]);
  return new Blob([Uint8Array.from(binary, (character) => character.charCodeAt(0))], { type: match[1] });
}

function previewStorage(source: StorageSnapshot, target: Pick<Storage, 'getItem'>) {
  const toAdd: string[] = [];
  const skipped: string[] = [];
  for (const key of Object.keys(source)) {
    if (target.getItem(key) === null) toAdd.push(key);
    else skipped.push(key);
  }
  return { toAdd, skipped };
}

function restoreStorage(source: StorageSnapshot, target: Pick<Storage, 'getItem' | 'setItem'>, keys: string[]) {
  for (const key of keys) target.setItem(key, source[key]);
}

type ContactRecord = { id: string };

function contactsFrom(local: StorageSnapshot, session: StorageSnapshot): ContactRecord[] {
  return parseContacts(local['agm.contact-manager.contacts'] ?? session['agm.contact-manager.contacts']);
}

function contactsFromStorage(local: Pick<Storage, 'getItem'>, session: Pick<Storage, 'getItem'>): ContactRecord[] {
  return parseContacts(local.getItem('agm.contact-manager.contacts') ?? session.getItem('agm.contact-manager.contacts'));
}

function parseContacts(value: string | undefined | null): ContactRecord[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as Array<Partial<ContactRecord>>;
    return Array.isArray(parsed) ? parsed.filter((contact): contact is ContactRecord => typeof contact?.id === 'string') : [];
  } catch {
    return [];
  }
}

function isExportEnvelope(value: unknown): value is AgmDataExport {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AgmDataExport>;
  return candidate.format === AGM_DATA_EXPORT_FORMAT
    && candidate.schemaVersion === AGM_DATA_EXPORT_SCHEMA_VERSION
    && typeof candidate.createdAt === 'string'
    && typeof candidate.included === 'object'
    && typeof candidate.integrity?.digest === 'string'
    && candidate.integrity.algorithm === 'SHA-256';
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
