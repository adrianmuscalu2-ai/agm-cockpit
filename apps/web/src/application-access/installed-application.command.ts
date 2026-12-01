import type {AndroidActionResolution} from '../android-action-layer/android-action.contract';
import {discoverAndroidApplications,type DiscoveredAndroidApplication} from '../device-capability-router/device-capability.runtime';
const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function installedApplicationName(text:string){return /^(?:deschide|porneste|open|launch|offne|starte)\s+(?:aplicatia\s+|the app\s+)?(.+?)[.!?]*$/.exec(normalize(text))?.[1];}
export function matchInstalledApplication(text:string,apps:DiscoveredAndroidApplication[]):AndroidActionResolution|null{
 const name=installedApplicationName(text);if(!name)return null;
 // Brand alias is bound to the verified installed package, never a guessed route.
 const aliases:Record<string,string>={myhammer:'de.myhammer.myhammerpartner'};
 const matches=apps.filter(a=>normalize(a.appName)===name||normalize(a.packageName)===name||aliases[name]===a.packageName);
 if(!matches.length)return null;
 if(matches.length>1)return {contractVersion:'android-action-resolution.v1',status:'CLARIFICATION_REQUIRED',reason:'APPLICATION_NAME_AMBIGUOUS',source:'REQUEST',confirmation:'NONE'};
 return {contractVersion:'android-action-resolution.v1',status:'RESOLVED',action:'OPEN_APP',reason:'INSTALLED_APPLICATION_SELECTED',source:'REQUEST',confirmation:'USER_COMMAND',payload:{value:matches[0]!.packageName}};
}
export async function resolveInstalledApplicationCommand(text:string){
 if(!installedApplicationName(text))return null;
 return matchInstalledApplication(text,await discoverAndroidApplications({includeIcons:false}));
}
