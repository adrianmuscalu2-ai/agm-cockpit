import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseNaturalDateTime, routeAndroidAction, routeRetrievedAndroidAction } from '../src/android-action-layer/android-action.router';
import { executeAndroidAction } from '../src/android-action-layer/android-action.executor';
import { androidActionSafetyBoundary, confirmationFor } from '../src/android-action-layer/confirmation-policy';
import { resolveDriverVoiceCommand, driverActionMessage } from '../src/android-action-layer/driver-voice-mode';
import type { ActiveDriverContext } from '../src/android-action-layer/android-action.contract';

for (const [phrase, app] of [['Deschide aplicația Waze', 'Waze'], ['Deschide Tom Tom', 'TomTom'], ['Deschide Google Maps', 'Maps'], ['Open the app Maps', 'Maps']]) {
  const command = resolveDriverVoiceCommand(phrase!);
  assert.equal(command.handled, true, phrase);
  if (command.handled) {
    assert.equal(command.resolution.action, 'OPEN_APP');
    assert.equal(command.resolution.payload?.value, app);
  }
}
assert.equal(resolveDriverVoiceCommand('Citește ultimul email și deschide Waze').handled, false);
assert.equal(routeAndroidAction('Deschide asistentul telefonului', null).action, 'ASSISTANT');
assert.equal(routeAndroidAction('Deschide asistentul telefonului', null).payload?.contextText, undefined);
assert.match(driverActionMessage('OPENED', 'ASSISTANT_CHOOSER_OPENED', 'ro'), /Alege un asistent/);
assert.match(driverActionMessage('OPENED', 'ASSISTANT_TEXT_CHOOSER_OPENED', 'ro'), /nu revine automat/);

for (const [phrase, provider] of [
  ['Deschide Maps la Dieselstraße 5, Stuttgart', 'MAPS'],
  ['Deschide aplicația Waze către Dieselstraße 5, Stuttgart', 'WAZE'],
  ['Open the app Maps to Dieselstraße 5, Stuttgart', 'MAPS'],
  ['Deschide Tom Tom la adresa Dieselstraße 5, Stuttgart', 'TOMTOM'],
  ['Navighează la Dieselstraße 5, Stuttgart cu Waze.', 'WAZE'],
  ['Du-mă la Dieselstraße 5, Stuttgart folosind Google Maps', 'MAPS'],
]) {
  const result = resolveDriverVoiceCommand(phrase!);
  assert.equal(result.handled, true, phrase);
  if (result.handled) {
    assert.equal(result.resolution.action, 'NAVIGATION', phrase);
    assert.equal(result.resolution.payload?.navigationApp, provider, phrase);
    assert.equal(result.resolution.payload?.value, 'Dieselstraße 5, Stuttgart', phrase);
  }
}
assert.equal(routeAndroidAction('Deschide Maps la', null).status, 'CLARIFICATION_REQUIRED');
assert.equal(resolveDriverVoiceCommand('Citește ultimul email și deschide Maps la adresa de acolo').handled, false);
assert.equal(resolveDriverVoiceCommand('Ce poți face cu Waze?').handled, false);

const context: ActiveDriverContext = {
  contractVersion:'gmail-action-context.v1',traceId:'trace-1',messageRef:'GMAIL-hash',senderEmail:'dispatch@example.com',subject:'Descărcare Heilbronn',receivedAt:'2026-09-13T08:00:00.000Z',
  destinations:['Industriestrasse 10, 74072 Heilbronn'],phoneNumbers:['+49 7131 123456'],dateTimes:['2026-09-14T06:30:00.000Z'],shareText:'Descărcare la Industriestrasse 10',answerText:'Ultimul mail confirmă descărcarea în Heilbronn.',capturedAtEpochMs:1,expiresAtEpochMs:Number.MAX_SAFE_INTEGER,
};

const navigate = routeAndroidAction('Navighează acolo.', context);
assert.equal(routeAndroidAction('Deschide Maps la', context).status, 'CLARIFICATION_REQUIRED');
assert.equal(routeAndroidAction('Deschide Waze la acolo', context).payload?.value, context.destinations[0]);
assert.equal(routeAndroidAction('Deschide Maps la adresa din ultimul email', context).payload?.value, context.destinations[0]);
assert.equal(routeAndroidAction('Deschide Maps la adresa din ultimul email', null).status, 'CLARIFICATION_REQUIRED');
assert.equal(navigate.status, 'RESOLVED');
assert.equal(navigate.action, 'NAVIGATION');
assert.equal(navigate.source, 'ACTIVE_GMAIL_CONTEXT');
assert.equal(navigate.payload?.value, context.destinations[0]);

const wazeNavigation = routeAndroidAction('Deschide Waze și du-mă la adresa Strada Fabricii 10, Cluj.', context);
assert.equal(wazeNavigation.action, 'NAVIGATION');
assert.equal(wazeNavigation.payload?.navigationApp, 'WAZE');
assert.equal(wazeNavigation.payload?.value, 'Strada Fabricii 10, Cluj');
const mapsNavigation = routeAndroidAction('Deschide Maps și condu-mă la Piața Unirii 1, București.', context);
assert.equal(mapsNavigation.payload?.navigationApp, 'MAPS');
assert.equal(mapsNavigation.payload?.value, 'Piața Unirii 1, București');
const tomtomNavigation = routeAndroidAction('Deschide TomTom și navighează la Hafenstraße 2, Hamburg.', context);
assert.equal(tomtomNavigation.payload?.navigationApp, 'TOMTOM');
assert.equal(tomtomNavigation.payload?.value, 'Hafenstraße 2, Hamburg');

const gmailNavigation = routeRetrievedAndroidAction('Citește ultimul mail de la dispecerat și deschide adresa de descărcare.', context);
assert.equal(gmailNavigation?.status, 'RESOLVED');
assert.equal(gmailNavigation?.action, 'NAVIGATION');
assert.equal(gmailNavigation?.payload?.value, context.destinations[0]);
const spokenGmailNavigation = routeRetrievedAndroidAction('Navighează la adresa din ultimul email.', context);
assert.equal(spokenGmailNavigation?.action, 'NAVIGATION');
assert.equal(spokenGmailNavigation?.payload?.value, context.destinations[0]);

const dial = routeAndroidAction('Sună numărul.', context);
assert.equal(dial.action, 'DIAL');
assert.equal(dial.payload?.value, context.phoneNumbers[0]);
const contactDial = routeAndroidAction('Formează numărul lui Andrei.', null);
assert.equal(contactDial.action, 'DIAL');
assert.equal(contactDial.payload?.contactName, 'Andrei');
assert.equal(contactDial.payload?.value, undefined);
const hyphenatedContactDial = routeAndroidAction('Sună-l pe Andrei Popescu.', null);
assert.equal(hyphenatedContactDial.payload?.contactName, 'Andrei Popescu');
const contactNounDial = routeAndroidAction('Apelează contactul Mona Vodafone.', null);
assert.equal(contactNounDial.payload?.contactName, 'Mona Vodafone');
assert.equal(contactNounDial.confirmation, 'AGM_REQUIRED');

const reply = routeAndroidAction('Răspunde că ajung în 30 de minute.', context);
assert.equal(reply.action, 'EMAIL_DRAFT');
assert.equal(reply.payload?.value, 'dispatch@example.com');
assert.match(reply.payload?.contextText ?? '', /30 de minute/);
assert.equal(reply.confirmation, 'ANDROID_TARGET');

const calendar = routeAndroidAction('Adaugă asta în calendar.', context);
assert.equal(calendar.action, 'CALENDAR');
assert.equal(calendar.payload?.startEpochMs, Date.parse(context.dateTimes[0]!));
assert.equal(calendar.source, 'ACTIVE_GMAIL_CONTEXT');
assert.equal(calendar.payload?.expiresAtEpochMs, context.expiresAtEpochMs);
const explicitCalendar = routeAndroidAction('Add to calendar tomorrow at 10:00.', context);
assert.equal(explicitCalendar.source, 'REQUEST');
assert.equal(explicitCalendar.payload?.value, 'Add to calendar tomorrow at 10:00.');
const openCalendar = routeAndroidAction('Open calendar.', { ...context, dateTimes: [] });
assert.equal(openCalendar.source, 'REQUEST');
assert.equal(openCalendar.payload?.value, 'Open calendar.');
const baseTime = new Date(2026, 8, 14, 8, 0, 0, 0);
const tomorrowAtTen = new Date(parseNaturalDateTime('Pune în calendar mâine la 10.', baseTime)!);
assert.equal(tomorrowAtTen.getDate(), 15);
assert.equal(tomorrowAtTen.getHours(), 10);
const friday = new Date(parseNaturalDateTime('Pune în calendar vineri la 14:30.', baseTime)!);
assert.equal(friday.getDay(), 5);
assert.equal(friday.getHours(), 14);
assert.equal(friday.getMinutes(), 30);
assert.equal(parseNaturalDateTime('Pune în calendar peste două ore.', baseTime), baseTime.getTime() + 2 * 3_600_000);

for (const [command, label] of [
  ['Deschide Maps.', 'Maps'], ['Deschide Waze.', 'Waze'], ['Deschide TomTom.', 'TomTom'],
  ['Deschide Gmail.', 'Gmail'], ['Deschide Camera.', 'Camera'],
] as const) {
  const openApp = routeAndroidAction(command, context);
  assert.equal(openApp.action, 'OPEN_APP');
  assert.equal(openApp.payload?.value, label);
}

const missing = routeAndroidAction('Navighează acolo.', null);
assert.equal(missing.status, 'CLARIFICATION_REQUIRED');
const missingReceipt = await executeAndroidAction('Navigate to the missing destination.', missing);
assert.equal(missingReceipt.result, 'CLARIFICATION_REQUIRED');
assert.equal(missingReceipt.fallback, 'DESTINATION_REQUIRED');
const unsupported = routeAndroidAction('Șterge toate fișierele.', context);
assert.equal(unsupported.status, 'UNSUPPORTED');
assert.equal(unsupported.reason, 'ACTION_NOT_ALLOWLISTED');
assert.equal(confirmationFor('SHARE'), 'AGM_REQUIRED');
assert.equal(confirmationFor('DIAL'), 'AGM_REQUIRED');
assert.equal(confirmationFor('OPEN_APP'), 'USER_COMMAND');
assert.equal(confirmationFor('MESSENGER_CHAT'), 'ANDROID_TARGET');
assert.deepEqual(androidActionSafetyBoundary, {
  autoSendEmail:false,directPhoneCall:false,directCalendarWrite:false,arbitraryUiAutomation:false,accessibilityService:false,finalExternalCommit:'ANDROID_TARGET_REQUIRES_USER_ACTION',
});

const root = resolve(import.meta.dirname, '../../..');
const native = readFileSync(resolve(root, 'apps/web/android/app/src/main/java/com/agm/cockpit/DeviceHandoffIntents.java'), 'utf8');
const contactResolver = readFileSync(resolve(root, 'apps/web/android/app/src/main/java/com/agm/cockpit/DeviceContactResolver.java'), 'utf8');
const nativePlugin = readFileSync(resolve(root, 'apps/web/android/app/src/main/java/com/agm/cockpit/AgmCapabilityPlugin.java'), 'utf8');
const manifest = readFileSync(resolve(root, 'apps/web/android/app/src/main/AndroidManifest.xml'), 'utf8');
const executor = readFileSync(resolve(root, 'apps/web/src/android-action-layer/android-action.executor.ts'), 'utf8');
const gateway = readFileSync(resolve(root, 'apps/web/src/premium-capabilities/android-assistant.gateway.ts'), 'utf8');
const guardianContract = readFileSync(resolve(root, 'apps/api/src/permission-guardian/permission-guardian.contract.ts'), 'utf8');
assert.match(native, /Intent\.ACTION_ASSIST/);
assert.match(native, /Intent\.ACTION_DIAL/);
assert.match(native, /CalendarContract\.Events\.CONTENT_URI/);
assert.match(native, /Intent\.createChooser/);
assert.match(native, /Intent\.ACTION_SENDTO/);
assert.match(native, /MediaStore\.INTENT_ACTION_STILL_IMAGE_CAMERA/);
assert.match(native, /com\.google\.android\.apps\.maps/);
assert.match(native, /com\.waze/);
assert.match(native, /com\.tomtom\.gplay\.navapp/);
assert.match(native, /com\.facebook\.orca/);
assert.match(native, /https:\/\/m\.me\//);
assert.match(native, /REQUESTED_NAVIGATION_APP_UNAVAILABLE_FALLBACK_OPENED/);
assert.match(manifest, /android\.media\.action\.STILL_IMAGE_CAMERA/);
assert.match(manifest, /android\.permission\.READ_CONTACTS/);
assert.match(manifest, /com\.google\.android\.apps\.maps/);
assert.match(manifest, /com\.waze/);
assert.match(manifest, /com\.tomtom/);
assert.match(manifest, /com\.facebook\.orca/);
assert.doesNotMatch(native, /ACTION_CALL|AccessibilityService/);
assert.doesNotMatch(manifest, /CALL_PHONE|READ_CALENDAR|WRITE_CALENDAR|QUERY_ALL_PACKAGES|BIND_ACCESSIBILITY_SERVICE/);
assert.match(contactResolver, /ContactsContract\.CommonDataKinds\.Phone\.CONTENT_URI/);
assert.match(contactResolver, /CONTACT_AMBIGUOUS/);
assert.match(nativePlugin, /requestPermissionForAlias\("contacts"/);
assert.match(nativePlugin, /PermissionState\.GRANTED/);
assert.match(executor, /resolveAndroidContactForDial/);
assert.match(executor, /effectiveResolution\.action === 'DIAL'/);
assert.match(executor, /resolveStoredPersonalContact/);
assert.match(executor, /resolvePersonalContactAction/);
assert.match(executor, /payload\.contactName && !payload\.value/);
assert.ok(executor.indexOf('resolveStoredPersonalContact') < executor.indexOf('resolveAndroidContactForDial(payload.contactName)'));
assert.match(gateway, /phase: 'REQUEST'[\s\S]*CONTACT_LOOKUP/);
assert.match(gateway, /phase: 'EXECUTION'[\s\S]*CONTACT_LOOKUP/);
assert.match(guardianContract, /CONTACT_LOOKUP: \['android\.permission\.READ_CONTACTS'\]/);
assert.match(executor, /effectiveResolution\.source === 'ACTIVE_GMAIL_CONTEXT'[\s\S]*\? 'USER_TEXT' : 'PUBLIC'/);
assert.match(gateway, /phase: 'EXECUTION'[\s\S]*pre-action:/);
for (const capability of ['ANDROID_ASSISTANT','OPEN_APP','REMINDER','ALARM','MESSENGER_CHAT','ANDROID_ASSISTANT_SETTINGS']) assert.ok(gateway.includes(capability));

console.log('ANDROID ACTION LAYER PROTOCOL: PASS');
