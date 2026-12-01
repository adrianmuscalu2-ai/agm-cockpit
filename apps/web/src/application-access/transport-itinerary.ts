import {activeRouteStops,evaluateRoutePlan,validateRoutePlan,type RoutePlan,type RouteJob,type RouteStop,type CapacityPoint} from './transport-route-plan';

export type ItineraryOption = {
 stopIds:string[]; addedJobIds:string[]; steps:{stopId:string;name:string;unload:string[];load:string[];remainingKg:number|null;remainingM3:number|null}[];
 confirmedRevenueEUR:number|null; proposedRevenueEUR:number|null; addedRevenueEUR:number|null;
 distanceBandKm:[number,number]|null; addedMarginBandEUR:[number,number]|null; emptyLegs:number; unassessedLegs:number;
 issues:string[]; timeRisks:string[]; status:'PROVISIONAL';
 schedule:'CLEAR_ESTIMATE'|'UNKNOWN'|'TIGHT'|'HIGH_RISK'; waitingBandMinutes:[number,number]|null; detourBandKm:[number,number]|null; returnCoveragePercent:number|null; reasons:string[]; rankingNote:string;
};
export type ItinerarySearch={options:ItineraryOption[];excluded:{id:string;reason:string}[];warnings:string[];evaluated:number;truncated:boolean;externalRequests:0;optimalityGuaranteed:false};
// Geometry is used only as a coarse ordering aid. It is never a road route or a rejection gate.
function airDistance(a:RouteStop,b:RouteStop):number|null {
 const x=a.location,y=b.location;if(!x||!y||x.query!==a.name||y.query!==b.name)return null;
 const rad=(v:number)=>v*Math.PI/180,dl=rad(y.latitude-x.latitude),dn=rad(y.longitude-x.longitude);
 const h=Math.sin(dl/2)**2+Math.cos(rad(x.latitude))*Math.cos(rad(y.latitude))*Math.sin(dn/2)**2;
 return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
function approximateKm(stops:RouteStop[]){let sum=0;for(let i=0;i<stops.length-1;i++){const d=airDistance(stops[i]!,stops[i+1]!);if(d===null)return null;sum+=d;}return sum;}
function sequenceVariants(order:string[],job:RouteJob):string[][] {
 if(job.pickupStopId===job.deliveryStopId)return [];
 const starts:string[][]=[];
 if(order.includes(job.pickupStopId))starts.push(order);
 else for(let i=1;i<order.length;i++)starts.push([...order.slice(0,i),job.pickupStopId,...order.slice(i)]);
 const result:string[][]=[];
 for(const row of starts){const pickup=row.indexOf(job.pickupStopId),delivery=row.indexOf(job.deliveryStopId);
  if(delivery>=0){if(delivery>pickup)result.push(row);}
  else for(let i=pickup+1;i<row.length;i++)result.push([...row.slice(0,i),job.deliveryStopId,...row.slice(i)]);
 }
 return result;
}
function makePlan(source:RoutePlan,order:string[],added:string[]):RoutePlan {
 const keep=new Set(added);const stops=order.map(id=>({...source.stops.find(s=>s.id===id)!,candidateOnly:false,travelKm:null,travelMinutes:null}));
 return {...source,routing:undefined,stops,jobs:source.jobs.map(j=>({...j,included:j.included||keep.has(j.id)}))};
}
function option(source:RoutePlan,order:string[],added:string[]):ItineraryOption|null {
 const p=makePlan(source,order,added),selected=p.jobs.filter(j=>j.included);
 if(selected.some(j=>!order.includes(j.pickupStopId)||order.indexOf(j.deliveryStopId)<=order.indexOf(j.pickupStopId)))return null;
 if(selected.some(j=>j.pickupEarliest&&j.deliveryLatest&&Date.parse(j.pickupEarliest)>Date.parse(j.deliveryLatest)))return null;
 // Check physical constraints independently of unknown journey time.
 const check=evaluateRoutePlan({...p,departureAt:null});
 if(check.issues.some(i=>i.severity==='BLOCK'))return null;
 const points=new Map(check.points.filter(x=>x.phase==='AFTER_LOAD').map(x=>[x.stopId,x]));
 const steps=p.stops.map(s=>{const point=points.get(s.id) as CapacityPoint;return {stopId:s.id,name:s.name,unload:selected.filter(j=>j.deliveryStopId===s.id).map(j=>j.id),load:selected.filter(j=>j.pickupStopId===s.id).map(j=>j.id),remainingKg:point.remainingKg,remainingM3:point.remainingM3};});
 const distance=approximateKm(p.stops),sum=(jobs:RouteJob[])=>jobs.some(j=>j.revenueEUR===null)?null:jobs.reduce((n,j)=>n+j.revenueEUR!,0);
 const issues=check.issues.filter(i=>!i.message.includes('până la următoarea oprire')).map(i=>i.message);
 if(source.departureAt){const i=issues.indexOf('Ora plecării nu este stabilită.');if(i>=0)issues.splice(i,1);}
 if(distance===null)issues.push('Apropierea geografică a opririlor nu este verificată. Confirmă direcția înainte de alegere.');
 const timeRisks:string[]=[];let assessedDeadlines=0,highRisk=false,waitLow=0,waitHigh=0,waitKnown=true;let earliest=source.departureAt?Date.parse(source.departureAt):null,latest=earliest;
 for(let i=0;i<p.stops.length;i++){
  const s=p.stops[i]!,loads=selected.filter(j=>j.pickupStopId===s.id),unloads=selected.filter(j=>j.deliveryStopId===s.id);
  for(const job of unloads)if(job.deliveryLatest&&earliest!==null&&latest!==null){assessedDeadlines++;const deadline=Date.parse(job.deliveryLatest);if(earliest>deadline){highRisk=true;timeRisks.push('Risc ridicat de întârziere: '+job.title);}else if(latest>deadline)timeRisks.push('Termen strâns: '+job.title);}
  const pickupTimes=loads.filter(j=>j.pickupEarliest).map(j=>Date.parse(j.pickupEarliest!));if(pickupTimes.length){const ready=Math.max(...pickupTimes);if(earliest===null||latest===null)waitKnown=false;else{waitLow+=Math.max(0,ready-latest)/60000;waitHigh+=Math.max(0,ready-earliest)/60000;earliest=Math.max(earliest,ready);latest=Math.max(latest,ready);}}
  const handling=loads.filter(j=>j.role==='ADDITION');if(s.serviceMinutes===null||handling.some(j=>j.additionalServiceMinutes==null)){earliest=latest=null;issues.push('Timpi de operare incompleți: '+s.name);}else{const minutes=s.serviceMinutes+handling.reduce((n,j)=>n+j.additionalServiceMinutes!,0);if(earliest!==null)earliest+=minutes*60000;if(latest!==null)latest+=minutes*60000;}
  if(i<p.stops.length-1){const air=airDistance(s,p.stops[i+1]!);if(air===null){earliest=latest=null;}else {if(earliest!==null)earliest+=air*1.15/90*3600000;if(latest!==null)latest+=air*1.6/50*3600000;}}
 }
 if(earliest===null||latest===null)issues.push('Programul necesită verificare: lipsesc poziții, plecarea sau timpii de operare.');
 let emptyLegs=0,unassessedLegs=0;for(const s of p.stops.slice(0,-1)){const point=points.get(s.id)!;if(point.jobIds.length)continue;if(source.otherOnboardKg===null||source.otherOnboardM3===null)unassessedLegs++;else if(source.otherOnboardKg===0&&source.otherOnboardM3===0)emptyLegs++;}
 const baseStops=activeRouteStops(source),baseDistance=approximateKm(baseStops),newJobs=selected.filter(j=>added.includes(j.id));
 const schedule:ItineraryOption['schedule']=highRisk?'HIGH_RISK':timeRisks.length?'TIGHT':earliest===null||assessedDeadlines<selected.length?'UNKNOWN':'CLEAR_ESTIMATE';
 const waitingBandMinutes:ItineraryOption['waitingBandMinutes']=waitKnown?[Math.floor(waitLow/15)*15,Math.ceil(waitHigh/15)*15]:null;
 const extraKm=distance!==null&&baseDistance!==null?Math.max(0,distance-baseDistance):null;
 const detourBandKm:ItineraryOption['detourBandKm']=extraKm===null?null:[Math.floor(extraKm*1.15/25)*25,Math.ceil(extraKm*1.6/25)*25];
 const main=selected.find(j=>j.role==='MAIN')!,returnStart=order.indexOf(main.deliveryStopId);let returnAir=0,coveredAir=0,returnKnown=true;
 for(let i=returnStart;i<p.stops.length-1;i++){const km=airDistance(p.stops[i]!,p.stops[i+1]!);if(km===null){returnKnown=false;break;}returnAir+=km;if(points.get(p.stops[i]!.id)!.jobIds.some(id=>added.includes(id)))coveredAir+=km;}
 const returnCoveragePercent=returnKnown&&returnAir>0?Math.floor(coveredAir/returnAir*4)*25:null;
 const reasons:string[]=[schedule==='CLEAR_ESTIMATE'?'Termenele introduse se încadrează în estimarea geometrică; programul rutier rămâne de verificat.':schedule==='HIGH_RISK'?'Risc ridicat de întârziere chiar în ipoteza rapidă; nu confirma înainte de verificare.':schedule==='TIGHT'?'Cel puțin un termen este strâns în ipoteza lentă.':'Program incomplet: lipsesc termene, poziții, plecarea sau timpii de operare.'];
 reasons.push(detourBandKm?`Ocol orientativ față de cursa de bază: ${detourBandKm.join('–')} km; nu este distanță rutieră.`:'Ocol necunoscut: apropierea opririlor nu poate fi comparată geografic.');
 reasons.push(returnCoveragePercent===null?'Acoperirea traseului după descărcarea principală nu poate fi estimată.':`Completările ocupă aproximativ ${returnCoveragePercent}% din traseul geometric de după descărcarea principală (rotunjit în jos la 25%). Nu confirmă direcția spre casă sau volumul ocupat.`);
 reasons.push(waitingBandMinutes?`Așteptare la ferestrele de încărcare: ${waitingBandMinutes.join('–')} minute, estimare; nu include pauze și cozi.`:'Așteptarea la încărcare nu poate fi estimată.');
 let addedMarginBandEUR:[number,number]|null=null;
 const extraStops=p.stops.filter(s=>!baseStops.some(b=>b.id===s.id));
 if(distance!==null&&baseDistance!==null&&source.costPerKmEUR!==null&&source.costPerHourEUR!==null&&newJobs.every(j=>j.revenueEUR!==null&&j.otherCostsEUR!==null&&j.additionalServiceMinutes!=null)&&extraStops.every(s=>s.serviceMinutes!==null)&&selected.every(j=>j.pickupEarliest===null)){
  const km=Math.max(0,distance-baseDistance),handling=extraStops.reduce((n,s)=>n+s.serviceMinutes!,0)+newJobs.reduce((n,j)=>n+j.additionalServiceMinutes!,0),revenue=newJobs.reduce((n,j)=>n+j.revenueEUR!-j.otherCostsEUR!,0);
  const highCost=km*1.6*source.costPerKmEUR+(km*1.6/50+handling/60)*source.costPerHourEUR;
  const lowCost=km*1.15*source.costPerKmEUR+(km*1.15/90+handling/60)*source.costPerHourEUR;
  addedMarginBandEUR=[Math.floor((revenue-highCost)/10)*10,Math.ceil((revenue-lowCost)/10)*10];
 }
 if(addedMarginBandEUR&&addedMarginBandEUR[1]<=0)reasons.push('Marja suplimentară estimată nu este pozitivă; nu există un câștig demonstrat.');
 return {schedule,waitingBandMinutes,detourBandKm,returnCoveragePercent,reasons,rankingNote:'',addedMarginBandEUR,stopIds:order,addedJobIds:added,steps,confirmedRevenueEUR:sum(selected.filter(j=>j.commercialStatus==='CONFIRMED')),proposedRevenueEUR:sum(selected.filter(j=>j.commercialStatus==='PROPOSED')),addedRevenueEUR:sum(selected.filter(j=>added.includes(j.id))),distanceBandKm:distance===null?null:[Math.floor(distance*1.15/25)*25,Math.ceil(distance*1.6/25)*25],emptyLegs,unassessedLegs,issues:[...new Set(issues)],timeRisks:[...new Set(timeRisks)],status:'PROVISIONAL'};
}
const rankingLabels=['programul estimat','mai puține informații lipsă','așteptarea estimată','ocolul orientativ','acoperirea traseului după descărcarea principală','marja suplimentară estimată','încasarea suplimentară declarată','numărul opririlor'];
function rankingKeys(x:ItineraryOption){const mid=(v:[number,number])=>(v[0]+v[1])/2;return [
 ({CLEAR_ESTIMATE:0,UNKNOWN:1,TIGHT:2,HIGH_RISK:3})[x.schedule],x.issues.length,
 x.waitingBandMinutes?Math.round(mid(x.waitingBandMinutes)/30):Infinity,
 x.detourBandKm?Math.round(mid(x.detourBandKm)/50):Infinity,
 x.returnCoveragePercent===null?Infinity:-x.returnCoveragePercent,
 x.addedMarginBandEUR?-Math.round(mid(x.addedMarginBandEUR)/50):Infinity,
 x.addedRevenueEUR===null?Infinity:-Math.round(x.addedRevenueEUR/50),x.stopIds.length];}
function decisive(a:ItineraryOption,b:ItineraryOption){const ak=rankingKeys(a),bk=rankingKeys(b);return ak.findIndex((v,i)=>v!==bk[i]);}
function compare(a:ItineraryOption,b:ItineraryOption){const i=decisive(a,b);return i<0?JSON.stringify([a.stopIds,a.addedJobIds]).localeCompare(JSON.stringify([b.stopIds,b.addedJobIds])):rankingKeys(a)[i]!<rankingKeys(b)[i]!?-1:1;}
export function proposeItineraries(plan:RoutePlan):ItinerarySearch {
 validateRoutePlan(plan);const result:ItinerarySearch={options:[],excluded:[],warnings:[],evaluated:0,truncated:false,externalRequests:0,optimalityGuaranteed:false};
 if(plan.jobs.filter(j=>j.included&&j.role==='MAIN').length!==1){result.warnings.push('Alege exact o comandă principală.');return result;}
 const base=activeRouteStops(plan).map(s=>s.id);if(base.length<2){result.warnings.push('Stabilește plecarea și întoarcerea / destinația finală.');return result;}
 const initial=option(plan,base,[]);if(!initial){result.warnings.push('Planul de bază are o incompatibilitate de capacitate, ordine sau interval de timp. Corectează-l întâi.');return result;}
 const proximity=(j:RouteJob)=>{const a=plan.stops.find(s=>s.id===j.pickupStopId),b=plan.stops.find(s=>s.id===j.deliveryStopId);if(!a||!b)return Infinity;const anchors=activeRouteStops(plan),nearest=(s:RouteStop)=>{const values=anchors.map(x=>airDistance(s,x));return values.some(v=>v===null)?Infinity:Math.min(...values as number[]);};return Math.round((nearest(a)+nearest(b))/50);};
 const available=plan.jobs.filter(j=>!j.included&&j.role==='ADDITION').sort((a,b)=>{const x=proximity(a),y=proximity(b);return x===y?a.id.localeCompare(b.id):x<y?-1:1;});
 const candidates=available.filter(j=>{if(!plan.stops.some(s=>s.id===j.pickupStopId)||!plan.stops.some(s=>s.id===j.deliveryStopId)){result.excluded.push({id:j.id,reason:'Lipsesc opririle; oferta rămâne neanalizată.'});return false;}return true;}).slice(0,12);
 if(available.length>12){result.truncated=true;result.warnings.push('Au fost analizate cel mult 12 oferte, preselectate după apropierea geometrică de opririle de bază când pozițiile sunt cunoscute; restul nu sunt respinse.');}
 let beam=[initial];const all=new Map<string,ItineraryOption>();const seen=new Set<string>();
 outer:for(let depth=0;depth<4;depth++){
  const next:ItineraryOption[]=[];
  for(const state of beam)for(const job of candidates){if(state.addedJobIds.includes(job.id))continue;
   for(const order of sequenceVariants(state.stopIds,job)){const added=[...state.addedJobIds,job.id].sort(),key=JSON.stringify([order,added]);if(seen.has(key))continue;seen.add(key);
    if(result.evaluated>=2400){result.truncated=true;break outer;}result.evaluated++;
    const proposal=option(plan,order,added);if(proposal){next.push(proposal);all.set(key,proposal);}
   }
  }
  if(!next.length)break;if(next.length>8)result.truncated=true;beam=next.sort(compare).slice(0,8);
 }
 const choices=[...all.values()].sort(compare),usedSets=new Set<string>();
 // Prefer different combinations, then fill remaining slots with different stop orders.
 for(const p of choices){const key=p.addedJobIds.join('|');if(usedSets.has(key))continue;usedSets.add(key);result.options.push(p);if(result.options.length===3)break;}
 for(const p of choices){if(result.options.length===3)break;if(!result.options.includes(p))result.options.push(p);}
 if(!result.options.length){result.options=[initial];result.warnings.push('Nu s-a găsit o completare compatibilă în căutarea limitată. Planul de bază este păstrat.');}
 for(let i=0;i<result.options.length;i++){const current=result.options[i]!,next=result.options[i+1];const d=next?decisive(current,next):-1;current.rankingNote=next?(d<0?'Criterii echivalente cu varianta următoare; ordinea este stabilă, fără avantaj demonstrat.':'Înaintea variantei următoare după criteriul: '+rankingLabels[d]+'. Valorile necunoscute nu sunt tratate ca zero.'):'Variantă alternativă în căutarea limitată; compară datele și condițiile înainte de alegere.';}
 result.warnings.push('Variante provizorii, fără apeluri TomTom. Verifică disponibilitatea, costurile și programul înainte de ofertare.','Căutare limitată: maximum 4 completări/variantă; nu garantează optimul global.','Ordine: program estimat, informații lipsă, așteptare, ocol orientativ, acoperire după descărcarea principală, apoi marjă și încasare. Programul necunoscut rămâne neverificat; riscurile detectate sunt evidențiate.');
 return result;
}
export function applyItinerary(plan:RoutePlan,proposal:ItineraryOption):RoutePlan {
 const current=option(plan,proposal.stopIds,proposal.addedJobIds);if(!current)throw Error('Varianta nu mai este compatibilă. Recalculează itinerariile.');
 const order=new Set(proposal.stopIds),added=new Set(proposal.addedJobIds);
 const result={...structuredClone(plan),routing:undefined,stops:[...proposal.stopIds.map(id=>plan.stops.find(s=>s.id===id)!),...plan.stops.filter(s=>!order.has(s.id))].map(s=>({...s,travelKm:null,travelMinutes:null})),jobs:plan.jobs.map(j=>({...j,included:j.included||added.has(j.id)}))};
 validateRoutePlan(result);return result;
}
