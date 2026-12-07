import { routeAndroidAction } from './android-action.router';
import { readDriverContext } from './driver-context';
import type { AndroidActionResolution } from './android-action.contract';
import { panelLocale } from '../i18n/panel-catalog';
import { driverVoiceText } from './driver-voice-copy';
import { deviceAssistantCopy } from '../premium-capabilities/device-assistant-handoff.i18n';
import { isReplyDraftRequest, requestsFreshEmail } from '../premium-voice-shell/email-reply-draft';

const driverCommands = /\b(citeste l|read it|lies es|navigheaza|navigate|route|navigiere|du[ -]ma|condu[ -]ma|suna|apeleaza|formeaza|dial|call|anrufen|raspunde|reply|antworte|calendar|kalender|distribuie|partajeaza|share|teilen|trimite|scrie|compune|send|write|compose|sende|schreibe|asistent|assistant|assistent)\b|\b(?:deschide|porneste|open|launch|offne|starte)\s+(?:google\s+)?(?:maps|waze|tom\s*tom|gmail|camera|kamera|messenger)\b/i;

export function resolveDriverVoiceCommand(text: string, readContext = readDriverContext) {
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (requestsFreshEmail(text)) return { handled: false as const };
  // Let the canonical app parser recognize all supported opening phrases,
  // including "deschide aplicatia" and "open the app".
  const appResolution = routeAndroidAction(text, null);
  if (appResolution.action === 'ASSISTANT') return { handled: true as const, resolution: appResolution };
  if (appResolution.action === 'OPEN_APP') return { handled: true as const, resolution: appResolution };
  if (appResolution.action === 'NAVIGATION' && appResolution.source === 'REQUEST') return { handled: true as const, resolution: appResolution };
  if (appResolution.reason !== 'DESTINATION_REQUIRED' && !driverCommands.test(normalized) && !/\b(?:pregateste|cauta|gaseste)\b.*\b(?:apel|apelul|contactul|numarul)\b/.test(normalized) && !/\b(?:deschide|open|porneste)\s+(?:aplicatia\s+)?(?:contacte|contactele|contacts|telefon|telefonul|phone|whatsapp)\b/.test(normalized)) return { handled: false as const };
  const context = readContext();
  if (/\b(?:raspunde|reply|antworte)\b/.test(normalized) && !isReplyDraftRequest(text, Boolean(context))) return { handled: false as const };
  const needsGmailContext = /\b(?:navigheaza|navigate|route|navigiere)\b.*\b(?:ultim(?:ul|a)?\s+(?:e-?mail|mail|mesaj)|latest\s+(?:e-?mail|message)|letzte[nrs]?\s+(?:e-?mail|nachricht))\b/i.test(normalized);
  if (needsGmailContext && !context) return { handled: false as const };
  const resolution = routeAndroidAction(text, context);
  // "Write a poem" and ordinary conversation are not Android commands.
  if (resolution.reason === 'NO_ACTION_INTENT') return { handled: false as const };
  return { handled: true as const, resolution };
}

export function driverActionMessage(result: string, reason: string, language: string, resolution?: AndroidActionResolution) {
  const assistantCopy = deviceAssistantCopy[panelLocale(language)];
  const text = (key: Parameters<typeof driverVoiceText>[1], values?: Record<string, string>) => driverVoiceText(language, key, values);
  if (result === 'OPENED' && reason === 'ASSISTANT_CHOOSER_OPENED') return assistantCopy.assistantChooser;
  if (result === 'OPENED' && reason === 'ASSISTANT_TEXT_CHOOSER_OPENED') return assistantCopy.textChooser;
  const name = resolution?.payload?.contactName?.trim();
  if (result === 'CLARIFICATION_REQUIRED' && name) {
    if (reason === 'AGM_PERSONAL_CONTACT_EMAIL_AMBIGUOUS') {
      const labels = (resolution?.payload?.availableEmailLabels?.length ? resolution.payload.availableEmailLabels : ['personal', 'work'])
        .map((label) => localizedEmailLabel(label, language));
      return text('emails', { name, choices: labels.join(', ') });
    }
    if (reason === 'AGM_PERSONAL_CONTACT_EMAIL_LABEL_NOT_FOUND') return text('emailMissing', { name });
    if (reason === 'AGM_PERSONAL_CONTACT_AMBIGUOUS' || reason === 'QUICK_CONTACT_AMBIGUOUS') {
      return text(resolution?.action === 'EMAIL_DRAFT' ? 'peopleEmail' : resolution?.action === 'MESSENGER_CHAT' ? 'peopleMessenger' : 'peopleCall', { name });
    }
    if (reason === 'AGM_PERSONAL_CONTACT_CHANNEL_MISSING') {
      const channel = resolution?.payload?.requestedChannel === 'EMAIL' ? 'Gmail' : resolution?.payload?.requestedChannel === 'MESSENGER' ? 'Messenger' : text('phone');
      return text('channelMissing', { name, channel });
    }
  }
  if (result === 'CLARIFICATION_REQUIRED') return text(reason === 'CONTACT_AMBIGUOUS' ? 'ambiguous' : reason === 'CONTACT_NOT_FOUND' ? 'notFound' : 'missing');
  const keys = { OPENED: 'opened', CONFIRMATION_REQUIRED: 'confirmation', AUTH_PERMISSION_FAILURE: 'authority', UNAVAILABLE: 'unavailable', UNSUPPORTED: 'unsupported' } as const;
  return text(keys[result as keyof typeof keys] ?? 'unavailable');
}

function localizedEmailLabel(label: string, language: string) {
  const key = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
  return key === 'personal' || key === 'work' ? driverVoiceText(language, key) : label;
}

export function driverDialConfirmationSummary(resolution: AndroidActionResolution, language: string) {
  if (resolution.action !== 'DIAL') return driverActionMessage('CONFIRMATION_REQUIRED', 'AGM_CONFIRMATION_REQUIRED', language, resolution);
  const name = resolution.payload?.contactName?.trim() || driverVoiceText(language, 'entered');
  const number = resolution.payload?.value?.trim() || '\u2014';
  const source = driverVoiceText(language, resolution.payload?.contactSource === 'AGM_PERSONAL_CONTACTS'
    ? 'agmContacts' : resolution.payload?.contactSource === 'ANDROID_CONTACTS' ? 'androidContacts' : 'userCommand');
  return driverVoiceText(language, 'summary', { name, number, source });
}
