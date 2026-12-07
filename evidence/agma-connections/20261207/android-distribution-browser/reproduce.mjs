import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const out='evidence/agma-connections/20261207/android-distribution-browser';
await mkdir(out,{recursive:true});
const html=await readFile('apps/web/public/android.html');
const server=createServer((req,res)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end(html);});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
const report={scope:'LOCAL_STATIC_DISTRIBUTION_PAGE_NO_PHONE',status:'FAIL',viewports:[]};
try{
 for(const viewport of [{width:412,height:915},{width:1280,height:900}]){
  const page=await browser.newPage({viewport});
  await page.goto(`http://127.0.0.1:${server.address().port}/android.html`);
  assert.equal(await page.title(),'AGM Cockpit 2.0.0 pentru Android');
  assert.equal(await page.locator('a').first().getAttribute('href'),'https://github.com/adrianmuscalu2-ai/agm-cockpit/releases/download/v2.0.0-build.64-connections-20261207/agm-2.0.0-64-connections-20261207.apk');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:`${out}/${viewport.width}.png`,fullPage:true});
  report.viewports.push({...viewport,status:'PASS'});await page.close();
 }
 report.status='PASS';
}catch(error){report.error=String(error);process.exitCode=1;}
finally{await browser.close();await new Promise(resolve=>server.close(resolve));report.at=new Date().toISOString();await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
