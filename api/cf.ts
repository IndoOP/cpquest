// Optional Vercel Serverless / Edge Function proxy for Codeforces API
// Includes origin allowlist check and per-IP sliding-window rate limiting.

const ALLOWED_METHODS = new Set([
  'user.info',
  'user.rating',
  'user.status',
  'problemset.problems',
  'contest.list',
]);

const CACHE_TTL_SECONDS: Record<string, number> = {
  'problemset.problems': 60 * 60 * 6, // 6h
  'contest.list': 60 * 60 * 6, // 6h
  'user.info': 60 * 5, // 5m
  'user.rating': 60 * 15, // 15m
  'user.status': 0, // always live
};

const ipWindow = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

function isOriginAllowed(req: Request, url: URL): string | null {
  const origin = req.headers.get('origin');
  if (!origin) return url.origin;

  const envAllowed = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.ALLOWED_ORIGINS;
  const allowlist = envAllowed
    ? envAllowed.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  if (
    origin === url.origin ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:') ||
    allowlist.includes(origin)
  ) {
    return origin;
  }
  return null;
}

function checkRateLimit(req: Request): boolean {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ??
    req.headers.get('x-real-ip') ??
    'unknown';
  const now = Date.now();
  const rec = ipWindow.get(ip);
  if (!rec || now > rec.resetAt) {
    ipWindow.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (rec.count >= RATE_LIMIT_MAX) {
    return false;
  }
  rec.count++;
  return true;
}

export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const allowedOrigin = isOriginAllowed(req, url);

  if (!allowedOrigin) {
    return new Response(
      JSON.stringify({ status: 'FAILED', comment: 'Origin not allowed' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }
    );
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': allowedOrigin,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  if (!checkRateLimit(req)) {
    return new Response(
      JSON.stringify({ status: 'FAILED', comment: 'Rate limit exceeded' }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin,
        },
      }
    );
  }

  const method = url.searchParams.get('method') ?? '';
  if (!ALLOWED_METHODS.has(method)) {
    return new Response(
      JSON.stringify({ status: 'FAILED', comment: `Unsupported method: ${method}` }),
      {
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': allowedOrigin,
        },
      }
    );
  }

  const upstreamParams = new URLSearchParams();
  url.searchParams.forEach((value, key) => {
    if (key !== 'method') {
      upstreamParams.set(key, value);
    }
  });

  const upstreamUrl = `https://codeforces.com/api/${method}${
    upstreamParams.toString() ? `?${upstreamParams.toString()}` : ''
  }`;

  const upstreamRes = await fetch(upstreamUrl, {
    headers: { Accept: 'application/json' },
  });

  const body = await upstreamRes.text();
  const ttl = CACHE_TTL_SECONDS[method] ?? 60;

  return new Response(body, {
    status: upstreamRes.status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin,
      'Cache-Control':
        upstreamRes.ok && ttl > 0
          ? `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 2}`
          : 'no-store',
    },
  });
}
