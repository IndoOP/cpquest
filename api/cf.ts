// Optional Vercel Serverless / Edge Function proxy for Codeforces API
// Provides CORS headers and edge caching (especially for problemset.problems & contest.list).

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
  'user.status': 30, // 30s
};

export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  const url = new URL(req.url);
  const method = url.searchParams.get('method') ?? '';
  if (!ALLOWED_METHODS.has(method)) {
    return new Response(
      JSON.stringify({ status: 'FAILED', comment: `Unsupported method: ${method}` }),
      {
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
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
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': upstreamRes.ok
        ? `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 2}`
        : 'no-store',
    },
  });
}
