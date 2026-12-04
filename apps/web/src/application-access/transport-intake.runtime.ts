import {transportIntakeCopy} from './transport-intake-copy';
import {renderRoutePlanner,bindRoutePlanner} from './transport-route-plan.runtime';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {analyzeTransportCapture,transportScope,transportAnalysisRequest,type TransportCapture} from './transport-analysis';
const native=registerPlugin<{configure(o:{scope:string;enabled:boolean}):Promise<{enabled:boolean}>;takeContext(o:{scope:string}):Promise<TransportCapture>;acknowledge(o:{scope:string;capturedAt:number}):Promise<void>}>('AgmaTransport');
export function renderTransportIntake(language="ro"){
 const m=transportIntakeCopy(language);
 if(Capacitor.getPlatform()!=='android')return '';
 return `<section class="premium-module" data-transport-intake style="display:block;min-width:0"><div class="premium-module-content"><h2>${m.title}</h2><p>${m.hint}</p><button type="button" data-transport-enable>${m.enable}</button> <button type="button" data-transport-disable>${m.disable}</button> <button type="button" data-transport-refresh>${m.refresh}</button><p role="status" data-transport-status></p><div data-transport-results></div><button type="button" data-transport-clear>${m.clear}</button></div></section>${renderRoutePlanner(language)}`;
}
export function bindTransportIntake(root:HTMLElement,analyze?:(request:ReturnType<typeof transportAnalysisRequest>,signal:AbortSignal)=>Promise<string>,language="ro"){
 const m=transportIntakeCopy(language);
 const section=root.querySelector<HTMLElement>('[data-transport-intake]');if(!section)return {dispose(){}};
 const planner=bindRoutePlanner(root,language);
 const status=section.querySelector<HTMLElement>('[data-transport-status]')!,results=section.querySelector<HTMLElement>('[data-transport-results]')!;
 let disposed=false,busy=false,sourceVersion=0;let analysisAbort:AbortController|undefined;const timers:ReturnType<typeof setTimeout>[]=[];
 const analysisButton=document.createElement('button'),analysisResult=document.createElement('p');analysisButton.type='button';analysisButton.dataset.transportAnalyze='';analysisButton.textContent=m.analyze;analysisResult.dataset.transportAnalysis='';analysisResult.style.whiteSpace='pre-wrap';results.before(analysisButton,analysisResult);
 const analyzeRows=async()=>{if(!analyze||analysisAbort)return;const controller=new AbortController();analysisAbort=controller;analysisButton.disabled=true;try{const s=scope(),version=sourceVersion;analysisResult.textContent=m.analyzing;const text=await analyze(transportAnalysisRequest(read(s),planner.context()),controller.signal);if(!disposed&&scope()===s&&sourceVersion===version){analysisResult.textContent=text;localStorage.setItem(key(s)+':analysis',JSON.stringify({text,at:Date.now()}));}}catch(e){if(!disposed&&!controller.signal.aborted)analysisResult.textContent=m.analysisUnavailable;}finally{analysisAbort=undefined;analysisButton.disabled=false;}};
 analysisButton.addEventListener('click',analyzeRows);
 const scope=()=>transportScope(),key=(s:string)=>'agma.transport-intake.v1:'+s;
 function read(s:string):TransportCapture[]{try{const v=JSON.parse(localStorage.getItem(key(s))??'[]');return Array.isArray(v)?v.filter(c=>{try{analyzeTransportCapture(c);return true;}catch{return false;}}).slice(0,20):[];}catch{return [];}}
 function draw(){results.replaceChildren();for(const c of read(scope())){const a=analyzeTransportCapture(c),card=document.createElement('article');card.style.cssText='border-top:1px solid #63758b;padding:16px 0;overflow-wrap:anywhere';
  const title=document.createElement('h3');title.textContent=a.title.endsWith(" — context preluat")?a.platform+" — "+m.captured:a.title;card.append(title);
  const warnings=[...(c.truncated?[m.truncated]:[]),m.snapshot,m.mentions,...(c.packageName==='de.myhammer.myhammerpartner'?[m.feeCost]:[]),m.profit];
  const lines=[`${a.platform} · ${new Date(c.capturedAt).toLocaleString(language)} · ${m.reference}: ${a.reference??m.unknown}`,`${m.contactFee}: ${a.contactFee===null?m.unknown:a.contactFee.toLocaleString(language)+' EUR'}`,`${m.amounts}: ${a.amounts.join('; ')||m.unknown}`,`${m.distances}: ${a.distances.join('; ')||m.unknown}`,`${m.dates}: ${a.dates.join('; ')||m.unknown}`,...warnings,`${m.verify}: ${[m.income,m.costs,m.conditions].join('; ')}`];
  for(const line of lines){const p=document.createElement('p');p.textContent=line;card.append(p);}
  const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');summary.textContent=m.source;pre.textContent=a.text;pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:inherit';details.append(summary,pre);card.append(details);const add=document.createElement('button');add.type='button';add.dataset.transportAddToPlan='';add.textContent=m.prepare;add.addEventListener('click',()=>window.dispatchEvent(new CustomEvent('agma-route-add-source',{detail:c})));card.append(add);results.append(card);
 }}
 async function poll(manual=false){if(disposed||busy)return;busy=true;try{const s=scope(),c=await native.takeContext({scope:s});if(disposed||scope()!==s)return;
  if(c.status==='CAPTURED'){analyzeTransportCapture(c);const rows=read(s).filter(x=>x.packageName!==c.packageName||x.text!==c.text);localStorage.setItem(key(s),JSON.stringify([c,...rows].slice(0,20)));sourceVersion++;analysisAbort?.abort();localStorage.removeItem(key(s)+':analysis');analysisResult.textContent=m.newData;await native.acknowledge({scope:s,capturedAt:c.capturedAt});if(disposed||scope()!==s)return;draw();status.textContent=m.complete;window.dispatchEvent(new CustomEvent('agma-space-open',{detail:'offers'}));section?.scrollIntoView({block:'start'});}
  else if(c.status==='NO_TEXT_PROVIDED')status.textContent=m.noText;
  else if(manual)status.textContent=m.noNew;
 }catch(e){if(!disposed)status.textContent=m.captureUnavailable;}finally{busy=false;}}
 async function configure(enabled:boolean){try{const s=scope();await native.configure({scope:s,enabled});localStorage.setItem(key(s)+':enabled',String(enabled));status.textContent=enabled?m.enabled:m.disabled;}catch(e){status.textContent=m.configurationUnavailable;}}
 const enable=()=>{void configure(true);},disable=()=>{void configure(false);},refresh=()=>{void poll(true);},clear=()=>{sourceVersion++;analysisAbort?.abort();localStorage.removeItem(key(scope()));localStorage.removeItem(key(scope())+':analysis');analysisResult.textContent='';draw();status.textContent=m.cleared;};
 const resume=()=>{void poll();timers.push(setTimeout(()=>void poll(),1600));};
 const bindings:Array<[string,()=>void]>=[['enable',enable],['disable',disable],['refresh',refresh],['clear',clear]];
 for(const [name,fn] of bindings)section.querySelector(`[data-transport-${name}]`)?.addEventListener('click',fn);
 const planChanged=()=>{sourceVersion++;analysisAbort?.abort();localStorage.removeItem(key(scope())+':analysis');analysisResult.textContent=m.planChanged;};
 window.addEventListener('agma-route-plan-changed',planChanged);
 window.addEventListener('agm-native-resume',resume);
 try{draw();const s=scope();const saved=JSON.parse(localStorage.getItem(key(s)+':analysis')??'null');if(saved&&typeof saved.text==='string')analysisResult.textContent=m.analysisFrom+' '+new Date(saved.at).toLocaleString(language)+'\n'+saved.text;void native.configure({scope:s,enabled:localStorage.getItem(key(s)+':enabled')==='true'}).then(()=>poll()).catch(()=>{});}catch{status.textContent=m.signIn;}
 return {dispose(){planner.dispose();disposed=true;window.removeEventListener('agma-route-plan-changed',planChanged);analysisAbort?.abort();timers.forEach(clearTimeout);window.removeEventListener('agm-native-resume',resume);analysisButton.removeEventListener('click',analyzeRows);for(const [name,fn] of bindings)section.querySelector(`[data-transport-${name}]`)?.removeEventListener('click',fn);}};
}
