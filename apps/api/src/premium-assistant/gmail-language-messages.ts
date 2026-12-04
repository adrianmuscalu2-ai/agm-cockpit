import { localLanguageMessage } from './local-language-messages';
import {assistantLanguageCodes,type AssistantLanguage} from './language-context';
const unknownSender:Record<AssistantLanguage,string>={ro:'expeditor necunoscut',de:'unbekannter Absender',en:'unknown sender',fr:'expéditeur inconnu',nl:'onbekende afzender',ru:'неизвестный отправитель',pl:'nieznany nadawca',tr:'bilinmeyen gönderen',sq:'dërgues i panjohur',it:'mittente sconosciuto',es:'remitente desconocido',sv:'okänd avsändare'};
export function unknownGmailSender(language:string){if(!assistantLanguageCodes.includes(language as AssistantLanguage))throw new Error('UNSUPPORTED_ASSISTANT_LANGUAGE');return unknownSender[language as AssistantLanguage];}
const messages:Record<string,readonly string[]>={
fr:['Le dernier message de {sender} est arrivé {when}, avec pour objet « {subject} ». {summary}','Messages Gmail correspondants : {count}. {items}','Résumé des {count} derniers messages : {items}','Messages Gmail reçus aujourd’hui : {count}. {items}','Voici les messages Gmail les plus récents : {items}'],
nl:['Het laatste bericht van {sender} kwam {when}, met als onderwerp “{subject}”. {summary}','Passende Gmail-berichten: {count}. {items}','Samenvatting van de laatste {count} berichten: {items}','Vandaag ontvangen Gmail-berichten: {count}. {items}','Dit zijn de meest recente Gmail-berichten: {items}'],
ru:['Последнее письмо от {sender} пришло {when}, тема: «{subject}». {summary}','Найдено подходящих писем Gmail: {count}. {items}','Краткое содержание последних писем ({count}): {items}','Получено сегодня писем Gmail: {count}. {items}','Последние письма Gmail: {items}'],
pl:['Ostatnia wiadomość od {sender} dotarła {when}, z tematem „{subject}”. {summary}','Pasujące wiadomości Gmail: {count}. {items}','Podsumowanie ostatnich wiadomości ({count}): {items}','Wiadomości Gmail otrzymane dzisiaj: {count}. {items}','Oto najnowsze wiadomości Gmail: {items}'],
tr:['{sender} tarafından gönderilen son ileti {when} tarihinde, “{subject}” konusuyla geldi. {summary}','Eşleşen Gmail iletilerinin sayısı: {count}. {items}','Son {count} iletinin özeti: {items}','Bugün alınan Gmail iletilerinin sayısı: {count}. {items}','En yeni Gmail iletileri: {items}'],
sq:['Mesazhi i fundit nga {sender} mbërriti {when}, me temën “{subject}”. {summary}','Mesazhe Gmail që përputhen: {count}. {items}','Përmbledhja e {count} mesazheve të fundit: {items}','Mesazhe Gmail të marra sot: {count}. {items}','Mesazhet më të fundit Gmail janë: {items}'],
it:['L’ultimo messaggio di {sender} è arrivato {when}, con oggetto “{subject}”. {summary}','Messaggi Gmail corrispondenti: {count}. {items}','Riepilogo degli ultimi {count} messaggi: {items}','Messaggi Gmail ricevuti oggi: {count}. {items}','Ecco i messaggi Gmail più recenti: {items}'],
es:['El último mensaje de {sender} llegó {when}, con el asunto «{subject}». {summary}','Mensajes de Gmail coincidentes: {count}. {items}','Resumen de los últimos {count} mensajes: {items}','Mensajes de Gmail recibidos hoy: {count}. {items}','Estos son los mensajes de Gmail más recientes: {items}'],
sv:['Det senaste meddelandet från {sender} kom {when}, med ämnet ”{subject}”. {summary}','Matchande Gmail-meddelanden: {count}. {items}','Sammanfattning av de senaste {count} meddelandena: {items}','Gmail-meddelanden mottagna i dag: {count}. {items}','Här är de senaste Gmail-meddelandena: {items}'],
};
export function supplementalGmailMessage(language:string,kind:string,params:Record<string,string>):string|undefined{
 if(!messages[language])return undefined;
 if(kind==='noResults')return localLanguageMessage(language,'notFound',{source:'Gmail'});
 const index=['latest','matches','summary','today','recent'].indexOf(kind);if(index<0)return undefined;
 return messages[language][index]!.replace(/\{(\w+)\}/g,(token,key:string)=>params[key]??token);
}
