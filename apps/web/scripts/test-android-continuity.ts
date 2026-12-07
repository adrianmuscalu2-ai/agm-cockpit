import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
const backup = readFileSync('android/app/src/main/res/xml/agm_backup_rules.xml', 'utf8');
const extraction = readFileSync('android/app/src/main/res/xml/agm_data_extraction_rules.xml', 'utf8');
const permissionProtocol = readFileSync('android/app/src/main/java/com/agm/cockpit/PermissionProtocol.java', 'utf8');

assert.match(manifest, /android:allowBackup="true"/);
assert.match(manifest, /android:fullBackupContent="@xml\/agm_backup_rules"/);
assert.match(manifest, /android:dataExtractionRules="@xml\/agm_data_extraction_rules"/);
assert.match(backup, /agma_reminders_v1\.xml/);
assert.match(extraction, /agma_reminders_v1\.xml/);
const permissionStore = /STORE = "([a-z0-9_]+)";/.exec(permissionProtocol)?.[1];
assert.ok(permissionStore, 'The permission history store must be identifiable.');
const permissionFile = `path="${permissionStore}.xml"`;
assert.ok(backup.includes(permissionFile), 'Legacy backup must include the permission history store.');
for (const scope of ['cloud-backup', 'device-transfer']) {
  const section = extraction.match(new RegExp(`<${scope}>([\\s\\S]*?)</${scope}>`))?.[1];
  assert.ok(section?.includes(permissionFile), `${scope} must include the actual permission history store.`);
}
for (const xml of [backup, extraction]) {
  const includes = [...xml.matchAll(/<include\b[^>]*>/g)].map(([include]) => include);
  assert.ok(includes.length > 0);
  for (const include of includes) {
    assert.match(include, /domain="sharedpref"/);
    assert.match(include, /path="(?:agma_reminders_v1|agm-native-permissions|agm_permission_protocol_v1)\.xml"/);
  }
}
assert.doesNotMatch(manifest, /android:allowBackup="false"/);
console.log('Android continuity backup policy: PASS');
