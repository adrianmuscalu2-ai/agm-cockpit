import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {weatherToolEvidence,weatherSourceReferences} from '../apps/api/src/premium-assistant/provider-weather-evidence';
import {enforceVerifiedContactBoundary} from '../apps/web/src/premium-voice-shell/premium-assistant-grounding';

const [inputFile,outputFile]=process.argv.slice(2);
if(!inputFile||!outputFile)throw Error('Provide the captured public-provider diagnostic and output JSON paths.');
const captured=JSON.parse(readFileSync(inputFile,'utf8'));
assert.equal(captured.scope,'LIVE_PROVIDER_TECHNICAL_NOT_AUTHENTICATED_USER_OR_PHONE_E2E');
const weather=captured.results.find((r:any)=>r.name==='public-search'&&r.toolCalls?.some((t:any)=>t.action?.sources?.some((s:any)=>s.type==='api'&&s.name==='oai-weather')));
const address=captured.results.find((r:any)=>r.name==='public-search'&&r.citations?.length);
assert.ok(weather&&address);
mkdirSync(dirname(resolve(outputFile)),{recursive:true});
const legacyPath=resolve(dirname(outputFile),'legacy-grounding.ts');
writeFileSync(legacyPath,execFileSync('git',['show','ebfb98c:apps/web/src/premium-voice-shell/premium-assistant-grounding.ts'],{encoding:'utf8'}));
const legacy=await import(pathToFileURL(legacyPath).href);
const trace={traceId:'captured-live-address',status:'READY' as const,generatedAt:captured.at,counts:{total:address.citations.length,library:0,cache:0,live:address.citations.length}};
const oldAddress=legacy.enforceVerifiedContactBoundary(address.question,address.text,'ro');
const newAddress=enforceVerifiedContactBoundary(address.question,address.text,'ro',{sourceTrace:trace});
assert.notEqual(oldAddress,address.text);assert.equal(newAddress,address.text);
const evidence=weatherToolEvidence({output:weather.toolCalls});
const refs=weatherSourceReferences(weather.question,evidence,new Date(captured.at));
assert.equal(weather.citations.length,0);assert.ok(refs.length>0);
const previousService=execFileSync('git',['show','ebfb98c:apps/api/src/premium-assistant/premium-assistant.service.ts'],{encoding:'utf8'});
assert.ok(previousService.includes('resolution.requiresLiveSearch && provider.citations.length === 0'));
const report={scope:'TECHNICAL_REPLAY_OF_REAL_PUBLIC_PROVIDER_OUTPUT_NOT_PHONE_E2E',capturedAt:captured.at,checkedAt:new Date().toISOString(),baseline:'ebfb98c',
 address:{before:'VERIFIED_ANSWER_REPLACED_BY_REFUSAL',after:'VERIFIED_ANSWER_RETAINED',citationCount:address.citations.length},
 weather:{before:'COMPLETED_API_SOURCE_DISCARDED_NO_URL',after:'COMPLETED_TYPED_WEATHER_SOURCE_ACCEPTED',sourceCount:refs.length,sourceIdentifier:refs[0]!.urlOrIdentifier},
 speedComparison:'NOT_CLAIMED_REPLAY_IS_NOT_A_FRESH_LATENCY_SAMPLE',status:'PASS'};
writeFileSync(outputFile,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
