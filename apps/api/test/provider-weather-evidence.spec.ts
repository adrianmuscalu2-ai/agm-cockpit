import { weatherToolEvidence, weatherSourceReferences } from '../src/premium-assistant/provider-weather-evidence';
import { PremiumAssistantService } from '../src/premium-assistant/premium-assistant.service';

const tool = {id:'ws_observed_weather',type:'web_search_call',status:'completed',action:{type:'search',query:'weather: Germany, Berlin',sources:[{type:'api',name:'oai-weather'}]}};
const now=new Date('2026-12-07T13:15:25.890Z');

describe('Typed provider weather evidence observed in live diagnostics',()=>{
 afterEach(()=>jest.restoreAllMocks());
 it('recognizes the API source without fabricating a URL and deduplicates streamed receipts',()=>{
  const evidence=weatherToolEvidence({type:'response.completed',response:{output:[tool]}});
  const sources=weatherSourceReferences('Cum va fi vremea mâine în Berlin?',[...evidence,...evidence],now);
  expect(sources).toHaveLength(1);
  expect(sources[0]).toMatchObject({origin:'oai-weather',retrievalType:'LIVE',freshness:{status:'CURRENT'},urlOrIdentifier:'openai:web_search:ws_observed_weather:oai-weather'});
 });
 it('does not trust model prose, unfinished calls, unknown APIs or weather evidence for addresses',()=>{
  expect(weatherToolEvidence({output_text:JSON.stringify(tool)})).toEqual([]);
  expect(weatherToolEvidence({output:[{...tool,status:'in_progress'}]})).toEqual([]);
  expect(weatherToolEvidence({output:[{...tool,action:{...tool.action,sources:[{type:'api',name:'unapproved-api'}]}}]})).toEqual([]);
  expect(weatherSourceReferences('Care este adresa?',weatherToolEvidence({output:[tool]}),now)).toEqual([]);
 });
 it('retains a real-source-shaped weather response in the existing service and exposes its provenance',async()=>{
  jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({status:'completed',output:[tool],output_text:'Prognoza recuperată indică ploaie dimineața.'})));
  const config={get:(key:string)=>key==='OPENAI_API_KEY'?'synthetic-provider-key':undefined} as any;
  const result=await new PremiumAssistantService(config).respond({userId:'fixture',companyId:'fixture',roles:['PREMIUM_ACCESS'],requestId:'fixture',correlationId:'fixture'},{productId:'agm-cockpit',moduleId:'premium-cockpit',language:'ro',confirmedText:'Cum va fi vremea mâine în Berlin?',history:[]});
  expect(result.text).toBe('Prognoza recuperată indică ploaie dimineața.');
  expect(result.sourceTrace).toMatchObject({status:'READY',counts:{live:1}});
  expect(result.timing.contextRecoveryMs).toEqual(expect.any(Number));
  expect(result.timing.serviceQueryMs).toEqual(expect.any(Number));
 });
});
