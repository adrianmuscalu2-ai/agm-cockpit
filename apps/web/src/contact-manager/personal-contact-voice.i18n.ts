import type { BasicLanguageCode } from '../language-registry';
import type { PersonalContactVoiceResolution } from './personal-contact-voice';
import { normalizeContactEmails } from './contact-email';
import { personalContactVoiceCatalog } from './personal-contact-voice.locales';
export { personalContactVoiceCatalog } from './personal-contact-voice.locales';
type HandledResolution = Extract<PersonalContactVoiceResolution, { handled: true }>;
function interpolate(template:string, values:Record<string,string>) {
  return template.replace(/\{([a-zA-Z]+)\}/g,(token,key:string)=>values[key]??token);
}
function labelText(label:string,language:BasicLanguageCode) {
  const c=personalContactVoiceCatalog[language];const key=label.toLocaleLowerCase();
  return key==='personal'?c.personal:key==='work'?c.work:label;
}
function emailLabels(labels:readonly string[],language:BasicLanguageCode) {
  const c=personalContactVoiceCatalog[language];const values=labels.length?[...new Set(labels)]:['personal','work'];
  const translated=values.map(label=>labelText(label,language));return translated.length===2?translated.join(` ${c.or} `):translated.join(', ');
}
export function personalContactEmailChoicePrompt(name:string,labels:readonly string[],language:BasicLanguageCode) {
  return interpolate(personalContactVoiceCatalog[language].emailChoice,{name,choices:emailLabels(labels,language)});
}
export function personalContactVoiceMessage(result:HandledResolution,language:BasicLanguageCode) {
  const c=personalContactVoiceCatalog[language];const name=result.contact?.name.trim()||result.requestedName;
  if(result.reason==='AGM_PERSONAL_CONTACT_NEGATED_ACTION')return interpolate(c.negated,{name});
  if(result.reason==='AGM_PERSONAL_CONTACT_IDENTITY_AMBIGUOUS')return interpolate(c.ambiguous,{name});
  if(result.reason==='AGM_PERSONAL_CONTACT_ACTION_REQUIRED')return interpolate(c.actionRequired,{name});
  if(result.reason==='AGM_PERSONAL_CONTACT_EMAIL_AMBIGUOUS')return personalContactEmailChoicePrompt(name,result.availableEmailLabels??[],language);
  if(result.reason==='AGM_PERSONAL_CONTACT_EMAIL_LABEL_NOT_FOUND')return interpolate(c.emailMissing,{name,available:emailLabels(result.availableEmailLabels??[],language)});
  if(result.reason==='AGM_PERSONAL_CONTACT_CHANNEL_MISSING') {
    const channel=result.requestedChannel==='EMAIL'?'Gmail':result.requestedChannel==='MESSENGER'?'Messenger':result.requestedChannel==='WHATSAPP'?'WhatsApp':c.phone;
    return interpolate(c.channelMissing,{name,channel});
  }
  const contact=result.contact!;const selected=interpolate(c.selected,{name:contact.name});const source=`${c.sourceLabel}: ${c.source}`;
  if(result.intent==='PHONE')return `${selected}\n${c.number}: ${contact.phone.trim()}\n${source}`;
  if(result.intent==='EMAIL') {const email=result.selectedEmail;return `${selected}\n${c.email}${email?.label?` (${labelText(email.label,language)})`:''}: ${email?.value??contact.email.trim()}\n${source}`;}
  if(result.intent==='MESSENGER')return `${selected}\nMessenger: ${contact.messenger.trim()}\n${source}`;
  if(result.intent==='WHATSAPP')return `${selected}\nWhatsApp: ${contact.whatsapp.trim()}\n${source}`;
  const rows=[selected];if(contact.phone.trim())rows.push(`${c.phone}: ${contact.phone.trim()}`);
  for(const email of normalizeContactEmails(contact.emails,contact.email))rows.push(`${c.email} (${labelText(email.label,language)}): ${email.value}${email.isDefault?` - ${c.defaultLabel}`:''}`);
  if(contact.messenger.trim())rows.push(`Messenger: ${contact.messenger.trim()}`);
  if(contact.whatsapp.trim())rows.push(`WhatsApp: ${contact.whatsapp.trim()}`);
  rows.push(source);return rows.join('\n');
}
