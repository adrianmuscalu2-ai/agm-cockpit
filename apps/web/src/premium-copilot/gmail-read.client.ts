import { USER_ACCESS_TOKEN_KEY } from '../premium-access/premium-access.client';

export type LatestEmail = { providerMessageId: string; from: string; to: string; subject?: string; bodyText: string; occurredAt: string };

export async function readLatestEmail(): Promise<LatestEmail | null> {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | boolean | undefined> }).env;
  const base = (typeof env?.VITE_AGM_API_BASE_URL === 'string' ? env.VITE_AGM_API_BASE_URL.trim() : '') || (env?.DEV === true ? '/api/v1' : '');
  const token = sessionStorage.getItem(USER_ACCESS_TOKEN_KEY);
  if (!token) throw new Error('COMMUNICATION_AUTH_REQUIRED');
  const response = await fetch(`${base}/communications/messages/latest`, { headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
  if (!response.ok) throw new Error(`COMMUNICATION_API_FAILED:${response.status}`);
  const envelope = await response.json() as { data: LatestEmail | null };
  return envelope.data;
}
