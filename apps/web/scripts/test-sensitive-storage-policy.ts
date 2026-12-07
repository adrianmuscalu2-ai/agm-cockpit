import assert from 'node:assert/strict';
import { createContact, emptyContactDraft, readContacts, saveContacts } from '../src/contact-manager/contact-manager.storage';
import { bindSensitiveSessionCleanup, purgeSensitiveLegacyLocalStorage, sensitiveLegacyLocalKeys } from '../src/storage/sensitive-storage-policy';

const removed:string[]=[];
purgeSensitiveLegacyLocalStorage({removeItem:key=>removed.push(key)} as Storage);
assert.deepEqual(removed,[...sensitiveLegacyLocalKeys]);
for(const forbidden of ['agm.premium.operational-outbox.v1']) assert.ok(removed.includes(forbidden));
assert.ok(!removed.includes('agm.contact-manager.contacts'), 'User-managed Quick Contacts must survive an app restart until explicit deletion/reset.');

const localValues = new Map<string, string>();
const local = {
  getItem: (key: string) => localValues.get(key) ?? null,
  setItem: (key: string, value: string) => { localValues.set(key, value); },
  removeItem: (key: string) => { localValues.delete(key); },
};
const contact = createContact({ ...emptyContactDraft(), name: 'Synthetic contact', email: 'continuity@example.invalid' });
saveContacts(local, [contact]);
const session = new Map([['agm.auth.accessToken', 'synthetic-only']]);
const page = new EventTarget();
bindSensitiveSessionCleanup(session, page);
page.dispatchEvent(new Event('pagehide'));
purgeSensitiveLegacyLocalStorage(local);
assert.equal(session.size, 0, 'Closing a session clears transient credentials.');
assert.deepEqual(readContacts(local), [contact], 'Closing a session and starting again retains Quick Contacts.');
console.log(`Sensitive legacy cleanup: PASS (${removed.length} keys)`);
