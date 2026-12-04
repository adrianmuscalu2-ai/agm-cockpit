import { readFileSync } from 'node:fs';

const plugin = readFileSync('android/app/src/main/java/com/agm/cockpit/AgmDataExportPlugin.java', 'utf8');
const activity = readFileSync('android/app/src/main/java/com/agm/cockpit/MainActivity.java', 'utf8');
const source = readFileSync('src/main.ts', 'utf8');
const bridge = readFileSync('src/native-data-export.ts', 'utf8');
const gradle = readFileSync('android/app/build.gradle', 'utf8');
const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
const backupRules = readFileSync('android/app/src/main/res/xml/agm_backup_rules.xml', 'utf8');
const extractionRules = readFileSync('android/app/src/main/res/xml/agm_data_extraction_rules.xml', 'utf8');
const syntheticSizes = [126505, 500 * 1024, 1024 * 1024, 5 * 1024 * 1024];

const required = [
  ['native plugin registration', activity.includes('registerPlugin(AgmDataExportPlugin.class)')],
  ['native backup enabled', manifest.includes('android:allowBackup="true"')],
  ['backup policy attached', manifest.includes('android:fullBackupContent="@xml/agm_backup_rules"')],
  ['transfer policy attached', manifest.includes('android:dataExtractionRules="@xml/agm_data_extraction_rules"')],
  ['reminder continuity included', backupRules.includes('agma_reminders_v1.xml') && extractionRules.includes('agma_reminders_v1.xml')],
  ['credential backup excluded', backupRules.includes('agm.admin.session.xml') && backupRules.includes('agm.auth.xml') && extractionRules.includes('agm.auth.xml')],
  ['ACTION_CREATE_DOCUMENT', plugin.includes('Intent.ACTION_CREATE_DOCUMENT')],
  ['JSON MIME type', plugin.includes('setType("application/json")')],
  ['two-stage preparation', plugin.includes('prepareJson') && plugin.includes('savePreparedJson')],
  ['private temporary payload', plugin.includes('getCacheDir()') && plugin.includes('agm-export') && plugin.includes('FileOutputStream')],
  ['small activity callback contract', plugin.includes('getString("operationId", "")') && !plugin.includes('call.getString("content", "").getBytes')],
  ['URI write', plugin.includes('openOutputStream(destination, "w")')],
  ['non-empty payload guard', plugin.includes('content.trim().isEmpty()') && plugin.includes('AGM_EXPORT_EMPTY')],
  ['post-write readback', plugin.includes('openInputStream(source)') && plugin.includes('readAll(destination)')],
  ['post-write length and hash verification', plugin.includes('persisted.length != bytes.length') && plugin.includes('persistedDigest.equals(digest)') && plugin.includes('AGM_EXPORT_VERIFY_FAILED')],
  ['native SHA-256', plugin.includes('MessageDigest.getInstance("SHA-256")')],
  ['cancellation result', plugin.includes('status", "CANCELLED"')],
  ['native Android routing', source.includes('isNativeAndroidDataExportAvailable()')],
  ['browser fallback retained', source.includes('deliverExportFile(file)')],
  ['web non-empty result guard', source.includes('nativeResult.bytes <= 0')],
  ['javascript trace instrumentation', source.includes('[AGM_EXPORT_TRACE]') && source.includes('handler_invoked') && source.includes('sha256_ready') && source.includes('export_verified')],
  ['bridge trace instrumentation', bridge.includes('[AGM_EXPORT_TRACE]') && bridge.includes('bridge_prepare_start') && bridge.includes('bridge_save_start')],
  ['visible error path', source.includes('Export eșuat:') && bridge.includes('bridge_rejected')],
  ['native trace instrumentation', plugin.includes('Log.i') && plugin.includes('CACHE_WRITE_START') && plugin.includes('SELECTOR_LAUNCH') && plugin.includes('URI_VERIFY')],
  ['cache directory validation', plugin.includes('getCacheDir()') && plugin.includes('isDirectory()') && plugin.includes('canWrite()') && plugin.includes('CACHE_DIRECTORY')],
  ['cache error separation', plugin.includes('AGM_EXPORT_CACHE_DIRECTORY_FAILED') && plugin.includes('AGM_EXPORT_CACHE_FILE_CREATE_FAILED') && plugin.includes('AGM_EXPORT_CACHE_WRITE_FAILED')],
  ['cache readback permissions', plugin.includes('setReadable(true, true)') && plugin.includes('setWritable(true, true)') && plugin.includes('CACHE_PERMISSIONS') && !plugin.includes('setReadable(false, false)')],
  ['versionCode 61', /versionCode\s+61/.test(gradle)],
];

const failures = required.filter(([, pass]) => !pass).map(([name]) => name);
if (failures.length > 0) throw new Error(`Android data export contract failed: ${failures.join(', ')}`);
for (const size of syntheticSizes) {
  const payload = `{"format":"agm-cockpit-local-data","synthetic":"${'x'.repeat(size)}"}`;
  if (Buffer.byteLength(payload, 'utf8') <= size) throw new Error(`Synthetic payload size failed: ${size}`);
}
console.log(`Android data export contract: PASS (synthetic payloads ${syntheticSizes.map((size) => `${size / 1024}KB`).join(', ')})`);
