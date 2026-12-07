import { readProfile, type ProfileStorage } from '../profileSettings';
import { readApplicationAccess, type ApplicationAccessStorage } from './application-access.storage';
import { effectiveApplicationAccess } from './application-access.effective';

const identityKey=(text:string)=>text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ß/g,'ss').replace(/ı/g,'i').replace(/[’‘]/g,"'").replace(/[?!.,¿]/g,'').replace(/\s+/g,' ').trim();
// First-person identity questions need the saved name even without a possessive
// such as "meu". Exact forms avoid attaching private context to third-party names.
const selfIdentityQuestions=new Set([
  'Cum mă cheamă?', 'Cine sunt eu?', 'Ce nume am?', 'Spune-mi cum mă cheamă',
  'Who am I?', 'Wie heiße ich?', 'Wer bin ich?', 'Comment je m’appelle ?', 'Comment est-ce que je m’appelle ?', 'Qui suis-je ?',
  'Hoe heet ik?', 'Wie ben ik?', 'Как меня зовут?', 'Кто я?', 'Jak się nazywam?', 'Kim jestem?',
  'Adım ne?', 'Benim adım ne?', 'Si quhem?', 'Kush jam unë?', 'Come mi chiamo?', 'Chi sono?',
  '¿Cómo me llamo?', '¿Quién soy?', 'Vad heter jag?', 'Vem är jag?',
].map(identityKey));

/** User-supplied local context, never a credential or an execution permission. */
export function profileConversationContext(query:string, session:ProfileStorage, local:ApplicationAccessStorage):string | undefined {
  const normalized=query.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if(!/\b(profil|profilul|profile|meu|mea|mele|my|mein|meine|aplicatii|aplicatiile|apps|applications)\b/.test(normalized)&&!selfIdentityQuestions.has(identityKey(query)))return undefined;
  const profile=readProfile(session);
  const access=readApplicationAccess(local);
  const applications=access.entries.filter(entry=>entry.safetyClass!=='HARD_BLOCKED').slice(0,20).map(entry=>({name:entry.appName,enabled:entry.enabled,revoked:Boolean(entry.revokedAt&&!entry.enabled),
    capabilities:[...new Set([...entry.allowedActions,...entry.revokedActions??[]])].map(action=>({action,...effectiveApplicationAccess(entry,action,access,{android:true})}))}));
  const bounded=(value:string)=>value.slice(0,250);
  return JSON.stringify({source:'USER_SUPPLIED_LOCAL_PROFILE',displayName:bounded(profile.displayName),company:bounded(profile.company),vehicleNumber:bounded(profile.vehicleNumber),preferredLanguage:profile.preferredLanguage,
    ...(/\b(telefon(?:ul)?|phone|nummer|email(?:ul)?|mail|adresa|address|adresse)\b/.test(normalized)?{phone:bounded(profile.phone),email:bounded(profile.email),address:bounded(profile.address)}:{}),applications,
    limitation:'App permissions are preferences, not proof of access to app contents or completed actions. No calendar or mailbox contents are included.'});
}
