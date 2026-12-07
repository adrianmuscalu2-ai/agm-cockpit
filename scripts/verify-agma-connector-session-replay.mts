import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createAuthenticatedApiClient} from '../apps/web/src/authenticated-api';

const baseline='70fba6bf3e8e81e00c98c5c6b0a60f77af5d68b7';
const require=createRequire(new URL('../apps/web/package.json',import.meta.url));
const {transform}=createRequire(require.resolve('vite/package.json'))('esbuild');
const original=execFileSync('git',['show',`${baseline}:apps/web/src/authenticated-api.ts`],{encoding:'utf8'});
const injected=original.replace("import { USER_ACCESS_TOKEN_KEY } from './premium-access/premium-access.client';","const USER_ACCESS_TOKEN_KEY='agm.auth.accessToken';")
 .replace(/  const env = .*;\r?\n/,"  const env = {VITE_AGM_API_BASE_URL:'https://fixture.invalid/api/v1'};\n");
assert.notEqual(injected,original);
const previous=await import('data:text/javascript;base64,'+Buffer.from((await transform(injected,{loader:'ts',format:'esm'})).code).toString('base64'));
const key='agm.auth.accessToken',values=new Map<string,string>();
const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);},removeItem:(k:string)=>{values.delete(k);}};
const originalStorage=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage'),originalFetch=globalThis.fetch;
Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:storage});
const samples=[];
try{
 for(const variant of ['before','after'] as const){
  for(const status of [503,200]){
   values.clear();values.set(key,'existing-session');
   globalThis.fetch=async url=>new Response('{}',{status:String(url).endsWith('/auth/refresh')?status:401});
   const request=variant==='before'?previous.authenticatedApiFetch:createAuthenticatedApiClient({baseUrl:()=>'/api/v1',storage:()=>storage,fetch:(...args)=>globalThis.fetch(...args)});
   let outcome='HTTP_RESPONSE';try{await request('/security/permission-guardian/evaluate');}catch{outcome='TEMPORARILY_UNAVAILABLE';}
   samples.push({variant,scenario:status===503?'REFRESH_HTTP_503':'REFRESH_MALFORMED_SUCCESS',sessionPreserved:storage.getItem(key)==='existing-session',outcome});
  }
 }
 assert.ok(samples.filter(s=>s.variant==='before').every(s=>!s.sessionPreserved));
 assert.ok(samples.filter(s=>s.variant==='after').every(s=>s.sessionPreserved));
 const candidate=await readFile('apps/web/src/authenticated-api.ts','utf8');
 const report={at:new Date().toISOString(),scope:'ACTUAL_BASELINE_AND_CANDIDATE_CODE_WITH_ISOLATED_HTTP_FIXTURES',status:'PASS',baselineRevision:baseline,baselineSha256:createHash('sha256').update(original).digest('hex'),candidateSha256:createHash('sha256').update(candidate).digest('hex'),phoneValidated:false,samples};
 await mkdir('evidence/agma-connections/20261207',{recursive:true});
 await writeFile('evidence/agma-connections/20261207/session-before-after.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
}finally{
 globalThis.fetch=originalFetch;
 if(originalStorage)Object.defineProperty(globalThis,'sessionStorage',originalStorage);else Reflect.deleteProperty(globalThis,'sessionStorage');
}
