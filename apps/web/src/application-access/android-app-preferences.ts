import { classifyApplication } from './application-access.policy';
export const appRouteActions=['NAVIGATION','DIAL','EMAIL_DRAFT','SHARE','CALENDAR'] as const;
export type AppRouteAction=typeof appRouteActions[number];
export type AndroidAppTarget={packageName:string;appName:string};
export type AndroidAppRoutes={routes:Record<AppRouteAction,AndroidAppTarget[]>;observedAtEpochMs:number};
function key(){
 const part=sessionStorage.getItem('agm.auth.accessToken')?.split('.')[1];if(!part)throw new Error('APP_PREFERENCE_AUTH_REQUIRED');
 const claims=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/')));
 if(typeof claims.sub!=='string'||typeof claims.companyId!=='string')throw new Error('APP_PREFERENCE_AUTH_REQUIRED');
 return 'agma.android-app-preferences.v1:'+JSON.stringify([claims.companyId,claims.sub]);
}
export function readAppPreferences():Partial<Record<AppRouteAction,AndroidAppTarget>>{
 try{const value=JSON.parse(localStorage.getItem(key())??'{}');const result:Partial<Record<AppRouteAction,AndroidAppTarget>>={};
 for(const action of appRouteActions){const row=value[action];if(row&&typeof row.appName==='string'&&typeof row.packageName==='string'&&/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(row.packageName)&&classifyApplication(row.appName,row.packageName)!=='HARD_BLOCKED')result[action]={appName:row.appName,packageName:row.packageName};}return result;}catch{return {};}
}
export function saveAppPreference(action:AppRouteAction,target:AndroidAppTarget|undefined){
 if(!appRouteActions.includes(action))throw new Error('APP_ACTION_INVALID');
 if(target&&(classifyApplication(target.appName,target.packageName)==='HARD_BLOCKED'||!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(target.packageName)))throw new Error('APP_TARGET_BLOCKED');
 const all=readAppPreferences();if(target)all[action]=target;else delete all[action];localStorage.setItem(key(),JSON.stringify(all));
}
export function preferredAppPackage(action:string,navigationApp?:string,mimeType?:string,contentUri?:string){
 // An explicit navigation provider takes priority. Text preferences never route a file silently.
 if(action==='NAVIGATION'&&navigationApp)return undefined;
 if(action==='SHARE'&&(contentUri||(mimeType&&mimeType!=='text/plain')))return undefined;
 return readAppPreferences()[action as AppRouteAction]?.packageName;
}
