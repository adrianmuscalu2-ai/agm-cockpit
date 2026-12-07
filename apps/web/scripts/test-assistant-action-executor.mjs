import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storage = new Map();
globalThis.sessionStorage = globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
globalThis.window = { dispatchEvent() {} };
globalThis.fixture = { calls: 0, approved: true, block: false, release: null, lookup: { status: 'AMBIGUOUS', reason: 'CONTACT_AMBIGUOUS' } };
const mocks = {
  '@capacitor/core': `export const Capacitor={getPlatform:()=> 'android'}; export const registerPlugin=()=>({performDeviceHandoff:async request=>{fixture.request=request;fixture.calls++;return {status:'OPENED',target:'synthetic.target'}},launchAssistant:async options=>{fixture.assistantRequest=options;fixture.calls++;return {status:'OPENED',fallback:options.contextText?'ASSISTANT_TEXT_CHOOSER_OPENED':'NONE'}},checkContactsPermission:async()=>({state:'granted'}),resolveContact:async()=>fixture.lookup});`,
  '../device-capability-router/device-capability.runtime': `export const routeDeviceOperation=async()=>({authority:'EXTERNAL_DEVICE_AI'});export const inspectAndroidApplication=async()=>fixture.installed??null;export const discoverAndroidApplications=async()=>[];`,
  '../device-capability-router/device-handoff.context': `export const captureDeviceHandoffContext=options=>{fixture.captured=options};export const installDeviceHandoffResumeListener=()=>{};`,
  '../android-action-layer/permission-guardian.client': `export async function evaluatePermissionRequest(){if(fixture.block)await new Promise(r=>fixture.release=r);return {authorityGranted:fixture.approved,reasonCode:'GUARDIAN_FIXTURE',evidenceId:'fixture',correlationId:'fixture'};}`,
  './permission-guardian.client': `export const evaluatePermissionRequest=async()=>null;`,
};
const bundle = await build({ stdin: { resolveDir: root, loader: 'ts', contents: `export {canonicalizeAgmaAssistantName} from './src/premium-voice-shell/assistant-identity'; export {matchInstalledApplication} from './src/application-access/installed-application.command'; export {saveAppPreference} from './src/application-access/android-app-preferences'; export {executeAndroidAction} from './src/android-action-layer/android-action.executor'; export {proposalResolution} from './src/premium-voice-shell/assistant-action-proposal';` }, bundle: true, write: false, format: 'esm', platform: 'node', plugins: [{ name: 'guardian-and-native-fixtures', setup(b) {
  b.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: 'fixture' } : undefined);
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'js' }));
} }] });
const { executeAndroidAction, proposalResolution, saveAppPreference, matchInstalledApplication, canonicalizeAgmaAssistantName } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const proposal = { protocol: 'agma.actions.v1', id: '12345678-1234-1234-1234-123456789abc', expiresAtEpochMs: Date.now() + 300000, arguments: { action: 'ALARM', value: null, contextText: null, contactName: null, subject: null, startIso: null, hour: 8, minute: 30 } };
assert.equal(proposalResolution(proposal).payload.value, 'AGMa');
assert.equal(proposalResolution(proposal).confirmation, 'AGM_REQUIRED');
assert.equal(proposalResolution({ ...proposal, expiresAtEpochMs: 0 }), null);
const calendar = proposalResolution({ ...proposal, arguments: { ...proposal.arguments, action: 'CALENDAR', value: 'Meeting', contextText: 'With client', startIso: new Date(Date.now() + 86400000).toISOString(), hour: null, minute: null } });
assert.equal(calendar.payload.contextText, 'With client');
assert.equal(typeof calendar.payload.startEpochMs, 'number');
const make = () => ({ contractVersion: 'android-action-resolution.v1', proposalId: 'synthetic', status: 'RESOLVED', action: 'NAVIGATION', reason: 'SEMANTIC_PROPOSAL_REQUIRES_CONFIRMATION', source: 'REQUEST', confirmation: 'AGM_REQUIRED', payload: { value: 'Synthetic destination', expiresAtEpochMs: Date.now() + 300000 } });
assert.equal((await executeAndroidAction('request', make())).result, 'CONFIRMATION_REQUIRED');
assert.equal(fixture.calls, 0);
fixture.block = true;
let active = true;
const pending = executeAndroidAction('request', make(), { agmConfirmed: true, stillAuthorized: () => active });
while (!fixture.release) await new Promise(r => setTimeout(r, 1));
active = false; fixture.release(); fixture.block = false; fixture.release = null;
assert.equal((await pending).result, 'UNAVAILABLE');
assert.equal(fixture.calls, 0);
fixture.approved = false;
assert.equal((await executeAndroidAction('request', make(), { agmConfirmed: true })).result, 'AUTH_PERMISSION_FAILURE');
assert.equal(fixture.calls, 0);
fixture.approved = true;
const expired = make(); expired.payload.expiresAtEpochMs = Date.now() - 1;
assert.equal((await executeAndroidAction('request', expired, { agmConfirmed: true })).result, 'CLARIFICATION_REQUIRED');
const dial = { ...make(), action: 'DIAL', payload: { contactName: 'Synthetic contact' } };
assert.equal((await executeAndroidAction('request', dial)).result, 'CLARIFICATION_REQUIRED');
assert.equal(fixture.calls, 0);
const receipt = await executeAndroidAction('request', make(), { agmConfirmed: true });
assert.equal(receipt.result, 'OPENED'); assert.equal(fixture.calls, 1);
console.log('PASS: real executor + gateway; confirmation, cancellation during Guardian, denial, expiry, ambiguous contact, observed handoff. Native/Guardian are synthetic fixtures.');

storage.set('agm.auth.accessToken','.'+Buffer.from(JSON.stringify({sub:'test',companyId:'test'})).toString('base64url')+'.');
saveAppPreference('NAVIGATION',{appName:'Waze',packageName:'com.waze'});
await executeAndroidAction('navigate',make(),{agmConfirmed:true});assert.equal(fixture.request.targetPackage,'com.waze');
await executeAndroidAction('explicit maps',{...make(),payload:{value:'Berlin',navigationApp:'MAPS'}},{agmConfirmed:true});assert.equal(fixture.request.targetPackage,undefined);assert.equal(fixture.request.navigationApp,'MAPS');
console.log('PASS: real executor and gateway apply saved app preference and preserve explicit navigation provider.');

await executeAndroidAction('Deschide TomTom la Hamburg',{...make(),reason:'SEMANTIC_PROPOSAL_REQUIRES_CONFIRMATION',payload:{value:'Hamburg'}},{agmConfirmed:true});assert.equal(fixture.request.navigationApp,'TOMTOM');assert.equal(fixture.request.targetPackage,undefined);assert.equal(fixture.request.value,'Hamburg');
console.log('PASS: explicit provider survives semantic proposal with no provider field.');

const installed={packageName:'com.synthetic.translator',appName:'Synthetic Translator',availability:'AVAILABLE',systemApp:false};
assert.equal(matchInstalledApplication('Deschide aplicatia Synthetic Translator',[installed]).payload.value,installed.packageName);
assert.equal(matchInstalledApplication('Deschide Synthetic Translator',[installed,{...installed,packageName:'com.synthetic.other'}]).status,'CLARIFICATION_REQUIRED');
assert.equal(matchInstalledApplication('Deschide Synthetic Translator la Berlin',[installed]),null);
const myhammer={...installed,appName:'MyHammer Auftragssuche',packageName:'de.myhammer.myhammerpartner'};
assert.equal(matchInstalledApplication('Deschide MyHammer',[myhammer]).payload.value,myhammer.packageName);
assert.equal(matchInstalledApplication('Deschide MyHammer',[]),null);
assert.equal(matchInstalledApplication('Deschide MyHammer',[myhammer,{...installed,appName:'MyHammer'}]).status,'CLARIFICATION_REQUIRED');
const selected=matchInstalledApplication('Deschide Synthetic Translator',[installed]);fixture.installed=installed;
const beforeInstalled=fixture.calls;assert.equal((await executeAndroidAction('Deschide Synthetic Translator',selected)).result,'OPENED');assert.equal(fixture.calls,beforeInstalled+1);
storage.set('agm.profile.application-access.v1',JSON.stringify({schemaVersion:1,driverSafetyMode:'NORMAL',entries:[{...installed,enabled:false,allowedActions:['OPEN_APP']}]}));
assert.equal((await executeAndroidAction('Deschide Synthetic Translator',selected)).result,'AUTH_PERMISSION_FAILURE');assert.equal(fixture.calls,beforeInstalled+1);
storage.delete('agm.profile.application-access.v1');fixture.installed={...installed,appName:'Bank'};
assert.equal((await executeAndroidAction('Deschide Synthetic Translator',selected)).result,'AUTH_PERMISSION_FAILURE');assert.equal(fixture.calls,beforeInstalled+1);
console.log('PASS: exact installed identity, ambiguity, no destination misrouting, current native identity recheck, saved profile denial, sensitive identity denial.');

assert.equal(canonicalizeAgmaAssistantName('agma trimite la agma.android.test@example.invalid linkul https://agma.example/agma'), 'AGMa trimite la agma.android.test@example.invalid linkul https://agma.example/agma');
assert.equal(canonicalizeAgmaAssistantName('a.g.m.a'), 'AGMa');
console.log('PASS: persona normalization preserves email addresses and URLs exactly.');

fixture.lookup={status:'NOT_FOUND',reason:'CONTACT_NOT_FOUND'};
const literalDial={...make(),action:'DIAL',payload:{contactName:'+1 202 555 0123'}};
assert.equal((await executeAndroidAction('Formeaza numarul +1 202 555 0123',literalDial)).result,'CONFIRMATION_REQUIRED');
assert.equal((await executeAndroidAction('Formeaza numarul +1 202 555 0123',literalDial,{agmConfirmed:true})).result,'OPENED');
assert.equal(fixture.request.value,'+1 202 555 0123');assert.equal(fixture.request.action,'DIAL');
console.log('PASS: explicit phone number preserved over model contact-name guess; confirmation remains required.');

const assistant = {...make(), action:'ASSISTANT', confirmation:'USER_COMMAND', payload:{contextText:'Public question'}};
const assistantReceipt = await executeAndroidAction('Send to the Android assistant: Public question', assistant);
assert.equal(assistantReceipt.result,'OPENED');
assert.equal(assistantReceipt.fallback,'ASSISTANT_TEXT_CHOOSER_OPENED');
assert.equal(fixture.assistantRequest.contextText,'Public question');
assert.equal(fixture.captured.draft,'Send to the Android assistant: Public question');
assert.equal(fixture.captured.sensitivity,'USER_TEXT');
const beforeAssistantCancel=fixture.calls;
fixture.block=true;active=true;
const assistantPending=executeAndroidAction('Open Android assistant',{...assistant,payload:{}},{stillAuthorized:()=>active});
while(!fixture.release)await new Promise(r=>setTimeout(r,1));
active=false;fixture.release();fixture.block=false;fixture.release=null;
assert.equal((await assistantPending).result,'UNAVAILABLE');
assert.equal(fixture.calls,beforeAssistantCancel);
console.log('PASS: assistant text uses native chooser, preserves return draft and respects cancellation after async authorization.');
