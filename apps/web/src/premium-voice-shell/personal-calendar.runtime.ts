import { hasNativeReminders, type LocalReminder } from './native-reminders';
import { localReminderList, cancelLocalReminder, scheduleLocalReminder, reminderMessage } from './calendar-reminders';
import type { AssistantActionProposal } from '@agm/shared';
import type { createPremiumAssistantClient } from './premium-assistant.client';

export type CalendarEvent = { id: string; title: string; description: string; startAt: string; endAt: string; timeZone: string; revision: number };
type Client = ReturnType<typeof createPremiumAssistantClient>;
const copy = {
 ro: {title:'Calendarul meu', librarian:'Bibliotecar calendar: păstrează evenimentele, le regăsește și verifică suprapunerile.', hint:'Evenimente salvate în contul AGMa. Mementourile se activează separat, pe acest telefon. Nu sunt trimise invitații.', name:'Titlu', description:'Detalii / cu cine', start:'Început', end:'Sfârșit', save:'Salvează evenimentul verificat', list:'Arată agenda', fresh:'Eveniment nou / anulează editarea', edit:'Modifică', remove:'Șterge', confirmDelete:'Confirmă ștergerea', cancel:'Renunță', empty:'Niciun eveniment în intervalul ales.', saved:'Eveniment salvat în AGMa.', deleted:'Eveniment șters din AGMa.', review:'Verifică evenimentul și completează ora de sfârșit, apoi apasă Salvează. Nu este încă salvat.', failure:'Operația nu a fost confirmată. Verifică conexiunea și reîncarcă agenda înainte de a reîncerca.', conflict:'Evenimentul a fost modificat între timp. Reîncarcă agenda.', overlap:'Atenție: există evenimente care se suprapun.', truncated:'Lista este incompletă. Alege un interval mai scurt.', invalid:'Completează titlul și un interval valid; sfârșitul trebuie să fie după început.', from:'De la', to:'Până la (inclusiv)'},
 en: {title:'My calendar', librarian:'Calendar librarian: stores and retrieves events and checks overlaps.', hint:'Events are saved in your AGMa account. Reminders are enabled separately on this phone. No invitations are sent.', name:'Title', description:'Details / with whom', start:'Start', end:'End', save:'Save reviewed event', list:'Show agenda', fresh:'New event / cancel edit', edit:'Edit', remove:'Delete', confirmDelete:'Confirm deletion', cancel:'Cancel', empty:'No events in this range.', saved:'Event saved in AGMa.', deleted:'Event deleted from AGMa.', review:'Review the event and enter its end time, then press Save. It is not saved yet.', failure:'Operation not confirmed. Check the connection and reload the agenda before retrying.', conflict:'The event changed meanwhile. Reload the agenda.', overlap:'Warning: overlapping events exist.', truncated:'Incomplete list. Choose a shorter range.', invalid:'Enter a title and valid interval; end must be after start.', from:'From', to:'Through (inclusive)'},
};
const messages = (language: string) => language === 'ro' ? copy.ro : copy.en;
export function renderPersonalCalendar(language: string) {
 const m=messages(language);
 return `<style>[data-personal-calendar].premium-module{display:block;min-width:0}[data-personal-calendar] .premium-module-content{width:100%;min-width:0}[data-personal-calendar] form{display:grid;gap:12px}[data-personal-calendar] label{display:grid;gap:6px;min-width:0}[data-personal-calendar] input,[data-personal-calendar] textarea{box-sizing:border-box;width:100%;min-height:44px;font:inherit;padding:10px;border:1px solid #63758b;border-radius:8px;color:inherit;background:transparent}[data-personal-calendar] button{min-height:44px;padding:8px 12px;white-space:normal}[data-personal-calendar] ol{padding-left:22px}[data-personal-calendar] li{margin:14px 0;overflow-wrap:anywhere}[data-personal-calendar] li button{margin:4px}[data-personal-calendar] .premium-assistant-controls{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}</style><section class="premium-module" data-personal-calendar><div class="premium-module-content"><h2>${m.title}</h2><p>${m.librarian}</p><p>${m.hint}</p>
 <form data-calendar-form><label>${m.name}<input data-calendar-title maxlength="180" required></label><label>${m.description}<textarea data-calendar-description maxlength="2000" rows="2"></textarea></label>
 <label>${m.start}<input type="datetime-local" data-calendar-start required></label><label>${m.end}<input type="datetime-local" data-calendar-end required></label><p data-calendar-zone></p>
 <div class="premium-assistant-controls"><button type="submit" data-calendar-save>${m.save}</button><button type="button" data-calendar-new>${m.fresh}</button></div></form>
 <div class="premium-assistant-controls"><label>${m.from}<input type="date" data-calendar-from></label><label>${m.to}<input type="date" data-calendar-to></label><button type="button" data-calendar-load>${m.list}</button></div>
 <p role="status" aria-live="polite" data-calendar-status></p><ol data-calendar-events></ol></div></section>`;
}
export function bindPersonalCalendar(root: HTMLElement, language: string, client: Client, surface: 'ANDROID'|'BROWSER') {
 const section=root.querySelector<HTMLElement>('[data-personal-calendar]'); const m=messages(language);
 let reminders:LocalReminder[]=[];
 let disposed=false, busy=false, selected: CalendarEvent|undefined, pending: {key:string; body:Record<string,unknown>}|undefined;
 if(!section) return {prepare:(_p:AssistantActionProposal)=>false,dispose:()=>{}};
 const get=<T extends HTMLElement>(key:string)=>section.querySelector<T>(`[data-calendar-${key}]`)!;
 const title=get<HTMLInputElement>('title'), description=get<HTMLTextAreaElement>('description'), start=get<HTMLInputElement>('start'), end=get<HTMLInputElement>('end');
 const from=get<HTMLInputElement>('from'), to=get<HTMLInputElement>('to'), status=get<HTMLElement>('status'), list=get<HTMLOListElement>('events');
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 get<HTMLElement>('zone').textContent=zone;
 from.value=localInput(new Date()).slice(0,10); to.value=localInput(new Date(Date.now()+30*86400000)).slice(0,10);
 const listeners:Array<()=>void>=[];
 const on=(node:HTMLElement,event:string,action:(e:Event)=>void)=>{node.addEventListener(event,action);listeners.push(()=>node.removeEventListener(event,action));};
 const clear=()=>{selected=undefined;pending=undefined;title.value='';description.value='';start.value='';end.value='';status.textContent='';};
 const run=async(action:()=>Promise<void>)=>{if(disposed||busy)return;busy=true;section.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=true);try{await action();}catch(e){if(!disposed)status.textContent=e instanceof Error&&e.message==='CALENDAR_CONFLICT'?m.conflict:m.failure;}finally{busy=false;if(!disposed)section.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=false);}};
 const load=async()=>{
  const begin=new Date(from.value+'T00:00:00'), finish=new Date(to.value+'T00:00:00'); finish.setDate(finish.getDate()+1);
  if(!Number.isFinite(+begin)||!Number.isFinite(+finish)||+finish<=+begin){status.textContent=m.invalid;return;}
  const data=await client.calendarRequest('GET',`?from=${encodeURIComponent(begin.toISOString())}&to=${encodeURIComponent(finish.toISOString())}`) as {events:CalendarEvent[];truncated:boolean};
  if(disposed)return;if(!Array.isArray(data.events))throw new Error('INVALID_CALENDAR_RESPONSE');list.replaceChildren();
  if(hasNativeReminders()) {
   reminders=await localReminderList();
   for(const reminder of reminders){const found=data.events.find(e=>e.id===reminder.id);if((found&&found.revision!==reminder.revision)||(!data.truncated&&!found&&reminder.startAtEpochMs>=+begin&&reminder.startAtEpochMs<+finish))await cancelLocalReminder(reminder.id);}
   reminders=await localReminderList();
  }

  for(const event of data.events){
   const row=document.createElement('li'), text=document.createElement('p'), edit=document.createElement('button'), del=document.createElement('button');
   text.textContent=`${event.title} — ${new Date(event.startAt).toLocaleString(language)} – ${new Date(event.endAt).toLocaleString(language)}${event.description?' · '+event.description:''}`;
   edit.type=del.type='button';edit.textContent=m.edit;del.textContent=m.remove;
   edit.onclick=()=>{if(busy)return;selected=event;pending=undefined;title.value=event.title;description.value=event.description;start.value=localInput(new Date(event.startAt));end.value=localInput(new Date(event.endAt));status.textContent=m.review;title.focus();};
   del.onclick=()=>{if(busy)return;del.hidden=true;const yes=document.createElement('button'),no=document.createElement('button');yes.type=no.type='button';yes.textContent=m.confirmDelete;no.textContent=m.cancel;row.append(yes,no);no.onclick=()=>{yes.remove();no.remove();del.hidden=false;};yes.onclick=()=>void run(async()=>{await cancelLocalReminder(event.id);await client.calendarRequest('DELETE','/'+encodeURIComponent(event.id),{expectedRevision:event.revision});if(disposed)return;if(selected?.id===event.id)clear();await load();status.textContent=m.deleted;});};
   row.append(text,edit,del);
   if(hasNativeReminders()){
    const offset=document.createElement('select'), activate=document.createElement('button'), cancel=document.createElement('button'), receipt=document.createElement('p');
    offset.setAttribute('aria-label',language==='ro'?'Când să te anunțe':'Reminder time');offset.dataset.reminderOffset=event.id;
    for(const minutes of [0,5,10,30])offset.add(new Option(minutes===0?(language==='ro'?'La început':'At start'):`${minutes} ${language==='ro'?'minute înainte':'minutes before'}`,String(minutes)));
    const existing=reminders.find(r=>r.id===event.id);offset.value=String(existing?.offsetMinutes??10);
    activate.type=cancel.type='button';activate.textContent=language==='ro'?'Activează memento':'Enable reminder';cancel.textContent=language==='ro'?'Oprește mementoul':'Cancel reminder';activate.dataset.reminderEnable=event.id;cancel.dataset.reminderCancel=event.id;
    const label=existing?.state==='SCHEDULED'?(language==='ro'?'Memento programat pe acest telefon':'Reminder scheduled on this phone'):existing?.state==='DELIVERED'?(language==='ro'?'Notificare emisă':'Notification posted'):existing?(language==='ro'?'Memento oprit / expirat; verifică permisiunile':'Reminder blocked / expired; check permissions'):'';
    receipt.textContent=label;receipt.dataset.reminderReceipt=event.id;cancel.hidden=!existing;
    activate.onclick=()=>void run(async()=>{try{
     const start=Date.parse(event.startAt);const fresh=await client.calendarRequest('GET',`?from=${encodeURIComponent(new Date(start-86400000).toISOString())}&to=${encodeURIComponent(new Date(start+86400000).toISOString())}`) as {events:CalendarEvent[]};
     if(!fresh.events.some(e=>e.id===event.id&&e.revision===event.revision))throw new Error('REMINDER_STALE_EVENT');
     await scheduleLocalReminder(event,Number(offset.value),()=>!disposed);await load();status.textContent=language==='ro'?'Memento programat pe acest telefon.':'Reminder scheduled on this phone.';
    }catch(e){status.textContent=reminderMessage(e,language==='ro');}});
    cancel.onclick=()=>void run(async()=>{await cancelLocalReminder(event.id);await load();status.textContent=language==='ro'?'Memento oprit.':'Reminder cancelled.';});
    row.append(offset,activate,cancel,receipt);
   }
   list.append(row);
  }
  status.textContent=data.truncated?m.truncated:data.events.length?'':m.empty;
 };
 on(get('load'),'click',()=>void run(load));on(get('new'),'click',clear);
 on(get('form'),'submit',event=>{event.preventDefault();void run(async()=>{
  const begin=selected&&start.value===localInput(new Date(selected.startAt))?new Date(selected.startAt):parseLocal(start.value), finish=selected&&end.value===localInput(new Date(selected.endAt))?new Date(selected.endAt):parseLocal(end.value);
  if(!title.value.trim()||!begin||!finish||+finish<=+begin){status.textContent=m.invalid;return;}
  const fields={title:title.value.trim(),description:description.value.trim(),startAt:begin.toISOString(),endAt:finish.toISOString(),timeZone:selected&&start.value===localInput(new Date(selected.startAt))&&end.value===localInput(new Date(selected.endAt))?selected.timeZone:zone,surface,approvalEvidence:'EXPLICIT_CALENDAR_REVIEW_SAVE',...(selected?{expectedRevision:selected.revision}:{})};
  const key=JSON.stringify([selected?.id,fields]);if(pending?.key!==key)pending={key,body:{...fields,userApprovedAt:new Date().toISOString(),...(!selected?{requestId:crypto.randomUUID()}:{})}};
  const previousReminder=selected?reminders.find(r=>r.id===selected!.id&&r.state==='SCHEDULED'):undefined;
  if(previousReminder)await cancelLocalReminder(previousReminder.id);
  const result=await client.calendarRequest(selected?'PATCH':'POST',selected?'/'+encodeURIComponent(selected.id):'',pending.body) as {event:CalendarEvent;warnings?:unknown[];overlaps?:unknown[]};
  if(disposed)return;if(!result.event?.id)throw new Error('INVALID_CALENDAR_RECEIPT');
  let reminderStatus='';if(previousReminder){try{await scheduleLocalReminder(result.event,previousReminder.offsetMinutes,()=>!disposed);reminderStatus=language==='ro'?' Memento reprogramat.':' Reminder rescheduled.';}catch(e){reminderStatus=' '+reminderMessage(e,language==='ro');}}
  clear();from.value=localInput(new Date(result.event.startAt)).slice(0,10);to.value=localInput(new Date(result.event.endAt)).slice(0,10);await load();status.textContent=m.saved+((result.warnings?.length||result.overlaps?.length)?' '+m.overlap:'')+reminderStatus;
 });});
 return {prepare:(proposal:AssistantActionProposal)=>{if(busy)throw new Error('CALENDAR_BUSY');if(proposal.arguments.action!=='CALENDAR'||!proposal.arguments.startIso||disposed)return false;clear();title.value=proposal.arguments.value??'';description.value=proposal.arguments.contextText??'';start.value=localInput(new Date(proposal.arguments.startIso));end.value='';status.textContent=m.review;window.dispatchEvent(new CustomEvent('agma-space-open',{detail:'calendar'}));section.scrollIntoView?.({block:'center'});return true;},dispose:()=>{disposed=true;listeners.forEach(remove=>remove());list.replaceChildren();clear();}};
}
export function localInput(date:Date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}T${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;}
export function parseLocal(value:string){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;const date=new Date(value);return Number.isFinite(+date)&&localInput(date)===value?date:null;}
