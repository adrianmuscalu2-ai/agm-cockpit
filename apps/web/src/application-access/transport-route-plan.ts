export type RoutingLocation={query:string;label:string;latitude:number;longitude:number};
export type RoutingLeg={from:string;to:string;km:number;minutes:number;provider:string;fetchedAt:string;validUntil:string};
export type RouteStop = {id:string;name:string;candidateOnly?:boolean;location?:RoutingLocation;travelKm:number|null;travelMinutes:number|null;serviceMinutes:number|null};
export type RouteJob = {
 id:string;title:string;role:'MAIN'|'ADDITION';included:boolean;commercialStatus:'CONFIRMED'|'PROPOSED';
 pickupStopId:string;deliveryStopId:string;weightKg:number|null;volumeM3:number|null;
 lengthM:number|null;widthM:number|null;heightM:number|null;rotationAllowed:boolean;
 pickupEarliest:string|null;deliveryLatest:string|null;revenueEUR:number|null;
 detourKm:number|null;extraMinutes:number|null;otherCostsEUR:number|null;additionalServiceMinutes?:number|null;
 source?:{platform:string;reference:string|null;capturedAt:number;text:string;importKey?:string};
};
export type RoutePlan = {
 version:1;mode:'DRAFT'|'EXAMPLE';title:string;departureAt:string|null;timeZone:string;
 vehicle:{payloadKg:number|null;volumeM3:number|null;lengthM:number|null;widthM:number|null;heightM:number|null;equipmentKg:number|null;profileRecordId?:string};
 otherOnboardKg:number|null;otherOnboardM3:number|null;costPerKmEUR:number|null;costPerHourEUR:number|null;
 stops:RouteStop[];jobs:RouteJob[];routing?:{fingerprint:string;legs:RoutingLeg[]};
};
export type PlanIssue={severity:'BLOCK'|'MISSING';message:string;jobId?:string;stopId?:string};
export type CapacityPoint={stopId:string;stopName:string;phase:'AFTER_UNLOAD'|'AFTER_LOAD';jobIds:string[];knownKg:number;knownM3:number;remainingKg:number|null;remainingM3:number|null;overloaded:boolean;arrivalAt:string|null;departureAt:string|null};
export type RouteEvaluation={status:'BLOCKED'|'INCOMPLETE'|'NUMERICALLY_COMPATIBLE';issues:PlanIssue[];points:CapacityPoint[];confirmedRevenueEUR:number|null;proposedRevenueEUR:number|null;routeKm:number|null;arrivalAtEnd:string|null;physicalFitCertified:false};
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const optional=(v:unknown,max:number)=>v===null||(finite(v)&&(v as number)<=max);
const date=(v:unknown)=>v===null||(typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v)));
const bounded=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max;
export function validateRoutePlan(value:unknown):asserts value is RoutePlan {
 const p=value as RoutePlan;
 if(!p||p.version!==1||!['DRAFT','EXAMPLE'].includes(p.mode)||!bounded(p.title,180)||!date(p.departureAt)||!bounded(p.timeZone,80)||!p.vehicle||!Array.isArray(p.stops)||p.stops.length>30||!Array.isArray(p.jobs)||p.jobs.length>40)throw Error('Plan invalid sau prea mare.');
 for(const [key,max] of Object.entries({payloadKg:100000,volumeM3:1000,lengthM:30,widthM:10,heightM:10,equipmentKg:100000}))if(!optional(p.vehicle[key as keyof RoutePlan['vehicle']],max))throw Error('Valoare invalidă în profilul vehiculului.');
 for(const key of ['otherOnboardKg','otherOnboardM3','costPerKmEUR','costPerHourEUR'] as const)if(!optional(p[key],100000))throw Error('Încărcătură inițială sau cost invalid.');
 const ids=new Set<string>();for(const s of p.stops){if(!bounded(s.id,100)||!s.id||ids.has(s.id)||!bounded(s.name,180)||!optional(s.travelKm,2000000)||!optional(s.travelMinutes,100000)||!optional(s.serviceMinutes,2000000))throw Error('Oprire invalidă sau duplicată.');ids.add(s.id);}
 for(const s of p.stops){if(s.candidateOnly!==undefined&&typeof s.candidateOnly!=='boolean')throw Error('Oprire opțională invalidă.');if(s.location&&(!bounded(s.location.query,180)||!bounded(s.location.label,400)||!Number.isFinite(s.location.latitude)||Math.abs(s.location.latitude)>90||!Number.isFinite(s.location.longitude)||Math.abs(s.location.longitude)>180))throw Error('Coordonate invalide.');}
 if(p.routing&&(!bounded(p.routing.fingerprint,20000)||!Array.isArray(p.routing.legs)||p.routing.legs.length>400||p.routing.legs.some(l=>!bounded(l.from,100)||!bounded(l.to,100)||!finite(l.km)||l.km>2000000||!finite(l.minutes)||l.minutes>100000||!bounded(l.provider,80)||typeof l.validUntil!=='string'||!Number.isFinite(Date.parse(l.validUntil))||typeof l.fetchedAt!=='string'||!Number.isFinite(Date.parse(l.fetchedAt)))))throw Error('Rezultat de rutare invalid.');
 const jobs=new Set<string>();for(const j of p.jobs){if(!bounded(j.id,100)||!j.id||jobs.has(j.id)||!bounded(j.title,180)||!['MAIN','ADDITION'].includes(j.role)||!['CONFIRMED','PROPOSED'].includes(j.commercialStatus)||typeof j.included!=='boolean'||typeof j.rotationAllowed!=='boolean'||!bounded(j.pickupStopId,100)||!bounded(j.deliveryStopId,100)||!date(j.pickupEarliest)||!date(j.deliveryLatest))throw Error('Comandă invalidă.');jobs.add(j.id);if(j.additionalServiceMinutes!==undefined&&!optional(j.additionalServiceMinutes,100000))throw Error('Durată suplimentară invalidă.');
  for(const key of ['weightKg','volumeM3','revenueEUR','detourKm','extraMinutes','otherCostsEUR'] as const)if(!optional(j[key],1000000))throw Error('Valoare invalidă în comandă.');
  for(const key of ['lengthM','widthM','heightM'] as const)if(!optional(j[key],30))throw Error('Dimensiune invalidă.');
  if(j.source&&(!bounded(j.source.platform,80)||!(j.source.reference===null||bounded(j.source.reference,100))||!finite(j.source.capturedAt)||!bounded(j.source.text,3000)||(j.source.importKey!==undefined&&!/^[a-f0-9]{64}$/.test(j.source.importKey))))throw Error('Sursă de comandă invalidă.');
 }
}
export function emptyRoutePlan():RoutePlan{return {version:1,mode:'DRAFT',title:'',departureAt:null,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,vehicle:{payloadKg:null,volumeM3:null,lengthM:null,widthM:null,heightM:null,equipmentKg:null},otherOnboardKg:null,otherOnboardM3:null,costPerKmEUR:null,costPerHourEUR:null,stops:[],jobs:[]};}
export function newRouteJob(id:string):RouteJob{return {id,title:'',role:'ADDITION',included:false,commercialStatus:'PROPOSED',pickupStopId:'',deliveryStopId:'',weightKg:null,volumeM3:null,lengthM:null,widthM:null,heightM:null,rotationAllowed:false,pickupEarliest:null,deliveryLatest:null,revenueEUR:null,detourKm:null,extraMinutes:null,otherCostsEUR:null,additionalServiceMinutes:null};}
export function incrementalMargin(plan:RoutePlan,job:RouteJob):number|null {
 const terms=[job.revenueEUR,job.detourKm,job.extraMinutes,job.otherCostsEUR,plan.costPerKmEUR,plan.costPerHourEUR];
 if(terms.some(x=>x===null))return null;
 return Math.round((job.revenueEUR!-job.detourKm!*plan.costPerKmEUR!-job.extraMinutes!/60*plan.costPerHourEUR!-job.otherCostsEUR!)*100)/100;
}
export function routingFingerprint(p:RoutePlan){return JSON.stringify(p.stops.map(s=>[s.id,s.name,s.candidateOnly??false,s.location?[s.location.query,s.location.label,s.location.latitude,s.location.longitude]:null]));}
export function activeRouteStops(p:RoutePlan){const used=new Set(p.jobs.filter(j=>j.included).flatMap(j=>[j.pickupStopId,j.deliveryStopId]));return p.stops.filter(s=>!s.candidateOnly||used.has(s.id));}
export function resolvedRoutePlan(p:RoutePlan):RoutePlan {
 const stops=activeRouteStops(p).map(s=>({...s}));
 if(p.routing){const current=p.routing.fingerprint===routingFingerprint(p);for(let i=0;i<stops.length-1;i++){const a=stops[i]!,b=stops[i+1]!;const leg=current?p.routing.legs.find(l=>l.from===a.id&&l.to===b.id&&Date.parse(l.validUntil)>Date.now()):undefined;a.travelKm=leg?.km??null;a.travelMinutes=leg?.minutes??null;}}
 return {...p,stops};
}
export function evaluateRoutePlan(plan:RoutePlan):RouteEvaluation {
 validateRoutePlan(plan);plan=resolvedRoutePlan(plan);const issues:PlanIssue[]=[],points:CapacityPoint[]=[],selected=plan.jobs.filter(j=>j.included);
 const issue=(severity:PlanIssue['severity'],message:string,jobId?:string,stopId?:string)=>issues.push({severity,message,jobId,stopId});
 if(plan.stops.length<2)issue('MISSING','Adaugă cel puțin două opriri.');
 if(selected.filter(j=>j.role==='MAIN').length!==1)issue('MISSING','Selectează exact o comandă principală.');
 if(!plan.departureAt)issue('MISSING','Ora plecării nu este stabilită.');
 for(const s of plan.stops)if(!s.name.trim())issue('MISSING','Completează numele opririi.',undefined,s.id);
 if(plan.vehicle.payloadKg===null||plan.vehicle.volumeM3===null)issue('MISSING','Capacitatea vehiculului nu este completă.');
 if(plan.vehicle.equipmentKg===null)issue('MISSING','Greutatea echipamentelor nu este cunoscută.');
 if(plan.otherOnboardKg===null||plan.otherOnboardM3===null)issue('MISSING','Confirmă încărcătura deja la bord, în afara comenzilor din plan; introdu 0 dacă nu există.');
 const usable:RouteJob[]=[];
 for(const j of selected){const a=plan.stops.findIndex(s=>s.id===j.pickupStopId),b=plan.stops.findIndex(s=>s.id===j.deliveryStopId);
  if(a<0||b<0){issue('MISSING','Alege opririle de încărcare și descărcare.',j.id);continue;}
  if(a>=b){issue('BLOCK','Descărcarea trebuie să urmeze încărcării.',j.id);continue;}usable.push(j);
  if(j.weightKg===null||j.volumeM3===null)issue('MISSING','Lipsesc masa sau volumul mărfii.',j.id);
  const dims=[j.lengthM,j.widthM,j.heightM],bay=[plan.vehicle.lengthM,plan.vehicle.widthM,plan.vehicle.heightM];
  if([...dims,...bay].some(x=>x===null))issue('MISSING','Dimensiunile mărfii sau compartimentului sunt incomplete.',j.id);
  else {const [l,w,h]=dims as number[];const permutations=j.rotationAllowed?[[l,w,h],[l,h,w],[w,l,h],[w,h,l],[h,l,w],[h,w,l]]:[[l,w,h]];if(!permutations.some(d=>d.every((v,i)=>v!<=bay[i]!)))issue('BLOCK','Dimensiunile depășesc compartimentul în orientările permise.',j.id);}
  if(!j.deliveryLatest)issue('MISSING','Lipsește ultima oră permisă de sosire la descărcare.',j.id);
 }
 let aboard:RouteJob[]=[],time=plan.departureAt?Date.parse(plan.departureAt):null,totalKm:number|null=0;
 const snapshot=(s:RouteStop,phase:CapacityPoint['phase'],arrival:number|null,departure:number|null)=>{
  const knownKg=(plan.vehicle.equipmentKg??0)+(plan.otherOnboardKg??0)+aboard.reduce((sum,j)=>sum+(j.weightKg??0),0),knownM3=(plan.otherOnboardM3??0)+aboard.reduce((sum,j)=>sum+(j.volumeM3??0),0);
  const kgKnown=plan.vehicle.equipmentKg!==null&&plan.otherOnboardKg!==null&&aboard.every(j=>j.weightKg!==null),m3Known=plan.otherOnboardM3!==null&&aboard.every(j=>j.volumeM3!==null);
  const overloaded=(plan.vehicle.payloadKg!==null&&knownKg>plan.vehicle.payloadKg+1e-8)||(plan.vehicle.volumeM3!==null&&knownM3>plan.vehicle.volumeM3+1e-8);
  if(overloaded)issue('BLOCK','Capacitate depășită la această oprire.',undefined,s.id);
  points.push({stopId:s.id,stopName:s.name,phase,jobIds:aboard.map(j=>j.id),knownKg,knownM3,remainingKg:kgKnown&&plan.vehicle.payloadKg!==null?plan.vehicle.payloadKg-knownKg:null,remainingM3:m3Known&&plan.vehicle.volumeM3!==null?Math.round((plan.vehicle.volumeM3-knownM3)*1000)/1000:null,overloaded,arrivalAt:arrival===null?null:new Date(arrival).toISOString(),departureAt:departure===null?null:new Date(departure).toISOString()});
 };
 for(let i=0;i<plan.stops.length;i++){const s=plan.stops[i]!,arrival=time;
  const deliveries=aboard.filter(j=>j.deliveryStopId===s.id);
  for(const j of deliveries)if(time!==null&&j.deliveryLatest&&time>Date.parse(j.deliveryLatest))issue('BLOCK','Sosirea la descărcare depășește termenul.',j.id,s.id);
  aboard=aboard.filter(j=>j.deliveryStopId!==s.id);snapshot(s,'AFTER_UNLOAD',arrival,null);
  const pickups=usable.filter(j=>j.pickupStopId===s.id);
  for(const j of pickups)if(time!==null&&j.pickupEarliest)time=Math.max(time,Date.parse(j.pickupEarliest));
  if(plan.routing)for(const j of pickups.filter(j=>j.role==='ADDITION')){if(j.additionalServiceMinutes==null){issue('MISSING','Confirmă minutele suplimentare de operare neincluse în opriri (0 dacă sunt deja incluse).',j.id,s.id);time=null;}else if(time!==null)time+=j.additionalServiceMinutes*60000;}
  aboard.push(...pickups);
  if(s.serviceMinutes===null){issue('MISSING','Durata operațiunilor la oprire este necunoscută.',undefined,s.id);time=null;}else if(time!==null)time+=s.serviceMinutes*60000;
  snapshot(s,'AFTER_LOAD',arrival,time);
  if(i<plan.stops.length-1){if(s.travelMinutes===null){issue('MISSING','Lipsește timpul până la următoarea oprire.',undefined,s.id);time=null;}else if(time!==null)time+=s.travelMinutes*60000;
   if(s.travelKm===null){totalKm=null;issue('MISSING','Lipsește distanța până la următoarea oprire.',undefined,s.id);}else if(totalKm!==null)totalKm+=s.travelKm;
  }
 }
 const revenue=(status:RouteJob['commercialStatus'])=>{const rows=selected.filter(j=>j.commercialStatus===status);return rows.some(j=>j.revenueEUR===null)?null:rows.reduce((sum,j)=>sum+j.revenueEUR!,0);};
 return {status:issues.some(x=>x.severity==='BLOCK')?'BLOCKED':issues.length?'INCOMPLETE':'NUMERICALLY_COMPATIBLE',issues,points,confirmedRevenueEUR:revenue('CONFIRMED'),proposedRevenueEUR:revenue('PROPOSED'),routeKm:totalKm,arrivalAtEnd:time===null?null:new Date(time).toISOString(),physicalFitCertified:false};
}
export function rankRouteAdditions(plan:RoutePlan){
 return plan.jobs.filter(j=>j.role==='ADDITION'&&!j.included).map(job=>{
  if(plan.routing){const candidate={...plan,jobs:plan.jobs.map(j=>j.id===job.id?{...j,included:true}:j)},base=evaluateRoutePlan(plan),evaluation=evaluateRoutePlan(candidate);const detourKm=base.routeKm===null||evaluation.routeKm===null?null:Math.max(0,evaluation.routeKm-base.routeKm);const extraMinutes=base.arrivalAtEnd===null||evaluation.arrivalAtEnd===null?null:Math.max(0,(Date.parse(evaluation.arrivalAtEnd)-Date.parse(base.arrivalAtEnd))/60000);return {id:job.id,title:job.title,marginEUR:incrementalMargin(plan,{...job,detourKm,extraMinutes}),status:evaluation.status,issues:evaluation.issues,detourKm,extraMinutes};}
  // Candidate delays are conservatively applied at pickup, before any subsequent delivery.
  const stops=plan.stops.map(s=>s.id===job.pickupStopId?{...s,serviceMinutes:s.serviceMinutes===null||job.extraMinutes===null?null:s.serviceMinutes+job.extraMinutes,travelKm:s.travelKm===null||job.detourKm===null?null:s.travelKm+job.detourKm}:s);
  let evaluation:RouteEvaluation;try{evaluation=evaluateRoutePlan({...plan,stops,jobs:plan.jobs.map(j=>j.id===job.id?{...j,included:true}:j)});}catch{ return {id:job.id,title:job.title,marginEUR:incrementalMargin(plan,job),status:'INCOMPLETE' as const,issues:[{severity:'MISSING' as const,message:'Estimarea cumulata depaseste limitele de calcul.',jobId:job.id}]};}
  return {id:job.id,title:job.title,marginEUR:incrementalMargin(plan,job),status:evaluation.status,issues:evaluation.issues};
 }).sort((a,b)=>{const rank={NUMERICALLY_COMPATIBLE:0,INCOMPLETE:1,BLOCKED:2};return rank[a.status]-rank[b.status]||(b.marginEUR??-Infinity)-(a.marginEUR??-Infinity)||a.id.localeCompare(b.id);});
}
export function exampleRoutePlan():RoutePlan {
 const p=emptyRoutePlan();p.mode='EXAMPLE';p.title='EXEMPLU FICTIV — Heilbronn–Berlin–Regensburg–Heilbronn';p.departureAt='2026-12-03T05:00:00+01:00';p.timeZone='Europe/Berlin';p.vehicle={payloadKg:1200,volumeM3:8,lengthM:2.54,widthM:1.8,heightM:1.9,equipmentKg:0};p.otherOnboardKg=0;p.otherOnboardM3=0;p.costPerKmEUR=0.35;p.costPerHourEUR=20;
 p.stops=['Heilbronn','Descărcare 1 / încărcare suplimentară','Descărcare 2','Berlin','Regensburg','Heilbronn — retur'].map((name,i)=>({id:'s'+i,name,travelKm:i===5?null:100,travelMinutes:i===5?null:90,serviceMinutes:20}));
 const job=(id:string,title:string,a:number,b:number,kg:number,m3:number,role:RouteJob['role'],included=true):RouteJob=>({...newRouteJob(id),title,pickupStopId:'s'+a,deliveryStopId:'s'+b,weightKg:kg,volumeM3:m3,lengthM:1,widthM:1,heightM:1,role,included,commercialStatus:role==='MAIN'?'CONFIRMED':'PROPOSED',deliveryLatest:'2026-12-04T22:00:00+01:00',revenueEUR:role==='MAIN'?1000:150,detourKm:10,extraMinutes:30,otherCostsEUR:0});
 p.jobs=[job('main','Comandă principală fictivă',0,3,600,4,'MAIN'),job('a','Completare fictivă — descărcare 1',0,1,200,2,'ADDITION'),job('b','Completare fictivă — descărcare 2',0,2,100,1,'ADDITION'),job('c','Completare fictivă — încărcare pe traseu',1,3,300,2,'ADDITION'),job('d','Candidat fictiv Berlin–Regensburg',3,4,500,5,'ADDITION',false)];return p;
}
