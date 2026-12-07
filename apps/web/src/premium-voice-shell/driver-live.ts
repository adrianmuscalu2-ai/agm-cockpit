import {authenticatedApiFetch} from '../authenticated-api';
import {transportScope} from '../application-access/transport-analysis';
import {basicLanguageRegistry,type BasicLanguageCode} from '../language-registry';
import {driverLiveCopy,driverLiveFormat} from './driver-live.i18n';

type Place={label:string;coordinates:{latitude:number;longitude:number}};
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const INTERVAL=3*60_000;
let selectedRoute:{owner:string;origin:Place;destination:Place}|undefined;
const routeIntent:Record<BasicLanguageCode,{traffic:string[];route:string[]}>= {
 ro:{traffic:['trafic','traficul'],route:['traseul meu','ruta mea','traseul ales','ruta aleasă']},
 de:{traffic:['Verkehr','Verkehrslage','Stau'],route:['meine Route','meiner Route','gewählte Route','gewählten Route']},
 en:{traffic:['traffic'],route:['my route','selected route']},
 fr:{traffic:['trafic','circulation'],route:['mon trajet','mon itinéraire','trajet choisi','itinéraire choisi','itinéraire sélectionné']},
 nl:{traffic:['verkeer','files'],route:['mijn route','gekozen route']},
 ru:{traffic:['трафик','дорожная обстановка','пробки'],route:['моём маршруте','мой маршрут','выбранном маршруте','выбранный маршрут']},
 pl:{traffic:['ruch','ruchu','korki'],route:['mojej trasie','moja trasa','wybranej trasie']},
 tr:{traffic:['trafik','trafiği'],route:['rotamda','rotam','seçilen rotada','seçtiğim rotada']},
 sq:{traffic:['trafiku','trafikun','trafik'],route:['itinerarin tim','rrugën time','itinerarin e zgjedhur']},
 it:{traffic:['traffico'],route:['mio percorso','mia rotta','percorso scelto','percorso selezionato']},
 es:{traffic:['tráfico','tránsito'],route:['mi ruta','ruta elegida','ruta seleccionada']},
 sv:{traffic:['trafik','trafiken','köer'],route:['min rutt','min väg','valda rutten','vald rutt']}
};
const normalizeIntent=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function isSelectedRouteTrafficQuestion(text:string,language?:BasicLanguageCode){
 const value=normalizeIntent(text);
 const contains=(phrase:string)=>new RegExp(`(?:^|[^\\p{L}\\p{N}])${normalizeIntent(phrase).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?:$|[^\\p{L}\\p{N}])`,'u').test(value);
 return (language?[routeIntent[language]]:Object.values(routeIntent)).some(intent=>intent.traffic.some(contains)&&intent.route.some(contains));
}
export function driverRouteForQuestion(text:string,language?:BasicLanguageCode){
 if(!selectedRoute||!isSelectedRouteTrafficQuestion(text,language))return undefined;
 try{if(selectedRoute.owner!==transportScope())return undefined;}catch{return undefined;}
 return {origin:{...selectedRoute.origin.coordinates},destination:{...selectedRoute.destination.coordinates},routeAware:true};
}
export function renderDriverLive(language:BasicLanguageCode='ro'){const copy=driverLiveCopy[language];return `<section class="agma-space-card" data-driver-live><h2>${esc(copy.title)}</h2><p>${esc(copy.description)}</p><form data-live-search><label>${esc(copy.query)}<input data-live-query maxlength="400" required autocomplete="off" style="box-sizing:border-box;width:100%;padding:12px;font:inherit"></label><button class="agma-space-secondary" type="submit">${esc(copy.search)}</button></form><p data-live-status role="status"></p><div data-live-places></div><p data-live-route>${esc(copy.unselectedRoute)}</p><p>${esc(copy.questionHint)}</p><button class="agma-space-primary" type="button" data-live-check>${esc(copy.check)}</button> <button class="agma-space-secondary" type="button" data-live-watch>${esc(copy.startWatch)}</button><p data-live-watch-status>${esc(copy.stopped)}</p><p class="agma-space-muted">${esc(copy.monitorHint)}</p><div data-live-traffic role="status"></div><p data-live-alert role="alert"></p><p class="agma-space-muted">${esc(copy.limitation)}</p></section>`;}
export function bindDriverLive(root:HTMLElement,language:BasicLanguageCode='ro'){
 const copy=driverLiveCopy[language],locale=basicLanguageRegistry[language].speechLocale;
 const localizedError=(error:unknown,fallback:string)=>error instanceof Error&&Object.values(copy).includes(error.message)?error.message:fallback;
 const panel=root.querySelector<HTMLElement>('[data-driver-live]');if(!panel)return {dispose(){}};
 const owner=transportScope();let disposed=false,sequence=0,busy=false,watch=false,checks=0,watchUntil=0,lastDelay:number|null=null,timer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|undefined;
 let places:Place[]=[],origin:Place|undefined,destination:Place|undefined;
 const find=<T extends HTMLElement=HTMLElement>(s:string)=>panel.querySelector<T>(s)!;
 const status=find('[data-live-status]'),traffic=find('[data-live-traffic]'),alert=find('[data-live-alert]'),watchStatus=find('[data-live-watch-status]');
 const active=()=>{try{return !disposed&&transportScope()===owner;}catch{return false;}};
 const visible=()=>active()&&!document.hidden&&!panel.closest('[hidden]');
 function stop(message=copy.stopped) {watch=false;clearTimeout(timer);timer=undefined;watchStatus.textContent=message;find('[data-live-watch]').textContent=copy.startWatch;}
 function clearRequest(){sequence++;controller?.abort();controller=undefined;busy=false;}
 function routeChanged(){selectedRoute=origin&&destination?{owner,origin,destination}:undefined;stop();clearRequest();lastDelay=null;traffic.textContent='';alert.textContent='';find('[data-live-route]').textContent=driverLiveFormat(copy.route,{origin:origin?.label??copy.unselected,destination:destination?.label??copy.unselected});}
 async function request(path:string,body:unknown){controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),20_000);try{const r=await authenticatedApiFetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});if(!r.ok)throw Error(copy.serviceUnavailable);const envelope=await r.json();return envelope.data;}finally{clearTimeout(timeout);}}
 function fresh(result:any,type:string){const d=result?.data;return ['LIVE','CACHE'].includes(result?.mode)&&d?.contractType===type&&d.freshness==='LIVE'&&Number.isFinite(Date.parse(d.timestamp))&&Date.parse(d.validUntil)>Date.now();}
 function place(value:any):value is Place{return typeof value?.label==='string'&&value.label.length>0&&Number.isFinite(value.coordinates?.latitude)&&Math.abs(value.coordinates.latitude)<=90&&Number.isFinite(value.coordinates?.longitude)&&Math.abs(value.coordinates.longitude)<=180;}
 async function search(event:Event){event.preventDefault();if(!visible()||busy)return;const query=find<HTMLInputElement>('[data-live-query]').value.trim();if(!query)return;stop();const seq=++sequence;busy=true;places=[];find('[data-live-places]').textContent='';status.textContent=copy.searching;try{const result=await request('/live-adapters/geocoding',{query,searchPlaces:true});if(!visible()||seq!==sequence)return;if(!fresh(result,'GeocodingResult'))throw Error(copy.noFreshAddress);const d=result.data;places=[d.normalizedLocation,...(Array.isArray(d.alternatives)?d.alternatives:[])].filter(place).slice(0,5);if(!places.length)throw Error(copy.noAddress);status.textContent=driverLiveFormat(copy.searchResults,{count:places.length,provider:String(d.provider),checked:new Date(d.timestamp).toLocaleString(locale)});find('[data-live-places]').innerHTML=places.map((p,i)=>`<article><p>${esc(p.label)}</p><button type="button" class="agma-space-secondary" data-live-origin="${i}">${esc(copy.origin)}</button> <button type="button" class="agma-space-secondary" data-live-destination="${i}">${esc(copy.destination)}</button></article>`).join('');}catch(e){if(visible()&&seq===sequence)status.textContent=localizedError(e,copy.addressUnavailable);}finally{if(seq===sequence)busy=false;}}
 async function check(){if(!visible()||busy)return;if(!origin||!destination){status.textContent=copy.selectRoute;stop();return;}const seq=++sequence;busy=true;traffic.textContent=copy.checking;alert.textContent='';try{const result=await request('/live-adapters/traffic',{origin:origin.coordinates,destination:destination.coordinates,routeAware:true});if(!visible()||seq!==sequence)return;const d=result?.data;if(!fresh(result,'TrafficSnapshot')||d.coverage!=='ROUTE'||!Number.isFinite(d.delayMinutes)||d.delayMinutes<0)throw Error(copy.trafficUnverified);traffic.textContent=driverLiveFormat(copy.trafficResult,{delay:d.delayMinutes,provider:String(d.provider),checked:new Date(d.timestamp).toLocaleString(locale),validUntil:new Date(d.validUntil).toLocaleTimeString(locale)});if(d.delayMinutes>=5&&(lastDelay===null||d.delayMinutes>lastDelay))alert.textContent=driverLiveFormat(copy.delayAlert,{delay:d.delayMinutes});lastDelay=d.delayMinutes;checks++;if(watch){if(checks>=20)stop(copy.sessionEnded);else{watchStatus.textContent=copy.watchActive;timer=setTimeout(()=>{if(visible())void check();else stop(copy.notVisible);},INTERVAL);}}}catch(e){if(visible()&&seq===sequence){traffic.textContent=localizedError(e,copy.trafficUnavailable);stop(copy.checkFailed);}}finally{if(seq===sequence)busy=false;}}
 const click=(e:Event)=>{const b=(e.target as HTMLElement).closest<HTMLElement>('button');if(!b||!visible())return;if(b.dataset.liveOrigin!==undefined){origin=places[Number(b.dataset.liveOrigin)];routeChanged();}else if(b.dataset.liveDestination!==undefined){destination=places[Number(b.dataset.liveDestination)];routeChanged();}else if(b.hasAttribute('data-live-check')){if(!busy){stop();void check();}}else if(b.hasAttribute('data-live-watch')){if(watch){stop();clearRequest();traffic.textContent=copy.stoppedManual;}else if(!busy){checks=0;watchUntil=Date.now()+60*60_000;lastDelay=null;watch=true;find('[data-live-watch]').textContent=copy.stopWatch;void check();}}};
 const hidden=()=>{if(!visible()){if(watch||busy){stop(copy.inactive);clearRequest();}if(!active()){if(selectedRoute?.owner===owner)selectedRoute=undefined;origin=destination=undefined;places=[];status.textContent='';find<HTMLInputElement>('[data-live-query]').value='';panel.querySelectorAll('[data-live-places],[data-live-traffic],[data-live-route],[data-live-alert]').forEach(e=>e.textContent='');}}};
 const observer=new MutationObserver(hidden);observer.observe(root,{attributes:true,subtree:true,attributeFilter:['hidden']});
 const guard=setInterval(()=>{hidden();if(watch&&Date.now()>=watchUntil){stop(copy.sessionEnded);clearRequest();}},1000);
 find('[data-live-search]').addEventListener('submit',search);panel.addEventListener('click',click);document.addEventListener('visibilitychange',hidden);
 return {dispose(){if(selectedRoute?.owner===owner)selectedRoute=undefined;stop();clearRequest();disposed=true;clearInterval(guard);observer.disconnect();find('[data-live-search]').removeEventListener('submit',search);panel.removeEventListener('click',click);document.removeEventListener('visibilitychange',hidden);}};
}
