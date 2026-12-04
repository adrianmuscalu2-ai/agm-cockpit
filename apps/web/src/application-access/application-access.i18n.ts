import { applicationAccessTranslationRows } from './application-access.locales';
import { isBasicLanguageCode, type BasicLanguageCode } from '../language-registry';
const ro: Record<string,string> = {
  'Excluded sensitive application':'Aplicație sensibilă exclusă',
  'Enabled by you':'Activată de tine',
  'Access disabled':'Acces dezactivat',
  'AGMa application access':'Aplicații și permisiuni AGMA',
  'Deny by default':'Tu alegi aplicațiile accesibile',
  'Discovered applications remain OFF until you enable them and select capabilities. Sensitive applications are blocked by policy.':'Activează individual aplicațiile pe care AGMA le poate deschide. Aplicațiile bancare și cele sensibile sunt excluse. Deschiderea nu oferă acces automat la conținut.',
  'Driver Safety Restricted':'Acces restrâns în timpul conducerii',
  'Search applications':'Caută aplicații',
  'Name or package':'Numele aplicației',
  'AGMa application access list':'Aplicațiile din profil',
  'No applications have been explicitly authorized.':'Nu există încă aplicații autorizate în acest profil.',
  'AGMa access':'Permite accesul AGMA',
  'Application name':'Numele aplicației',
  'Package identity':'Identificatorul Android al aplicației',
  'Add as OFF':'Adaugă fără activare',
  'Discover installed applications':'Caută aplicațiile instalate',
  'Manual addition never bypasses classification or hard security blocks.':'Adăugarea manuală nu ocolește niciodată clasificarea sau blocările obligatorii de securitate.',
  'Open application':'Deschidere aplicație',
  'Checking applications...':'Verific aplicațiile instalate…',
  'Open the updated Android app to discover installed applications.':'Detectarea necesită versiunea Android actualizată. În browser poți consulta și modifica lista salvată.',
  'Application identity could not be verified on Android.':'Nu am putut verifica această aplicație pe telefon.',
};
export const applicationAccessKeys = Object.keys(ro);
export const applicationAccessCatalog = {
  ro, en: Object.fromEntries(applicationAccessKeys.map(key => [key, key])),
  ...Object.fromEntries(Object.entries(applicationAccessTranslationRows).map(([language, row]) => {
    if (row.length !== applicationAccessKeys.length) throw new Error(`Incomplete application-access catalog: ${language}`);
    return [language, Object.fromEntries(applicationAccessKeys.map((key, index) => [key, row[index]]))];
  })),
} as Record<BasicLanguageCode, Record<string, string>>;
export function applicationAccessText(language:string, text:string) {
  return isBasicLanguageCode(language) ? applicationAccessCatalog[language][text] ?? text : text;
}
