import {authenticatedApiFetch} from '../authenticated-api';
import {activeRouteStops,routingFingerprint,validateRoutePlan,type RoutePlan,type RoutingLocation,type RoutingLeg} from './transport-route-plan';
type Resolution={mode:string;status:string;warning?:string;data?:Record<string,any>};
export type RoutingRequest=(path:string,body:unknown)=>Promise<Resolution>;
export const routingRequest:RoutingRequest=async(path,body)=>{const response=await authenticatedApiFetch('/live-adapters/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});if(!response.ok)throw Error('Serviciul de rutare nu este disponibil ('+response.status+').');return (await response.json()).data;};
function fresh(r:Resolution,kind:string){const d=r?.data;if(!['LIVE','CACHE'].includes(r?.mode)||!d||d.contractType!==kind||d.freshness==='STALE'||!Number.isFinite(Date.parse(d.validUntil))||Date.parse(d.validUntil)<=Date.now())throw Error('Nu există date actuale de rutare. '+(r?.warning??'Reîncearcă mai târziu.'));return d;}
export async function locateRouteStop(query:string,request:RoutingRequest=routingRequest):Promise<RoutingLocation[]>{if(!query.trim())throw Error('Completează adresa opririi.');const data=fresh(await request('geocoding',{query}), 'GeocodingResult');return [data.normalizedLocation,...(data.alternatives??[])].slice(0,5).map((v:any)=>{const latitude=v?.coordinates?.latitude,longitude=v?.coordinates?.longitude;if(typeof v?.label!=='string'||!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180)throw Error('Adresă invalidă primită de la furnizor.');return {query,label:v.label,latitude,longitude};});}
export async function calculateRouteDistances(plan:RoutePlan,request:RoutingRequest=routingRequest,progress?:(message:string)=>void,scope:'SELECTED'|'COMPARE'='SELECTED'):Promise<RoutePlan>{
 validateRoutePlan(plan);if(plan.stops.length<2)throw Error('Adaugă cel puțin două opriri.');
 const scenarios=scope==='SELECTED'?[plan]:[plan,...plan.jobs.filter(j=>!j.included&&j.role==='ADDITION').map(j=>({...plan,jobs:plan.jobs.map(row=>row.id===j.id?{...row,included:true}:row)}))];
 const pairs=new Map<string,[string,string]>();for(const scenario of scenarios){const stops=activeRouteStops(scenario);for(let i=0;i<stops.length-1;i++)pairs.set(JSON.stringify([stops[i]!.id,stops[i+1]!.id]),[stops[i]!.id,stops[i+1]!.id]);}
 if(pairs.size>50)throw Error('Calculul depășește 50 de segmente; redu numărul de completări pentru această comparație.');
 for(const ids of pairs.values())for(const id of ids){const stop=plan.stops.find(s=>s.id===id)!;if(!stop.location||stop.location.query!==stop.name)throw Error('Confirmă poziția pe hartă pentru: '+stop.name);}
 const legs:RoutingLeg[]=[];
 for(const [from,to] of pairs.values()){
  const a=plan.stops.find(s=>s.id===from)!,b=plan.stops.find(s=>s.id===to)!;progress?.('Calculez segmentul '+(legs.length+1)+'/'+pairs.size+': '+a.name+' → '+b.name);
  const origin={latitude:a.location!.latitude,longitude:a.location!.longitude},destination={latitude:b.location!.latitude,longitude:b.location!.longitude};
  const d=fresh(await request('route',{origin,destination}), 'RouteResult');
  if(!Number.isFinite(d.distanceKm)||d.distanceKm<0||!Number.isFinite(d.estimatedDurationMinutes)||d.estimatedDurationMinutes<0||typeof d.provider!=='string')throw Error('Distanță sau durată invalidă primită de la furnizor.');
  legs.push({from,to,km:d.distanceKm,minutes:d.estimatedDurationMinutes,provider:d.provider,fetchedAt:d.timestamp,validUntil:d.validUntil});
 }
 const result={...structuredClone(plan),routing:{fingerprint:routingFingerprint(plan),legs}};validateRoutePlan(result);return result;
}
