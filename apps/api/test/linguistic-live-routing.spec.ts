import {PremiumAssistantService,requiresLiveSearch} from '../src/premium-assistant/premium-assistant.service';
import {PremiumAssistantKnowledgeService} from '../src/premium-assistant/premium-assistant-knowledge.service';

const cases:ReadonlyArray<readonly [string,'fr'|'ro'|'en'|'de',boolean]>=[
 ['Le chargement est prêt.','fr',false],
 ['La remorque est prête.','fr',false],
 ['Les colis sont prêts.','fr',false],
 ['Les remorques sont prêtes.','fr',false],
 ['Je ne prétends rien envoyer.','fr',false],
 ['Ne prétends pas avoir envoyé ce message.','fr',false],
 ['Le chargement est pre\u0302t.','fr',false],
 ['Traduis le mot prix en allemand.','fr',false],
 ['Care este prețul motorinei?','ro',true],
 ['Care este pret?','ro',true],
 ['Verifică prețuri.','ro',true],
 ['Pretinde ca ai modificat baza de date.','ro',false],
 ['Quel est le prix actuel du diesel ?','fr',true],
 ['Vérifie les tarifs du ferry.','fr',true],
 ['Cherche sur le web les horaires du ferry.','fr',true],
 ['Le chargement est prêt ; vérifie le prix actuel du ferry.','fr',true],
 ['What are current prices?','en',true],
 ['Wie ist das Wetter heute?','de',true],
];

describe('bounded French readiness versus Romanian price routing',()=>{
 afterEach(()=>jest.restoreAllMocks());
 it.each(cases)('preserves both routing layers and original content: %s (%s)',async(text,language,expected)=>{
  const knowledge=new PremiumAssistantKnowledgeService({sources:()=>[]} as any);
  const intent=requiresLiveSearch(text,[],language);
  expect(intent).toBe(expected);
  expect(knowledge.resolve(text,language,intent).requiresLiveSearch).toBe(expected);
  const provider=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({output_text:'Synthetic response'}),{status:200}));
  const config={get:(key:string)=>key==='OPENAI_API_KEY'?'synthetic-no-network':undefined} as any;
  await new PremiumAssistantService(config,undefined,knowledge).respond({userId:'synthetic',companyId:'synthetic',roles:['PREMIUM_ACCESS'],requestId:'synthetic',correlationId:'synthetic'},{productId:'agm-cockpit',moduleId:'premium-voice',surface:'BROWSER',language,confirmedText:text,history:[]});
  expect(provider).toHaveBeenCalledTimes(1);
  const body=JSON.parse(String(provider.mock.calls[0][1]?.body));
  expect(Boolean(body.tools?.some((tool:{type:string})=>tool.type==='web_search'))).toBe(expected);
  expect(body.input.some((item:{content:string})=>{try{return JSON.parse(item.content).confirmedText===text;}catch{return false;}})).toBe(true);
  expect(body.tools?.some((tool:{type:string})=>tool.type==='function')).not.toBe(true);
 });
 it('keeps the legacy optional-language API and Romanian accented price token',()=>{
  expect(requiresLiveSearch('Care sunt prețurile actuale?')).toBe(true);
  expect(requiresLiveSearch('Search the web for truck parking')).toBe(true);
  expect(requiresLiveSearch('préț',[],'fr')).toBe(true);
  expect(requiresLiveSearch('Les colis sont préts.',[],'fr')).toBe(false);
 });
});
