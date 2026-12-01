import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { routeAndroidAction } from '../src/android-action-layer/android-action.router';
import { readContacts, saveContacts } from '../src/contact-manager/contact-manager.storage';
import { selectContactEmail } from '../src/contact-manager/contact-email';
import { resolvePersonalContactAction } from '../src/contact-manager/personal-contact';
import { resolvePersonalContactVoiceRequest } from '../src/contact-manager/personal-contact-voice';

const executor = readFileSync(new URL('../src/android-action-layer/android-action.executor.ts', import.meta.url), 'utf8');
const handoff = readFileSync(new URL('../android/app/src/main/java/com/agm/cockpit/DeviceHandoffIntents.java', import.meta.url), 'utf8');
const capability = readFileSync(new URL('../android/app/src/main/java/com/agm/cockpit/AgmCapabilityPlugin.java', import.meta.url), 'utf8');
const apiAssistant = readFileSync(new URL('../../api/src/premium-assistant/premium-assistant.service.ts', import.meta.url), 'utf8');

for (const phrase of ['ChatGPT', 'chat gpt', 'chat g p t', 'chat gipity']) {
  const resolution = routeAndroidAction(`deschide ${phrase}`, null);
  assert.equal(resolution.action, 'OPEN_APP', phrase);
  assert.equal(resolution.payload?.value, 'ChatGPT', phrase);
}
assert.equal(routeAndroidAction('deschide chat gpt', null).action, 'OPEN_APP');
assert.match(executor, /effectiveResolution\.action === 'DIAL' \|\| effectiveResolution\.action === 'WHATSAPP_CALL'/);
assert.match(capability, /DeviceHandoffIntents\.openApp\(getActivity\(\), "ChatGPT"\)/);
assert.doesNotMatch(handoff, /DEFAULT_ASSISTANT_APP_UNAVAILABLE/);
assert.match(handoff, /ACTION_ASSIST/);
assert.match(handoff, /ACTION_VOICE_COMMAND/);
assert.match(handoff, /ACTION_VOICE_SEARCH_HANDS_FREE/);
assert.match(handoff, /com.google.android.gm/);
assert.match(handoff, /whatsapp:\/\/send\?phone=/);
assert.match(handoff, /LAUNCH_CONFIRMED/);
assert.match(apiAssistant, /readLatestEmail/);
assert.match(apiAssistant, /translation\.translateText/);

const memory = new Map<string, string>();
const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => void memory.set(key, value) };
saveContacts(storage, [{
  id: 'contact-1', name: 'Adrian', company: '', email: 'legacy@example.com',
  emails: [
    { id: 'email-1', label: 'personal', value: 'personal@example.com', isDefault: true },
    { id: 'email-2', label: 'work', value: 'work@example.com', isDefault: false },
  ], phone: '', whatsapp: '+491234567890', messenger: '', address: '', notes: '', categories: ['personal'], favorite: false,
  createdAt: '2026-09-30T00:00:00.000Z', updatedAt: '2026-09-30T00:00:00.000Z',
}]);
const contacts = readContacts(storage);
assert.equal(contacts[0]?.emails.length, 2);
assert.equal(selectContactEmail(contacts[0]!).status, 'RESOLVED');
assert.equal(selectContactEmail(contacts[0]!, 'work').email.value, 'work@example.com');
assert.equal(selectContactEmail(contacts[0]!, 'personal').email.value, 'personal@example.com');

const callVoice = resolvePersonalContactVoiceRequest('Apelează Mona Vodafone', [{
  id: 'mona-1', name: 'Mona Vodafone', company: 'Vodafone', email: '', emails: [], phone: '0700123456',
  whatsapp: '', messenger: '', address: '', notes: '', categories: ['clients'], favorite: false,
  createdAt: '2026-09-30T00:00:00.000Z', updatedAt: '2026-09-30T00:00:00.000Z',
}]);
assert.equal(callVoice.handled, true);
assert.equal(callVoice.resolution?.action, 'DIAL');
assert.equal(callVoice.resolution?.payload?.contactName, 'Mona Vodafone');
const resolvedCall = resolvePersonalContactAction(callVoice.resolution!, [{
  id: 'mona-1', name: 'Mona Vodafone', company: 'Vodafone', email: '', emails: [], phone: '0700123456',
  whatsapp: '', messenger: '', address: '', notes: '', categories: ['clients'], favorite: false,
  createdAt: '2026-09-30T00:00:00.000Z', updatedAt: '2026-09-30T00:00:00.000Z',
}]);
assert.equal(resolvedCall.status, 'RESOLVED');
assert.equal(resolvedCall.payload?.value, '0700123456');
assert.equal(resolvedCall.payload?.contactSource, 'AGM_PERSONAL_CONTACTS');
assert.equal(resolvePersonalContactVoiceRequest('Apelează Mona Vodafone personal', [{
  id: 'mona-1', name: 'Mona Vodafone', company: 'Vodafone', email: '', emails: [], phone: '0700123456',
  whatsapp: '', messenger: '', address: '', notes: '', categories: ['clients'], favorite: false,
  createdAt: '2026-09-30T00:00:00.000Z', updatedAt: '2026-09-30T00:00:00.000Z',
}]).resolution?.payload?.requestedPhoneLabel, 'personal');
assert.equal(resolvePersonalContactAction(callVoice.resolution!, []).payload?.value, undefined);

console.log('Android physical remediation contracts: PASS');
