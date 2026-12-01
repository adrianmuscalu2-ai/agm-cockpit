import { conversationPlanningOnly } from '../src/premium-assistant/conversation-mode';
import { PremiumAssistantService } from '../src/premium-assistant/premium-assistant.service';
const history=[{role:'user',text:'Ajuta-ma sa-mi organizez ziua de azi.'},{role:'assistant',text:'Ce activitati au ore fixe?'},{role:'user',text:'Atelier 09:00, client 11:00, cumparaturi dupa client. Propune un plan, fara sa salvezi nimic.'}];
describe('conversation-only planning authority boundary',()=>{
 afterEach(()=>jest.restoreAllMocks());
 it('keeps edits and synthesis in conversation and allows a new explicit handoff request',()=>{
  for(const text of ['Schimba numai ora clientului la 15:00. Atelierul ramane la 09:00.','Doar reformuleaza planul din conversatie, nu pregati calendar sau alte actiuni.','Move the client to 15:00 in the proposed plan.'])expect(conversationPlanningOnly(text,history)).toBe(true);
  for(const text of ['Adauga in calendar intalnirea cu clientul la 15:00.','Deschide selectorul pentru alt asistent al telefonului, fara text.','Suna Maria','Pregateste navigatia la Hamburg'])expect(conversationPlanningOnly(text,history)).toBe(false);
 });
 it('removes phone tools for a plan edit and synthesizes instead of quoting history',async()=>{
  const config={get:(key:string,fallback?:string)=>key==='OPENAI_API_KEY'?'SYNTHETIC':fallback} as any;
  const svc=new PremiumAssistantService(config);const user={userId:'u',companyId:'c',roles:['PREMIUM_ACCESS'],requestId:'r',correlationId:'c'};
  const turns:Array<{role:'user'|'assistant';text:string}>=[];
  const spy=jest.spyOn(global,'fetch').mockImplementation(async()=>new Response(JSON.stringify({status:'completed',output_text:'Plan propus: atelier 09:00, client 15:00, cumparaturi dupa client.'})));
  for(const confirmedText of ['Ajuta-ma sa-mi organizez ziua de azi.','Schimba numai ora clientului la 15:00.','Doar reformuleaza planul din conversatie, nu pregati calendar sau alte actiuni.']){
   const result=await svc.respond(user,{productId:'agm-cockpit',moduleId:'premium-cockpit',language:'ro',surface:'ANDROID',actionProtocol:'agma.actions.v1',confirmedText,history:turns});
   expect(result.actionProposal).toBeUndefined();expect(result.text).toContain('Plan propus:');
   turns.push({role:'user',text:confirmedText},{role:'assistant',text:result.text});
  }
  expect(spy).toHaveBeenCalledTimes(3);
  for(const call of spy.mock.calls){const body=JSON.parse(String(call[1]?.body));expect((body.tools??[]).some((tool:any)=>tool.name==='prepare_phone_action')).toBe(false);}
 });
});
