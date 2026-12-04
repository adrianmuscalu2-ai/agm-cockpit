import type { BasicLanguageCode } from '../language-registry';

const languages:BasicLanguageCode[]=['ro','de','en','fr','nl','ru','pl','tr','sq','it','es','sv'];
const unavailable:Record<BasicLanguageCode,string>={
 ro:'Traducerea acestui panou nu este disponibilă.',de:'Die Übersetzung dieses Bereichs ist nicht verfügbar.',en:'Translation for this panel is unavailable.',
 fr:'La traduction de ce panneau est indisponible.',nl:'De vertaling van dit paneel is niet beschikbaar.',ru:'Перевод этой панели недоступен.',
 pl:'Tłumaczenie tego panelu jest niedostępne.',tr:'Bu panelin çevirisi kullanılamıyor.',sq:'Përkthimi i këtij paneli nuk është i disponueshëm.',
 it:'La traduzione di questo pannello non è disponibile.',es:'La traducción de este panel no está disponible.',sv:'Översättningen av denna panel är inte tillgänglig.',
};
type CatalogDiagnostic={language:BasicLanguageCode;reason:'MISSING_OR_MALFORMED_ROW'};
const diagnostics=new WeakMap<object,readonly CatalogDiagnostic[]>();
export const panelCatalogDiagnostics=(catalog:object)=>diagnostics.get(catalog)??[];
function buildRows<K extends string,L extends BasicLanguageCode>(keys:readonly K[],rows:Record<L,string>,locales:readonly L[]){
 const failures:CatalogDiagnostic[]=[];
 const catalog=Object.fromEntries(locales.map(locale=>{
  const row=rows[locale],values=typeof row==='string'?row.split('|'):[];
  const valid=values.length===keys.length&&values.every(value=>value.trim());
  if(!valid)failures.push({language:locale,reason:'MISSING_OR_MALFORMED_ROW'});
  // A corrupt locale degrades only its own row. Never abort module import or borrow English.
  return [locale,Object.fromEntries(keys.map((key,index)=>[key,valid?values[index]:unavailable[locale]]))];
 })) as Record<L,Record<K,string>>;
 diagnostics.set(catalog,failures);return catalog;
}
/** Fixed-data checks must assert empty diagnostics; runtime remains isolated by locale. */
export function panelCatalog<K extends string>(keys:readonly K[],rows:Record<BasicLanguageCode,string>){return buildRows(keys,rows,languages);}
export function partialPanelCatalog<K extends string,L extends BasicLanguageCode>(keys:readonly K[],rows:Record<L,string>,locales:readonly L[]=Object.keys(rows) as L[]){return buildRows(keys,rows,locales);}
export function panelLocale(value: string): BasicLanguageCode {
  if (['ro','de','en','fr','nl','ru','pl','tr','sq','it','es','sv'].includes(value)) return value as BasicLanguageCode;
  throw new Error('UNSUPPORTED_PANEL_LANGUAGE');
}
