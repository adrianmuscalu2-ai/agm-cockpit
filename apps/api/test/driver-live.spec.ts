import {answerDriverTraffic,isSelectedRouteTrafficQuestion} from '../src/premium-assistant/driver-traffic-answer';
import {PremiumAssistantService} from '../src/premium-assistant/premium-assistant.service';
import {TomTomGeocodingAdapter,TomTomTrafficAdapter} from '../src/live-adapters/provider-adapters';
import {requiresLiveSearch} from '../src/premium-assistant/premium-assistant.service';
import {plainToInstance} from 'class-transformer';
import {validate} from 'class-validator';
import {TrafficLiveDto} from '../src/live-adapters/live-adapter.dto';
const config={get:()=> 'test',getOrThrow:()=> 'test'} as any;
const origin={latitude:48.7,longitude:9.1},destination={latitude:52.5,longitude:13.4};
afterEach(()=>jest.restoreAllMocks());
describe('Companion addresses and route traffic',()=>{
 it('searches businesses and addresses and preserves candidate names',async()=>{
  const fetcher=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({results:[{poi:{name:'Company A'},address:{freeformAddress:'Street 1, Berlin'},position:{lat:52.5,lon:13.4},score:.9},{poi:{name:'Company B'},address:{freeformAddress:'Street 2, Berlin'},position:{lat:52.6,lon:13.5}}]})));
  const result=await new TomTomGeocodingAdapter(config).fetch({query:'Company Berlin',searchPlaces:true});
  expect(String(fetcher.mock.calls[0][0])).toContain('/search/2/search/');
  expect(result.normalizedLocation.label).toBe('Company A — Street 1, Berlin');
  expect(result.ambiguous).toBe(true);expect(result.alternatives).toHaveLength(1);
 });
 it('preserves existing street geocoding behavior',async()=>{
  const fetcher=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({results:[{address:{freeformAddress:'Street 1'},position:{lat:52.5,lon:13.4}}]})));
  await new TomTomGeocodingAdapter(config).fetch({query:'Street 1'});
  expect(String(fetcher.mock.calls[0][0])).toContain('/search/2/geocode/');
 });
 it('calculates route traffic using both endpoints with a three-minute validity',async()=>{
  const fetcher=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({routes:[{summary:{trafficDelayInSeconds:361}}]})));
  const result=await new TomTomTrafficAdapter(config).fetch({origin,destination,routeAware:true});
  const url=new URL(String(fetcher.mock.calls[0][0]));
  expect(url.pathname).toContain('48.7,9.1:52.5,13.4');expect(url.searchParams.get('traffic')).toBe('true');expect(url.searchParams.get('maxAlternatives')).toBe('0');
  expect(result).toMatchObject({coverage:'ROUTE',delayMinutes:7,congestionLevel:'UNKNOWN'});
  expect(Date.parse(result.validUntil)-Date.parse(result.timestamp)).toBe(180000);
  expect(result.warnings).toContain('FASTEST_CAR_ROUTE_NOT_TRUCK_NAVIGATION');
 });
 it.each([undefined,-1,'0',null])('rejects missing or invalid delay %s instead of claiming free flow',async(delay)=>{
  jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({routes:[{summary:{trafficDelayInSeconds:delay}}]})));
  await expect(new TomTomTrafficAdapter(config).fetch({origin,destination,routeAware:true})).rejects.toThrow();
 });
 it('keeps point traffic explicitly scoped to a point',async()=>{
  jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({flowSegmentData:{currentSpeed:20,freeFlowSpeed:60,currentTravelTime:180,freeFlowTravelTime:60}})));
  expect(await new TomTomTrafficAdapter(config).fetch({origin,destination})).toMatchObject({coverage:'POINT',delayMinutes:2});
 });
 it('rejects out-of-range coordinates at the API boundary',async()=>{
  expect((await validate(plainToInstance(TrafficLiveDto,{origin:{latitude:100,longitude:9},destination,routeAware:true}))).length).toBeGreaterThan(0);
 });
 it('looks up public addresses while leaving private address requests local',()=>{
  expect(requiresLiveSearch('Care este adresa firmei X din Berlin?')).toBe(true);
  expect(requiresLiveSearch('Da-mi adresa hotelului X din Berlin')).toBe(true);
  expect(requiresLiveSearch('What is the address of Company X?')).toBe(true);
  expect(requiresLiveSearch('Care este adresa mea de email?')).toBe(false);
 });
});

describe('Selected route conversation',()=>{
 const user={userId:'owner',companyId:'tenant',roles:['PREMIUM_ACCESS'],requestId:'test',correlationId:'test'};
 const fixture=(mode='LIVE')=>({mode,data:{contractType:'TrafficSnapshot',coverage:'ROUTE',provider:'tomtom',freshness:'LIVE',timestamp:new Date().toISOString(),validUntil:new Date(Date.now()+180000).toISOString(),delayMinutes:8,confidence:90,sourceReference:'tomtom:routing-v1:traffic'}});
 it('answers from the route provider without calling the language model',async()=>{
  const fetcher=jest.spyOn(global,'fetch');const adapters={resolve:jest.fn().mockResolvedValue(fixture())};
  const service=new PremiumAssistantService(config,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,adapters as any);
  const result=await service.respond(user,{productId:'agm-cockpit',moduleId:'premium-cockpit',language:'ro',history:[],confirmedText:'Cum este traficul pe traseul meu?',selectedTrafficRoute:{origin,destination}});
  expect(adapters.resolve).toHaveBeenCalledWith('TRAFFIC',{origin,destination,routeAware:true},user);
  expect(fetcher).not.toHaveBeenCalled();expect(result.provider).toBe('agm');expect(result.text).toContain('8 minute');expect(result.text).toContain('UTC');expect(result.sourceTrace.status).toBe('READY');
 });
 it('does not use selected coordinates for a question about another route',()=>{
  expect(isSelectedRouteTrafficQuestion('Cum e traficul la Hamburg?')).toBe(false);
  expect(isSelectedRouteTrafficQuestion('traffic on my route')).toBe(true);
 });
 it.each(['STALE_CACHE','MANUAL'])('refuses %s as current route evidence',async(mode)=>{
  const result=await answerDriverTraffic({resolve:jest.fn().mockResolvedValue(fixture(mode))} as any,user,{origin,destination},'ro');
  expect(result.sources).toEqual([]);expect(result.text).toContain('Nu am putut verifica');
 });
 it('does not invent traffic when the provider fails',async()=>{
  const result=await answerDriverTraffic({resolve:jest.fn().mockRejectedValue(Error('quota'))} as any,user,{origin,destination},'ro');
  expect(result.sources).toEqual([]);expect(result.text).not.toContain('8 minute');
 });
});
