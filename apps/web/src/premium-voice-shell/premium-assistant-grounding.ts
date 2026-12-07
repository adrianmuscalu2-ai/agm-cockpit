import type { BasicLanguageCode } from '../language-registry';
import type { PremiumAssistantClientResponse } from './premium-assistant.client';

const contactRequest = /telefon|număr|numar|contact|tract|service|firmă|firma|adres|phone|number|tow|company|address|nummer|abschlepp|kontakt|adresse/i;
const refusal: Record<BasicLanguageCode,string> = {
  ro:'Nu pot furniza încă un contact local verificat deoarece AGM nu are în această etapă acces la o sursă live verificată. Nu voi inventa numere, firme sau adrese.',
  de:'Ich kann noch keinen verifizierten lokalen Kontakt angeben, weil AGM derzeit keinen Zugriff auf eine verifizierte Live-Quelle hat. Ich erfinde keine Telefonnummern, Firmen oder Adressen.',
  en:'I cannot yet provide a verified local contact because AGM does not currently have access to a verified live source. I will not invent phone numbers, companies, or addresses.',
  fr:'Je ne peux pas encore fournir un contact local vérifié, car AGM ne dispose pas actuellement d’une source en direct vérifiée. Je n’inventerai aucun numéro, entreprise ou adresse.',
  nl:'Ik kan nog geen geverifieerd lokaal contact geven, omdat AGM momenteel geen toegang heeft tot een geverifieerde livebron. Ik verzin geen telefoonnummers, bedrijven of adressen.',
  ru:'Я пока не могу предоставить проверенный местный контакт, поскольку у AGM сейчас нет доступа к проверенному источнику в реальном времени. Я не буду придумывать номера, компании или адреса.',
  pl:'Nie mogę jeszcze podać zweryfikowanego lokalnego kontaktu, ponieważ AGM nie ma obecnie dostępu do zweryfikowanego źródła na żywo. Nie będę wymyślać numerów, firm ani adresów.',
  tr:'AGM şu anda doğrulanmış canlı bir kaynağa erişemediği için henüz doğrulanmış yerel iletişim bilgisi veremem. Telefon numarası, şirket veya adres uydurmayacağım.',
  sq:'Nuk mund të jap ende një kontakt lokal të verifikuar, sepse AGM aktualisht nuk ka qasje në një burim të verifikuar drejtpërdrejt. Nuk do të shpik numra telefoni, kompani ose adresa.',
  it:'Non posso ancora fornire un contatto locale verificato perché AGM non dispone attualmente di una fonte live verificata. Non inventerò numeri di telefono, aziende o indirizzi.',
  es:'Todavía no puedo proporcionar un contacto local verificado porque AGM no dispone actualmente de una fuente en directo verificada. No inventaré números de teléfono, empresas ni direcciones.',
  sv:'Jag kan ännu inte tillhandahålla en verifierad lokal kontakt eftersom AGM för närvarande saknar tillgång till en verifierad livekälla. Jag kommer inte att hitta på telefonnummer, företag eller adresser.',
};

export function enforceVerifiedContactBoundary(query:string,response:string,language:BasicLanguageCode,options:{trustedToolResponse?:boolean;sourceTrace?:PremiumAssistantClientResponse['sourceTrace']}={}){
  if(options.trustedToolResponse)return response;
  // The authenticated server already enforces citation-backed live answers.
  // A legacy blanket refusal must not discard a successfully retrieved answer.
  const trace=options.sourceTrace;
  if(trace?.traceId && trace.status==='READY' && Number.isInteger(trace.counts.live)
    && trace.counts.live>0 && trace.counts.total>=trace.counts.live)return response;
  // A phone-assistant reference is a device request, not contact data.
  // Continue checking the remainder for unverified contact requests.
  const contactQuery=query.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(?:asistent(?:ul)?\s+(?:al\s+)?telefonului|(?:phone|device)\s+assistant|telefon[ -]?assistent(?:en)?)\b/gi,'');
  if(!contactRequest.test(contactQuery))return response;
  return refusal[language];
}
