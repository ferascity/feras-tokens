/**
 * Jupiter Swap API V2 (/swap/v2/execute) proxy — lands signed swap tx via Jupiter Beam.
 */
async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  try {
    const payload = await readJson(req);
    const apiKey = (process.env.JUPITER_API_KEY || '').trim();
    if (!apiKey) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'JUPITER_API_KEY is not configured in .env / Vercel Environment Variables.' }));
      return;
    }

    const headers = {
      'Content-Type': 'application/json',
      accept: 'application/json',
      'x-api-key': apiKey,
    };

    let upstream = await fetch('https://api.jup.ag/swap/v2/execute', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    if (upstream.status === 404) {
      upstream = await fetch('https://api.jup.ag/ultra/v1/execute', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
    }

    const body = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', 'application/json');
    res.end(body || '{}');
  } catch (error) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Jupiter execute failed' }));
  }
}
