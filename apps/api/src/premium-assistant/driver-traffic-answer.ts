import type {RequestContext} from '../common/request-context';
import type {TrafficInput} from '../live-adapters/live-adapter.contracts';
import type {LiveAdapterService} from '../live-adapters/live-adapter.service';
import type {AssistantSourceReference} from './premium-assistant.contract';
import {driverTrafficMessage} from './driver-traffic-messages';
export function isSelectedRouteTrafficQuestion(text:string){
 const value=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ı/g,'i');
 const patterns:ReadonlyArray<readonly [RegExp,RegExp]>=[
  [/\b(?:trafic(?:ul)?|traffic|verkehr)\b/,/\b(?:traseul meu|ruta mea|traseul ales|ruta aleasa|my route|selected route|meiner route)\b/],
  [/\btrafic(?:ul)?\b/,/\b(?:traseul meu|ruta mea|traseul ales|ruta aleasa)\b/],
  [/\bverkehr\b/,/\b(?:meiner route|meine route|ausgewahlten route)\b/],
  [/\btraffic\b/,/\b(?:my route|selected route)\b/],
  [/\btrafic\b/,/\b(?:mon itineraire|itineraire choisi|mon trajet|trajet choisi|ma route)\b/],
  [/\bverkeer\b/,/\b(?:mijn route|geselecteerde route|gekozen route)\b/],
  [/(?:^|[^\p{L}])(?:движение|трафик|пробки)(?=$|[^\p{L}])/u,/(?:моем маршруте|выбранном маршруте)/u],
  [/\bruch\b/,/\b(?:mojej trasie|wybranej trasie)\b/],
  [/\btrafik\b/,/\b(?:sectigim rotada|secilen rotada|benim rotamda)\b/],
  [/\btrafik(?:u)?\b/,/\b(?:itinerarin tim|itinerarin e zgjedhur|rrugen time)\b/],
  [/\btraffico\b/,/\b(?:mio percorso|percorso scelto|mia rotta)\b/],
  [/\btrafico\b/,/\b(?:mi ruta|ruta elegida|ruta seleccionada)\b/],
  [/\btrafik(?:en)?\b/,/\b(?:min rutt|valda rutten|vald rutt)\b/],
 ];
 return patterns.some(([traffic,route])=>traffic.test(value)&&route.test(value));
}
export async function answerDriverTraffic(adapters:Pick<LiveAdapterService,'resolve'>|undefined,user:RequestContext,input:TrafficInput,language:string){
 const unavailable={text:driverTrafficMessage(language,'unavailable'),sources:[] as AssistantSourceReference[]};
 if(!adapters)return unavailable;
 try {
  const result=await adapters.resolve('TRAFFIC',{origin:input.origin,destination:input.destination,routeAware:true},user);
  const d=result.data;
  if(!['LIVE','CACHE'].includes(result.mode)||d?.contractType!=='TrafficSnapshot'||d.coverage!=='ROUTE'||d.freshness!=='LIVE'||Date.parse(d.validUntil)<=Date.now()||!Number.isFinite(Date.parse(d.validUntil))||!Number.isFinite(Date.parse(d.timestamp))||!Number.isFinite(d.delayMinutes)||d.delayMinutes<0)return unavailable;
  const at=new Date(d.timestamp).toISOString();
  const source:AssistantSourceReference={sourceId:'TRAFFIC-'+(result.snapshotId??d.timestamp),title:'Route traffic',origin:d.provider,urlOrIdentifier:d.sourceReference,timestamp:d.timestamp,domain:['TRAFFIC'],language:'und',confidence:d.confidence/100,originType:'WEB',retrievalType:result.mode==='CACHE'?'CACHE':'LIVE',freshness:{status:'CURRENT',checkedAt:d.timestamp,expiresAt:d.validUntil,ttlSeconds:Math.max(0,Math.floor((Date.parse(d.validUntil)-Date.now())/1000))},provenance:{canonicalPath:null,sha256:null,authorityType:'EXTERNAL_PROVIDER',reviewStatus:'LIVE_PROVIDER_OBSERVATION'}};
  return {text:driverTrafficMessage(language,'observed',{delay:String(d.delayMinutes),provider:d.provider,at}),sources:[source]};
 }catch{return unavailable;}
}
