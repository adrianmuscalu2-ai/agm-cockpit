import { migrateOcrHistoryV1ToV2, OCR_ARCHIVE_V2_MIGRATION_MARKER } from '../src/storage/ocr-archive.migration';
import { createEphemeralOcrArchiveStore, createOcrArchiveRepository, type OcrArchiveStore } from '../src/storage/ocr-archive.repository';
import type { OcrHistoryItem } from '../src/storage/ocr-history.repository';

class MemoryStorage implements Pick<Storage, 'getItem' | 'setItem'> {
  private readonly values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const legacy: OcrHistoryItem = {
  id: 'vc54-ocr-1',
  createdAt: '2026-10-23T00:00:00.000Z',
  sourceLanguage: 'ro',
  targetLanguage: 'de',
  imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  extractedText: 'synthetic VC54 OCR',
  translatedText: 'synthetic VC55 OCR',
};

const markers = new MemoryStorage();
const store = createEphemeralOcrArchiveStore();
const archive = createOcrArchiveRepository(store);
const first = await migrateOcrHistoryV1ToV2({ legacyItems: [legacy], archive, markers });
if (first !== 'migrated' || !markers.getItem(OCR_ARCHIVE_V2_MIGRATION_MARKER) || (await archive.count()) !== 1) {
  throw new Error('OCR migration verification failed');
}
if (!(await archive.get(legacy.id))?.image) throw new Error('OCR image was not preserved');
if (await migrateOcrHistoryV1ToV2({ legacyItems: [legacy], archive, markers }) !== 'already-migrated') {
  throw new Error('OCR migration is not idempotent');
}

const failingStore: OcrArchiveStore = {
  ...createEphemeralOcrArchiveStore(),
  async put() { throw new Error('synthetic interruption'); },
};
const failingArchive = createOcrArchiveRepository(failingStore);
const failingMarkers = new MemoryStorage();
try {
  await migrateOcrHistoryV1ToV2({ legacyItems: [legacy], archive: failingArchive, markers: failingMarkers });
  throw new Error('interrupted migration accepted');
} catch (error) {
  if (!(error instanceof Error) || error.message !== 'synthetic interruption') throw error;
}
if (failingMarkers.getItem(OCR_ARCHIVE_V2_MIGRATION_MARKER)) throw new Error('marker set after interrupted migration');

console.log('AGM OCR migration safety: PASS (synthetic VC54 data, integrity verification, idempotence, interruption preservation)');
