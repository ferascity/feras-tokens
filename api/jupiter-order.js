/**
 * Jupiter Swap API V2 (/swap/v2/order) proxy — keeps JUPITER_API_KEY server-side.
 */
export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const inputMint = (url.searchParams.get('inputMint') || '').trim();
    const outputMint = (url.searchParams.get('outputMint') || '').trim();
    const amount = (url.searchParams.get('amount') || '').trim();
    const taker = (url.searchParams.get('taker') || '').trim();
    const slippageBps = (url.searchParams.get('slippageBps') || '').trim();

    if (!inputMint || !outputMint || !amount) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'inputMint, outputMint, and amount are required' }));
      return;
    }

    const apiKey = (process.env.JUPITER_API_KEY || '').trim();
    if (!apiKey) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'JUPITER_API_KEY is not configured in .env / Vercel Environment Variables.' }));
      return;
    }

    const qs = new URLSearchParams({ inputMint, outputMint, amount });
    if (taker) qs.set('taker', taker);
    if (slippageBps) qs.set('slippageBps', slippageBps);

    const headers = {
      accept: 'application/json',
      'x-api-key': apiKey,
    };

    // Try Jupiter Swap V2 first, with Ultra V1 fallback
    let upstream = await fetch(`https://api.jup.ag/swap/v2/order?${qs.toString()}`, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (upstream.status === 404) {
      upstream = await fetch(`https://api.jup.ag/ultra/v1/order?${qs.toString()}`, {
        headers,
        signal: AbortSignal.timeout(10_000),
      });
    }

    const body = await upstream.text();
    if (upstream.status === 401 || upstream.status === 403) {
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Jupiter API key rejected — check JUPITER_API_KEY in .env.' }));
      return;
    }

    res.statusCode = upstream.status;
    res.setHeader('Content-Type', 'application/json');
    res.end(body || '{}');
  } catch (error) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Jupiter order failed' }));
  }
}
