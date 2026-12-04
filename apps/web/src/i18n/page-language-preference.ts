import {isBasicLanguageCode,type BasicLanguageCode} from '../language-registry';
import {languagePreferenceStorage,readLanguageContext,saveLanguageContext,type LanguageStorage} from './language-context';

/** Standalone WEB pages share only the UI preference; private page sessions stay transient. */
export function readPageUiLanguage(legacy:unknown, storage:LanguageStorage=languagePreferenceStorage()):BasicLanguageCode {
 return readLanguageContext(storage,isBasicLanguageCode(legacy)?legacy:'ro').uiLanguage;
}
export function savePageUiLanguage(language:BasicLanguageCode, storage:LanguageStorage=languagePreferenceStorage()) {
 const context=readLanguageContext(storage,language);
 return saveLanguageContext(storage,{...context,uiLanguage:language});
}
