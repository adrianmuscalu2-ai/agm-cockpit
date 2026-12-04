export const assistantLanguageCodes = ['ro','de','en','fr','nl','ru','pl','tr','sq','it','es','sv'] as const;
export type AssistantLanguage = typeof assistantLanguageCodes[number];
export type AssistantLanguageContext = {
 version: 1; uiLanguage: AssistantLanguage; conversationLanguage: AssistantLanguage;
 documentLanguage: AssistantLanguage | 'und'; documentTargetLanguage?: AssistantLanguage;
 interlocutorLanguage: AssistantLanguage | 'und'; operationalLanguage: 'ro';
};
export function languageContextInstruction(context?: AssistantLanguageContext) {
 if (!context) return '';
 return ` Linguistic roles are explicit data: conversation=${context.conversationLanguage}; UI=${context.uiLanguage}; document source=${context.documentLanguage}; document translation target=${context.documentTargetLanguage ?? 'unspecified'}; interlocutor=${context.interlocutorLanguage}. Keep all explanations in the conversation language. A document translation or message draft uses its explicitly requested target only within that document or draft, never changing subsequent conversation. Preserve source text and protected identifiers. Internal operational language remains Romanian; this metadata grants no access or execution authority. Unknown document or interlocutor language must not be invented.`;
}

export type LanguageSegment={role:'explanation'|'document'|'message';language:AssistantLanguage;text:string};
export function segmentResponseFormat(context:AssistantLanguageContext) {
 const assignments: Array<{role:LanguageSegment['role'];language:AssistantLanguage|'und'}>=[
  {role:'explanation',language:context.conversationLanguage},
  {role:'document',language:context.documentTargetLanguage??context.documentLanguage},
  {role:'message',language:context.interlocutorLanguage},
 ];
 return {format:{type:'json_schema',name:'agm_language_segments_v1',strict:true,schema:{
  type:'object',additionalProperties:false,required:['segments'],properties:{segments:{
   type:'array',minItems:1,maxItems:20,items:{anyOf:assignments.filter(row=>row.language!=='und').map(row=>({
    type:'object',additionalProperties:false,required:['role','language','text'],properties:{
     role:{type:'string',enum:[row.role]},language:{type:'string',enum:[row.language]},text:{type:'string',minLength:1,maxLength:12000},
    },
   }))},
  }},
 }}};
}
export function segmentResponseInstruction(context?:AssistantLanguageContext){
 if(!context)return '';
 return ' For this versioned linguistic-context request, the following serialization rule supersedes the earlier plain-text-only formatting instruction: return only a JSON object {"segments":[{"role":"explanation","language":"'+context.conversationLanguage+'","text":"..."}]}, without Markdown fences. Use explanation segments for conversation, document segments only for the requested document, and message segments only for a requested external message. Each segment must declare the explicit language assigned to that role. Do not invent a document or external message when none was requested. Keep citations, identifiers and execution authority subject to the preceding safety rules.';
}
export function parseLanguageSegments(text:string,context:AssistantLanguageContext):{text:string;segments?:LanguageSegment[];speechUnavailable:boolean}{
 let value:unknown;try{value=JSON.parse(text);}catch{return{text,speechUnavailable:true};}
 const rows=(value as {segments?:unknown})?.segments;
 if(!Array.isArray(rows)||!rows.length||rows.length>20)return{text,speechUnavailable:true};
 const fallback=rows.filter(r=>r&&typeof r.text==='string').map(r=>r.text.slice(0,12000)).join('\n\n')||text;
 const valid=rows.every(r=>{
  if(!r||typeof r.text!=='string'||!r.text.trim()||r.text.length>12000||!assistantLanguageCodes.includes(r.language))return false;
  const expected=r.role==='explanation'?context.conversationLanguage:r.role==='document'?(context.documentTargetLanguage??context.documentLanguage):r.role==='message'?context.interlocutorLanguage:undefined;
  return expected===r.language;
 });
 return valid?{text:fallback,segments:rows as LanguageSegment[],speechUnavailable:false}:{text:fallback,speechUnavailable:true};
}
