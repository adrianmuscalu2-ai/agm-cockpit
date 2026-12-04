import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {basicLanguageCodes} from '../src/language-registry';
import {driverLiveCopy,driverLiveFormat} from '../src/premium-voice-shell/driver-live.i18n';
import {renderDriverLive,isSelectedRouteTrafficQuestion,driverRouteForQuestion} from '../src/premium-voice-shell/driver-live';

const phrases={ro:'Cum este traficul pe traseul meu?',de:'Wie ist der Verkehr auf meiner Route?',en:'What is the traffic on my route?',fr:'Quel est le trafic sur mon trajet ?',nl:'Hoe is het verkeer op mijn route?',ru:'Какая дорожная обстановка на моём маршруте?',pl:'Jaki jest ruch na mojej trasie?',tr:'Rotamda trafik nasıl?',sq:'Si është trafiku në itinerarin tim?',it:'Com’è il traffico sul mio percorso?',es:'¿Cómo está el tráfico en mi ruta?',sv:'Hur är trafiken på min rutt?'};
const onlyTraffic={ro:'trafic',de:'Verkehr',en:'traffic',fr:'circulation',nl:'verkeer',ru:'пробки',pl:'ruch',tr:'trafik',sq:'trafiku',it:'traffico',es:'tráfico',sv:'trafiken'};
const onlyRoute={ro:'ruta mea',de:'meiner Route',en:'my route',fr:'mon trajet',nl:'mijn route',ru:'моём маршруте',pl:'mojej trasie',tr:'rotamda',sq:'itinerarin tim',it:'mio percorso',es:'mi ruta',sv:'min rutt'};
const placeholders=(v:string)=>[...v.matchAll(/\{[a-zA-Z]+\}/g)].map(x=>x[0]).sort();
const checks=[];
for(const language of basicLanguageCodes){
 const c=driverLiveCopy[language],html=renderDriverLive(language);
 assert.equal(Object.keys(c).length,34);assert.deepEqual(Object.keys(c),Object.keys(driverLiveCopy.en));
 for(const key of Object.keys(c) as (keyof typeof c)[]){assert.ok(c[key].trim());assert.deepEqual(placeholders(c[key]),placeholders(driverLiveCopy.en[key]));assert.ok(!/\uFFFD/.test(c[key]));}
 assert.ok(html.includes(c.title));assert.ok(html.includes(c.limitation));assert.ok(html.includes(c.monitorHint));assert.ok(c.limitation.includes('GPS'));
 assert.ok(isSelectedRouteTrafficQuestion(phrases[language],language));
 assert.ok(isSelectedRouteTrafficQuestion(c.questionHint,language),'displayed example must work');
 assert.ok(!isSelectedRouteTrafficQuestion(onlyTraffic[language],language));assert.ok(!isSelectedRouteTrafficQuestion(onlyRoute[language],language));
 assert.ok(!isSelectedRouteTrafficQuestion('unrelated x'+onlyTraffic[language]+'x '+onlyRoute[language],language));
 assert.equal(driverRouteForQuestion(phrases[language],language),undefined,'no route may be invented');
 assert.equal(driverLiveFormat(c.route,{origin:'Depot $& {destination}',destination:'Port <3>'}).includes('Depot $& {destination}'),true,'opaque labels must not undergo recursive interpolation');
 checks.push({language,keys:34,positiveIntent:'PASS',trafficOnlyRejected:'PASS',routeOnlyRejected:'PASS',unknownRoute:'PASS'});
}
assert.ok(!isSelectedRouteTrafficQuestion(phrases.ro,'fr'),'explicit conversation language prevents cross-language capture');
assert.ok(isSelectedRouteTrafficQuestion(phrases.ro),'legacy omitted-language caller remains supported');
const out='../continuation/driver-live';mkdirSync(out,{recursive:true});writeFileSync(out+'/unit-results.json',JSON.stringify({status:'PASS',checks,professionalCertification:false,scope:'Localized catalog structure and bounded route intent, no API requests'},null,2));
console.log('PASS driver-live all12, 408 localized values, placeholders and bounded route intent');
