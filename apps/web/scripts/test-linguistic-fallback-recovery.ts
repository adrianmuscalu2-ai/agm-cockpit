import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {basicLanguageCodes} from '../src/language-registry';
import {emailTemplates,fillTemplateVariables} from '../src/emailTemplates';
import {deviceAssistantCopy} from '../src/premium-capabilities/device-assistant-handoff.i18n';
import {applicationAccessCatalog,applicationAccessKeys} from '../src/application-access/application-access.i18n';
import {personalContactVoiceCatalog,personalContactVoiceMessage,personalContactEmailChoicePrompt} from '../src/contact-manager/personal-contact-voice.i18n';
const out=path.resolve(process.argv[2]??'../qa');mkdirSync(out,{recursive:true});
const reasons=['AGM_PERSONAL_CONTACT_NEGATED_ACTION','AGM_PERSONAL_CONTACT_IDENTITY_AMBIGUOUS','AGM_PERSONAL_CONTACT_ACTION_REQUIRED','AGM_PERSONAL_CONTACT_EMAIL_AMBIGUOUS','AGM_PERSONAL_CONTACT_EMAIL_LABEL_NOT_FOUND','AGM_PERSONAL_CONTACT_CHANNEL_MISSING'];
const fixtures=[...reasons.map(reason=>({id:reason,handled:true,reason,requestedName:'Test Contact',availableEmailLabels:['personal','work'],requestedChannel:'PHONE'})),...['PHONE','EMAIL','MESSENGER','WHATSAPP','SHOW'].map(intent=>({id:intent,handled:true,reason:'TEST_RESOLVED',intent,requestedName:'Test Contact',contact:{name:'Test Contact',phone:'+490000000',email:'test@example.invalid',messenger:'test-contact',whatsapp:'+490000000',emails:[]}}))];
const voice=Object.fromEntries(basicLanguageCodes.map(l=>[l,Object.fromEntries(fixtures.map(f=>[f.id,personalContactVoiceMessage(f as any,l)]))]));
const snapshot={deviceAssistant:deviceAssistantCopy,applicationAccess:applicationAccessCatalog,personalContactVoice:voice,emailTemplates:Object.fromEntries(basicLanguageCodes.map(l=>[l,Object.fromEntries(emailTemplates.flatMap(t=>Object.entries(t.translations[l]).map(([k,v])=>[`${t.id}.${k}`,v])))]))};
const placeholders=(s:string)=>[...s.matchAll(/\{+[a-zA-Z]+\}+/g)].map(x=>x[0]).sort();const checks=[];
for(const lang of basicLanguageCodes){
 for(const [name,catalog] of Object.entries(snapshot)){const en=catalog.en;const actual=catalog[lang];assert.deepEqual(Object.keys(actual).sort(),Object.keys(en).sort(),`${name}:${lang} keys`);for(const [key,value] of Object.entries(actual)){assert.equal(typeof value,'string');assert.ok(value.trim());assert.deepEqual(placeholders(value),placeholders(en[key]),`${name}:${lang}:${key} placeholders`);assert.ok(!/\uFFFD|__AGM_TOKEN_/.test(value));}}
 for(const [key,value] of Object.entries(personalContactVoiceCatalog[lang]))assert.deepEqual(placeholders(value),placeholders(personalContactVoiceCatalog.en[key]),`${lang}:contact:${key}`);
 for(const template of emailTemplates){const content=template.translations[lang];const values=Object.fromEntries(template.variables.map(v=>[v,`VALUE_${v}`]));const rendered=fillTemplateVariables(content.message,values);assert.ok(!/\{\{/.test(rendered));for(const v of template.variables)assert.ok(rendered.includes(`VALUE_${v}`),`${lang}:${template.id} lost variable ${v}`);}
 assert.ok(personalContactEmailChoicePrompt('Synthetic',['warehouse-7'],lang).includes('warehouse-7'),'opaque custom labels preserved');
 const before=JSON.stringify(fixtures);for(const f of fixtures)personalContactVoiceMessage(f as any,lang);assert.equal(JSON.stringify(fixtures),before,'rendering must not mutate contact or imply dispatch');
 checks.push({language:lang,structural:'PASS',templateCount:emailTemplates.length,deviceKeys:Object.keys(deviceAssistantCopy[lang]).length,accessKeys:applicationAccessKeys.length,voiceBranches:fixtures.length});
}
const old=JSON.parse(readFileSync(path.resolve(out,'../../p1-i18n-continuity/front-b/additional-fallback-workqueue-810.json'),'utf8'));
const observations=old.map((row:any)=>{const actual=snapshot[row.catalog][row.language][row.key];assert.equal(typeof actual,'string',`${row.catalog}:${row.language}:${row.key}`);assert.ok(actual.trim());return {...row,target:actual,previousSourceEN:row.sourceEN,stillIdenticalToEnglish:actual===row.sourceEN,status:'IMPLEMENTED_LOCAL_CANDIDATE',L1:'PASS',L2:'PARTIAL',L3:'PARTIAL',L4:'PARTIAL',formatterExecution:'PASS',provenance:'Codex authored contextual draft; no independent professional certification'};});
assert.equal(observations.length,810);assert.equal(observations.filter((x:any)=>x.stillIdenticalToEnglish).length,0,'whole former fallback outputs should be localized; this does not ban shared terms');
writeFileSync(path.join(out,'fallback-observations-810.json'),JSON.stringify(observations,null,2));writeFileSync(path.join(out,'fallback-catalogs.json'),JSON.stringify(snapshot,null,2));writeFileSync(path.join(out,'fallback-tests.json'),JSON.stringify({status:'PASS',checks,observations:810,translationCertification:false,identityTermsRetained:['AGM','AGMa','Gmail','Messenger','WhatsApp','Android','Maps','CMR'],limits:'L1/formatter execution only; L2/L3 model review remains PARTIAL. No app/service/device action.'},null,2));console.log('PASS all12 catalogs, 810 former fallback observations, variables, opaque labels, no mutation');
