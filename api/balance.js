/**
 * Cluster-aware Solana SOL + USDC balance proxy.
 * Supports ?cluster=mainnet|devnet so the 1-line switch in config.ts works seamlessly.
 */

const MAINNET_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const DEVNET_USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
const BALANCE_CACHE = new Map();

async function rpcCall(rpcUrl, method, params) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || 'RPC error');
  return json.result;
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const address = (url.searchParams.get('address') || '').trim();
    const cluster = (url.searchParams.get('cluster') || 'devnet').toLowerCase() === 'mainnet' ? 'mainnet' : 'devnet';
    if (!address || address.length < 32 || address.length > 48) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Valid Solana address is required' }));
      return;
    }

    const cacheKey = `${cluster}:${address}`;
    const hit = BALANCE_CACHE.get(cacheKey);
    if (hit && Date.now() - hit.at < 6_000) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(hit.value));
      return;
    }

    const rpcUrl =
      cluster === 'devnet'
        ? (process.env.SOLANA_DEVNET_RPC_URL || 'https://api.devnet.solana.com').trim()
        : (process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com').trim();
    const usdcMint = cluster === 'devnet' ? DEVNET_USDC_MINT : MAINNET_USDC_MINT;

    const [balRes, usdcRes] = await Promise.all([
      rpcCall(rpcUrl, 'getBalance', [address, { commitment: 'confirmed' }]).catch(() => null),
      rpcCall(rpcUrl, 'getTokenAccountsByOwner', [
        address,
        { mint: usdcMint },
        { encoding: 'jsonParsed', commitment: 'confirmed' },
      ]).catch(() => null),
    ]);

    const lamports = Number(balRes?.value ?? 0);
    const sol = Number((lamports / 1e9).toFixed(4));

    let usdc = 0;
    const accounts = Array.isArray(usdcRes?.value) ? usdcRes.value : [];
    for (const item of accounts) {
      const ui = item?.account?.data?.parsed?.info?.tokenAmount?.uiAmount;
      if (typeof ui === 'number' && Number.isFinite(ui)) usdc += ui;
    }

    const payload = {
      address,
      sol,
      usdc: Number(usdc.toFixed(2)),
    };
    BALANCE_CACHE.set(cacheKey, { at: Date.now(), value: payload });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(payload));
  } catch (error) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Balance lookup failed' }));
  }
}
