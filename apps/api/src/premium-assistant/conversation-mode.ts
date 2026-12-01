import { isPersonalOrganizationRequest } from '@agm/shared';

type Turn = { role: string; text: string };
const normalize = (text:string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const planning = (text:string) => isPersonalOrganizationRequest(text) || /\b(plan|planul|planului|programul|programului|ordinea|reformuleaza|reformulate|revise|schedule|tagesplan)\b/.test(normalize(text));

/** Determines proposal eligibility only. It never authorizes an external effect. */
export function conversationPlanningOnly(text:string, history:ReadonlyArray<Turn> = []):boolean {
 const value=normalize(text);
 const inPlanning=planning(text)||history.slice(-10).some(turn=>turn.role==='user'&&planning(turn.text));
 if (!inPlanning) return false;
 // Explicit discussion-only constraints take precedence over a quoted action word.
 if (/\b(?:nu|don't|do not|nicht)\b.{0,35}\b(?:pregati|salva|crea|trimite|executa|prepare|save|create|send|execute|speichern|erstellen)\b/.test(value)) return true;
 const requestedAction=/\b(?:adauga|creeaza|salveaza|programeaza|deschide|porneste|navigheaza|suna|apeleaza|trimite|partajeaza|distribuie|transfera|pregateste|add|create|save|open|launch|navigate|call|send|share|transfer|prepare|offne|erstelle|speichere|anrufen)\b/.test(value);
 const actionTarget=/\b(?:calendar|calendare|alarma|alarm|eveniment|event|memento|reminder|navigatia|navigatie|navigation|maps|waze|tomtom|contact|contactul|asistent|asistentul|assistant|selectorul|email|e-mail|mesaj|message|text|partajarea|calendarul|kalender|wecker|assistent)\b/.test(value);
 const directAction=/\b(?:navigheaza|suna|apeleaza|partajeaza|distribuie|navigate|call|share|anrufen)\b/.test(value);
 return !(directAction||(requestedAction&&actionTarget));
}
