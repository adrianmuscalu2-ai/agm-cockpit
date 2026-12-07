import type { PremiumAssistantRequestDto } from './dto/premium-assistant-request.dto';

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i').replace(/[¿?.,!‘’']/g, '').replace(/\s+/g, ' ').trim();
const bareQuestions = new Set([
  'Cum este traficul pe traseul meu?', 'Care este traficul pe traseul meu?', 'Cum e traficul pe traseul meu?',
  'Wie ist der Verkehr auf meiner Route?', 'What is traffic on my route?', 'How is traffic on my route?', 'How is the traffic on my route?',
  'Quel est le trafic sur mon itinéraire ?', 'Hoe is het verkeer op mijn route?', 'Какое движение на моём маршруте?',
  'Jaki jest ruch na mojej trasie?', 'Seçtiğim rotada trafik nasıl?', 'Si është trafiku në itinerarin tim?',
  'Com’è il traffico sul mio percorso?', '¿Cómo está el tráfico en mi ruta?', 'Hur är trafiken på min rutt?',
].map(normalize));

const messages: Record<string, string> = {
  ro: 'De unde pleci și care este destinația? Am nevoie de punctul de plecare și destinație pentru a verifica traficul pe traseu.',
  de: 'Wo startest du und was ist dein Ziel? Ich brauche Start und Ziel, um den Verkehr auf deiner Route zu prüfen.',
  en: 'What are your departure point and destination? I need both to check traffic on your route.',
  fr: 'Quel est ton point de départ et ta destination ? Il me faut les deux pour vérifier le trafic sur ton itinéraire.',
  nl: 'Wat zijn je vertrekpunt en bestemming? Ik heb beide nodig om het verkeer op je route te controleren.',
  ru: 'Откуда вы выезжаете и куда направляетесь? Для проверки движения на маршруте нужны пункт отправления и пункт назначения.',
  pl: 'Skąd wyruszasz i dokąd jedziesz? Potrzebuję punktu początkowego i celu, aby sprawdzić ruch na trasie.',
  tr: 'Nereden yola çıkıyorsun ve nereye gidiyorsun? Rotandaki trafiği kontrol etmek için başlangıç ve varış noktası gerekiyor.',
  sq: 'Nga nisesh dhe cili është destinacioni? Më duhen të dyja për të kontrolluar trafikun në itinerarin tënd.',
  it: 'Da dove parti e qual è la destinazione? Mi servono entrambi per controllare il traffico sul tuo percorso.',
  es: '¿Cuál es tu punto de salida y tu destino? Necesito ambos para comprobar el tráfico en tu ruta.',
  sv: 'Varifrån åker du och vad är din destination? Jag behöver båda för att kontrollera trafiken på din rutt.',
};

const routeHints = /\b(traseu\w*|ruta|rute\w*|plec\w*|porn\w*|destin\w*|calator\w*|merg\w*|spre|route\w*|itiner\w*|depart\w*|start\w*|driv\w*|travel\w*|going|journey|from|via|fahrt\w*|fahre\w*|ziel\w*|abfahrt\w*)\b/;

function ordinaryProfileOnly(context?: string): boolean {
  if (!context) return true;
  try {
    const profile = JSON.parse(context);
    const keys = new Set(['source', 'displayName', 'company', 'vehicleNumber', 'preferredLanguage', 'phone', 'email', 'address', 'applications', 'limitation']);
    return profile?.source === 'USER_SUPPLIED_LOCAL_PROFILE' && Object.keys(profile).every(key => keys.has(key)) &&
      !profile.address && ['displayName', 'company', 'vehicleNumber'].every(key => typeof profile[key] === 'string' && !routeHints.test(normalize(profile[key])));
  } catch { return false; }
}

function onlyPublicLookup(question: string): boolean {
  const text = normalize(question);
  // Deliberately narrow: unfamiliar dialogue must keep the regular contextual path.
  return !routeHints.test(text) && /^(?:(?:care este adresa|what is the address of) [\p{L}\d ()-]+|(?:cum (?:va fi|este) vremea(?: maine| azi)? in|what is the weather(?: tomorrow| today)? in) [\p{L}\d ()-]+)$/u.test(text);
}

/** Ask locally only when no selected, supplied or remembered itinerary can be lost.
 * This is a question, never a traffic observation or evidence of provider access.
 */
export function missingTrafficRouteClarification(request: PremiumAssistantRequestDto, history: readonly {role: 'user' | 'assistant'; text: string}[], continuity: string): string | undefined {
  if (!bareQuestions.has(normalize(request.confirmedText)) || !Object.prototype.hasOwnProperty.call(messages, request.language)) return undefined;
  if (request.selectedTrafficRoute || request.tripId || request.operationalCaseId || request.situationId || request.savedPlanId || request.transportPlanContext || request.task || continuity === 'UNAVAILABLE' || !ordinaryProfileOnly(request.ownProfileContext)) return undefined;
  for (let index = 0; index < history.length; index += 2) {
    const question = history[index], answer = history[index + 1];
    if (question?.role !== 'user' || answer?.role !== 'assistant') return undefined;
    const previousClarification = bareQuestions.has(normalize(question.text)) && Object.values(messages).includes(answer.text);
    // A forecast's "towards evening" is a time, not an itinerary endpoint.
    const answerWithoutTimeOfDay = normalize(answer.text).replace(/\bspre (?:seara|dimineata|pranz|amiaza|noapte)\b/g, '');
    if (!previousClarification && (!onlyPublicLookup(question.text) || routeHints.test(answerWithoutTimeOfDay))) return undefined;
  }
  return messages[request.language];
}
