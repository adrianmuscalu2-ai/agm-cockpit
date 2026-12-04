import type { BasicLanguageCode } from '../language-registry';
import { terminologyDefinition } from '../i18n/agm-terminology';

/** Definitions only: never convert an operational safety question into a glossary answer. */
export function terminologyAnswer(text: string, language: BasicLanguageCode) {
 const match = /^(?:what (?:is|does) (LC|STF)(?: mean)?|define (LC|STF)|was (?:ist|bedeutet) (LC|STF))\s*[?.!]?$/i.exec(text.trim());
 const id = match?.slice(1).find(Boolean)?.toUpperCase();
 return id ? terminologyDefinition(id, language) : undefined;
}
