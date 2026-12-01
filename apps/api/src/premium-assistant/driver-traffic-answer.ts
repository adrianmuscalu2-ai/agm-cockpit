import type {RequestContext} from '../common/request-context';
import type {TrafficInput} from '../live-adapters/live-adapter.contracts';
import type {LiveAdapterService} from '../live-adapters/live-adapter.service';
import type {AssistantSourceReference} from './premium-assistant.contract';
export function isSelectedRouteTrafficQuestion(text:string){
 const value=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return /\b(?:trafic(?:ul)?|traffic|verkehr)\b/.test(value)&&/\b(?:traseul meu|ruta mea|traseul ales|ruta aleasa|my route|selected route|meiner route)\b/.test(value);
}
export async function answerDriverTraffic(adapters:Pick<LiveAdapterService,'resolve'>|undefined,user:RequestContext,input:TrafficInput,language:string){
 const ro=language==='ro';
 const unavailable={text:ro?'Nu am putut verifica traficul actual între adresele alese. Datele lipsă sau expirate nu înseamnă drum liber.':'I could not verify current traffic between the selected addresses. Missing or expired data does not mean the road is clear.',sources:[] as AssistantSourceReference[]};
 if(!adapters)return unavailable;
 try {
  const result=await adapters.resolve('TRAFFIC',{origin:input.origin,destination:input.destination,routeAware:true},user);
  const d=result.data;
  if(!['LIVE','CACHE'].includes(result.mode)||d?.contractType!=='TrafficSnapshot'||d.coverage!=='ROUTE'||d.freshness!=='LIVE'||Date.parse(d.validUntil)<=Date.now()||!Number.isFinite(Date.parse(d.validUntil))||!Number.isFinite(Date.parse(d.timestamp))||!Number.isFinite(d.delayMinutes)||d.delayMinutes<0)return unavailable;
  const at=new Date(d.timestamp).toISOString();
  const source:AssistantSourceReference={sourceId:'TRAFFIC-'+(result.snapshotId??d.timestamp),title:'Route traffic',origin:d.provider,urlOrIdentifier:d.sourceReference,timestamp:d.timestamp,domain:['TRAFFIC'],language:'und',confidence:d.confidence/100,originType:'WEB',retrievalType:result.mode==='CACHE'?'CACHE':'LIVE',freshness:{status:'CURRENT',checkedAt:d.timestamp,expiresAt:d.validUntil,ttlSeconds:Math.max(0,Math.floor((Date.parse(d.validUntil)-Date.now())/1000))},provenance:{canonicalPath:null,sha256:null,authorityType:'EXTERNAL_PROVIDER',reviewStatus:'LIVE_PROVIDER_OBSERVATION'}};
  return {text:ro?`Între adresele alese, întârzierea raportată este de ${d.delayMinutes} minute. Verificare ${d.provider}: ${at} (UTC). Este ruta auto calculată, nu validarea accesului camionului; zero minute nu garantează drum liber. Aceasta este o verificare la cerere, fără activarea monitorizării.`:`Between the selected addresses, reported traffic delay is ${d.delayMinutes} minutes. Checked by ${d.provider} at ${at} (UTC). This is a calculated car route, not truck access validation; zero minutes does not guarantee a clear road. This on-demand check does not activate monitoring.`,sources:[source]};
 }catch{return unavailable;}
}
