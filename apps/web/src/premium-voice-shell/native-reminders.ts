import { Capacitor, registerPlugin } from '@capacitor/core';
export type LocalReminder = { id:string; title:string; revision:number; startAtEpochMs:number; fireAtEpochMs:number; offsetMinutes:number; state:string; deliveredAtEpochMs?:number };
export const NativeReminders = registerPlugin<{
 status():Promise<{notifications:boolean;exact:boolean}>;
 requestNotifications():Promise<{notifications:boolean;exact:boolean}>;
 openExactSettings():Promise<unknown>;
 syncOwner(input:{owner:string}):Promise<void>;
 clear():Promise<void>;
 list(input:{owner:string}):Promise<{reminders:LocalReminder[]}>;
 cancel(input:{owner:string;id:string}):Promise<void>;
 schedule(input:{owner:string;id:string;title:string;startAtEpochMs:number;revision:number;offsetMinutes:number;confirmed:true;notificationEvidence:string;scheduleEvidence:string}):Promise<LocalReminder>;
}>('AgmaReminder');
export const hasNativeReminders=()=>Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('AgmaReminder');
export async function clearLocalReminders(){if(hasNativeReminders())await NativeReminders.clear();}
