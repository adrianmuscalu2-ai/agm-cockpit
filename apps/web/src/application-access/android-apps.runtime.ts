import {androidAppsCopy} from './android-apps-copy';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {classifyApplication} from './application-access.policy';
import {appRouteActions,readAppPreferences,saveAppPreference,type AndroidAppRoutes} from './android-app-preferences';
const native=registerPlugin<{discoverActionTargets():Promise<AndroidAppRoutes>}>('AgmCapability');
export function renderAndroidApps(language:string){
 if(Capacitor.getPlatform()!=='android')return '';
 const m=androidAppsCopy(language);return `<style>[data-android-apps].premium-module{display:block;min-width:0}[data-android-apps] label{display:grid;gap:8px;margin:16px 0;min-width:0}[data-android-apps] select{width:100%;max-width:100%;min-height:44px;font:inherit;padding:8px;background:#102035;color:#fff;border:1px solid #63758b;border-radius:8px}[data-android-apps] button{min-height:44px;white-space:normal}</style><section class="premium-module" data-android-apps><div class="premium-module-content"><h2>${m.title}</h2><p>${m.hint}</p><button type="button" data-app-routes-load>${m.check}</button><div data-app-routes-list></div><p role="status" data-app-routes-status></p><p>${m.disclosure}</p></div></section>`;
}
export function bindAndroidApps(root:HTMLElement,language:string){
 const section=root.querySelector<HTMLElement>('[data-android-apps]');if(!section)return {dispose(){}};
 const m=androidAppsCopy(language),labels=m,load=section.querySelector<HTMLButtonElement>('[data-app-routes-load]')!,list=section.querySelector<HTMLElement>('[data-app-routes-list]')!,status=section.querySelector<HTMLElement>('[data-app-routes-status]')!;let disposed=false;
 const refresh=async()=>{load.disabled=true;status.textContent=m.checking;try{
  const result=await native.discoverActionTargets();if(disposed)return;const preferences=readAppPreferences();list.replaceChildren();
  for(const action of appRouteActions){if(!Array.isArray(result.routes?.[action]))throw new Error('INVALID_APP_ROUTES');const targets=result.routes[action].filter(t=>classifyApplication(t.appName,t.packageName)!=='HARD_BLOCKED');
   const label=document.createElement('label'),select=document.createElement('select');label.textContent=labels[action];select.dataset.appRoute=action;select.setAttribute('aria-label',labels[action]);select.add(new Option(m.noPreference,''));
   for(const target of targets)select.add(new Option(targets.filter(t=>t.appName===target.appName).length>1?`${target.appName} (${target.packageName})`:target.appName,target.packageName));
   const saved=preferences[action];if(saved&&!targets.some(t=>t.packageName===saved.packageName)){const missing=new Option(`${saved.appName} — ${m.unavailable}`,saved.packageName);missing.disabled=true;select.add(missing);}
   select.value=saved?.packageName??'';
   select.onchange=()=>{try{saveAppPreference(action,targets.find(t=>t.packageName===select.value));status.textContent=m.saved;}catch{status.textContent=m.notSaved;}};
   label.append(select);const info=document.createElement('small');info.textContent=targets.length?`${targets.length} ${m.detected}`:(m.blocked);label.append(info);list.append(label);
  }status.textContent=m.complete;
 }catch{if(!disposed)status.textContent=m.failed;}finally{if(!disposed)load.disabled=false;}};
 load.addEventListener('click',refresh);return {dispose(){disposed=true;load.removeEventListener('click',refresh);list.replaceChildren();}};
}
