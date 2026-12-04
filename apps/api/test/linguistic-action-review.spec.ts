import {assistantActionReview,validateAssistantAction,validateAssistantProposal} from '@agm/shared';
import {PremiumAssistantService} from '../src/premium-assistant/premium-assistant.service';
import {assistantLanguageCodes} from '../src/premium-assistant/language-context';
import {composeGmailAnswer,composeGmailAnswerForUser} from '../src/premium-assistant/premium-assistant-gmail.service';
import {unknownGmailSender} from '../src/premium-assistant/gmail-language-messages';
import {localLanguageMessage} from '../src/premium-assistant/local-language-messages';

const user={userId:'synthetic',companyId:'synthetic',roles:['PREMIUM_ACCESS'],requestId:'synthetic',correlationId:'synthetic'};
const config={get:(key:string)=>key==='OPENAI_API_KEY'?'synthetic-no-network':undefined} as any;
const empty={action:'NAVIGATION' as const,value:null,contextText:null,contactName:null,subject:null,startIso:null,hour:null,minute:null};
const opaque='SYNTHETIC <private> $& {name}';
const proposals=[
 {...empty,action:'NAVIGATION',value:opaque},
 {...empty,action:'CALENDAR',value:opaque,contextText:'User-supplied proposal only',startIso:'2026-12-04T10:00:00+01:00'},
 {...empty,action:'ALARM',value:opaque,hour:8,minute:7},
 {...empty,action:'DIAL',contactName:opaque},
 {...empty,action:'EMAIL_DRAFT',value:'synthetic@example.test',contextText:opaque,subject:'Opaque subject'},
 {...empty,action:'SHARE',contextText:opaque},
 {...empty,action:'ASSISTANT',contextText:opaque},
];
const disclaimers={ro:'nimic nu a fost executat',de:'es wurde nichts ausgeführt',en:'nothing has been executed',fr:'rien n’a été exécuté',nl:'er is niets uitgevoerd',ru:'никаких действий не выполнено',pl:'nie wykonano żadnego działania',tr:'hiçbir işlem yapılmadı',sq:'nuk është kryer asnjë veprim',it:'non è stata eseguita alcuna azione',es:'no se ha ejecutado ninguna acción',sv:'ingenting har utförts'};

describe('Actual action review and missing-sender localized branches',()=>{
 beforeEach(()=>jest.spyOn(Date,'now').mockReturnValue(Date.parse('2026-12-03T08:00:00Z')));
 afterEach(()=>jest.restoreAllMocks());
 it.each(assistantLanguageCodes)('preserves all seven proposal payloads and no-execution meaning in %s',language=>{
  for(const raw of proposals){const args=validateAssistantAction(raw)!;expect(args).not.toBeNull();const before=JSON.stringify(args);const text=assistantActionReview(args,language);
   expect(text).toContain(opaque);expect(text).toContain(disclaimers[language]);expect(JSON.stringify(args)).toBe(before);
   if(language!=='en')expect(text).not.toBe(assistantActionReview(args,'en'));
   if(args.action==='ALARM')expect(text).toContain('08:07');if(args.action==='CALENDAR')expect(text).toContain('2026-12-04 10:00+01:00');
  }
 });
 it.each(assistantLanguageCodes)('uses the localized proposal in actual service response for %s without execution',async language=>{
  const args=proposals[0];const fetchSpy=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({status:'completed',output:[{type:'function_call',name:'prepare_phone_action',arguments:JSON.stringify(args)}]})));
  const result=await new PremiumAssistantService(config).respond(user,{productId:'agm-cockpit',moduleId:'premium-voice',language,confirmedText:'Open navigation to SYNTHETIC destination.',history:[],surface:'ANDROID',actionProtocol:'agma.actions.v1'});
  expect(result.text).toContain(disclaimers[language]);expect(result.text).toContain(opaque);expect(result.actionProposal?.arguments).toEqual(args);expect(validateAssistantProposal(result.actionProposal)).not.toBeNull();expect(result.externalEffectPerformed).toBe(false);expect(fetchSpy).toHaveBeenCalledTimes(1);
 });
 it.each(assistantLanguageCodes)('localizes only an absent Gmail sender in %s',language=>{
  const message={id:'synthetic',threadId:'synthetic',from:'',to:'synthetic@example.test',subject:opaque,bodyText:'',occurredAt:'2026-12-03T08:00:00Z',attachments:[]};
  const result={intent:{operation:'LIST_RECENT' as const,gmailQuery:'',maxMessages:1},messages:[message],sources:[]};
  const text=composeGmailAnswer(result,language);expect(text).toContain(unknownGmailSender(language));if(language!=='ro')expect(text).not.toContain('expeditor necunoscut');
  expect(text).toContain(opaque);
  expect(composeGmailAnswerForUser(result,language).text).toBe(text);
  const named={...result,messages:[{...message,from:'SYNTHETIC Name <synthetic@example.test>'}]};
  expect(composeGmailAnswer(named,language)).toContain('SYNTHETIC Name');expect(composeGmailAnswer(named,language)).not.toContain(unknownGmailSender(language));expect(message.from).toBe('');expect(message.subject).toBe(opaque);
 });
 it.each(assistantLanguageCodes)('keeps literal template-like source text unchanged in %s',language=>{
  const source='SYNTHETIC $& {count} {source} {items}';
  expect(localLanguageMessage(language,'found',{source:'synthetic archive',text:source})).toContain(source);
  const result={intent:{operation:'LIST_RECENT' as const,gmailQuery:'',maxMessages:1},messages:[{id:'synthetic',threadId:'synthetic',from:'',to:'synthetic@example.test',subject:source,bodyText:'',occurredAt:'2026-12-03T08:00:00Z',attachments:[]}],sources:[]};
  expect(composeGmailAnswer(result,language)).toContain(source);
 });
 it('does not widen the proposal schema or grant authority through language',async()=>{
  expect(validateAssistantAction({...proposals[0],execute:true})).toBeNull();expect(validateAssistantAction({...proposals[0],action:'DIAL',value:'+491234',contactName:'SYNTHETIC'})).toBeNull();
  expect(()=>assistantActionReview(proposals[0] as any,'unsupported')).toThrow('UNSUPPORTED_ASSISTANT_LANGUAGE');
  const provider=jest.spyOn(global,'fetch');await expect(new PremiumAssistantService(config).respond({...user,roles:[]},{productId:'agm-cockpit',moduleId:'premium-voice',language:'fr',confirmedText:'synthetic',history:[],surface:'ANDROID',actionProtocol:'agma.actions.v1'})).rejects.toThrow('Premium');expect(provider).not.toHaveBeenCalled();
 });
});
