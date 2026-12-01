import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {webcrypto} from 'node:crypto';
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve('vite/package.json'))('esbuild');
globalThis.crypto ??= webcrypto;
const token='header.'+Buffer.from(JSON.stringify({sub:'synthetic-user',companyId:'synthetic-company'})).toString('base64url')+'.signature';
globalThis.sessionStorage={getItem:()=>token};
globalThis.fixture={notifications:true,exact:true,approved:true,calls:[],scheduled:0};
const mocks={
 '../android-action-layer/permission-guardian.client':`export async function evaluatePermissionRequest(input){fixture.calls.push(input);return {authorityGranted:fixture.approved,evidenceId:'12345678-1234-1234-1234-123456789abc'}}`,
 './native-reminders':`export const hasNativeReminders=()=>true; export const NativeReminders={syncOwner:async()=>{},status:async()=>fixture,requestNotifications:async()=>fixture,openExactSettings:async()=>{fixture.settings=true},schedule:async input=>{fixture.scheduled++;return input}};`
};
const bundle=await build({entryPoints:[new URL('../src/premium-voice-shell/calendar-reminders.ts',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixtures',setup(b){b.onResolve({filter:/.*/},a=>a.path in mocks?{path:a.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js'}));}}]});
const {scheduleLocalReminder}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const event={id:'12345678-1234-1234-1234-123456789abc',title:'Synthetic reminder',startAt:new Date(Date.now()+3600000).toISOString(),revision:2};
await assert.rejects(()=>scheduleLocalReminder({...event,startAt:new Date(0).toISOString()},0),/TIME_INVALID/);
await assert.rejects(()=>scheduleLocalReminder(event,7),/TIME_INVALID/);
fixture.approved=false;await assert.rejects(()=>scheduleLocalReminder(event,0),/GUARDIAN_BLOCKED/);assert.equal(fixture.scheduled,0);
fixture.approved=true;fixture.notifications=false;await assert.rejects(()=>scheduleLocalReminder(event,0),/NOTIFICATIONS_DENIED/);assert.equal(fixture.calls.at(-1).phase,'REQUEST');assert.equal(fixture.scheduled,0);
fixture.notifications=true;fixture.exact=false;await assert.rejects(()=>scheduleLocalReminder(event,0),/EXACT_SETTINGS_REQUIRED/);assert.equal(fixture.settings,true);assert.equal(fixture.scheduled,0);
fixture.exact=true;await assert.rejects(()=>scheduleLocalReminder(event,0,()=>false),/CANCELLED/);assert.equal(fixture.scheduled,0);
const result=await scheduleLocalReminder(event,10);assert.equal(fixture.scheduled,1);assert.equal(result.revision,2);assert.equal(result.offsetMinutes,10);assert.equal(result.confirmed,true);
assert.deepEqual(fixture.calls.slice(-2).map(x=>[x.phase,x.currentAuthority,x.requestedPermissionOrScope]),[['EXECUTION','AUTHORIZED','android.permission.POST_NOTIFICATIONS'],['EXECUTION','AUTHORIZED','android.permission.SCHEDULE_EXACT_ALARM']]);
console.log('PASS: reminder orchestration, past time, invalid offset, Guardian denial, notification denial, exact settings, cancellation, approved scheduling. Native and Guardian are synthetic fixtures.');
