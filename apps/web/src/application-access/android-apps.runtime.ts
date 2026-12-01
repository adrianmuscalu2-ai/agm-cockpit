import {Capacitor,registerPlugin} from '@capacitor/core';
import {classifyApplication} from './application-access.policy';
import {appRouteActions,readAppPreferences,saveAppPreference,type AndroidAppRoutes} from './android-app-preferences';
const native=registerPlugin<{discoverActionTargets():Promise<AndroidAppRoutes>}>('AgmCapability');
const names={ro:{NAVIGATION:'Navigație',DIAL:'Telefon — număr pregătit',EMAIL_DRAFT:'E-mail — ciornă pregătită',SHARE:'Partajare text',CALENDAR:'Calendar extern — formular'},en:{NAVIGATION:'Navigation',DIAL:'Phone — prepared number',EMAIL_DRAFT:'Email — prepared draft',SHARE:'Share text',CALENDAR:'External calendar — form'}};
export function renderAndroidApps(language:string){
 if(Capacitor.getPlatform()!=='android')return '';
 const ro=language==='ro';return `<style>[data-android-apps].premium-module{display:block;min-width:0}[data-android-apps] label{display:grid;gap:8px;margin:16px 0;min-width:0}[data-android-apps] select{width:100%;max-width:100%;min-height:44px;font:inherit;padding:8px;background:#102035;color:#fff;border:1px solid #63758b;border-radius:8px}[data-android-apps] button{min-height:44px;white-space:normal}</style><section class="premium-module" data-android-apps><div class="premium-module-content"><h2>${ro?'Aplicațiile telefonului':'Phone applications'}</h2><p>${ro?'Alege aplicația pentru fiecare acțiune. Preferințele se păstrează pentru contul tău pe acest telefon.':'Choose the app for each action. Preferences are saved for your account on this phone.'}</p><button type="button" data-app-routes-load>${ro?'Verifică aplicațiile disponibile':'Check available apps'}</button><div data-app-routes-list></div><p role="status" data-app-routes-status></p><p>${ro?'Deschiderea unei aplicații nu confirmă trimiterea sau salvarea. Calendarul AGMa rămâne separat de calendarul extern.':'Opening an app does not confirm sending or saving. The AGMa calendar is separate from the external calendar.'}</p></div></section>`;
}
export function bindAndroidApps(root:HTMLElement,language:string){
 const section=root.querySelector<HTMLElement>('[data-android-apps]');if(!section)return {dispose(){}};
 const ro=language==='ro',labels=ro?names.ro:names.en,load=section.querySelector<HTMLButtonElement>('[data-app-routes-load]')!,list=section.querySelector<HTMLElement>('[data-app-routes-list]')!,status=section.querySelector<HTMLElement>('[data-app-routes-status]')!;let disposed=false;
 const refresh=async()=>{load.disabled=true;status.textContent=ro?'Verific aplicațiile Android…':'Checking Android apps…';try{
  const result=await native.discoverActionTargets();if(disposed)return;const preferences=readAppPreferences();list.replaceChildren();
  for(const action of appRouteActions){if(!Array.isArray(result.routes?.[action]))throw new Error('INVALID_APP_ROUTES');const targets=result.routes[action].filter(t=>classifyApplication(t.appName,t.packageName)!=='HARD_BLOCKED');
   const label=document.createElement('label'),select=document.createElement('select');label.textContent=labels[action];select.dataset.appRoute=action;select.setAttribute('aria-label',labels[action]);select.add(new Option(ro?'Fără preferință':'No preference',''));
   for(const target of targets)select.add(new Option(targets.filter(t=>t.appName===target.appName).length>1?`${target.appName} (${target.packageName})`:target.appName,target.packageName));
   const saved=preferences[action];if(saved&&!targets.some(t=>t.packageName===saved.packageName)){const missing=new Option(`${saved.appName} — ${ro?'indisponibilă':'unavailable'}`,saved.packageName);missing.disabled=true;select.add(missing);}
   select.value=saved?.packageName??'';
   select.onchange=()=>{try{saveAppPreference(action,targets.find(t=>t.packageName===select.value));status.textContent=ro?'Preferință salvată pe acest telefon.':'Preference saved on this phone.';}catch{status.textContent=ro?'Preferința nu a fost salvată.':'Preference was not saved.';}};
   label.append(select);const info=document.createElement('small');info.textContent=targets.length?`${targets.length} ${ro?'aplicații cu integrare Android detectată':'apps with an Android handler detected'}`:(ro?'BLOCAJ: nicio aplicație compatibilă detectată.':'BLOCKED: no compatible app detected.');label.append(info);list.append(label);
  }status.textContent=ro?'Verificare terminată. Compatibilitatea detectată nu confirmă autentificarea în aplicația externă.':'Check complete. Detected compatibility does not confirm sign-in to the external app.';
 }catch{if(!disposed)status.textContent=ro?'BLOCAJ: verificarea aplicațiilor nu a reușit.':'BLOCKED: application check failed.';}finally{if(!disposed)load.disabled=false;}};
 load.addEventListener('click',refresh);return {dispose(){disposed=true;load.removeEventListener('click',refresh);list.replaceChildren();}};
}
