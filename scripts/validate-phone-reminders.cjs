const {chromium}=require('playwright');const fs=require('fs');const assert=require('assert/strict');
const dir='evidence/agma-reminders-20261130';
(async()=>{const b=await chromium.connectOverCDP('http://127.0.0.1:9223');try{
 const p=b.contexts()[0].pages()[0];p.setDefaultTimeout(15000);
 const times=await p.evaluate(()=>{const start=new Date(Date.now()+5*60000);start.setSeconds(0,0);const end=new Date(+start+5*60000);const local=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;return {start:local(start),end:local(end),epoch:+start};});
 await p.locator('[data-calendar-new]').click();await p.locator('[data-calendar-title]').fill('AGMa proba memento local');await p.locator('[data-calendar-start]').fill(times.start);await p.locator('[data-calendar-end]').fill(times.end);
 const response=p.waitForResponse(r=>r.url().endsWith('/personal-calendar')&&r.request().method()==='POST');await p.locator('[data-calendar-save]').click();const res=await response;const body=await res.json();assert(res.ok());const event=body.data.event;assert(event.id);
 fs.writeFileSync(dir+'/phone-test-event.json',JSON.stringify(event,null,2));
 await p.locator(`[data-reminder-offset="${event.id}"]`).selectOption('0');await p.locator(`[data-reminder-enable="${event.id}"]`).click();
 console.log(JSON.stringify({created:true,id:event.id,start:event.startAt,status:await p.locator('[data-calendar-status]').textContent()}));
 }finally{await b.close();}})().catch(e=>{console.error(e.message);process.exitCode=1});
