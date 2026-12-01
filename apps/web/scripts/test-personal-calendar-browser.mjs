import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve('vite/package.json'))('esbuild');
const root=new URL('../',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1');
const bundle=await build({stdin:{resolveDir:root,loader:'ts',contents:`
import {renderPersonalCalendar,bindPersonalCalendar,parseLocal} from './src/premium-voice-shell/personal-calendar.runtime';
import {createPremiumAssistantClient} from './src/premium-voice-shell/premium-assistant.client';
document.body.innerHTML=renderPersonalCalendar('ro');sessionStorage.setItem('agm.auth.accessToken','SYNTHETIC_ONLY');
window.calendar=bindPersonalCalendar(document.body,'ro',createPremiumAssistantClient({apiBaseUrl:'/api',fetch:window.fetch.bind(window),sessionStorage}),'BROWSER');window.parseLocal=parseLocal;
`},bundle:true,write:false,format:'esm'});
const server=createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><body><script type="module">'+bundle.outputFiles[0].text+'</script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});const context=await browser.newContext({timezoneId:'Europe/Berlin'});const page=await context.newPage();
let events=[],writes=[],failFirst=true;
await page.route('**/api/personal-calendar**',async route=>{
 const req=route.request(),method=req.method();let data;
 if(method==='GET')data={events,truncated:false};
 else {const body=req.postDataJSON();writes.push({method,body});
  if(method==='POST'){if(failFirst){failFirst=false;await route.fulfill({status:503,body:'{}'});return;}const event={id:'11111111-1111-4111-a111-111111111111',...body,revision:1};events=[event];data={event,overlaps:[]};}
  else if(method==='PATCH'){events=[{...events[0],...body,revision:events[0].revision+1}];data={event:events[0],overlaps:[]};}
  else {assert.equal(body.expectedRevision,2);events=[];data={deleted:true};}
 }
 await route.fulfill({json:{data}});
});
try{
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 await page.locator('[data-calendar-title]').fill('<img src=x onerror=alert(1)> Test');
 await page.locator('[data-calendar-start]').fill('2026-12-01T09:00');await page.locator('[data-calendar-end]').fill('2026-12-01T10:00');
 await page.locator('[data-calendar-save]').click();await page.waitForFunction(()=>document.querySelector('[data-calendar-status]').textContent.includes('nu a fost confirmată'));
 await page.locator('[data-calendar-save]').click();await page.waitForFunction(()=>document.querySelector('[data-calendar-status]').textContent.includes('salvat în AGMa'));
 assert.equal(writes[0].body.requestId,writes[1].body.requestId);assert.equal(writes[1].body.startAt,'2026-12-01T08:00:00.000Z');assert.equal(await page.locator('[data-calendar-events] img').count(),0);
 await page.getByRole('button',{name:'Modifică',exact:true}).click();await page.locator('[data-calendar-title]').fill('Test editat');await page.locator('[data-calendar-save]').click();await page.waitForFunction(()=>document.querySelector('[data-calendar-events]').textContent.includes('Test editat'));
 assert.equal(writes.at(-1).body.expectedRevision,1);
 await page.getByRole('button',{name:'Șterge',exact:true}).click();assert.equal(events.length,1);await page.getByRole('button',{name:'Renunță',exact:true}).click();assert.equal(events.length,1);
 await page.getByRole('button',{name:'Șterge',exact:true}).click();await page.getByRole('button',{name:'Confirmă ștergerea',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-calendar-status]').textContent.includes('șters din AGMa'));
 assert.equal(events.length,0);
 assert.equal(await page.evaluate(()=>window.parseLocal('2027-03-28T02:30')),null);
 await page.evaluate(()=>window.calendar.prepare({arguments:{action:'CALENDAR',value:'Din conversație',startIso:'2026-12-02T09:00:00Z',contextText:'Client'},id:'x'}));
 assert.equal(await page.locator('[data-calendar-title]').inputValue(),'Din conversație');assert.equal(await page.locator('[data-calendar-end]').inputValue(),'');assert.equal(events.length,0);
 const evidence=new URL('../../../evidence/agma-calendar-20261130/',import.meta.url);await mkdir(evidence,{recursive:true});await page.screenshot({path:new URL('calendar-browser.png',evidence).pathname.replace(/^\/([A-Za-z]:)/,'$1'),fullPage:true});
 const result={status:'PASS',browserPluginStatus:'PASS',integratedBrowserControlStatus:'PLATFORM_LIMITATION_OPTIONAL_EVIDENCE_UNAVAILABLE',browserSessionStatus:'PASS',targetPageStatus:'PASS',checks:['create_retry_same_id','local_time_conversion','html_escaped','revision_edit','delete_confirmation_cancel','delete_confirm','DST_nonexistent_time_rejected','proposal_requires_review_and_end_time'],scope:'ISOLATED_BROWSER_SYNTHETIC_API'};
 await writeFile(new URL('calendar-browser.json',evidence),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close();server.close();}
