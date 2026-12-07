import assert from 'node:assert/strict';
import {createAuthenticatedApiClient} from '../src/authenticated-api';

const key='agm.auth.accessToken';
const jwt=(generation:number,user='owner')=>`test.${Buffer.from(JSON.stringify({sub:user,companyId:'fixture-company',generation})).toString('base64url')}.fixture`;
const old=jwt(1),fresh=jwt(2);
const json=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const deferred=<T>()=>{let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};};
function fixture(fetcher:typeof fetch,initial:string|null=old){
 const values=new Map<string,string>(initial?[[key,initial],['unrelated-profile-grant','preserved']]:[['unrelated-profile-grant','preserved']]);
 const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);},removeItem:(k:string)=>{values.delete(k);}};
 return {storage,request:createAuthenticatedApiClient({baseUrl:()=>'/api/v1',storage:()=>storage,fetch:fetcher})};
}
const checks:string[]=[];
{
 let refreshes=0;
 const f=fixture(async url=>{if(String(url).endsWith('/auth/refresh'))refreshes++;return json(401,{});},null);
 assert.equal((await f.request('/service')).status,401);assert.equal(refreshes,1);
 checks.push('missing and revoked session is not refreshed twice for one request');
}
{
 const gate=deferred<Response>();let refreshes=0;
 const f=fixture(async url=>{if(String(url).endsWith('/auth/refresh')){refreshes++;return json(200,{data:{accessToken:fresh}});}return gate.promise;});
 const request=f.request('/service');f.storage.removeItem(key);gate.resolve(json(401,{}));
 await assert.rejects(request,(e:unknown)=>e instanceof DOMException&&e.name==='AbortError');
 assert.equal(refreshes,0);assert.equal(f.storage.getItem(key),null);
 checks.push('logout before a late 401 cannot trigger session restoration');
}
{
 let transient=true,refreshes=0;
 const f=fixture(async(url,init)=>{
  if(String(url).endsWith('/auth/refresh')){refreshes++;return transient?json(503,{}):json(200,{data:{accessToken:fresh}});}
  return new Headers(init?.headers).get('authorization')===`Bearer ${fresh}`?json(200,{data:'authorized'}):json(401,{});
 });
 await assert.rejects(f.request('/security/permission-guardian/evaluate'));
 assert.equal(f.storage.getItem(key),old,'A provider outage must not erase the existing session.');
 transient=false;assert.equal((await f.request('/security/permission-guardian/evaluate')).status,200);
 assert.equal(refreshes,2);checks.push('temporary failure preserves session and next request reconnects');
}
{
 const f=fixture(async()=>json(401,{}));
 assert.equal((await f.request('/service')).status,401);
 assert.equal(f.storage.getItem(key),null);assert.equal(f.storage.getItem('unrelated-profile-grant'),'preserved');
 checks.push('terminal authentication failure clears only access token');
}
{
 let count=0;
 const f=fixture(async(url,init)=>String(url).endsWith('/auth/refresh')
  ? (++count<3?json(409,{}):json(200,{data:{accessToken:fresh}}))
  : json(new Headers(init?.headers).get('authorization')===`Bearer ${fresh}`?200:401,{}));
 assert.equal((await f.request('/service')).status,200);assert.equal(count,3);
 checks.push('existing bounded rotation-conflict recovery retained');
}
{
 const gate=deferred<Response>();let refreshes=0,serviceCalls=0;
 const f=fixture(async url=>{if(String(url).endsWith('/auth/refresh')){refreshes++;return gate.promise;}serviceCalls++;return json(200,{});},null);
 const stop=new AbortController();const cancelled=f.request('/service',{signal:stop.signal});const continuing=f.request('/service');
 stop.abort();await assert.rejects(cancelled,(e:unknown)=>e instanceof DOMException&&e.name==='AbortError');
 assert.equal(serviceCalls,0);gate.resolve(json(200,{data:{accessToken:fresh}}));
 assert.equal((await continuing).status,200);assert.equal(serviceCalls,1);assert.equal(refreshes,1);
 checks.push('cancellation detaches from shared renewal without sending a stale request');
}
for(const transition of ['logout','different-account'] as const){
 const started=deferred<void>(),gate=deferred<Response>();let calls=0;
 const f=fixture(async url=>{if(String(url).endsWith('/auth/refresh')){started.resolve();return gate.promise;}calls++;return json(401,{});});
 const request=f.request('/service');await started.promise;
 if(transition==='logout')f.storage.removeItem(key);else f.storage.setItem(key,jwt(4,'another-owner'));
 gate.resolve(json(200,{data:{accessToken:fresh}}));
 await assert.rejects(request,(e:unknown)=>e instanceof DOMException&&e.name==='AbortError');
 assert.equal(f.storage.getItem(key),transition==='logout'?null:jwt(4,'another-owner'));assert.equal(calls,1);
 checks.push(`${transition} cannot be overwritten by a pending refresh`);
}
{
 const gate=deferred<Response>();let refreshes=0;
 const f=fixture(async(url,init)=>{
  if(String(url).endsWith('/auth/refresh')){refreshes++;return json(200,{data:{accessToken:fresh}});}
  if(new Headers(init?.headers).get('authorization')===`Bearer ${fresh}`)return json(200,{});
  return String(url).endsWith('/late')?gate.promise:json(401,{});
 });
 const late=f.request('/late');assert.equal((await f.request('/fast')).status,200);
 gate.resolve(json(401,{}));assert.equal((await late).status,200);assert.equal(refreshes,1);
 checks.push('late 401 reuses only a renewed token for the same identity');
}
{
 const nativeTimeout=AbortSignal.timeout,timeout=new AbortController(),started=deferred<void>();let requestedTimeout=0;
 AbortSignal.timeout=(ms:number)=>{requestedTimeout=ms;return timeout.signal;};
 try{
  const f=fixture(async(url,init)=>{
   if(!String(url).endsWith('/auth/refresh'))return json(401,{});
   started.resolve();return new Promise<Response>((_,reject)=>init!.signal!.addEventListener('abort',()=>reject(init!.signal!.reason),{once:true}));
  });
  const request=f.request('/service');await started.promise;timeout.abort(new DOMException('Timeout','TimeoutError'));
  await assert.rejects(request,(e:unknown)=>e instanceof DOMException&&e.name==='TimeoutError');
  assert.equal(requestedTimeout,8000);assert.equal(f.storage.getItem(key),old);
  checks.push('renewal timeout is bounded and does not erase session');
 }finally{AbortSignal.timeout=nativeTimeout;}
}
{
 const f=fixture(async url=>String(url).endsWith('/auth/refresh')?json(200,{data:{accessToken:jwt(1,'another-owner')}}):json(401,{}));
 await assert.rejects(f.request('/service'),(e:unknown)=>e instanceof DOMException&&e.name==='AbortError');
 assert.equal(f.storage.getItem(key),old);checks.push('refresh cannot silently switch the account for an existing request');
}
{
 const body=deferred<string>(),started=deferred<void>();
 const f=fixture(async url=>{
  if(!String(url).endsWith('/auth/refresh'))return json(401,{});
  started.resolve();return {ok:true,status:200,json:async()=>JSON.parse(await body.promise)} as Response;
 });
 const request=f.request('/service');await started.promise;await Promise.resolve();
 f.storage.removeItem(key);body.resolve(JSON.stringify({data:{accessToken:fresh}}));
 await assert.rejects(request,(e:unknown)=>e instanceof DOMException&&e.name==='AbortError');
 assert.equal(f.storage.getItem(key),null);checks.push('logout during response body consumption remains effective');
}
console.log(JSON.stringify({scope:'ISOLATED_CONNECTOR_SESSION_REGRESSIONS_NO_PHONE',status:'PASS',checks},null,2));
