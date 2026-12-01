import {analyzeTransportCapture,type TransportCapture} from './transport-analysis';
export type OfferImportDraft={title:string;pickup:string;delivery:string;weightKg:number|null;volumeM3:number|null;lengthM:number|null;widthM:number|null;heightM:number|null;contactFeeEUR:number|null;dates:string[];warnings:string[];platform:string;reference:string|null;capturedAt:number;text:string;importKey:string};
const numeric=(s:string)=>/^\d+[.,]\d{3}$/.test(s)?NaN:Number(s.replace(',','.')); // Ambiguous thousands/decimal notation requires review.
const unique=(values:number[])=>{if(values.some(n=>!Number.isFinite(n)))return null;const v=[...new Set(values)];return v.length===1?v[0]!:null;};
const clean=(s:string)=>s.trim().replace(/\s+/g,' ');
export async function prepareOfferImport(capture:TransportCapture):Promise<OfferImportDraft>{
 const a=analyzeTransportCapture(capture),text=capture.text;
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(capture.packageName+'\n'+text.replace(/\r\n/g,'\n').trim()));
 const importKey=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
 const draft:OfferImportDraft={title:a.title.slice(0,180),pickup:'',delivery:'',weightKg:null,volumeM3:null,lengthM:null,widthM:null,heightM:null,contactFeeEUR:a.contactFee,dates:a.dates,warnings:[],platform:a.platform,reference:a.reference,capturedAt:capture.capturedAt,text:text.slice(0,3000),importKey};
 // Only extract recognizable source fields. Free prose, account balances and proposed budgets are never prices.
 const relativeDate=/Ausführungsdatum\s*\n([^\n]+)/i.exec(text)?.[1]?.trim();if(relativeDate&&!draft.dates.includes(relativeDate))draft.dates.push(relativeDate);
 const body=text.split(/\n(?:Benutzer:|Benutzer-ID:|UNTERNEHMEN|DRAWER_ITEM_|MENU_BUTTON_BACK)/)[0]!;
 if(a.platform==='Clicktrans'){
  const address=(marker:string)=>{const rows=body.split(/\r?\n/);const indices=rows.flatMap((s,i)=>s.trim()===marker?[i]:[]);if(indices.length!==1)return '';const value=clean(rows[indices[0]!+1]??'');return value&&!/^\d|^[A-Z_]{5,}$/.test(value)?value.slice(0,180):'';};
  draft.pickup=address('AUCTION_DETAILS_LOCATION_SEND');draft.delivery=address('AUCTION_DETAILS_LOCATION_RECEIVE');
 }else{
  const route=/Abholung:\s*([^\n]+?)\s+Lieferung:\s*([^\n]+)/gi;const matches=[...body.matchAll(route)];
  const full=matches.filter(m=>!/[.…]$/.test(m[2]!.trim()));if(full.length===1){draft.pickup=clean(full[0]![1]!).slice(0,180);draft.delivery=clean(full[0]![2]!).slice(0,180);}
 }
 const oneItem=/Anzahl der Artikel\s*\n\s*1\s*(?:\n|$)/i.test(body)||/Stück:\s*\n(?:[^\n]*\b(?:cm|mm|m|kg)\s*\n){0,6}\s*1\s*(?:\n|$)/i.test(body);
 const totalWeights=[...body.matchAll(/Gesamtgewicht\s*:?\s*(\d+(?:[.,]\d+)?)\s*kg\b/gi)].map(m=>numeric(m[1]!));
 const weights=[...body.matchAll(/(?<![\d.,\u0027’−-])(?<!\d[ \u00a0])(\d+(?:[.,]\d+)?)\s*kg\b/gi)].map(m=>numeric(m[1]!));
 draft.weightKg=unique(totalWeights.length?totalWeights:oneItem?weights:[]);
 if(oneItem){
  draft.volumeM3=unique([...body.matchAll(/(?<![\d.,\u0027’−-])(?<!\d[ \u00a0])(\d+(?:[.,]\d+)?)\s*(?:m³|m3\b|Kubikmeter\b)/gi)].map(m=>numeric(m[1]!)));
  const triples=[...body.matchAll(/(?<![\d.,\u0027’−-])(?<!\d[ \u00a0])(\d+(?:[.,]\d+)?)\s*(mm|cm|m)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)\b/gi)];
  const scale=(value:string,unit:string)=>numeric(value)/(unit.toLowerCase()==='mm'?1000:unit.toLowerCase()==='cm'?100:1);
  if(triples.length===1){draft.warnings.push('Verifică ordinea lungime × lățime × înălțime și dacă dimensiunile includ ambalajul.');const m=triples[0]!;draft.lengthM=scale(m[1]!,m[2]!);draft.widthM=scale(m[3]!,m[4]!);draft.heightM=scale(m[5]!,m[6]!);}
  else if(/\bLänge\b/.test(body)&&!/(?:Breite|Höhe)/.test(body)){
   const lengths=[...body.matchAll(/(?<![\d.,\u0027’−-])(?<!\d[ \u00a0])(\d+(?:[.,]\d+)?)\s*(cm|mm)\b/gi)];if(lengths.length===1)draft.lengthM=scale(lengths[0]![1]!,lengths[0]![2]!);
  }
 }
 for(const field of ['weightKg','volumeM3','lengthM','widthM','heightM'] as const){const max=field==='weightKg'?1000000:field==='volumeM3'?1000:30;if(draft[field]!==null&&(!Number.isFinite(draft[field])||draft[field]!<=0||draft[field]!>max)){draft[field]=null;draft.warnings.push('Valoare în afara limitelor; verifică '+field+'.');}}
 if(capture.truncated)draft.warnings.push('Sursa este trunchiată; verifică detaliile în aplicația de origine.');
 if(!draft.pickup||!draft.delivery)draft.warnings.push('Adresele nu au putut fi identificate fără ambiguitate. Completează-le.');
 if(!oneItem&&!totalWeights.length)draft.warnings.push('Cantitatea totală este neclară; masa și dimensiunile nu sunt completate automat.');
 if(draft.dates.length)draft.warnings.push('Datele sursei sunt doar afișate; ora și fusul orar se confirmă în plan.');
 draft.warnings.push('Încasarea rămâne necompletată: bugetele, taxele de contact și soldurile nu sunt venituri confirmate.','Datele sunt extrase dintr-o captură, nu verificate ca ofertă încă disponibilă.');
 return draft;
}
