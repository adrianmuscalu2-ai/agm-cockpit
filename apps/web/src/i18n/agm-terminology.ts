import type { BasicLanguageCode } from '../language-registry';

/** Local, versioned semantic resource. No authority, network or deployment capability. */
export const TERMINOLOGY_VERSION = 'agm.terminology.2026-12-03.2';
export type VocabularyClass = 'A' | 'B' | 'C' | 'D' | 'E';
export type TermValidation = 'OWNER_PROTECTED' | 'PRIMARY_SOURCE_CHECKED' | 'CONTEXT_REVIEW_REQUIRED';
export interface TerminologyRecord {
  id: string; category: VocabularyClass; domain: string; concept: string;
  labels: Readonly<Partial<Record<BasicLanguageCode, string>>>;
  acceptedVariants: readonly string[]; discouragedVariants: readonly string[];
  context: string; protectedSymbols: readonly string[]; sources: readonly string[];
  validation: TermValidation; version: typeof TERMINOLOGY_VERSION;
  professionalCertification: false;
  definitions: Partial<Record<BasicLanguageCode, string>>;
  localeEvidence?: Partial<Record<BasicLanguageCode, {
    status: 'SOURCE_TERM_ATTESTED' | 'SOURCE_CONCEPT_SUPPORTED' | 'INTERMODAL_TERM_ONLY' | 'BROADER_CONTEXT_SUPPORT';
    source: string; scope: string;
  }>>;
}
const langs: readonly BasicLanguageCode[] = ['ro','de','en','it','es','sv','fr','nl','ru','pl','tr','sq'];
const same = (label: string) => Object.fromEntries(langs.map(l => [l,label])) as Record<BasicLanguageCode,string>;
const ownerSource = 'OWNER_MANDATE_2026-12-03_SECTION_4_5';
const securingSource = 'https://www.svlfg.de/ladungssicherung';
const forceDistinctionSource = 'https://www.bgrci.de/praxishandbuch-baustoffindustrie/a-grundlagen/a-4-arbeitsverfahren/a-47-ladungssicherung/';
function term(id: string, category: VocabularyClass, domain: string, concept: string, definitions: TerminologyRecord['definitions'] = {}, sources = [ownerSource]): TerminologyRecord {
  return {id, category, domain, concept, labels:category==='A'||category==='C'?same(id):{en:id}, acceptedVariants:[id], discouragedVariants:[], context:'Preserve identifiers; localize the surrounding explanation. No load calculation or conformity verdict.', protectedSymbols: category==='C'?[id]:[], sources, validation: category==='C'?'OWNER_PROTECTED':category==='A'?'OWNER_PROTECTED':'CONTEXT_REVIEW_REQUIRED', version:TERMINOLOGY_VERSION, professionalCertification:false, definitions};
}
export const agmTerminology: readonly TerminologyRecord[] = [
  term('OK','A','general','Acknowledgement; does not establish operational approval.'),
  term('PASS','B','quality','A test result limited to the evidence and scope of its gate.'),
  term('FAIL','B','quality','A failed check; not a universal conclusion about the product.'),
  term('Deploy','B','software','Deployment operation; wording depends on audience.'),
  term('Rollback','B','software','Return to a known prior state; not automatically safe without compatibility checks.'),
  ...['AGM','AGMa','Guardian','RK','API','GPS','CMR'].map(id=>term(id,'C','identity-or-interface','Protected identifier; contextual expansions require separate review.')),
  {...term('LC','C','cargo-securing','Lashing capacity; distinct from pretension.',{
    de:'LC bezeichnet die zulässige Zugkraft eines Zurrmittels im geraden Zug. LC ist nicht die Vorspannkraft STF.',
    en:'LC denotes the lashing capacity in straight pull. It is not the pretension force STF.',
  },[securingSource,forceDistinctionSource]),validation:'PRIMARY_SOURCE_CHECKED',discouragedVariants:['LC = STF','LC is a mass in kg']},
  {...term('STF','C','cargo-securing','Standard tension force produced by the tensioning device; distinct from LC.',{
    de:'STF bezeichnet die normale Vorspannkraft des Spannmittels. STF und die zulässige Zugkraft LC sind unterschiedliche Größen.',
    en:'STF denotes the standard tension force produced by the tensioning device. STF and the lashing capacity LC are different quantities.',
  },[securingSource,forceDistinctionSource]),validation:'PRIMARY_SOURCE_CHECKED',discouragedVariants:['STF = LC']},
  term('SHF','C','cargo-securing','Standard hand force; no numeric value inferred from an unknown label.',{},[securingSource]),
  term('daN','C','units','Unit of force; do not silently substitute a mass unit.',{},[securingSource]),
  term('securing','D','cargo-securing','Meaning depends on blocking, lashing or other restraint and actual operating context.'),
  term('instruction','E','user-content','Full sentences, warnings, negations and responsibilities require contextual localization.'),
  {
    ...term('cargo_securing','D','cargo-securing','Measures used to restrain cargo during transport. This label is not a conformity or calculation verdict.'),
    labels:{ro:'arimarea încărcăturii',de:'Ladungssicherung',en:'cargo securing',fr:'arrimage du chargement',nl:'ladingzekering',ru:'крепление груза',pl:'mocowanie ładunku',tr:'yük emniyeti',sq:'sigurimi i ngarkesës',it:'fissazione del carico',es:'sujeción de la carga',sv:'lastsäkring'},
    context:'Road-transport module heading. Each locale records the actual source scope; general/intermodal evidence does not establish road-specific LC/STF definitions. No insurance meaning is intended.',
    sources:['AGM_CONTINUATION_2026-12-03_PROFESSIONAL_CONCEPT_EVIDENCE'],
    localeEvidence:{
      ro:{status:'SOURCE_TERM_ATTESTED',source:'https://eur-lex.europa.eu/legal-content/ro/ALL/?uri=celex%3A32014L0047',scope:'Directive 2014/47/EU original Annex III; term only.'},
      de:{status:'SOURCE_TERM_ATTESTED',source:'https://eur-lex.europa.eu/eli/dir/2014/47/oj/deu/pdf',scope:'Directive 2014/47/EU original Annex III; term only.'},
      en:{status:'SOURCE_TERM_ATTESTED',source:'https://op.europa.eu/en/publication-detail/-/publication/30c7c1dc-f26e-44af-bd4c-2434b43edd7e/language-en',scope:'EU 2014 guidance title; not full current standard.'},
      fr:{status:'SOURCE_CONCEPT_SUPPORTED',source:'https://www.inrs.fr/dam/inrs/CataloguePapier/ED/TI-ED-6145.pdf',scope:'INRS ED 6145, first edition 2013, reprint December 2016; cargo restraint equipment context. Historical terminology evidence, not current normative certification.'},
      nl:{status:'SOURCE_TERM_ATTESTED',source:'https://www.ilent.nl/onderwerpen/gevaarlijke-stoffen/gevaarlijke-stoffen-weg/regels-tijdens-vervoer-gevaarlijke-stoffen-over-de-weg/beladen-stuwage',scope:'Road dangerous-goods loading/stowage terminology; not universal regulatory applicability.'},
      ru:{status:'INTERMODAL_TERM_ONLY',source:'https://www.imo.org/ru/ourwork/safety/pages/cargosecuring-default.aspx',scope:'Generic maritime/intermodal cargo-restraint term, not road-specific LC/STF terminology.'},
      pl:{status:'SOURCE_TERM_ATTESTED',source:'https://www.gov.pl/attachment/52b6183c-90da-433d-8950-308b9afb2447',scope:'Public cargo securing document; edition date not independently established.'},
      tr:{status:'BROADER_CONTEXT_SUPPORT',source:'https://uhdgm.uab.gov.tr/karayolu-araclari-dairesi-baskanligi/sikca-sorulan-sorular-ve-cevaplari/?PageSpeed=noscript',scope:'Official loading-safety equipment context; short heading is a contextual variant, not an attested specialist definition.'},
      sq:{status:'SOURCE_CONCEPT_SUPPORTED',source:'https://www.dpshtrr.al/sites/default/files/downloads/dokumente/Pyet%C3%ABsori%20kategori%C3%AB%20C1%20%26%20C%20kur%20meren%20nga%20kategoria%20%20B_0.pdf',scope:'Road driver-training chapter IX; no specialist LC/STF definition.'},
      it:{status:'SOURCE_TERM_ATTESTED',source:'https://eur-lex.europa.eu/legal-content/IT/ALL/?uri=CELEX%3A32014L0047',scope:'Directive 2014/47/EU original Annex III; term only.'},
      es:{status:'SOURCE_CONCEPT_SUPPORTED',source:'https://www.insst.es/documentacion/colecciones-tecnicas/ntp-notas-tecnicas-de-prevencion/30-serie-ntp-numeros-1031-a-1065-ano-2015/ntp-1.038-dispositivos-de-sujecion-de-equipos-de-trabajo-y-cargas-diversas-sobre-vehiculos-de-transporte-seguridad',scope:'INSST NTP 1038, 2015; restraint concept, not binding universal calculation policy.'},
      sv:{status:'SOURCE_TERM_ATTESTED',source:'https://www.transportstyrelsen.se/TSFS/TSFS%202017_25.pdf',scope:'TSFS 2017:25 original definitions; current amendment status not independently determined.'},
    },
  },
];

export function terminologyLabel(id: string, language: BasicLanguageCode): string | undefined {
  return agmTerminology.find(entry=>entry.id===id)?.labels[language];
}
/** Undefined means not validated in that language, NEVER silently return English. */
export function terminologyDefinition(id: string, language: BasicLanguageCode): string | undefined {
  const entry=agmTerminology.find(item=>item.id===id);
  return entry?.validation==='PRIMARY_SOURCE_CHECKED'?entry.definitions[language]:undefined;
}
export function protectedTermViolations(source: string, target: string): string[] {
  return agmTerminology.flatMap(entry=>entry.protectedSymbols).filter(symbol=>{
    const escaped=symbol.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const has=(value:string)=>new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`,'u').test(value);
    return has(source)&&!has(target);
  });
}
