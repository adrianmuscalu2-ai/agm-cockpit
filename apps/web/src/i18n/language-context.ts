import { basicLanguageCodes, basicLanguageRegistry, isBasicLanguageCode, type BasicLanguageCode } from '../language-registry';

export const languageContextKey = 'agm.language-preferences.v1';
export type LanguageContext = {
  version: 1;
  uiLanguage: BasicLanguageCode;
  conversationLanguage: BasicLanguageCode;
  documentLanguage: BasicLanguageCode | 'und';
  documentTargetLanguage?: BasicLanguageCode;
  interlocutorLanguage: BasicLanguageCode | 'und';
  operationalLanguage: 'ro';
};
export type LanguageStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;
const volatilePreferences = new WeakMap<object, LanguageContext>();
const unavailableStorage:LanguageStorage={getItem:()=>null,setItem:()=>{throw new Error('LANGUAGE_STORAGE_UNAVAILABLE');}};
export function languagePreferenceStorage():LanguageStorage { try { return globalThis.localStorage ?? unavailableStorage; } catch { return unavailableStorage; } }
export function languagePreferencePersistence(storage: object) { return !volatilePreferences.has(storage); }
export function normalizeLanguageContext(value: unknown, ui: BasicLanguageCode = 'ro'): LanguageContext {
  const v = value && typeof value === 'object' ? value as Partial<LanguageContext> : {};
  return { version: 1, uiLanguage: isBasicLanguageCode(v.uiLanguage) ? v.uiLanguage : ui,
    conversationLanguage: isBasicLanguageCode(v.conversationLanguage) ? v.conversationLanguage : ui,
    documentLanguage: isBasicLanguageCode(v.documentLanguage) ? v.documentLanguage : 'und',
    documentTargetLanguage: isBasicLanguageCode(v.documentTargetLanguage) ? v.documentTargetLanguage : undefined,
    interlocutorLanguage: isBasicLanguageCode(v.interlocutorLanguage) ? v.interlocutorLanguage : 'und', operationalLanguage: 'ro' };
}
export function readLanguageContext(storage: Pick<Storage,'getItem'>, ui: BasicLanguageCode = 'ro') {
  const volatile=volatilePreferences.get(storage);if(volatile)return {...volatile};
  try { return normalizeLanguageContext(JSON.parse(storage.getItem(languageContextKey) ?? 'null'), ui); }
  catch { return normalizeLanguageContext(null, ui); }
}
export function saveLanguageContext(storage: LanguageStorage, value: LanguageContext) {
  const context = normalizeLanguageContext(value, value.uiLanguage);
  // Strict allowlist: no profile, document content, conversation, token or capture state.
  try { storage.setItem(languageContextKey, JSON.stringify(context)); volatilePreferences.delete(storage); }
  catch { volatilePreferences.set(storage,context); }
  return context;
}
/** Reset only language preferences. No profile, history or document access. */
export function clearLanguageContext(storage: LanguageStorage, ui: BasicLanguageCode = 'ro'): boolean {
  volatilePreferences.delete(storage);
  try {
    if (!storage.removeItem) throw new Error('LANGUAGE_STORAGE_UNAVAILABLE');
    storage.removeItem(languageContextKey);
    return true;
  } catch {
    volatilePreferences.set(storage, normalizeLanguageContext(null, ui));
    return false;
  }
}
export class CaptureLanguageLease {
  private next?: BasicLanguageCode;
  select(value: unknown) { this.next = isBasicLanguageCode(value) ? value : undefined; }
  consume(conversation: BasicLanguageCode) { const result = this.next ?? conversation; this.next = undefined; return result; }
  clear() { this.next = undefined; }
}
export function responseSpeechLocale(language: BasicLanguageCode) { return basicLanguageRegistry[language].speechLocale; }
export type LanguageSegment={role:'explanation'|'document'|'message';language:BasicLanguageCode;text:string};
export function validLanguageSegments(value:unknown,text:string,context:LanguageContext):value is LanguageSegment[]{
 if(!Array.isArray(value)||!value.length||value.length>20)return false;
 return value.every(s=>{if(!s||typeof s.text!=='string'||!s.text.trim()||s.text.length>12000||!isBasicLanguageCode(s.language))return false;
  const expected=s.role==='explanation'?context.conversationLanguage:s.role==='document'?(context.documentTargetLanguage??context.documentLanguage):s.role==='message'?context.interlocutorLanguage:undefined;
  return expected===s.language;
 })&&value.map(s=>s.text).join('\n\n')===text;
}
export function restoreSpeechMetadata(turn:{text:string;language?:unknown;segments?:unknown;languageContext?:unknown;speechUnavailable?:unknown}){
 const language=isBasicLanguageCode(turn.language)?turn.language:undefined;
 const context=turn.languageContext?normalizeLanguageContext(turn.languageContext,language??'ro'):undefined;
 const segments=context&&validLanguageSegments(turn.segments,turn.text,context)?turn.segments:undefined;
 return {language,segments,languageContext:context,speechUnavailable:turn.speechUnavailable===true||(!language&&!segments)||(turn.segments!==undefined&&!segments)};
}

// Non-critical control copy; professional terminology validation is tracked separately.
const labels: Record<BasicLanguageCode, readonly string[]> = {
 ro:['Limbi','Interfață','Conversație','Document sursă','Document rezultat','Interlocutor','Captură următoare','Necunoscută / nespecificată','Limba conversației'],
 de:['Sprachen','Oberfläche','Gespräch','Quelldokument','Zieldokument','Gesprächspartner','Nächste Aufnahme','Unbekannt / nicht angegeben','Gesprächssprache'],
 en:['Languages','Interface','Conversation','Source document','Target document','Interlocutor','Next capture','Unknown / unspecified','Conversation language'],
 fr:['Langues','Interface','Conversation','Document source','Document cible','Interlocuteur','Prochaine saisie vocale','Inconnue / non précisée','Langue de conversation'],
 nl:['Talen','Interface','Gesprek','Brondocument','Doeldocument','Gesprekspartner','Volgende opname','Onbekend / niet opgegeven','Gesprekstaal'],
 ru:['Языки','Интерфейс','Разговор','Исходный документ','Целевой документ','Собеседник','Следующая запись','Неизвестно / не указано','Язык разговора'],
 pl:['Języki','Interfejs','Rozmowa','Dokument źródłowy','Dokument docelowy','Rozmówca','Następne nagranie','Nieznany / nieokreślony','Język rozmowy'],
 tr:['Diller','Arayüz','Konuşma','Kaynak belge','Hedef belge','Muhatap','Sonraki ses kaydı','Bilinmiyor / belirtilmemiş','Konuşma dili'],
 sq:['Gjuhët','Ndërfaqja','Biseda','Dokumenti burimor','Dokumenti i synuar','Bashkëbiseduesi','Regjistrimi tjetër','E panjohur / e papërcaktuar','Gjuha e bisedës'],
 it:['Lingue','Interfaccia','Conversazione','Documento sorgente','Documento di destinazione','Interlocutore','Prossima registrazione','Sconosciuta / non specificata','Lingua della conversazione'],
 es:['Idiomas','Interfaz','Conversación','Documento de origen','Documento de destino','Interlocutor','Próxima captura de voz','Desconocido / no especificado','Idioma de conversación'],
 sv:['Språk','Gränssnitt','Samtal','Källdokument','Måldokument','Samtalspartner','Nästa inspelning','Okänt / ej angivet','Samtalsspråk'],
};
const volatileNotice:Record<BasicLanguageCode,string>={ro:'Preferințele sunt păstrate doar în această sesiune; salvarea locală nu este disponibilă.',de:'Die Einstellungen gelten nur für diese Sitzung; lokales Speichern ist nicht verfügbar.',en:'Preferences apply only to this session; local saving is unavailable.',fr:'Les préférences ne sont conservées que pour cette session ; l’enregistrement local est indisponible.',nl:'Voorkeuren gelden alleen voor deze sessie; lokaal opslaan is niet beschikbaar.',ru:'Настройки действуют только в этом сеансе; локальное сохранение недоступно.',pl:'Preferencje obowiązują tylko w tej sesji; zapis lokalny jest niedostępny.',tr:'Tercihler yalnızca bu oturum için geçerlidir; yerel kayıt kullanılamıyor.',sq:'Preferencat vlejnë vetëm për këtë sesion; ruajtja lokale nuk është e disponueshme.',it:'Le preferenze valgono solo per questa sessione; il salvataggio locale non è disponibile.',es:'Las preferencias solo se conservan durante esta sesión; el guardado local no está disponible.',sv:'Inställningarna gäller bara för den här sessionen; lokal lagring är inte tillgänglig.'};
export function renderLanguageControls(ui: BasicLanguageCode, context: LanguageContext, persistent=true) {
 const l=labels[ui];
 const fields=['uiLanguage','conversationLanguage','documentLanguage','documentTargetLanguage','interlocutorLanguage','captureLanguage'] as const;
 return `<fieldset data-language-controls><legend>${l[0]}</legend>${persistent?'':`<p role="status">${volatileNotice[ui]}</p>`}${fields.map((field,i)=>{
  const value=field==='captureLanguage'?'':context[field]??'';
  const empty=field==='captureLanguage'?`<option value="">${l[8]}</option>`:i>=2?`<option value="${field==='documentTargetLanguage'?'':'und'}">${l[7]}</option>`:'';
  return `<label style="display:inline-flex;flex-direction:column;max-width:100%;margin:0.4rem">${l[i+1]}<select data-language-role="${field}" aria-label="${l[i+1]}">${empty}${basicLanguageCodes.map(code=>`<option value="${code}"${value===code?' selected':''}>${basicLanguageRegistry[code].nativeLabel}</option>`).join('')}</select></label>`;
 }).join('')}</fieldset>`;
}
export function languagePreferenceNotice(ui: BasicLanguageCode): string {
 return languagePreferencePersistence(languagePreferenceStorage()) ? '' : volatileNotice[ui];
}

/** Source-document language is explicit; changing UI language does not choose an OCR language. */
export function renderDocumentSourceLanguageControl(ui: BasicLanguageCode, documentLanguage: LanguageContext['documentLanguage']) {
 const l=labels[ui];
 return `<label>${l[3]}<select data-document-source-language aria-label="${l[3]}"><option value="und"${documentLanguage==='und'?' selected':''}>${l[7]}</option>${basicLanguageCodes.map(code=>`<option value="${code}"${documentLanguage===code?' selected':''}>${basicLanguageRegistry[code].nativeLabel}</option>`).join('')}</select></label>`;
}
