import { PremiumAssistantService } from '../src/premium-assistant/premium-assistant.service';
import { assistantLanguageCodes } from '../src/premium-assistant/language-context';
import { clarificationLanguageMessage } from '../src/premium-assistant/local-language-messages';
const config={get:(key:string,fallback?:string)=>key==='OPENAI_API_KEY'?'synthetic-local-only':fallback} as any;
const user={userId:'synthetic',companyId:'synthetic',roles:['PREMIUM_ACCESS'],requestId:'',correlationId:''};
const request={productId:'agm-cockpit' as const,moduleId:'premium-cockpit',language:'en',confirmedText:'Vremea acum?',history:[]};
describe('bounded direct AGMa reply recovery',()=>{
 afterEach(()=>jest.restoreAllMocks());
 it.each([
  ['it','Non ho ottenuto una fonte verificabile'],
  ['es','No he obtenido una fuente verificable'],
  ['sv','Jag fick ingen verifierbar källa'],
 ])('keeps the live-evidence refusal in %s without asserting facts',async(language,expected)=>{
  jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({output_text:'Unverified temperature is 2 degrees.'}),{status:200}));
  const result=await new PremiumAssistantService(config).respond(user,{...request,language});
  expect(result.text).toContain(expected);expect(result.text).not.toContain('2 degrees');
  expect(result.sourceTrace.status).toBe('LIVE_VERIFICATION_IN_PROGRESS');expect(result.externalEffectPerformed).toBe(false);
 });
 it.each(assistantLanguageCodes)('localizes only an absent clarification in %s and preserves resolver authority',async language=>{
  const provider=jest.spyOn(global,'fetch').mockRejectedValue(new Error('Network forbidden'));
  const service=new PremiumAssistantService(config) as any;
  const resolved={contexts:[],authorizationDenials:[],failures:[],verifiedNoData:[],mandates:[],status:'CLARIFICATION_REQUIRED',clarifications:[]};
  const result=await service.respondFromLibraries(user,{...request,confirmedText:'local query',language},Date.now(),resolved);
  expect(result.text).toBe(clarificationLanguageMessage(language));expect(result.kind).toBe('clarification');
  const existing=await service.respondFromLibraries(user,{...request,confirmedText:'local query',language},Date.now(),{...resolved,clarifications:[{prompt:'Resolver-provided context-specific question'}]});
  expect(existing.text).toBe('Resolver-provided context-specific question');expect(provider).not.toHaveBeenCalled();
 });
});
