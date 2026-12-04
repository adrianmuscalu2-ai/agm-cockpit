import assert from 'node:assert/strict';
import {createOcrController,type OcrControllerState,type OcrProcessOutcome} from '../src/ocr/ocr.controller';
import {createGlobalCameraOcrService} from '../src/global-camera-ocr/global-camera-ocr.service';
import {basicLanguageCodes,type BasicLanguageCode} from '../src/language-registry';
const file=new File(['synthetic'],'fixture.png',{type:'image/png'});
const deferred=<T>()=>{let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>resolve=r);return {promise,resolve};};
const state:OcrControllerState={profile:{preferredLanguage:'de'},translatorTargetLanguage:'it',translatorText:'draft',ocrImageDataUrl:'',ocrExtractedText:'',ocrConfidence:0,ocrHistory:[],isOcrProcessing:false,status:''};
let language:BasicLanguageCode|'und'='und',calls:BasicLanguageCode[]=[],pending:ReturnType<typeof deferred<{text:string;confidence:number;isUsable:boolean}>>|undefined;
const controller=createOcrController({state,sourceLanguage:()=>language,render:()=>{},compress:async()=> 'synthetic-image',recognize:async(_file,lang)=>{calls.push(lang);return pending?pending.promise:{text:`recognized ${lang}`,confidence:90,isUsable:true};},message:key=>key,detectLanguage:()=> 'en',createId:()=> 'test',now:()=> '2026-12-03T00:00:00Z',persist:()=>{}});
assert.equal((await controller.process(file)).status,'source-language-required');assert.equal(calls.length,0);assert.equal(state.translatorText,'draft');
for(const lang of basicLanguageCodes){language=lang;assert.equal((await controller.process(file)).status,'completed');assert.equal(calls.at(-1),lang);assert.equal(state.profile.preferredLanguage,'de');}
language='ru';await controller.process(file);language='fr';controller.saveTranslation('recognized ru','translation');assert.equal(state.ocrHistory[0].sourceLanguage,'ru','Archive captures recognition source, not later preferences');
for(const change of ['edit','source','cancel','translator'] as const){
 language='fr';pending=deferred();const run=controller.process(file);await Promise.resolve();
 if(change==='edit')state.ocrExtractedText='manual correction';
 if(change==='source')language='pl';
 if(change==='cancel')controller.cancel();
 if(change==='translator')state.translatorText='new translator draft';
 const before={text:state.ocrExtractedText,translator:state.translatorText,image:state.ocrImageDataUrl};
 pending.resolve({text:'stale result',confidence:99,isUsable:true});assert.equal((await run).status,'cancelled');
 assert.deepEqual({text:state.ocrExtractedText,translator:state.translatorText,image:state.ocrImageDataUrl},before);
}
let late=deferred<OcrProcessOutcome>(),applied=0;
const global=createGlobalCameraOcrService({process:()=>late.promise,applyResult:()=>applied++,changed:()=>{}});
for(const action of ['close','edit','clear','reopen'] as const){
 late=deferred();global.open('email');const run=global.process(file);const before=applied;
 if(action==='close')global.close();if(action==='edit')global.edit('manual');if(action==='clear')global.clear();if(action==='reopen')global.open('cockpit');
 const expected=applied;late.resolve({status:'completed',text:'stale',confidence:99,imageDataUrl:'old'});await run;
 assert.equal(applied,expected);assert.notEqual(global.snapshot.text,'stale');assert.ok(expected>=before);
}
console.log('PASS: explicit source all12; und blocked; archive provenance; four late-result guards; four global-session guards. Synthetic recognition contracts only.');
