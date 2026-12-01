import { deviceClockAnswer } from '../premium-voice-shell/device-clock';

export type LockedReply = { kind: 'ANSWER' | 'UNLOCK' | 'REQUEST_UNLOCK' | 'STOP'; text: string };

// Exact allowlist: a compound or unknown request never reaches personal tools.
export function lockedReply(input: string, now = new Date()): LockedReply {
  const command = input.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[?!.,]/g, '').replace(/\s+/g, ' ').trim();
  if (['stop', 'opreste', 'gata', 'anuleaza'].includes(command)) return { kind: 'STOP', text: 'Am oprit ascultarea.' };
  if (['deblocheaza', 'deblocheaza telefonul', 'deschide agma'].includes(command)) {
    return { kind: 'REQUEST_UNLOCK', text: 'Confirmă deblocarea telefonului cu amprenta, fața sau PIN-ul. Apoi continuăm în AGMa.' };
  }
  const clockAnswer = deviceClockAnswer(input, 'ro', now);
  if (clockAnswer) return { kind: 'ANSWER', text: clockAnswer };
  if (['ajutor', 'ce poti face', 'cine esti', 'buna', 'salut'].includes(command)) {
    return { kind: 'ANSWER', text: 'Sunt AGMa. Cu telefonul blocat pot spune ora și data. Spune stop pentru oprire sau deblochează telefonul pentru conversația completă.' };
  }
  return { kind: 'UNLOCK', text: 'Pentru această cerere, deblochează telefonul cu amprenta, fața sau PIN-ul. Apasă Deblochează și continuă.' };
}
