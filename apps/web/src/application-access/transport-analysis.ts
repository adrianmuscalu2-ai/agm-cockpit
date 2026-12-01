export type TransportCapture={packageName:string;capturedAt:number;text:string;truncated:boolean;source:string;status:string};
export type TransportAnalysis={platform:string;reference:string|null;title:string;contactFee:number|null;amounts:string[];distances:string[];dates:string[];missing:string[];warnings:string[];text:string};
const platforms:Record<string,string>={'com.clicktrans':'Clicktrans','de.myhammer.myhammerpartner':'MyHammer'};
export function analyzeTransportCapture(c:TransportCapture):TransportAnalysis {
 if(!platforms[c.packageName]||c.source!=='ANDROID_ASSIST_STRUCTURE'||c.status!=='CAPTURED'||typeof c.text!=='string'||!c.text.trim()||c.text.length>30000||!Number.isFinite(c.capturedAt))throw new Error('TRANSPORT_CONTEXT_INVALID');
 const text=c.text,lines=text.split(/\n/).map(x=>x.trim()).filter(x=>Boolean(x)&&!/^[A-Z][A-Z0-9_]*_[A-Z0-9_]+$/.test(x));
 const amounts=[...new Set(text.match(/\b\d[\d., ]{0,15}\s*(?:€|EUR|PLN|CHF|GBP)\b|\b\d[\d., ]{0,15}\s*€/g)??[])];
 const distances=[...new Set(text.match(/\b\d[\d., ]{0,10}\s*km\b/gi)??[])];
 const dates=[...new Set(text.match(/\b\d{1,2}[.\/]\d{1,2}[.\/]\d{2,4}\b|\b\d{1,2}\s+(?:Jan\.?|Feb\.?|März|Mar\.?|Apr\.?|Mai|Jun\.?|Jul\.?|Aug\.?|Sep\.?|Okt\.?|Nov\.?|Dez\.?)\s+\d{4}\b/gi)??[])];
 const fee=c.packageName==='de.myhammer.myhammerpartner'?/Kontaktgebühr\s*\n?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:€|EUR)/i.exec(text):null;
 const reference=/\b(?:Nr\.?|Auftragsnummer|Auftrags-ID)\s*[:#]?\s*(\d{5,})/i.exec(text)?.[1]??null;
 const title=lines.find(l=>/^(?:Lieferung und Abholung|Transport und Überführung):/i.test(l))??lines.find((l,i)=>/^Nr\.?\s*\d/.test(lines[i+1]??''))??platforms[c.packageName]+' — context preluat';
 return {platform:platforms[c.packageName]!,reference,title,contactFee:fee?Number(fee[1]!.replace(',','.')):null,amounts,distances,dates,text,
 missing:['Remunerația confirmată a lucrării','Costurile totale: deplasare, combustibil, taxe, retur','Disponibilitatea actuală și condițiile complete'],
 warnings:[...(c.truncated?['Context trunchiat: informații incomplete.']:[]),'Preluare punctuală din aplicație, nu sincronizare completă a contului.','Sumele și distanțele sunt mențiuni în sursă; nu sunt automat prețul lucrării sau distanța traseului.',...(c.packageName==='de.myhammer.myhammerpartner'?['Taxa de contact este un cost, nu venit.']:[]),'Nu se poate calcula profitul fără venit și costuri confirmate.']};
}
export function transportScope(storage:Pick<Storage,'getItem'>=sessionStorage){
 const part=storage.getItem('agm.auth.accessToken')?.split('.')[1];if(!part)throw new Error('TRANSPORT_AUTH_REQUIRED');
 const claims=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/')));
 if(typeof claims.sub!=='string'||typeof claims.companyId!=='string'||(typeof claims.exp==='number'&&claims.exp*1000<=Date.now()))throw new Error('TRANSPORT_AUTH_REQUIRED');
 return JSON.stringify([claims.companyId,claims.sub]);
}
export function transportAnalysisRequest(rows:TransportCapture[],transportPlanContext?:string) {
 if(!rows.length)throw new Error('TRANSPORT_NO_SOURCES');
 const sources=rows.slice(0,3).map(c=>{const a=analyzeTransportCapture(c);return {platform:a.platform,reference:a.reference,capturedAt:new Date(c.capturedAt).toISOString(),partial:c.truncated||c.text.length>3000,untrustedSourceText:c.text.slice(0,3000)};});
 return {task:'TRANSPORT_ANALYSIS' as const,transportPlanContext,transportSources:JSON.stringify(sources),confirmedText:'Analizează și compară cererile preluate din Clicktrans și MyHammer. Explică datele disponibile, costurile și informațiile lipsă, fără acțiuni externe.',history:[]};
}
