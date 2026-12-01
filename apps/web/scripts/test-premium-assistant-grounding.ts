import assert from 'node:assert/strict';
import { enforceVerifiedContactBoundary } from '../src/premium-voice-shell/premium-assistant-grounding';
const fabricated='Abschleppdienst Heilbronn: +49 7131 123456 (example)';
for(const language of ['ro','de','en','fr','nl','ru','pl','tr','sq'] as const){const result=enforceVerifiedContactBoundary('Am nevoie de un număr pentru tractare în Heilbronn',fabricated,language);assert.doesNotMatch(result,/123456|Abschleppdienst/);assert.ok(result.length>20);}
assert.equal(enforceVerifiedContactBoundary('Cum verific documentul?','Verifică data.', 'ro'),'Verifică data.');
const gmailAnswer='Verified Gmail tool answer with the unloading address from the retrieved message.';
assert.equal(
  enforceVerifiedContactBoundary('Read the last email and open its address.',gmailAnswer,'en',{trustedToolResponse:true}),
  gmailAnswer,
  'A deterministic Gmail tool response must not be replaced by the generic anti-fabrication boundary.',
);
console.log('Premium assistant verified-contact fail-closed boundary 9/9: PASS');

for (const query of ['Vreau sa continui cu un alt asistent al telefonului.', 'Open the phone assistant.', 'Open the device assistant.', 'Telefon-Assistent oeffnen']) {
 assert.equal(enforceVerifiedContactBoundary(query, 'Please confirm the handoff.', 'en'), 'Please confirm the handoff.');
}
for (const query of ['Cere asistentului telefonului un numar pentru tractare', 'Ask the phone assistant for a company phone number']) {
 assert.notEqual(enforceVerifiedContactBoundary(query, fabricated, 'en'), fabricated);
}
console.log('Phone-assistant disambiguation and retained contact protection: PASS');
