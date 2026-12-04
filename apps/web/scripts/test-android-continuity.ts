import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
const backup = readFileSync('android/app/src/main/res/xml/agm_backup_rules.xml', 'utf8');
const extraction = readFileSync('android/app/src/main/res/xml/agm_data_extraction_rules.xml', 'utf8');

assert.match(manifest, /android:allowBackup="true"/);
assert.match(manifest, /android:fullBackupContent="@xml\/agm_backup_rules"/);
assert.match(manifest, /android:dataExtractionRules="@xml\/agm_data_extraction_rules"/);
assert.match(backup, /agma_reminders_v1\.xml/);
assert.match(extraction, /agma_reminders_v1\.xml/);
assert.doesNotMatch(backup, /agm\.admin\.session\.xml/);
assert.doesNotMatch(backup, /agm\.auth\.xml/);
assert.doesNotMatch(extraction, /agm\.auth\.xml/);
assert.doesNotMatch(manifest, /android:allowBackup="false"/);
console.log('Android continuity backup policy: PASS');
