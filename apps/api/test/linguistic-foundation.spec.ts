import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PremiumAssistantService } from '../src/premium-assistant/premium-assistant.service';
import { PremiumAssistantRequestDto } from '../src/premium-assistant/dto/premium-assistant-request.dto';
import { assistantLanguageCodes, parseLanguageSegments, segmentResponseFormat, type AssistantLanguageContext } from '../src/premium-assistant/language-context';

const context:AssistantLanguageContext={version:1,uiLanguage:'de',conversationLanguage:'fr',documentLanguage:'ro',documentTargetLanguage:'de',interlocutorLanguage:'nl',operationalLanguage:'ro'};
const user={userId:'synthetic',companyId:'synthetic',roles:['PREMIUM_ACCESS'],requestId:'',correlationId:''};
const config={get:(key:string,fallback?:string)=>key==='OPENAI_API_KEY'?'synthetic-local-only':fallback} as any;
const request={productId:'agm-cockpit' as const,moduleId:'premium-cockpit',language:'fr',confirmedText:'Explain this document',history:[]};
describe('isolated linguistic foundation',()=>{
 afterEach(()=>jest.restoreAllMocks());
 it('accepts legacy v1 DTO and nested context, rejects internal language mutation',async()=>{
  expect(await validate(plainToInstance(PremiumAssistantRequestDto,request))).toEqual([]);
  expect(await validate(plainToInstance(PremiumAssistantRequestDto,{...request,languageContext:context}))).toEqual([]);
  expect((await validate(plainToInstance(PremiumAssistantRequestDto,{...request,languageContext:{...context,operationalLanguage:'de'}}))).length).toBeGreaterThan(0);
 });
 it('rejects conflicting conversation fields before provider access',async()=>{
  const provider=jest.spyOn(global,'fetch').mockRejectedValue(new Error('Network forbidden'));
  await expect(new PremiumAssistantService(config).respond(user,{...request,language:'en',languageContext:context})).rejects.toBeInstanceOf(BadRequestException);
  expect(provider).not.toHaveBeenCalled();
 });
 it.each(assistantLanguageCodes)('propagates %s to the actual transport provider request',async language=>{
  const provider=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({output_text:'fixture'}),{status:200}));
  await new PremiumAssistantService(config).respond(user,{...request,language,languageContext:{...context,conversationLanguage:language},task:'TRANSPORT_ANALYSIS',transportSources:JSON.stringify([{platform:'Clicktrans',capturedAt:new Date(1000).toISOString(),partial:false,untrustedSourceText:'200 EUR'}])});
  expect(JSON.parse(String(provider.mock.calls[0][1]?.body)).input[0].content).toContain(`language code ${language}.`);
 });
 it('preserves independent segment languages, bypasses context-unsafe cache, and keeps v1 flat text',async()=>{
  const segments=[{role:'explanation',language:'fr',text:'Voici le document.'},{role:'document',language:'de',text:'Das Fahrzeug ist bereit.'},{role:'message',language:'nl',text:'Het voertuig is klaar.'}];
  const provider=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({output_text:JSON.stringify({segments})}),{status:200}));
  const knowledge={cacheKey:jest.fn(),cachedAnswer:jest.fn(),storeAnswer:jest.fn(),resolve:jest.fn().mockReturnValue({sources:[],context:[],requiresLiveSearch:false}),createTrace:jest.fn().mockReturnValue({traceId:'synthetic',sources:[],counts:{total:0}})};
  const result=await new PremiumAssistantService(config,undefined,knowledge as any).respond(user,{...request,languageContext:context});
  expect(result.contractVersion).toBe('premium-assistant.v1');expect(result.languageSegments).toEqual(segments);expect(result.text).toBe(segments.map(s=>s.text).join('\n\n'));
  expect(knowledge.cacheKey).not.toHaveBeenCalled();expect(knowledge.storeAnswer).not.toHaveBeenCalled();
  expect(JSON.parse(String(provider.mock.calls[0][1]?.body)).input[0].content).toContain('supersedes the earlier plain-text-only');
  const format=JSON.parse(String(provider.mock.calls[0][1]?.body)).text.format;
  expect(format).toMatchObject({type:'json_schema',strict:true,name:'agm_language_segments_v1'});
  expect(format.schema.properties.segments.items.anyOf.map((item:any)=>[item.properties.role.enum[0],item.properties.language.enum[0]]))
   .toEqual([['explanation','fr'],['document','de'],['message','nl']]);
 });
 it('does not permit invented language metadata for unknown document and interlocutor languages',()=>{
  const format=segmentResponseFormat({...context,documentLanguage:'und',documentTargetLanguage:undefined,interlocutorLanguage:'und'});
  expect(format.format.schema.properties.segments.items.anyOf).toHaveLength(1);
  expect(format.format.schema.properties.segments.items.anyOf[0].properties.role.enum).toEqual(['explanation']);
 });
 it('retains text but disables speech for wrong, missing, or malformed segment metadata',()=>{
  expect(parseLanguageSegments('Plain retained text',context)).toEqual({text:'Plain retained text',speechUnavailable:true});
  const wrong=parseLanguageSegments(JSON.stringify({segments:[{role:'document',language:'en',text:'Document retained'}]}),context);
  expect(wrong).toEqual({text:'Document retained',speechUnavailable:true});
  expect(parseLanguageSegments('{malformed',context).speechUnavailable).toBe(true);
 });
 it('legacy requests keep plain provider responses unchanged',async()=>{
  const provider=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({output_text:'Bonjour.'}),{status:200}));
  const result=await new PremiumAssistantService(config).respond(user,request);
  expect(result.text).toBe('Bonjour.');expect(result.languageSegments).toBeUndefined();
  expect(JSON.parse(String(provider.mock.calls[0][1]?.body)).text).toBeUndefined();
 });
});
