import type { AndroidActionResolution } from './android-action.contract';

// Whole-command matching keeps quoted, negative and explanatory requests from
// opening another app. Text after the explicit separator is the only shared data.
const target = '(?:asistentul (?:android|telefonului)|ai android|android ai|(?:the )?(?:android|phone|device) assistant|(?:den )?(?:android|telefon|gerate)[ -]?assistent(?:en)?|(?:l[’\u0027 ]?)?assistant (?:android|du telephone)|l[’\u0027]assistente (?:android|del telefono)|(?:el )?asistente (?:android|del telefono))';
const open = new RegExp(`^(?:deschide|porneste|apeleaza|open|launch|start|offne|starte|ouvre|lance|apri|avvia|abre|abrir)\\s+(?:${target}|asistentul|asistent|(?:the )?assistant|(?:den )?assistent(?:en)?)[.!?]*$`, 'i');
const transfer = new RegExp(`^(?:transfera(?: (?:cererea|intrebarea|textul))? (?:catre|la)|trimite (?:catre|la)|send to|hand off to|ubergib an)\\s+${target}\\s*[:：]\\s*([\\s\\S]+)$`, 'i');
const question = /^(?:întreabă|intreaba)\s+(?:asistentul android|asistentul telefonului|ai android)\s+([\s\S]+)$|^ask\s+(?:the\s+)?(?:android|phone|device) assistant\s+([\s\S]+)$/i;

export function resolveAndroidAssistantCommand(text: string): AndroidActionResolution | null {
  const raw = text.trim().replace(/^(?:te rog|vă rog|va rog|please|bitte)[, ]+/i, '');
  const normalized = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shared = transfer.exec(normalized);
  const dictated = question.exec(raw);
  if (!open.test(normalized) && !shared && !dictated) return null;
  // Extract from the original text so names, punctuation and diacritics survive.
  const contextText = shared ? raw.slice(raw.search(/[:：]/) + 1).trim() : dictated ? (dictated[1] ?? dictated[2])!.trim() : undefined;
  if (shared && !contextText) return null;
  return {
    contractVersion: 'android-action-resolution.v1', status: 'RESOLVED', action: 'ASSISTANT',
    reason: contextText ? 'EXPLICIT_CONTEXT_HANDOFF' : 'GENERAL_ASSISTANT_HANDOFF',
    source: contextText ? 'REQUEST' : 'GENERAL_HANDOFF', confirmation: 'USER_COMMAND',
    payload: contextText ? { contextText: contextText.slice(0, 2000) } : {},
  };
}
