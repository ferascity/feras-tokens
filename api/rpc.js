/**
 * Cluster-aware Solana JSON-RPC proxy (mainnet or devnet).
 * Keeps private Helius/QuickNode RPC URLs server-side and prevents browser CORS issues.
 */

const ALLOWED_METHODS = new Set([
  'getLatestBlockhash',
  'sendRawTransaction',
  'getSignatureStatuses',
  'getBalance',
  'getTokenAccountsByOwner',
]);

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function getRpcUrl(cluster) {
  if (cluster === 'devnet') {
    return (process.env.SOLANA_DEVNET_RPC_URL || 'https://api.devnet.solana.com').trim();
  }
  return (process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com').trim();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  try {
    const url = new URL(req.url, 'http://localhost');
    const cluster = (url.searchParams.get('cluster') || 'devnet').toLowerCase() === 'mainnet' ? 'mainnet' : 'devnet';
    const payload = await readJson(req);
    const method = String(payload?.method || '');

    if (!ALLOWED_METHODS.has(method)) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: `RPC method not permitted: ${method}` }));
      return;
    }

    const upstream = await fetch(getRpcUrl(cluster), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: payload.id ?? 1,
        method,
        params: payload.params ?? [],
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const text = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', 'application/json');
    res.end(text || '{}');
  } catch (error) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Solana RPC error' }));
  }
}
