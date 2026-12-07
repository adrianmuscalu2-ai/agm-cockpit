import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd(),dist=path.join(root,'apps/web/dist'),out=path.join(root,'evidence/agma-recovery/20261207/profile-browser');
await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);const file=path.resolve(dist,'.'+pathname);if(!file.startsWith(dist+path.sep)&&file!==dist){res.writeHead(403).end();return;}const selected=path.extname(pathname)?file:path.join(dist,'index.html');const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};res.setHeader('content-type',mime[path.extname(selected)]??'application/octet-stream');res.end(await readFile(selected));}catch{res.writeHead(404).end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const target=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true});
const report={scope:'BUILT_WEB_PROFILE_SYNTHETIC_ISOLATED_NO_PHONE',status:'FAIL',checks:[],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:412,height:915}});
 page.on('pageerror',e=>report.errors.push(String(e)));
 await page.route('**/*',route=>new URL(route.request().url()).origin===target?route.continue():route.abort());
 await page.addInitScript(()=>{
  localStorage.setItem('agm.legal.acceptance.privacy-v2026.07.13.terms-v2026.07.13',JSON.stringify({privacyPolicyVersion:'privacy-v2026.07.13',termsVersion:'terms-v2026.07.13',acceptedAt:new Date().toISOString()}));
  localStorage.setItem('agm.tutorial.completed.v1',new Date().toISOString());
  if(!localStorage.getItem('agm.profile.application-access.v1'))localStorage.setItem('agm.profile.application-access.v1',JSON.stringify({schemaVersion:1,driverSafetyMode:'NORMAL',entries:['one','two'].map(name=>({appName:'Example '+name,packageName:'com.example.'+name,enabled:true,allowedActions:['OPEN_APP'],restrictedActions:['OPEN_APP'],safetyClass:'GENERAL',permissionState:'GRANTED',availability:'AVAILABLE',state:'ON'}))}));
 });
 await page.goto(target+'/profile',{waitUntil:'networkidle'});
 const card=()=>page.locator('[data-package="com.example.one"]');
 await card().waitFor({state:'attached'});
 await card().locator('xpath=ancestor::details').evaluateAll(nodes=>nodes.forEach(e=>e.open=true));
 assert.match(await card().innerText(),/Autorizat, dar indisponibil tehnic/i);
 report.checks.push('Browser does not claim native app access is functional');
 await card().locator('[data-app-enabled]').uncheck();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('agm.profile.application-access.v1')).entries[0].revokedAt);
 assert.match(await card().innerText(),/Revocat/i);
 const beforeReload=await page.evaluate(()=>JSON.parse(localStorage.getItem('agm.profile.application-access.v1')));
 assert.equal(beforeReload.entries[1].enabled,true);assert.deepEqual(beforeReload.entries[1].allowedActions,['OPEN_APP']);
 report.checks.push('Individual revocation preserves another application grant');
 await page.reload({waitUntil:'networkidle'});
 await card().locator('xpath=ancestor::details').evaluateAll(nodes=>nodes.forEach(e=>e.open=true));
 assert.match(await card().innerText(),/Revocat/i);
 assert.equal(await card().locator('[data-app-enabled]').isChecked(),false);
 report.checks.push('Revocation persists across page/session reconstruction');
 await card().screenshot({path:path.join(out,'revoked-application.png')});
 assert.equal(report.errors.length,0);report.status='PASS';
}catch(error){report.error=String(error.stack??error);process.exitCode=1;}
finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));report.at=new Date().toISOString();await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
