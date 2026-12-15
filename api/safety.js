/**
 * Live Solana Mainnet RPC Rug-Guard Shield:
 * Checks SPL & Token-2022 Mint Authority, Freeze Authority, Token-2022 Permanent Delegate / Transfer Fee,
 * Top-10 Holder Concentration, and Pool Liquidity Depth.
 */

const SAFETY_CACHE = new Map();
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

async function rpcCall(rpcUrl, method, params) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(7500),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || 'RPC error');
  return json.result;
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const mint = (url.searchParams.get('mint') || '').trim();
    const reserveUsd = Number(url.searchParams.get('reserveUsd') || 0);
    if (!mint || mint.length < 32 || mint.length > 48) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Valid Solana mint is required' }));
      return;
    }

    const liqBucket = reserveUsd > 0 ? Math.round(reserveUsd / 5000) : 0;
    const cacheKey = `${mint}:${liqBucket}`;
    const hit = SAFETY_CACHE.get(cacheKey);
    if (hit && Date.now() - hit.at < hit.ttl) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(hit.value));
      return;
    }

    const rpcUrl = (process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com').trim();
    const [acct, largest] = await Promise.all([
      rpcCall(rpcUrl, 'getAccountInfo', [mint, { encoding: 'jsonParsed' }]).catch(() => null),
      rpcCall(rpcUrl, 'getTokenLargestAccounts', [mint]).catch(() => null),
    ]);

    const ownerProgram = acct?.value?.owner || '';
    const isToken2022 = ownerProgram === TOKEN_2022_PROGRAM;
    const parsedInfo = acct?.value?.data?.parsed?.info || null;

    // Never falsely mark an unverified token 100/100 SAFE if Solana RPC failed / rate-limited
    if (!parsedInfo) {
      const degraded = {
        mint,
        score: reserveUsd > 0 && reserveUsd < 20_000 ? 42 : 58,
        grade: 'CAUTION',
        decimals: 6,
        mintAuthorityRevoked: null,
        freezeAuthorityRevoked: null,
        top10Pct: null,
        isToken2022: false,
        flags: ['RPC scan rate-limited — verify mint on Solscan'],
      };
      SAFETY_CACHE.set(cacheKey, { at: Date.now(), ttl: 8_000, value: degraded });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(degraded));
      return;
    }

    const mintAuthority = parsedInfo.mintAuthority || null;
    const freezeAuthority = parsedInfo.freezeAuthority || null;
    const supply = Number(parsedInfo.supply || 0);
    const decimals = Number(parsedInfo.decimals ?? 6);
    const extensions = Array.isArray(parsedInfo.extensions) ? parsedInfo.extensions : [];

    const accounts = Array.isArray(largest?.value) ? largest.value : [];
    const top10Raw = accounts.slice(0, 10).reduce((sum, a) => sum + Number(a.amount || 0), 0);
    const top10Pct = supply > 0 && accounts.length > 0 ? Number(((top10Raw / supply) * 100).toFixed(1)) : null;

    let score = 100;
    const flags = [];

    if (mintAuthority) {
      score -= 32;
      flags.push('Mint authority active (supply can be inflated)');
    }
    if (freezeAuthority) {
      score -= 35;
      flags.push('Freeze authority active (wallets can be frozen)');
    }

    // Token-2022 rug-vector checks
    if (isToken2022) {
      const permDelegate = extensions.find((e) => e.extension === 'permanentDelegate' && e.state?.delegate);
      if (permDelegate) {
        score -= 35;
        flags.push('Token-2022 permanent delegate active');
      }
      const feeExt = extensions.find((e) => e.extension === 'transferFeeConfig');
      const feeBps = Number(feeExt?.state?.newerTransferFee?.transferFeeBasisPoints || 0);
      if (feeBps >= 300) {
        score -= 15;
        flags.push(`Token-2022 transfer tax (${(feeBps / 100).toFixed(1)}%)`);
      }
    }

    if (top10Pct !== null && top10Pct > 70) {
      score -= 20;
      flags.push(`High concentration: top 10 hold ${top10Pct}%`);
    } else if (top10Pct !== null && top10Pct > 48) {
      score -= 10;
      flags.push(`Moderate concentration: top 10 hold ${top10Pct}%`);
    }

    if (reserveUsd > 0 && reserveUsd < 15_000) {
      score -= 20;
      flags.push(`Thin liquidity ($${Math.round(reserveUsd).toLocaleString()})`);
    } else if (reserveUsd > 0 && reserveUsd < 40_000) {
      score -= 8;
      flags.push(`Low liquidity ($${Math.round(reserveUsd).toLocaleString()})`);
    }

    score = Math.max(5, Math.min(100, score));
    const grade = score >= 75 ? 'SAFE' : score >= 50 ? 'CAUTION' : 'HIGH_RISK';

    const result = {
      mint,
      score,
      grade,
      decimals,
      mintAuthorityRevoked: !mintAuthority,
      freezeAuthorityRevoked: !freezeAuthority,
      top10Pct,
      isToken2022,
      flags,
    };

    SAFETY_CACHE.set(cacheKey, { at: Date.now(), ttl: 60_000, value: result });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 's-maxage=45, stale-while-revalidate=90');
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Safety check failed' }));
  }
}
