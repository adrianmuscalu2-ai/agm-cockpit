import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {basicLanguageCodes} from '../src/language-registry';
import {routeDiagnosticPatterns as patterns,routeDiagnosticCatalog as catalogs,translateRouteDiagnostic as translate,isKnownRouteDiagnostic} from '../src/application-access/transport-route-diagnostics.i18n';
import {emptyRoutePlan,exampleRoutePlan,newRouteJob,validateRoutePlan,evaluateRoutePlan,rankRouteAdditions,routingFingerprint,type RoutePlan} from '../src/application-access/transport-route-plan';
import {proposeItineraries} from '../src/application-access/transport-itinerary';

const out='../continuation/route-diagnostics';mkdirSync(out,{recursive:true});
const opaque='Private job $& {value} Berlin → Zürich <tag>\nDo not replace 25–50 / 99%';
const placeholders=(s:string)=>[...s.matchAll(/\{[a-zA-Z]+\}/g)].map(x=>x[0]).sort();
const criterion=patterns.find(x=>x.sourceId===50)!.source;
const sourceSample=(p:typeof patterns[number])=>p.source.replace('{criterion}',criterion).replace('{value}',()=>p.kind==='opaqueSuffix'?opaque:p.kind==='percent'?'25':'25–50');
let patternChecks=0;
for(const language of basicLanguageCodes){assert.equal(catalogs[language].length,69);for(let i=0;i<patterns.length;i++){
 const p=patterns[i]!,target=catalogs[language][i]!;assert.ok(target.trim());assert.deepEqual(placeholders(target),placeholders(p.source));assert.ok(!/\uFFFD/.test(target));
 const sample=sourceSample(p);assert.ok(isKnownRouteDiagnostic(sample),`unknown pattern ${p.sourceId}`);const actual=translate(sample,language);
 const expected=target.replace('{criterion}',()=>catalogs[language][patterns.findIndex(x=>x.sourceId===50)]!).replace('{value}',()=>p.kind==='opaqueSuffix'?opaque:p.kind==='percent'?'25':'25–50');assert.equal(actual,expected,`${language}:${p.sourceId}`);
 if(p.kind==='opaqueSuffix')assert.ok(actual.endsWith(opaque),'opaque private suffix must survive unchanged');
 if(language!=='ro')assert.notEqual(actual,sample,`${language}:${p.sourceId} untranslated`);patternChecks++;
 }
 for(const unknown of ['Private user text: Ora plecării nu este stabilită.','Unregistered diagnostic 99.25 km','',opaque])assert.equal(translate(unknown,language),unknown);
 const ranking=patterns.find(x=>x.kind==='ranking')!;const unknownRanking=ranking.source.replace('{criterion}',opaque);assert.equal(translate(unknownRanking,language),unknownRanking);
 const badPercent=patterns.find(x=>x.kind==='percent')!.source.replace('{value}','99');assert.equal(translate(badPercent,language),badPercent,'noncanonical percentage preserved');
}
const diagnostics=new Set<string>();const cases:{name:string;messages:number}[]=[];
function collect(name:string,p:RoutePlan){const before=JSON.stringify(p),start=diagnostics.size;
 try{const evaluation=evaluateRoutePlan(p);evaluation.issues.forEach(x=>diagnostics.add(x.message));rankRouteAdditions(p).forEach(x=>x.issues.forEach(i=>diagnostics.add(i.message)));const proposals=proposeItineraries(p);assert.equal(proposals.externalRequests,0);proposals.warnings.forEach(x=>diagnostics.add(x));proposals.excluded.forEach(x=>diagnostics.add(x.reason));for(const option of proposals.options){[...option.issues,...option.timeRisks,...option.reasons,option.rankingNote].filter(Boolean).forEach(x=>diagnostics.add(x));}}
 catch(e){assert.ok(e instanceof Error);diagnostics.add(e.message);}assert.equal(JSON.stringify(p),before,'domain evaluation must not be mutated by presentation');cases.push({name,messages:diagnostics.size-start});}
collect('empty',emptyRoutePlan());collect('example',exampleRoutePlan());
const complete=exampleRoutePlan();complete.stops.forEach((s,i)=>s.location={query:s.name,label:s.name,latitude:49+i/10,longitude:10+i/10});complete.jobs.forEach(j=>{j.additionalServiceMinutes=0;j.deliveryLatest='2030-01-01T10:00:00Z';});
collect('geographic-complete',complete);
let p=structuredClone(complete);p.jobs.forEach(j=>j.deliveryLatest='2020-01-01T10:00:00Z');collect('late',p);
p=structuredClone(complete);p.jobs[0]!.deliveryStopId=p.jobs[0]!.pickupStopId;collect('wrong-order',p);
p=structuredClone(complete);p.jobs[0]!.weightKg=90000;p.jobs[0]!.lengthM=29;collect('over-capacity-and-size',p);
p=structuredClone(complete);p.jobs[0]!.pickupStopId='unknown-stop';collect('missing-stops',p);
p=structuredClone(complete);p.jobs[0]!.weightKg=null;p.jobs[0]!.volumeM3=null;p.jobs[0]!.lengthM=null;p.jobs[0]!.deliveryLatest=null;p.stops[0]!.name='';p.stops[0]!.serviceMinutes=null;p.stops[0]!.travelMinutes=null;p.stops[0]!.travelKm=null;collect('unknown-data',p);
p=structuredClone(complete);p.routing={fingerprint:routingFingerprint(p),legs:[]};p.jobs[1]!.additionalServiceMinutes=null;collect('routing-and-extra-handling',p);
p=structuredClone(complete);p.departureAt=null;p.jobs[0]!.pickupEarliest='2028-01-01T10:00:00Z';collect('unknown-waiting',p);
p=structuredClone(complete);p.jobs.filter(j=>!j.included).forEach(j=>{j.revenueEUR=0;j.otherCostsEUR=1000;});collect('negative-margin',p);
p=structuredClone(complete);for(let n=0;n<14;n++)p.jobs.push({...newRouteJob('extra'+n),title:opaque+n,pickupStopId:n===0?'missing':'s3',deliveryStopId:'s4',weightKg:1,volumeM3:0.01,lengthM:0.1,widthM:0.1,heightM:0.1,additionalServiceMinutes:0,deliveryLatest:'2030-01-01T10:00:00Z',revenueEUR:n,otherCostsEUR:0});collect('bounded-search-and-ranking',p);
const invalids:((p:RoutePlan)=>void)[]=[p=>p.title='x'.repeat(181),p=>p.vehicle.payloadKg=-1,p=>p.otherOnboardKg=-1,p=>p.stops.push({...p.stops[0]!}),p=>(p.stops[0] as any).candidateOnly='no',p=>p.stops[0]!.location={query:'x',label:'x',latitude:91,longitude:0},p=>p.routing={fingerprint:'',legs:[{from:'a',to:'b',km:-1,minutes:1,provider:'x',fetchedAt:'x',validUntil:'x'}]},p=>p.jobs[0]!.id='',p=>p.jobs[0]!.additionalServiceMinutes=-1,p=>p.jobs[0]!.revenueEUR=-1,p=>p.jobs[0]!.lengthM=31,p=>p.jobs[0]!.source={platform:'x',reference:null,capturedAt:1,text:'x',importKey:'invalid'}];
for(let i=0;i<invalids.length;i++){p=exampleRoutePlan();invalids[i]!(p);assert.throws(()=>validateRoutePlan(p));collect('invalid-'+i,p);}
const unknown:string[]=[];for(const message of diagnostics){if(!isKnownRouteDiagnostic(message))unknown.push(message);for(const language of basicLanguageCodes){const before=message;const result=translate(message,language);assert.equal(message,before);assert.ok(result.trim());if(language!=='ro')assert.notEqual(result,message);}}
assert.deepEqual(unknown,[],'real domain outputs require an explicit mapping');
const baseline=JSON.parse(readFileSync(out+'/domain-preservation-baseline.json','utf8'));const preserved=Object.fromEntries(Object.entries(baseline).map(([name,hash])=>[name,createHash('sha256').update(readFileSync('apps/web/src/application-access/'+name)).digest('hex')===hash]));assert.ok(Object.values(preserved).every(Boolean));
writeFileSync(out+'/test-results.json',JSON.stringify({status:'PASS',patternChecks,domainCases:cases,distinctRealDiagnostics:diagnostics.size,all12ActualDomainOutputs:'PASS',unknownCanonicalOutputs:unknown,unknownFallback:'preserve source exactly; not translate arbitrary user data',domainFilesPreserved:preserved,semanticCertification:false},null,2));
console.log(`PASS ${patternChecks} locale-pattern checks, ${diagnostics.size} actual domain diagnostics, unchanged calculations and opaque values`);
