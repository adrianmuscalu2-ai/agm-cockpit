import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';
import { awaitSpeechPlayback, speechPlaybackTimeoutMs } from '../src/speech-playback-watchdog.ts';

const source = stripTypeScriptTypes(await readFile(new URL('../src/native-audio.ts', import.meta.url), 'utf8'));
const pluginSource = await readFile(new URL('../android/app/src/main/java/com/agm/cockpit/AgmAudioPlugin.java', import.meta.url), 'utf8');
const nativeStop = pluginSource.match(/private JSObject stopSpeakingImmediately\(String reason\) \{[\s\S]*?return receipt;\s*\}/)?.[0];
assert.ok(nativeStop, 'native stop implementation must be present');
const stopRejectsSpeech = /rejectPendingSpeech\("Android speech was cancelled", "TTS_CANCELLED"\)/.test(nativeStop);
assert.ok(stopRejectsSpeech || /resolvePendingSpeech\(\)/.test(nativeStop), 'native stop settlement must be recognizable');
const receipt = { stopAccepted: true, queueFlushed: true };

async function fixture({ rejectOnStop = false, autoEndBrowser = false, endOnCancel = false, watchdogTimeout, watchdogTimeouts = [], stopReceipt = receipt } = {}) {
  const pending = [];
  let nativeStops = 0;
  let browserStarts = 0;
  let browserCancels = 0;
  let currentUtterance;
  let notifyNativeStart;
  let notifyBrowserStart;
  const nativeStarted = new Promise(resolve => { notifyNativeStart = resolve; });
  const browserStarted = new Promise(resolve => { notifyBrowserStart = resolve; });
  const bridge = {
    addListener: async () => ({ remove: async () => {} }),
    speak: () => new Promise((resolve, reject) => {
      pending.push({ resolve, reject });
      notifyNativeStart();
    }),
    stopSpeaking: async () => {
      nativeStops++;
      const call = pending.at(-1);
      if (rejectOnStop) call?.reject(new Error('TTS_START_FAILED'));
      else call?.resolve();
      return stopReceipt;
    },
  };
  class Utterance {
    constructor(text) { this.text = text; }
  }
  const speechSynthesis = {
    cancel() {
      browserCancels++;
      const utterance = currentUtterance;
      currentUtterance = undefined;
      if (endOnCancel) utterance?.onend?.();
    },
    speak(utterance) {
      browserStarts++;
      currentUtterance = utterance;
      notifyBrowserStart();
      if (autoEndBrowser) queueMicrotask(() => utterance.onend?.());
    },
  };
  const metrics = [];
  const context = createContext({
    window: { speechSynthesis },
    SpeechSynthesisUtterance: Utterance,
    performance, setTimeout, clearTimeout,
  });
  const dependencies = {
    '@capacitor/core': { Capacitor: { isNativePlatform: () => true }, registerPlugin: () => bridge },
    './device-capability-router/device-capability.runtime': {
      routeDeviceOperation: async () => ({ authority: 'LOCAL_DEVICE', executionMode: 'ON_DEVICE', decisionLatencyMs: 0 }),
      recordRoutingMetric: metric => metrics.push(metric),
    },
    './speech-semantics': { normalizeSpeechText: text => text },
    './speech-playback-watchdog': {
      awaitSpeechPlayback: (playback, timeout, stop) => awaitSpeechPlayback(playback, watchdogTimeouts.shift() ?? watchdogTimeout ?? timeout, stop),
      speechPlaybackTimeoutMs,
    },
  };
  const module = new SourceTextModule(source, { context });
  await module.link(specifier => {
    const values = dependencies[specifier];
    if (!values) throw new Error(`Unexpected dependency: ${specifier}`);
    return new SyntheticModule(Object.keys(values), function () {
      for (const [name, value] of Object.entries(values)) this.setExport(name, value);
    }, { context });
  });
  await module.evaluate();
  const stopFromNative = () => {
    if (stopRejectsSpeech) pending.at(-1)?.reject(Object.assign(new Error('Android speech was cancelled'), { code: 'TTS_CANCELLED' }));
    else pending.at(-1)?.resolve();
  };
  return { audio: module.namespace.NativeAudio, pending, nativeStarted, browserStarted, stopFromNative, metrics, nativeStops: () => nativeStops, browserStarts: () => browserStarts, browserCancels: () => browserCancels, finishBrowser: () => currentUtterance?.onend?.() };
}

const options = { text: 'Hello', language: 'en-US', turnId: 'test-turn' };
const outcome = promise => promise.then(() => 'success', error => error.message);
const failures = [];
async function check(name, run) {
  try { await run(); }
  catch (error) { failures.push(name); console.error(`${name}: ${error.message}`); }
}
await check('native completion after stop', async () => {
  const f = await fixture();
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  await f.audio.stopSpeaking();
  assert.equal(await result, 'TTS_CANCELLED', 'a stopped native request must not report success');
  assert.equal(f.metrics.some(metric => metric.success), false);
  assert.equal(f.browserStarts(), 0);
});
await check('native-origin interruption', async () => {
  const f = await fixture({ autoEndBrowser: true });
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  f.stopFromNative();
  assert.equal(await result, 'Android speech was cancelled', 'a native-origin stop must not report successful playback');
  assert.equal(f.metrics.some(metric => metric.success), false);
  assert.equal(f.browserStarts(), 0);
});
await check('native failure after stop', async () => {
  const f = await fixture({ rejectOnStop: true, autoEndBrowser: true });
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  await f.audio.stopSpeaking();
  assert.equal(await result, 'TTS_CANCELLED', 'a stale native failure must not start browser fallback');
  assert.equal(f.browserStarts(), 0);
});
await check('stop active browser fallback', async () => {
  const f = await fixture();
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  f.pending[0].reject(new Error('TTS_START_FAILED'));
  await f.browserStarted;
  const previousCancels = f.browserCancels();
  await f.audio.stopSpeaking();
  const stoppedResult = await Promise.race([result, new Promise(resolve => setTimeout(() => resolve('pending'), 100))]);
  f.finishBrowser();
  assert.equal(stoppedResult, 'TTS_CANCELLED', 'an active browser fallback must settle without waiting for an onend event');
  assert.equal(f.browserStarts(), 1);
  assert.equal(f.browserCancels(), previousCancels + 1, 'stop must cancel browser audio');
});
await check('superseded native request', async () => {
  const f = await fixture();
  const first = outcome(f.audio.speak(options));
  await f.nativeStarted;
  const second = outcome(f.audio.speak({ ...options, turnId: 'new-turn' }));
  for (let i = 0; i < 20 && f.pending.length < 2; i++) await Promise.resolve();
  assert.equal(f.pending.length, 2);
  f.pending[0].resolve();
  f.pending[1].resolve();
  assert.equal(await first, 'TTS_CANCELLED', 'a superseded request must not report success');
  assert.equal(await second, 'success');
});
await check('superseded native failure', async () => {
  const f = await fixture({ autoEndBrowser: true });
  const first = outcome(f.audio.speak(options));
  await f.nativeStarted;
  const second = outcome(f.audio.speak({ ...options, turnId: 'new-turn' }));
  for (let i = 0; i < 20 && f.pending.length < 2; i++) await Promise.resolve();
  assert.equal(f.pending.length, 2);
  f.pending[0].reject(new Error('TTS_START_FAILED'));
  f.pending[1].resolve();
  assert.equal(await first, 'TTS_CANCELLED');
  assert.equal(await second, 'success');
  assert.equal(f.browserStarts(), 0, 'a superseded failure must not start fallback');
});
await check('superseded native watchdog', async () => {
  const f = await fixture({ watchdogTimeouts: [20, 1_000] });
  const first = outcome(f.audio.speak(options));
  await f.nativeStarted;
  const second = outcome(f.audio.speak({ ...options, turnId: 'new-turn' }));
  for (let i = 0; i < 20 && f.pending.length < 2; i++) await Promise.resolve();
  assert.equal(f.pending.length, 2);
  assert.equal(await first, 'TTS_CANCELLED');
  assert.equal(f.nativeStops(), 0, 'an old watchdog must not stop the newer native turn');
  f.pending[1].resolve();
  assert.equal(await second, 'success');
});
await check('superseded browser fallback', async () => {
  const f = await fixture();
  const first = outcome(f.audio.speak(options));
  await f.nativeStarted;
  f.pending[0].reject(new Error('TTS_START_FAILED'));
  await f.browserStarted;
  const previousCancels = f.browserCancels();
  const second = outcome(f.audio.speak({ ...options, turnId: 'new-turn' }));
  for (let i = 0; i < 20 && f.pending.length < 2; i++) await Promise.resolve();
  assert.equal(f.pending.length, 2);
  f.pending[1].resolve();
  assert.equal(await first, 'TTS_CANCELLED');
  assert.equal(await second, 'success');
  assert.equal(f.browserCancels(), previousCancels + 1);
});
await check('audio focus denial', async () => {
  const f = await fixture();
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  f.pending[0].reject(Object.assign(new Error('focus denied'), { code: 'TTS_AUDIO_FOCUS_DENIED' }));
  assert.equal(await result, 'focus denied');
  assert.equal(f.browserStarts(), 0, 'fallback must not bypass audio focus denial');
});
await check('watchdog stop without acknowledgement', async () => {
  const f = await fixture({
    watchdogTimeout: 1,
    autoEndBrowser: true,
    stopReceipt: { stopAccepted: true, queueFlushed: true, stopAcknowledged: false, activeAudioStopped: true },
  });
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  assert.equal(await result, 'TTS_PLAYBACK_CANCEL_UNCONFIRMED');
  assert.equal(f.nativeStops(), 1);
  assert.equal(f.browserStarts(), 0, 'fallback must not start when active native speech has not acknowledged stopping');
});
await check('watchdog stop without receipt evidence', async () => {
  const f = await fixture({
    watchdogTimeout: 1,
    autoEndBrowser: true,
    stopReceipt: { stopAccepted: true, queueFlushed: true },
  });
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  assert.equal(await result, 'TTS_PLAYBACK_CANCEL_UNCONFIRMED');
  assert.equal(f.browserStarts(), 0);
});
await check('watchdog stop with no active speech reported', async () => {
  const f = await fixture({
    watchdogTimeout: 1,
    autoEndBrowser: true,
    stopReceipt: { stopAccepted: true, queueFlushed: true, stopAcknowledged: true, activeAudioStopped: false },
  });
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  assert.equal(await result, 'TTS_PLAYBACK_CANCEL_UNCONFIRMED');
  assert.equal(f.browserStarts(), 0, 'a receipt alone cannot rule out delayed native playback');
});
await check('normal playback', async () => {
  const f = await fixture();
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  f.pending[0].resolve();
  assert.equal(await result, 'success', 'normal completion must still succeed');
});
await check('normal browser fallback', async () => {
  const f = await fixture({ autoEndBrowser: true });
  const result = outcome(f.audio.speak(options));
  await f.nativeStarted;
  f.pending[0].reject(new Error('TTS_START_FAILED'));
  assert.equal(await result, 'success');
  assert.equal(f.browserStarts(), 1);
});
assert.deepEqual(failures, [], 'cancellation regression cases must pass');
console.log('Native audio cancellation and fallback: PASS');
