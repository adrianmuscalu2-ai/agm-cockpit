import { evaluatePermissionRequest } from '../android-action-layer/permission-guardian.client';
import { NativeReminders, hasNativeReminders, type LocalReminder } from './native-reminders';
import type { CalendarEvent } from './personal-calendar.runtime';

async function owner() {
 const token=sessionStorage.getItem('agm.auth.accessToken');
 const part=token?.split('.')[1];if(!part)throw new Error('REMINDER_AUTH_REQUIRED');
 const claims=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/')));
 if(typeof claims.sub!=='string'||typeof claims.companyId!=='string')throw new Error('REMINDER_AUTH_REQUIRED');
 // Local namespace only; calendar ownership and Guardian authority are checked by the authenticated API.
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([claims.companyId,claims.sub])));
 return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function localReminderList():Promise<LocalReminder[]> {
 if(!hasNativeReminders())return [];
 const scope=await owner();await NativeReminders.syncOwner({owner:scope});
 return (await NativeReminders.list({owner:scope})).reminders;
}
export async function cancelLocalReminder(id:string){if(hasNativeReminders())await NativeReminders.cancel({owner:await owner(),id});}
async function guardian(phase:'REQUEST'|'EXECUTION',kind:'NOTIFICATION'|'SCHEDULE',authorized:boolean,id:string){
 const result=await evaluatePermissionRequest({phase,requestedCapability:'LOCAL_REMINDER_'+kind,
  requestedPermissionOrScope:kind==='NOTIFICATION'?'android.permission.POST_NOTIFICATIONS':'android.permission.SCHEDULE_EXACT_ALARM',
  requestor:'agma.calendar.reminders',reason:'Explicit calendar reminder on this phone',risk:'LOW',currentAuthority:authorized?'AUTHORIZED':'NOT_PROVEN',evidence:`calendar-reminder:${id}:${phase}:${kind}`});
 if(!result?.authorityGranted)throw new Error('REMINDER_GUARDIAN_BLOCKED');return result.evidenceId;
}
export async function scheduleLocalReminder(event:CalendarEvent,offset:number,stillAuthorized:()=>boolean=()=>true) {
 if(!hasNativeReminders())throw new Error('REMINDER_NATIVE_UNAVAILABLE');
 const scope=await owner();await NativeReminders.syncOwner({owner:scope});
 if(![0,5,10,30].includes(offset)||Date.parse(event.startAt)-offset*60000<=Date.now())throw new Error('REMINDER_TIME_INVALID');
 let permissions=await NativeReminders.status();
 if(!permissions.notifications){await guardian('REQUEST','NOTIFICATION',false,event.id);permissions=await NativeReminders.requestNotifications();}
 if(!permissions.notifications)throw new Error('REMINDER_NOTIFICATIONS_DENIED');
 if(!permissions.exact){await guardian('REQUEST','SCHEDULE',false,event.id);await NativeReminders.openExactSettings();throw new Error('REMINDER_EXACT_SETTINGS_REQUIRED');}
 const notificationEvidence=await guardian('EXECUTION','NOTIFICATION',true,event.id);
 const scheduleEvidence=await guardian('EXECUTION','SCHEDULE',true,event.id);
 if(!stillAuthorized()||scope!==await owner())throw new Error('REMINDER_CANCELLED');
 return NativeReminders.schedule({owner:scope,id:event.id,title:event.title,startAtEpochMs:Date.parse(event.startAt),revision:event.revision,offsetMinutes:offset,confirmed:true,notificationEvidence,scheduleEvidence});
}
export function reminderMessage(error:unknown,ro:boolean){
 const code=error instanceof Error?error.message:'';
 if(code.includes('EXACT_SETTINGS'))return ro?'Activează „Alarme și mementouri” în Android, revino și apasă din nou Activează memento.':'Allow Alarms & reminders in Android, return and activate again.';
 if(code.includes('NOTIFICATIONS'))return ro?'Notificările sunt oprite în Android. Mementoul nu a fost programat.':'Notifications are blocked in Android. Reminder was not scheduled.';
 if(code.includes('TIME_INVALID'))return ro?'Ora mementoului a trecut. Alege un interval viitor.':'The reminder time has passed. Choose a future time.';
 return ro?'Mementoul nu a fost confirmat. Reîncarcă agenda și verifică permisiunile.':'Reminder not confirmed. Reload the agenda and check permissions.';
}
