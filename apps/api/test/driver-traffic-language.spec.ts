import {answerDriverTraffic,isSelectedRouteTrafficQuestion} from '../src/premium-assistant/driver-traffic-answer';
import {driverTrafficMessage,driverTrafficMessages} from '../src/premium-assistant/driver-traffic-messages';
import {PremiumAssistantService} from '../src/premium-assistant/premium-assistant.service';

const questions={ro:'Care este traficul pe traseul meu?',de:'Wie ist der Verkehr auf meiner Route?',en:'What is traffic on my route?',fr:'Quel est le trafic sur mon itinéraire ?',nl:'Hoe is het verkeer op mijn route?',ru:'Какое движение на моём маршруте?',pl:'Jaki jest ruch na mojej trasie?',tr:'Seçtiğim rotada trafik nasıl?',sq:'Si është trafiku në itinerarin tim?',it:'Com’è il traffico sul mio percorso?',es:'¿Cómo está el tráfico en mi ruta?',sv:'Hur är trafiken på min rutt?'};
const user={userId:'synthetic-user',companyId:'synthetic-tenant',roles:['PREMIUM_ACCESS'],requestId:'synthetic-request',correlationId:'synthetic-correlation'};
const route={origin:{latitude:52.52,longitude:13.405},destination:{latitude:52.53,longitude:13.415},routeAware:true};
const data={contractType:'TrafficSnapshot',coverage:'ROUTE',freshness:'LIVE',timestamp:'2026-12-03T08:00:00.000Z',validUntil:'2026-12-03T08:10:00.000Z',delayMinutes:7.5,provider:'SYNTHETIC $& {delay}',sourceReference:'synthetic-source-ref',confidence:90};

describe('Bounded selected-route traffic language contract',()=>{
 beforeEach(()=>jest.spyOn(Date,'now').mockReturnValue(Date.parse('2026-12-03T08:05:00.000Z')));
 afterEach(()=>jest.restoreAllMocks());
 it.each(Object.entries(questions))('keeps verified observations and fail-closed boundaries in %s',async(language,question)=>{
  expect(isSelectedRouteTrafficQuestion(question)).toBe(true);
  const unavailable=await answerDriverTraffic(undefined,user,route,language);
  expect(unavailable.sources).toEqual([]);expect(unavailable.text).toBe(driverTrafficMessages[language as keyof typeof questions].unavailable);
  if(language!=='en')expect(unavailable.text).not.toBe(driverTrafficMessages.en.unavailable);
  const resolve=jest.fn().mockResolvedValue({mode:'LIVE',snapshotId:'synthetic-snapshot',data});
  const result=await answerDriverTraffic({resolve} as any,user,route,language);
  expect(resolve).toHaveBeenCalledTimes(1);expect(resolve).toHaveBeenCalledWith('TRAFFIC',route,user);
  expect(result.text).toContain('7.5');expect(result.text).toContain('SYNTHETIC $& {delay}');expect(result.text).toContain(data.timestamp+' (UTC)');
  expect(result.sources).toHaveLength(1);expect(result.sources[0]).toMatchObject({origin:data.provider,urlOrIdentifier:data.sourceReference,timestamp:data.timestamp,confidence:0.9,retrievalType:'LIVE',freshness:{status:'CURRENT',expiresAt:data.validUntil,ttlSeconds:300}});
  if(language!=='en')expect(result.text).not.toBe(driverTrafficMessage('en','observed',{delay:'7.5',provider:data.provider,at:data.timestamp}));
  for(const invalid of [{mode:'UNAVAILABLE'}, {data:{...data,coverage:'POINT'}}, {data:{...data,freshness:'STALE'}}, {data:{...data,validUntil:'2026-12-03T08:04:59.000Z'}}, {data:{...data,validUntil:'invalid'}}, {data:{...data,timestamp:'invalid'}}, {data:{...data,delayMinutes:-1}}, {data:{...data,delayMinutes:NaN}}, {data:{...data,contractType:'Other'}}]){
   const bad={resolve:async()=>({mode:'LIVE',snapshotId:'synthetic-snapshot',data,...invalid})};
   expect(await answerDriverTraffic(bad as any,user,route,language)).toEqual(unavailable);
  }
  expect(await answerDriverTraffic({resolve:async()=>{throw Error('synthetic unavailable')}} as any,user,route,language)).toEqual(unavailable);
  const zero=await answerDriverTraffic({resolve:async()=>({mode:'CACHE',snapshotId:'synthetic-snapshot',data:{...data,delayMinutes:0}})} as any,user,route,language);
  expect(zero.sources[0]?.retrievalType).toBe('CACHE');expect(zero.text).toContain('0');
 });
 it.each(Object.entries(questions))('uses the actual local service branch in %s without provider HTTP',async(language,confirmedText)=>{
  const fetchSpy=jest.spyOn(global,'fetch').mockRejectedValue(Error('Provider HTTP forbidden in traffic fixture'));
  const service=new PremiumAssistantService({get:()=>undefined} as any,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,{resolve:async()=>({mode:'LIVE',data})} as any);
  const result=await service.respond(user,{productId:'agm-cockpit',moduleId:'premium-voice',language,confirmedText,selectedTrafficRoute:route,surface:'BROWSER',history:[]} as any);
  expect(result.provider).toBe('agm');expect(result.externalEffectPerformed).toBe(false);expect(result.sourceTrace.status).toBe('READY');expect(result.text).toContain(data.provider);expect(fetchSpy).not.toHaveBeenCalled();
 });
 it('preserves established mixed phrases and rejects non-route questions',()=>{
  expect(isSelectedRouteTrafficQuestion('Cum e traffic pe traseul meu?')).toBe(true);
  for(const text of ['What does traffic mean?','What is the traffic in Berlin?','My route has 30 km.','Que signifie trafic ?','Что означает движение?','Hur lång är min rutt?'])expect(isSelectedRouteTrafficQuestion(text)).toBe(false);
  expect(()=>driverTrafficMessage('unsupported','unavailable')).toThrow('UNSUPPORTED_ASSISTANT_LANGUAGE');
 });
 it('has all12 complete messages with exact dynamic field contracts',()=>{
  expect(Object.keys(driverTrafficMessages).sort()).toEqual(Object.keys(questions).sort());
  for(const row of Object.values(driverTrafficMessages)){
   expect(row.unavailable.trim()).toBeTruthy();expect(row.observed.trim()).toBeTruthy();
   expect([...row.observed.matchAll(/\{(\w+)\}/g)].map(match=>match[1]).sort()).toEqual(['at','delay','provider']);
  }
 });
});
