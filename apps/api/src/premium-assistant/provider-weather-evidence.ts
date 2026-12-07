import type { AssistantSourceReference } from './premium-assistant.contract';

export type WeatherToolEvidence = { callId: string; query: string };
type ToolItem = { type?: string; status?: string; id?: unknown; action?: {type?:string;sources?:Array<{type?:string;name?:string}>;query?:unknown;queries?:unknown[]} };

/** Observed provider protocol: weather uses a typed API source, without a URL.
 * Read only completed tool output, never model prose or function arguments.
 */
export function weatherToolEvidence(value: unknown): WeatherToolEvidence[] {
  if (!value || typeof value !== 'object') return [];
  const record = value as {type?:string;response?:{output?:ToolItem[]};item?:ToolItem;output?:ToolItem[]};
  const output = record.type === 'response.completed' ? record.response?.output
    : record.type === 'response.output_item.done' ? [record.item] : record.output;
  if (!Array.isArray(output)) return [];
  return output.flatMap(item => {
    if (item?.type !== 'web_search_call' || item.status !== 'completed'
      || typeof item.id !== 'string' || !/^ws_[a-z\d_-]{1,160}$/i.test(item.id)
      || item.action?.type !== 'search' || !Array.isArray(item.action.sources)
      || !item.action.sources.some(source => source?.type === 'api' && source.name === 'oai-weather')) return [];
    const query = item.action.query ?? item.action.queries?.[0];
    return typeof query === 'string' && query.length <= 2000 ? [{callId:item.id,query}] : [];
  });
}

export function weatherSourceReferences(question: string, evidence: WeatherToolEvidence[], observedAt: Date): AssistantSourceReference[] {
  const normalized=question.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if (!/(?:\b(?:vreme\w*|meteo\w*|weather|wetter|weer|pogod\w*|hava|moti|tempo|tiempo|vader\w*)\b|погод)/u.test(normalized)) return [];
  return [...new Map(evidence.map(item=>[item.callId,item])).values()].map(item=>({
    sourceId:`WEATHER-${item.callId}`, title:'Weather provider observation', origin:'oai-weather',
    // A provider receipt identifier is not a fabricated public URL.
    urlOrIdentifier:`openai:web_search:${item.callId}:oai-weather`, timestamp:observedAt.toISOString(),
    domain:['WEATHER'],language:'und',confidence:1,originType:'WEB',retrievalType:'LIVE',
    freshness:{status:'CURRENT',checkedAt:observedAt.toISOString(),expiresAt:new Date(observedAt.getTime()+60_000).toISOString(),ttlSeconds:60},
    provenance:{canonicalPath:null,sha256:null,authorityType:'EXTERNAL_PROVIDER',reviewStatus:'COMPLETED_PROVIDER_API_OBSERVATION'},
  }));
}
