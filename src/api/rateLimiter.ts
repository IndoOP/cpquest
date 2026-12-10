import type { CFApiResponse } from './types';

const MIN_INTERVAL_MS = 2100; // ~1 request every 2.1s per README spec
const MAX_RETRIES = 3;

let queueTail: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildUrl(method: string, params?: Record<string, string | number | boolean>): string {
  const proxyBase = import.meta.env.VITE_CF_PROXY_URL as string | undefined;
  const search = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      search.set(k, String(v));
    }
  }
  if (proxyBase) {
    search.set('method', method);
    return `${proxyBase}?${search.toString()}`;
  }
  const qs = search.toString();
  return `https://codeforces.com/api/${method}${qs ? `?${qs}` : ''}`;
}

async function fetchWithRetry<T>(
  method: string,
  params?: Record<string, string | number | boolean>
): Promise<T> {
  const url = buildUrl(method, params);
  let attempt = 0;

  while (true) {
    const now = Date.now();
    const waitMs = Math.max(0, lastRequestAt + MIN_INTERVAL_MS - now);
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    lastRequestAt = Date.now();

    try {
      const noCache = method === 'user.status' || method === 'user.info';
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        cache: noCache ? 'no-store' : 'default',
      });

      if (res.status === 503 || res.status === 429) {
        if (attempt < MAX_RETRIES) {
          attempt++;
          await sleep(1500 * Math.pow(2, attempt));
          continue;
        }
        throw new Error(`Codeforces API HTTP ${res.status}`);
      }

      const json = (await res.json()) as CFApiResponse<T>;
      if (json.status !== 'OK' || json.result === undefined) {
        const comment = json.comment ?? 'Unknown Codeforces API error';
        const isRateLimit =
          comment.toLowerCase().includes('call limit') ||
          comment.toLowerCase().includes('limit exceeded');

        if (isRateLimit && attempt < MAX_RETRIES) {
          attempt++;
          await sleep(2000 * Math.pow(2, attempt));
          continue;
        }
        throw new Error(comment);
      }

      return json.result;
    } catch (err) {
      if (attempt < MAX_RETRIES && err instanceof TypeError) {
        // Network error / transient failure
        attempt++;
        await sleep(1500 * Math.pow(2, attempt));
        continue;
      }
      throw err;
    }
  }
}

export function enqueueCFRequest<T>(
  method: string,
  params?: Record<string, string | number | boolean>
): Promise<T> {
  const next = queueTail.then(
    () => fetchWithRetry<T>(method, params),
    () => fetchWithRetry<T>(method, params)
  );
  queueTail = next.catch(() => undefined);
  return next;
}
