import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';

const source = await readFile(new URL('../src/premium-voice-shell/premium-assistant.runtime.ts', import.meta.url), 'utf8');
const lines = source.split(/\r?\n/);
const confirmationLine = lines.find(line => line.includes('const result=await executeAndroidAction(confirmation.pending.text'));
const contactLine = lines.find(line => line.includes("'contact-email-action-result'"));
const commandLine = lines.find(line => line.includes("'voice-command-result'"));
const buttonLine = lines.find(line => line.includes("if(prepared){if(actionPanel)actionPanel.hidden=true;"));
const guardLine = lines.find(line => line.includes('function isFeedbackCurrent('));
const speechHelperLine = lines.find(line => line.includes('async function speakRuntimeMessage('));
const gmailStart = source.indexOf('    if(retrievedAction){', source.indexOf('if(languageContext.documentTargetLanguage'));
const gmailEnd = source.indexOf('\n  }catch(error)', gmailStart);
assert.ok(confirmationLine && contactLine && commandLine && buttonLine && guardLine && speechHelperLine && gmailStart >= 0 && gmailEnd > gmailStart, 'runtime action branches must be present');
const confirmationBranch = confirmationLine.slice(confirmationLine.indexOf('const result=await'));
const contactBranch = contactLine.slice(contactLine.indexOf('const result=await'));
const commandBranch = commandLine.slice(commandLine.indexOf('const message=driverActionMessage'));
const buttonBranch = buttonLine.slice(buttonLine.indexOf('if(prepared){'));
const gmailBranch = source.slice(gmailStart, gmailEnd);
const guard = guardLine.replace('sequence:number,turnId:string|undefined', 'sequence,turnId');
const speechHelper = speechHelperLine.replace('message:string,prefix:string', 'message,prefix');
const runBranch = (branch, context) => runInContext(`(async () => { ${guard}\n${branch} })()`, context);

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function fixture({ pauseAction = false, actionStatus = 'RESOLVED' } = {}) {
  const speechStarted = deferred();
  const speechFinished = deferred();
  const actionStarted = deferred();
  const actionFinished = deferred();
  const events = [];
  let speechCount = 0;
  const context = createContext({
    disposed: false, requestSequence: 1, executionSequence: 1, sequence: 1,
    turnId: 'original-turn', activeTurnId: 'original-turn', spoken: true,
    confirmedText: 'command', language: 'ro', retrievedAction: { status: actionStatus, reason: 'reason' },
    announcementSequence: 1, announcementTurn: 'original-turn', actionPanel: null, prepared: { text: 'command', resolution: {} },
    result: { result: 'OPENED', resolution: {} },
    confirmation: { pending: { text: 'command', resolution: {} } },
    runtimeRoot: { dataset: { activeVoiceTurn: 'original-turn' } },
    response: {}, panel: {}, status: {},
    answerLanguage: 'ro', answerSegments: undefined, answerSpeechUnavailable: false, answerText: '',
    session: { transition: () => {}, markTtsRequest: () => {} },
    driverActionMessage: () => 'feedback',
    recordStaleEvent: () => {},
    evaluatePermissionRequest: async () => {},
    CustomEvent: class { constructor(type) { this.type = type; } },
    window: { dispatchEvent: event => { events.push(event.type); } },
  });
  context.executeAndroidAction = async () => {
    actionStarted.resolve();
    if (pauseAction) await actionFinished.promise;
    return { result: 'OPENED', resolution: {} };
  };
  context.speakRuntimeMessage = async () => {
    speechCount++;
    const sequence = ++context.requestSequence;
    const turnId = `feedback:${sequence}`;
    context.activeTurnId = turnId;
    context.runtimeRoot.dataset.activeVoiceTurn = turnId;
    speechStarted.resolve();
    await speechFinished.promise;
    if (!context.disposed && context.requestSequence === sequence && context.activeTurnId === turnId) {
      context.activeTurnId = undefined;
      delete context.runtimeRoot.dataset.activeVoiceTurn;
    }
    return true;
  };
  context.speak = async () => {
    speechStarted.resolve();
    await speechFinished.promise;
    return true;
  };
  return {
    context, events, speechStarted, speechFinished, actionStarted, actionFinished,
    speechCount: () => speechCount,
    newTurn() {
      context.requestSequence++;
      context.activeTurnId = 'new-turn';
      context.runtimeRoot.dataset.activeVoiceTurn = 'new-turn';
    },
  };
}

const failures = [];
async function check(name, run) {
  try { await run(); }
  catch (error) { failures.push(name); console.error(`${name}: ${error.message}`); }
}
await check('speech helper does not clear a replaced turn', async () => {
  const f = fixture();
  const run = runInContext(`(async () => { ${speechHelper}\nreturn speakRuntimeMessage('feedback','test'); })()`, f.context);
  await f.speechStarted.promise;
  f.context.activeTurnId = 'new-turn';
  f.context.runtimeRoot.dataset.activeVoiceTurn = 'new-turn';
  f.speechFinished.resolve();
  await run;
  assert.equal(f.context.activeTurnId, 'new-turn');
  assert.equal(f.context.runtimeRoot.dataset.activeVoiceTurn, 'new-turn');
});
for (const [name, branch] of [['confirmation', confirmationBranch], ['contact', contactBranch], ['command', commandBranch], ['button', buttonBranch], ['gmail', gmailBranch]]) {
  await check(`${name} stale feedback`, async () => {
    const f = fixture();
    const run = runBranch(branch, f.context);
    await f.speechStarted.promise;
    f.newTurn();
    f.speechFinished.resolve();
    await run;
    assert.deepEqual(f.events, [], 'stale feedback must not dispatch handoff');
    assert.equal(f.context.activeTurnId, 'new-turn');
    assert.equal(f.context.runtimeRoot.dataset.activeVoiceTurn, 'new-turn');
  });
  await check(`${name} current feedback`, async () => {
    const f = fixture();
    const run = runBranch(branch, f.context);
    await f.speechStarted.promise;
    f.speechFinished.resolve();
    await run;
    assert.deepEqual(f.events, ['agm-android-assistant-handoff']);
  });
  await check(`${name} replaced turn`, async () => {
    const f = fixture();
    const run = runBranch(branch, f.context);
    await f.speechStarted.promise;
    f.context.activeTurnId = 'new-turn';
    f.context.runtimeRoot.dataset.activeVoiceTurn = 'new-turn';
    f.speechFinished.resolve();
    await run;
    assert.deepEqual(f.events, []);
    assert.equal(f.context.activeTurnId, 'new-turn');
    assert.equal(f.context.runtimeRoot.dataset.activeVoiceTurn, 'new-turn');
  });
}
for (const [name, branch] of [['confirmation', confirmationBranch], ['contact', contactBranch], ['button', buttonBranch], ['gmail', gmailBranch]]) {
  await check(`${name} stale action result`, async () => {
    const f = fixture({ pauseAction: true });
    const run = runBranch(branch, f.context);
    await f.actionStarted.promise;
    f.newTurn();
    f.actionFinished.resolve();
    f.speechFinished.resolve();
    await run;
    assert.equal(f.speechCount(), 0, 'stale action must not speak over the new turn');
    assert.deepEqual(f.events, []);
    assert.equal(f.context.activeTurnId, 'new-turn');
    assert.equal(f.context.runtimeRoot.dataset.activeVoiceTurn, 'new-turn');
  });
}
await check('gmail stale clarification', async () => {
  const f = fixture({ actionStatus: 'CLARIFICATION_REQUIRED' });
  const run = runBranch(gmailBranch, f.context);
  await f.speechStarted.promise;
  f.newTurn();
  f.speechFinished.resolve();
  await run;
  assert.deepEqual(f.events, []);
  assert.equal(f.context.activeTurnId, 'new-turn');
  assert.equal(f.context.runtimeRoot.dataset.activeVoiceTurn, 'new-turn');
});
assert.deepEqual(failures, [], 'stale handoff regression cases must pass');
console.log('Premium voice stale handoff: PASS');
