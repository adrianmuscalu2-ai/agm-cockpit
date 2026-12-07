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

const liveTrace = {traceId:'server-trace',status:'READY' as const,generatedAt:new Date().toISOString(),counts:{total:1,live:1,library:0,cache:0}};
const liveAddress = 'Adresa verificată a sediului este cea returnată de sursa live.';
for (const query of ['Găsește adresa sediului', 'Find the company address', 'Adresa serviciului de tractare']) {
 assert.equal(enforceVerifiedContactBoundary(query, liveAddress, 'ro', {sourceTrace:liveTrace}), liveAddress);
 for (const trace of [
  {...liveTrace,status:'LIVE_VERIFICATION_IN_PROGRESS' as const},
  {...liveTrace,status:'NO_VERIFIED_SOURCES' as const},
  {...liveTrace,counts:{...liveTrace.counts,live:0}},
  {...liveTrace,counts:{...liveTrace.counts,total:0}},
  {...liveTrace,traceId:''},
 ]) assert.notEqual(enforceVerifiedContactBoundary(query,fabricated,'ro',{sourceTrace:trace}),fabricated);
}
console.log('Live verified addresses preserved; missing and failed source evidence still rejected: PASS');
