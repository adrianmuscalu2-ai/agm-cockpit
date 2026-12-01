import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, auth, governance] = await Promise.all([
  readFile(new URL('../src/main.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/admin-auth.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/premium-governance/premium-governance.runtime.ts', import.meta.url), 'utf8'),
]);

assert.match(auth, /expiresAt:\s*string/, 'TURN Owner sessions must carry an absolute expiry timestamp.');
assert.match(auth, /if \(isAdministratorSessionExpired\(session\)\) return false/, 'Expired TURN Owner sessions must fail closed before an API request.');
assert.match(main, /window\.sessionStorage\.setItem\(ADMIN_SESSION_KEY, JSON\.stringify\(session\)\)/, 'TURN Owner credentials must be stored only for the browser session.');
assert.match(main, /window\.localStorage\.removeItem\(ADMIN_SESSION_KEY\)/, 'Legacy persistent TURN Owner credentials must be purged.');
assert.match(governance, /response\.status === 401 \|\| response\.status === 403/, 'Both unauthorized and forbidden TURN dashboard responses must require authentication.');
assert.match(governance, /onAuthenticationRequired\?\.\(\)/, 'The TURN runtime must notify the shell when Owner authentication expires.');
assert.match(main, /state\.status = ADMIN_SESSION_EXPIRED_MESSAGE/, 'The shell must expose an explicit expired-session message.');
assert.match(main, /state\.view !== 'turn'\) navigateToModule\('turn'\)/, 'Expired Owner sessions must return to TURN Owner Access.');
assert.match(main, /class="admin-session-expired" role="alert"/, 'Owner Access must render the expired-session message as an alert.');

const forbiddenPersistentWrite = /localStorage\.setItem\(ADMIN_SESSION_KEY/;
assert.doesNotMatch(main, forbiddenPersistentWrite, 'TURN Owner credentials must never be written to persistent local storage.');
assert.match(main, /const session = JSON\.parse\(window\.sessionStorage\.getItem\(ADMIN_SESSION_KEY\)/,
  'TURN Owner session restoration must read session storage.');
assert.match(main, /if \(!session \|\| isAdministratorSessionExpired\(session\)\)/,
  'Missing, legacy, malformed, and expired Owner sessions must fail closed.');

console.log('TURN Owner session expiry and 401/403 recovery contract: PASS');
