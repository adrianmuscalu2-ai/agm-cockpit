/** Reads the device clock; never asks the language model to guess the current time. */
export function deviceClockAnswer(input: string, language = 'ro', now = new Date()): string | null {
  const command = input.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[?!.,]/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:hei agma|agma|te rog) /, '').replace(/ te rog$/, '');
  const time = /^(?:(?:ce ora (?:este|e)|cat (?:e|este) (?:ceasul|ora))(?: acum| aici| locala| in acest moment)?|what time is it(?: now)?|wie spat ist es(?: jetzt)?)$/.test(command);
  const date = /^(?:ce data (?:este|e)(?: azi| astazi)?|in ce data suntem|ce zi (?:este|e) (?:azi|astazi)|what(?: is|'s) (?:the date|today's date)|welches datum ist heute)$/.test(command);
  if (!time && !date) return null;
  if (!Number.isFinite(now.getTime())) return null;
  const lang = language.split('-')[0];
  const locale = lang === 'ro' ? 'ro-RO' : lang === 'de' ? 'de-DE' : 'en-GB';
  const value = new Intl.DateTimeFormat(locale, time ? { hour: '2-digit', minute: '2-digit', hour12: false } : { dateStyle: 'full' }).format(now);
  const prefix = lang === 'ro' ? (time ? 'Este ora' : 'Astăzi este') : lang === 'de' ? (time ? 'Es ist' : 'Heute ist') : (time ? 'It is' : 'Today is');
  return `${prefix} ${value}.`;
}
