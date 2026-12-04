import { driverVoiceText } from '../android-action-layer/driver-voice-copy';
import type { BasicLanguageCode } from '../language-registry';
import type { AndroidActionResolution } from '../android-action-layer/android-action.contract';

export type VoiceConfirmationResult<T> =
  | { status: 'NO_PENDING' }
  | { status: 'CONFIRMED'; pending: T }
  | { status: 'REJECTED'; pending: T }
  | { status: 'REPEAT'; pending: T };

export class VoiceActionConfirmationGate<T> {
  private pending?: T;

  prepare(value: T) {
    this.pending = value;
  }

  hasPending() {
    return this.pending !== undefined;
  }

  clear() {
    this.pending = undefined;
  }

  consume() {
    const value = this.pending;
    this.pending = undefined;
    return value;
  }

  respond(text: string, language: BasicLanguageCode): VoiceConfirmationResult<T> {
    if (this.pending === undefined) return { status: 'NO_PENDING' };
    const decision = classifyVoiceConfirmation(text, language);
    if (decision === 'UNKNOWN') return { status: 'REPEAT', pending: this.pending };
    const pending = this.pending;
    this.pending = undefined;
    return { status: decision === 'CONFIRM' ? 'CONFIRMED' : 'REJECTED', pending };
  }
}

export function classifyVoiceConfirmation(text: string, language: BasicLanguageCode): 'CONFIRM' | 'REJECT' | 'UNKNOWN' {
  const value = normalize(language === 'tr' ? text.replace(/ı/g, 'i') : text);
  const confirmations: Record<BasicLanguageCode, RegExp> = {
    ro: /^(?:da|confirm|confirma|sigur|ok|bine|apeleaza|suna|da apeleaza|da suna)$/,
    de: /^(?:ja|bestatigen|bestatige|ok|in ordnung|anrufen)$/,
    en: /^(?:yes|confirm|confirmed|ok|okay|go ahead|call)$/,
    fr: /^(?:oui|confirmer|confirme|ok|d accord|appelle)$/,
    nl: /^(?:ja|bevestig|bevestigen|ok|bel)$/,
    ru: /^(?:да|da|podtverzhdayu|podtverdit|ok)$/,
    pl: /^(?:tak|potwierdzam|potwierdz|ok|dzwon)$/,
    tr: /^(?:evet|onayliyorum|onayla|tamam|ara)$/,
    sq: /^(?:po|konfirmoj|konfirmo|ok|telefono)$/,
    it: /^(?:si|confermo|conferma|ok|chiama)$/,
    es: /^(?:si|confirmo|confirma|ok|llama)$/,
    sv: /^(?:ja|bekrafta|ok|ring)$/,
  };
  const rejections: Record<BasicLanguageCode, RegExp> = {
    ro: /^(?:nu(?: anuleaza| apela| suna)?|anuleaza|renunta|opreste)$/,
    de: /^(?:nein|abbrechen|stopp|nicht anrufen)$/,
    en: /^(?:no|cancel|stop|do not call|dont call)$/,
    fr: /^(?:non|annuler|arrete|ne pas appeler)$/,
    nl: /^(?:nee|annuleer|stop|niet bellen)$/,
    ru: /^(?:нет|да нет|нет да|net|otmena|ostanovi)$/,
    pl: /^(?:nie|anuluj|stop|nie dzwon)$/,
    tr: /^(?:hayir|iptal|dur|arama)$/,
    sq: /^(?:jo|anulo|ndalo|mos telefono)$/,
    it: /^(?:no|annulla|ferma|non chiamare)$/,
    es: /^(?:no|cancela|detente|no llames)$/,
    sv: /^(?:nej|avbryt|stopp|ring inte)$/,
  };
  if (rejections[language].test(value)) return 'REJECT';
  if (confirmations[language].test(value)) return 'CONFIRM';
  return 'UNKNOWN';
}

export function voiceActionConfirmationPrompt(resolution: AndroidActionResolution, language: BasicLanguageCode) {
  const name = resolution.payload?.contactName?.trim();
  return resolution.action === 'DIAL' && name ? driverVoiceText(language, 'dialPrompt', { name }) : driverVoiceText(language, 'prompt');
}

export function voiceActionRepeatPrompt(_resolution: AndroidActionResolution, language: BasicLanguageCode) {
  return driverVoiceText(language, 'repeat');
}

export function voiceActionExecutionAnnouncement(resolution: AndroidActionResolution, language: BasicLanguageCode) {
  const name = resolution.payload?.contactName?.trim() || driverVoiceText(language, 'selectedNumber');
  return resolution.action === 'DIAL' ? driverVoiceText(language, 'dialOpening', { name }) : driverVoiceText(language, 'opening');
}

export function voiceActionCancelledMessage(language: BasicLanguageCode) {
  return driverVoiceText(language, 'cancelled');
}

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, ' ').trim();
}
