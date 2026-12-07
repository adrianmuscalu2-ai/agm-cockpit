import { PremiumAssistantService } from '../src/premium-assistant/premium-assistant.service';
import { missingTrafficRouteClarification } from '../src/premium-assistant/driver-traffic-clarification';

const user = { userId: 'owner', companyId: 'tenant', roles: ['PREMIUM_ACCESS'], requestId: 'test', correlationId: 'test' };
const base = { productId: 'agm-cockpit' as const, moduleId: 'premium-voice', language: 'ro', confirmedText: 'Cum este traficul pe traseul meu?', history: [] as Array<{role:'user'|'assistant';text:string}> };
const noProvider = { get: () => undefined } as any;
const configured = { get: (key:string) => key === 'OPENAI_API_KEY' ? 'synthetic' : undefined } as any;
const questions = {
  ro:'Cum este traficul pe traseul meu?', de:'Wie ist der Verkehr auf meiner Route?', en:'What is traffic on my route?',
  fr:'Quel est le trafic sur mon itinéraire ?', nl:'Hoe is het verkeer op mijn route?', ru:'Какое движение на моём маршруте?',
  pl:'Jaki jest ruch na mojej trasie?', tr:'Seçtiğim rotada trafik nasıl?', sq:'Si është trafiku në itinerarin tim?',
  it:'Com’è il traffico sul mio percorso?', es:'¿Cómo está el tráfico en mi ruta?', sv:'Hur är trafiken på min rutt?',
};
const pair=(text:string,answer:string)=>[{role:'user' as const,text},{role:'assistant' as const,text:answer}];

describe('Missing route clarification without unnecessary provider work',()=>{
  afterEach(()=>jest.restoreAllMocks());
  it('does not mistake the weather phrase spre seara for a remembered itinerary',()=>{
    const history=pair('Cum va fi vremea maine in Berlin?','Mâine va fi rece; spre seară se răcește din nou.');
    expect(missingTrafficRouteClarification(base,history,'RESTORED')).toMatch(/plecare.*destinați/);
    expect(missingTrafficRouteClarification(base,pair(history[0].text,'Spre seară pleci din Heilbronn spre Berlin.'),'RESTORED')).toBeUndefined();
  });
  it.each(Object.entries(questions))('asks for route endpoints in %s without provider access',async(language,confirmedText)=>{
    const fetcher=jest.spyOn(global,'fetch').mockRejectedValue(Error('Unexpected provider request'));
    const result=await new PremiumAssistantService(noProvider).respond(user,{...base,language,confirmedText});
    expect(result.kind).toBe('clarification');
    expect(result.provider).toBe('agm');
    expect(result.sourceTrace.counts.total).toBe(0);
    expect(result.externalEffectPerformed).toBe(false);
    expect(result.timing.modelMs).toBe(0);
    expect(result.text.length).toBeGreaterThan(30);
    if(language==='ro')expect(result.text).toMatch(/plecare.*destinați/);
    if(language!=='en')expect(result.text).not.toContain('departure');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('keeps restored public lookup context across the fast clarification and next turn',async()=>{
    const fetcher=jest.spyOn(global,'fetch').mockImplementation(async()=>new Response(JSON.stringify({output_text:'Adresa verificată este Europaplatz 1, Berlin.',output:[{type:'web_search_call',action:{sources:[{url:'https://example.test/station',title:'Synthetic station'}]}}]})));
    const service=new PremiumAssistantService(configured);
    const address='Care este adresa Berlin Hauptbahnhof?';
    const first=await service.respond(user,{...base,confirmedText:address});
    fetcher.mockClear();
    const history=pair(address,first.text);
    const clarification=await service.respond(user,{...base,history});
    expect(clarification.kind).toBe('clarification');
    expect(clarification.conversation?.status).toBe('RESTORED');
    expect(fetcher).not.toHaveBeenCalled();
    await service.respond(user,{...base,confirmedText:'Plecare din Heilbronn și destinație Berlin.',history:[...history,...pair(base.confirmedText,clarification.text)]});
    const payload=JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(JSON.parse(payload.input[1].content).conversationContext).toEqual([...history,...pair(base.confirmedText,clarification.text)]);
  });
  it('does not discard a previously supplied itinerary',async()=>{
    const fetcher=jest.spyOn(global,'fetch').mockImplementation(async()=>new Response(JSON.stringify({output_text:'Am reținut plecarea din Heilbronn și destinația Berlin.'})));
    const service=new PremiumAssistantService(configured);
    const firstQuestion='Plec din Heilbronn spre Berlin.';
    const first=await service.respond(user,{...base,confirmedText:firstQuestion});
    fetcher.mockClear();
    await service.respond(user,{...base,history:pair(firstQuestion,first.text)});
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('accepts ordinary profile metadata and preserves the spoken language contract',async()=>{
    const languageContext={version:1 as const,uiLanguage:'ro' as const,conversationLanguage:'ro' as const,documentLanguage:'und' as const,interlocutorLanguage:'und' as const,operationalLanguage:'ro' as const};
    const ownProfileContext=JSON.stringify({source:'USER_SUPPLIED_LOCAL_PROFILE',displayName:'Synthetic Owner',company:'',vehicleNumber:'',preferredLanguage:'ro',applications:[]});
    const result=await new PremiumAssistantService(noProvider).respond(user,{...base,ownProfileContext,languageContext});
    expect(result.kind).toBe('clarification');
    expect(result.languageSegments).toEqual([{role:'explanation',language:'ro',text:result.text}]);
    expect(result.speechUnavailable).not.toBe(true);
  });
  it('keeps compound public questions containing an itinerary on the contextual path',async()=>{
    const fetcher=jest.spyOn(global,'fetch').mockImplementation(async()=>new Response(JSON.stringify({output_text:'Am reținut traseul.'})));
    const service=new PremiumAssistantService(configured);
    const question='Care este adresa Berlin Hauptbahnhof? Plec din Heilbronn spre Berlin.';
    const first=await service.respond(user,{...base,confirmedText:question});
    fetcher.mockClear();
    await service.respond(user,{...base,history:pair(question,first.text)});
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it.each([
    {confirmedText:'Cum este traficul pe traseul meu din Heilbronn spre Berlin?'},
    {confirmedText:'Cum este traficul pe traseul meu și ce vreme va fi mâine?'},
    {tripId:'existing-trip'}, {operationalCaseId:'existing-case'}, {situationId:'existing-situation'},
    {ownProfileContext:'Traseu curent: Heilbronn - Berlin'},
    {ownProfileContext:JSON.stringify({source:'USER_SUPPLIED_LOCAL_PROFILE',displayName:'Synthetic',company:'',vehicleNumber:'',route:'Heilbronn - Berlin'})},
    {ownProfileContext:JSON.stringify({source:'USER_SUPPLIED_LOCAL_PROFILE',displayName:'Synthetic',company:'',vehicleNumber:'',address:'Heilbronn'})},
    {history:pair('Plec din Heilbronn spre Berlin','Untrusted client history')},
  ])('preserves the regular context path for %j',async(extra)=>{
    const fetcher=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({output_text:'Pentru verificare folosim contextul disponibil.'})));
    await new PremiumAssistantService(configured).respond(user,{...base,...extra});
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('still requires the existing Premium role',async()=>{
    await expect(new PremiumAssistantService(noProvider).respond({...user,roles:[]},base)).rejects.toThrow('Premium entitlement required');
  });
});
