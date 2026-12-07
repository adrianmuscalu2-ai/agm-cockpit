import { USER_ACCESS_TOKEN_KEY } from './premium-access/premium-access.client';

export function apiBaseUrl() {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | boolean | undefined> }).env;
  const configured = typeof env?.VITE_AGM_API_BASE_URL === 'string' ? env.VITE_AGM_API_BASE_URL.trim() : '';
  const development = env?.DEV ? '/api/v1' : '';
  return (configured || development).replace(/\/$/, '');
}

export function resolveApiUrl(path: string) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${apiBaseUrl()}${normalized}`;
}

type SessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const defaultClient = createAuthenticatedApiClient({
  baseUrl: apiBaseUrl,
  storage: () => globalThis.sessionStorage,
  fetch: (...args) => globalThis.fetch(...args),
});

export const authenticatedApiFetch = defaultClient;

/** Shared by the existing application connectors and permission guardian.
 * Temporary provider failures must not erase a valid local session. */
export function createAuthenticatedApiClient(input: {
  baseUrl: () => string;
  storage: () => SessionStorage | undefined;
  fetch: typeof fetch;
}) {
  let refreshPromise: Promise<string | null> | null = null;
  const storedToken = () => input.storage()?.getItem(USER_ACCESS_TOKEN_KEY) ?? null;

  async function fetchWithToken(url: string, token: string | null, init: RequestInit) {
    init.signal?.throwIfAborted();
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return input.fetch(url, {...init, credentials: 'include', headers});
  }

  async function refreshAccessToken(force = false) {
    const existing = storedToken();
    if (existing && !force) return existing;
    if (!refreshPromise) {
      refreshPromise = (async () => {
        const base = input.baseUrl();
        if (!base) return null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const response = await input.fetch(`${base}/auth/refresh`, {
            method: 'POST', credentials: 'include', signal: AbortSignal.timeout(8_000),
          });
          if (response.status === 409 && attempt < 2) {
            await delay(100 * (attempt + 1));
            continue;
          }
          const current = storedToken();
          if (current !== existing) {
            if (sameSession(existing, current)) return current;
            throw new DOMException('Session changed during refresh', 'AbortError');
          }
          if (response.status === 401 || response.status === 403) {
            input.storage()?.removeItem(USER_ACCESS_TOKEN_KEY);
            return null;
          }
          if (!response.ok) throw new Error('API_SESSION_REFRESH_UNAVAILABLE');
          const payload = await response.json() as {data?: {accessToken?: string}};
          const token = payload.data?.accessToken?.trim();
          if (!token) throw new Error('API_SESSION_REFRESH_INVALID_RESPONSE');
          if (sessionIdentity(existing) !== null && !sameSession(existing, token)) {
            throw new DOMException('Session changed during refresh', 'AbortError');
          }
          // JSON body consumption is asynchronous: logout/account changes can
          // also happen between receiving headers and consuming the token.
          const latest = storedToken();
          if (latest !== existing) {
            if (sameSession(existing, latest)) return latest;
            throw new DOMException('Session changed during refresh', 'AbortError');
          }
          input.storage()?.setItem(USER_ACCESS_TOKEN_KEY, token);
          return token;
        }
        return null;
      })().finally(() => { refreshPromise = null; });
    }
    return refreshPromise;
  }

  return async function authenticatedRequest(pathOrUrl: string, init: RequestInit = {}) {
    init.signal?.throwIfAborted();
    const url = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${input.baseUrl()}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
    let token = storedToken();
    const restoredBeforeRequest = !token;
    if (restoredBeforeRequest) token = await waitForSession(refreshAccessToken(), init.signal);
    const response = await fetchWithToken(url, token, init);
    if (response.status !== 401) return response;
    if (restoredBeforeRequest && !token) return response;
    const current = storedToken();
    if (current !== token) {
      if (!sameSession(token, current)) throw new DOMException('Session changed during request', 'AbortError');
      token = current;
    } else token = await waitForSession(refreshAccessToken(true), init.signal);
    init.signal?.throwIfAborted();
    return token ? fetchWithToken(url, token, init) : response;
  };
}

function sessionIdentity(token: string | null) {
  try {
    const claims = JSON.parse(atob(token!.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof claims.sub === 'string' && claims.sub && typeof claims.companyId === 'string' && claims.companyId
      ? JSON.stringify([claims.companyId, claims.sub]) : null;
  } catch { return null; }
}

function sameSession(previous: string | null, current: string | null) {
  const owner = sessionIdentity(previous);
  return owner !== null && owner === sessionIdentity(current);
}

function waitForSession<T>(operation: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return operation;
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, {once: true});
  });
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => globalThis.setTimeout(resolve, milliseconds));
}
