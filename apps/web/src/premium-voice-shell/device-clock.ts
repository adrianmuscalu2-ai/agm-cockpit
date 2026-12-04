/** Reads the device clock; never asks the language model to guess the current time. */
export function deviceClockAnswer(input: string, language = 'ro', now = new Date()): string | null {
  const command = input.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g,'i').replace(/[’‘]/g,"'")
    .replace(/[?!¿¡.,]/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:hei agma|agma|te rog) /, '').replace(/ te rog$/, '');
  const time = /^(?:(?:ce ora (?:este|e)|cat (?:e|este) (?:ceasul|ora))(?: acum| aici| locala| in acest moment)?|what time is it(?: now)?|wie spat ist es(?: jetzt)?)$/.test(command)
    || localClockCommands.some(pattern=>pattern.time.test(command));
  const date = /^(?:ce data (?:este|e)(?: azi| astazi)?|in ce data suntem|ce zi (?:este|e) (?:azi|astazi)|what(?: is|'s) (?:the date|today's date)|welches datum ist heute)$/.test(command)
    || localClockCommands.some(pattern=>pattern.date.test(command));
  if (!time && !date) return null;
  if (!Number.isFinite(now.getTime())) return null;
  const lang = language.replace('_','-').split('-')[0]!.toLowerCase();
  if(!isBasicLanguageCode(lang))return null;
  const locale = basicLanguageRegistry[lang].speechLocale;
  const value = new Intl.DateTimeFormat(locale, time ? { hour: '2-digit', minute: '2-digit', hour12: false } : { dateStyle: 'full' }).format(now);
  const prefix = clockCopy[lang][time?'time':'date'];
  return `${prefix} ${value}.`;
}
import {basicLanguageRegistry,isBasicLanguageCode,type BasicLanguageCode} from '../language-registry';

// Anchored local questions only. Input phrasing never changes the selected output language.
const localClockCommands=[
 {time:/^quelle heure est[- ]il(?: maintenant)?$/,date:/^quelle est la date(?: d'aujourd'hui)?$/},
 {time:/^hoe laat is het(?: nu)?$/,date:/^wat is (?:de datum(?: vandaag)?|de datum van vandaag)$/},
 {time:/^(?:которыи час|сколько (?:сеичас )?времени)$/,date:/^(?:какая сегодня дата|какое сегодня число)$/},
 {time:/^(?:ktora (?:jest )?godzina|jaka jest godzina)$/,date:/^jaka jest (?:dzis|dzisiaj) data$/},
 {time:/^(?:saat kac|su an saat kac)$/,date:/^(?:bugunun tarihi ne|bugun ayin kaci)$/},
 {time:/^sa eshte ora(?: tani)?$/,date:/^cila eshte data (?:sot|e sotme)$/},
 {time:/^(?:che ore sono|che ora e)$/,date:/^qual e la data di oggi$/},
 {time:/^que hora es(?: ahora)?$/,date:/^que fecha es hoy$/},
 {time:/^vad ar klockan(?: nu)?$/,date:/^vilket datum ar det (?:idag|i dag)$/},
];

const clockCopy:Record<BasicLanguageCode,{time:string;date:string}>={
 ro:{time:'Este ora',date:'Astăzi este'},de:{time:'Es ist',date:'Heute ist'},en:{time:'It is',date:'Today is'},
 fr:{time:'Il est',date:'Aujourd’hui, nous sommes le'},nl:{time:'Het is',date:'Vandaag is het'},
 ru:{time:'Сейчас',date:'Сегодня'},pl:{time:'Jest',date:'Dzisiaj jest'},tr:{time:'Saat',date:'Bugün'},
 sq:{time:'Ora është',date:'Sot është'},it:{time:'Ora attuale:',date:'Oggi è'},es:{time:'Hora actual:',date:'Hoy es'},sv:{time:'Klockan är',date:'Idag är det'},
};
