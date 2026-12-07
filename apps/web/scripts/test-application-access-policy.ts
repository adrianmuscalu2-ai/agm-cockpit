import { executeAndroidAction } from '../src/android-action-layer/android-action.executor';
import { resolveProfileApplicationCommand } from '../src/application-access/application-access.command';
import { profileConversationContext } from '../src/application-access/profile-conversation-context';
import { saveProfile, defaultProfile } from '../src/profileSettings';
import assert from 'node:assert/strict';
import { classifyApplication, discoveredApplication, evaluateApplicationAction, normalizeEntry } from '../src/application-access/application-access.policy';
import { normalizeApplicationAccess, readApplicationAccess, saveApplicationAccess } from '../src/application-access/application-access.storage';
import { applicationOpeningStillAuthorized, changeApplicationEnabled, changeApplicationGrant, effectiveApplicationAccess } from '../src/application-access/application-access.effective';

const unknown = discoveredApplication({ appName: 'Unknown Tool', packageName: 'com.example.tool' });
assert.equal(unknown.state, 'OFF');
assert.equal(evaluateApplicationAction(unknown, 'OPEN_APP').result, 'DENY_USER');

const enabled = normalizeEntry({ ...unknown, enabled: true, allowedActions: ['OPEN_APP'], permissionState: 'GRANTED' });
assert.equal(evaluateApplicationAction(enabled, 'OPEN_APP').result, 'ALLOW');
assert.equal(evaluateApplicationAction(enabled, 'SEND_CONTENT').result, 'DENY_USER');
assert.equal(evaluateApplicationAction({ ...enabled, allowedActions: ['OPEN_APP', 'OPEN_DEEP_LINK'] }, 'OPEN_DEEP_LINK').result, 'ALLOW');
assert.equal(evaluateApplicationAction({ ...enabled, allowedActions: ['OPEN_APP'] }, 'OPEN_DEEP_LINK').result, 'DENY_USER');
assert.equal(evaluateApplicationAction({ ...enabled, permissionState: 'REQUIRED' }, 'OPEN_APP').result, 'PERMISSION_REQUIRED');
assert.equal(evaluateApplicationAction({ ...enabled, availability: 'UNAVAILABLE' }, 'OPEN_APP').result, 'UNAVAILABLE');
assert.equal(evaluateApplicationAction({ ...enabled, enabled: false, state: 'OFF' }, 'OPEN_APP').result, 'DENY_USER');

for (const app of [
  ['Banking', 'com.bank.mobile'], ['Wallet', 'com.crypto.wallet'], ['Authenticator', 'com.authenticator.app'], ['Password Manager', 'com.password.manager'],
]) {
  const entry = discoveredApplication({ appName: app[0], packageName: app[1] });
  assert.equal(entry.state, 'BLOCKED_BY_POLICY');
  assert.equal(evaluateApplicationAction(entry, 'OPEN_APP').result, 'DENY_POLICY');
}

const game = normalizeEntry({ appName: 'Example Game', packageName: 'com.example.game', enabled: true, allowedActions: ['OPEN_APP'], permissionState: 'GRANTED' });
assert.equal(evaluateApplicationAction(game, 'OPEN_APP', { driverSafetyMode: 'RESTRICTED' }).result, 'DENY_DRIVER_SAFETY');
const media = normalizeEntry({ appName: 'Example Media', packageName: 'com.example.media', enabled: true, allowedActions: ['MEDIA_PAUSE'], permissionState: 'GRANTED' });
assert.equal(evaluateApplicationAction(media, 'MEDIA_PAUSE', { driverSafetyMode: 'RESTRICTED' }).result, 'ALLOW');

assert.equal(classifyApplication('Maps', 'com.google.android.apps.maps'), 'NAVIGATION');
assert.equal(normalizeApplicationAccess({ entries: [{ ...enabled, allowedActions: ['NOT_REAL'] }] }).entries[0]?.allowedActions.length, 0);
const values = new Map<string, string>();
const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
saveApplicationAccess(storage, { schemaVersion: 1, driverSafetyMode: 'NORMAL', entries: [enabled] });
assert.equal(readApplicationAccess(storage).entries[0]?.allowedActions[0], 'OPEN_APP');
console.log('Application access policy matrix: PASS');

assert.equal(evaluateApplicationAction(normalizeEntry({...enabled,sensitive:true}),'OPEN_APP').result,'DENY_POLICY');
assert.equal(normalizeApplicationAccess({entries:[null,0,enabled]}).entries.length,1);
assert.equal(resolveProfileApplicationCommand('Deschide Unknown Tool',storage)?.payload?.value,'com.example.tool');
assert.equal(resolveProfileApplicationCommand('Nu deschide Unknown Tool',storage),null);
saveProfile(storage,{...defaultProfile(),displayName:'Demo',company:'Example',phone:'123',defaultSignature:'PRIVATE SIGNATURE'});
const context=profileConversationContext('Ce firma am in profil?',storage,storage)!;
assert.match(context,/Example/);assert.equal(context.includes('PRIVATE SIGNATURE'),false);assert.equal(context.includes('123'),false);
assert.equal(profileConversationContext('Salut',storage,storage),undefined);
assert.match(profileConversationContext('Care este telefonul meu?',storage,storage)!,/123/);
for(const query of ['Cum mă cheamă?', 'Cine sunt eu?', 'Who am I?', 'Wie heiße ich?', 'Wer bin ich?', 'Comment je m’appelle ?', 'Hoe heet ik?', 'Как меня зовут?', 'Jak się nazywam?', 'Adım ne?', 'Si quhem?', 'Come mi chiamo?', '¿Cómo me llamo?', 'Vad heter jag?']) {
 const self=profileConversationContext(query,storage,storage);
 assert.ok(self,`Own-profile context missing for ${query}`);
 assert.equal(JSON.parse(self).displayName,'Demo');
 assert.equal(self.includes('123'),false,'Name questions must not add telephone data.');
 assert.equal(self.includes('PRIVATE SIGNATURE'),false);
}
for(const query of ['Cum te cheamă?', 'Who are you?', 'Cum se cheamă gara din Berlin?', 'Nu spune cum mă cheamă.']) {
 assert.equal(profileConversationContext(query,storage,storage),undefined,`Do not attach own-profile context to ${query}`);
}
console.log('Profile lookup, app command and sensitive override: PASS');

(async()=>{
 Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true});
 saveApplicationAccess(storage,{schemaVersion:1,driverSafetyMode:'NORMAL',entries:[{...enabled,enabled:false}]});
 const denied=await executeAndroidAction('Open Unknown Tool',resolveProfileApplicationCommand('Open Unknown Tool',storage)!);
 assert.equal(denied.result,'AUTH_PERMISSION_FAILURE');
 assert.equal(denied.fallback,'PROFILE_ACCESS_NOT_ENABLED');
 const modelDenied=await executeAndroidAction('Open Unknown Tool',{...resolveProfileApplicationCommand('Open Unknown Tool',storage)!,reason:'MODEL_ACTION_PROPOSAL'});
 assert.equal(modelDenied.result,'AUTH_PERMISSION_FAILURE','Model proposals must obey the same profile revocation.');
 const labelDenied=await executeAndroidAction('Open Unknown Tool',{...resolveProfileApplicationCommand('Open Unknown Tool',storage)!,reason:'APP_LABEL_RESOLVED',payload:{value:'Unknown Tool'}});
 assert.equal(labelDenied.result,'AUTH_PERMISSION_FAILURE','Legacy label routes must obey saved profile grants.');
 const profile={schemaVersion:1 as const,driverSafetyMode:'NORMAL' as const,entries:[enabled]};
 saveApplicationAccess(storage,profile);
 assert.equal(applicationOpeningStillAuthorized(storage,enabled.packageName),true);
 const revoked=changeApplicationEnabled(enabled,false);
 saveApplicationAccess(storage,{...profile,entries:[revoked]});
 assert.equal(applicationOpeningStillAuthorized(storage,enabled.packageName),false,'Revocation during an async handoff is reread.');
 const restored=readApplicationAccess(storage).entries[0]!;
 assert.equal(effectiveApplicationAccess(restored,'OPEN_APP',profile,{android:true}).status,'REVOKED');
 assert.equal(effectiveApplicationAccess(enabled,'OPEN_APP',profile,{android:true}).status,'AUTHORIZED_UNVERIFIED');
 assert.equal(effectiveApplicationAccess(enabled,'OPEN_APP',profile,{android:false}).status,'AUTHORIZED_UNAVAILABLE');
 const readGranted=changeApplicationGrant(enabled,'READ_ALLOWED_CONTENT',true);
 assert.equal(effectiveApplicationAccess(readGranted,'READ_ALLOWED_CONTENT',profile,{android:true}).reason,'NO_GENERIC_CONTENT_OR_ACTION_CONNECTOR');
 const readRevoked=normalizeEntry(changeApplicationGrant(readGranted,'READ_ALLOWED_CONTENT',false));
 assert.equal(effectiveApplicationAccess(readRevoked,'READ_ALLOWED_CONTENT',profile,{android:true}).status,'REVOKED');
 assert.equal(readRevoked.allowedActions.includes('OPEN_APP'),true,'Revoking read must preserve independent opening grants.');
 const receipt={...denied,result:'OPENED' as const,resolution:resolveProfileApplicationCommand('Open Unknown Tool',storage)!,observedAt:new Date().toISOString()};
 assert.equal(effectiveApplicationAccess(enabled,'OPEN_APP',profile,{android:true,receipts:[receipt]}).status,'AUTHORIZED_FUNCTIONAL');
 assert.equal(effectiveApplicationAccess(enabled,'OPEN_APP',profile,{android:true,receipts:[{...receipt,observedAt:'2020-01-01T00:00:00Z'}]}).status,'AUTHORIZED_UNVERIFIED');
 assert.equal(applicationOpeningStillAuthorized(storage,enabled.packageName),false);
 console.log('Disabled application blocked before native handoff: PASS');
 console.log('Persistent individual revocation, model/legacy routes, late checks and truthful functional status: PASS');
})().catch(error=>{console.error(error);process.exitCode=1;});

for (const command of ['Te rog, deschide aplicația Unknown Tool.', 'Deschide Unknown Tool, te rog!', 'Please open the app Unknown Tool', 'Öffne die App Unknown Tool, bitte.', 'Ouvre l’application Unknown Tool', "Apri l'applicazione Unknown Tool", 'Abre la aplicación Unknown Tool', 'Otwórz aplikację Unknown Tool', 'Öppna appen Unknown Tool', 'Deschide   Unknown   Tool']) {
  assert.equal(resolveProfileApplicationCommand(command, storage)?.payload?.value, 'com.example.tool', command);
}
for (const command of ['Nu deschide Unknown Tool', 'Poți să deschizi Unknown Tool?', 'Deschide Unknown Tool și trimite un mesaj', 'Explică deschide Unknown Tool', 'Deschide Unknown']) {
  assert.equal(resolveProfileApplicationCommand(command, storage), null, command);
}
console.log('PASS: complete application names across opening phrases; negatives, partial names and compound actions are not executed.');
