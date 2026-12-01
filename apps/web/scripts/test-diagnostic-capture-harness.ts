import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../android/app/src/main/java/com/agm/cockpit/AgmAudioPlugin.java', import.meta.url), 'utf8');

for (const marker of [
  'CAPTURE_ARMED',
  'SPEECH_START',
  'SPEECH_END',
  'CAPTURE_TIMEOUT',
  'SAMPLE_ACCEPTED',
  'SAMPLE_REJECTED',
  'RETURN_TO_IDLE',
]) assert.match(source, new RegExp(marker));

assert.match(source, /AGM_CAPTURE_TIMEOUT_MS\s*=\s*15_000L/);
assert.match(source, /postDelayed\(captureWatchdog, AGM_CAPTURE_TIMEOUT_MS\)/);
assert.match(source, /removeCallbacks\(captureWatchdog\)/);
assert.match(source, /rejectListening\("Speech capture timed out", "SPEECH_CAPTURE_TIMEOUT"\)/);
assert.match(source, /enum CaptureState \{ IDLE, ARMED, SPEECH_STARTED, SPEECH_ENDED, ACCEPTED, REJECTED \}/);

const armed = source.indexOf('Log.i(TAG, "CAPTURE_ARMED');
const timeout = source.indexOf('Log.e(TAG, "CAPTURE_TIMEOUT');
const accepted = source.indexOf('Log.i(TAG, "SAMPLE_ACCEPTED');
const rejected = source.indexOf('Log.i(TAG, "SAMPLE_REJECTED');
const idle = source.indexOf('Log.i(TAG, "RETURN_TO_IDLE');
assert.ok(armed >= 0 && timeout >= 0 && accepted >= 0 && rejected >= 0 && idle >= 0);
assert.match(source.slice(timeout, timeout + 600), /rejectListening\("Speech capture timed out", "SPEECH_CAPTURE_TIMEOUT"\)/);
assert.match(source.slice(accepted, accepted + 900), /captureState = CaptureState\.IDLE/);
assert.match(source.slice(rejected, rejected + 900), /captureState = CaptureState\.IDLE/);

// This harness uses Android SpeechRecognizer only; no unbounded AudioRecord/DTW
// worker was found or introduced in the diagnostic capture path.
assert.doesNotMatch(source, /AudioRecord|DTW/);

console.log('Diagnostic capture harness contract: PASS');
console.log('Timeout cleanup contract: PASS (ARMED/SPEECH_STARTED -> REJECTED -> IDLE)');
