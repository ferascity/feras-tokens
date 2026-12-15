/**
 * CoinGecko Onchain API (Pro / Demo / GeckoTerminal fallback) client
 * and curated RPG Fighter stat normalizer for Solana long-tail micro-cap pools.
 */

const CACHE = new Map();

// Skip majors, stablecoins, wrapped assets & LSTs so only real Solana long-tail tokens battle
const EXCLUDED_MINTS = new Set([
  'So11111111111111111111111111111111111111112', // WSOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
  'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA', // USDS
  'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', // JitoSOL
  'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', // mSOL
  'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1', // bSOL
  '5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm', // INF
  '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', // WBTC
  '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', // WETH
  'cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij', // cbBTC
]);

const EXCLUDED_SYMBOLS = new Set([
  'SOL', 'WSOL', 'USDC', 'USDT', 'PYUSD', 'USDS', 'DAI', 'USD1', 'JITOSOL', 'MSOL', 'BSOL', 'WBTC', 'WETH', 'CBBTC',
]);

function cached(key, ttlMs, loader) {
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value);
  return loader().then((value) => {
    CACHE.set(key, { at: Date.now(), value });
    return value;
  });
}

function getCoinGeckoConfig() {
  const key = (process.env.COINGECKO_API_KEY || '').trim();
  const tier = (process.env.COINGECKO_API_TIER || 'pro').trim().toLowerCase();
  if (key && tier !== 'demo') {
    return {
      source: 'coingecko-pro',
      baseUrl: 'https://pro-api.coingecko.com/api/v3/onchain',
      headers: { accept: 'application/json', 'x-cg-pro-api-key': key },
    };
  }
  if (key && tier === 'demo') {
    return {
      source: 'coingecko-demo',
      baseUrl: 'https://api.coingecko.com/api/v3/onchain',
      headers: { accept: 'application/json', 'x-cg-demo-api-key': key },
    };
  }
  return {
    source: 'geckoterminal-public',
    baseUrl: 'https://api.geckoterminal.com/api/v2',
    headers: { accept: 'application/json' },
  };
}

export async function fetchOnchain(path, ttlMs = 12_000) {
  const cfg = getCoinGeckoConfig();
  return cached(`${cfg.source}:${path}`, ttlMs, async () => {
    const primaryUrl = `${cfg.baseUrl}${path}`;
    const res = await fetch(primaryUrl, {
      headers: cfg.headers,
      signal: AbortSignal.timeout(9000),
    });
    if (res.ok) {
      const json = await res.json();
      return { json, source: cfg.source };
    }
    if (cfg.source === 'coingecko-pro' && (res.status === 400 || res.status === 401 || res.status === 403)) {
      const demoRes = await fetch(`https://api.coingecko.com/api/v3/onchain${path}`, {
        headers: { accept: 'application/json', 'x-cg-demo-api-key': process.env.COINGECKO_API_KEY.trim() },
        signal: AbortSignal.timeout(9000),
      });
      if (demoRes.ok) {
        return { json: await demoRes.json(), source: 'coingecko-demo' };
      }
    }
    if (cfg.source !== 'geckoterminal-public') {
      const fallbackRes = await fetch(`https://api.geckoterminal.com/api/v2${path}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(9000),
      });
      if (fallbackRes.ok) {
        return { json: await fallbackRes.json(), source: 'geckoterminal-public' };
      }
    }
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`CoinGecko Onchain API ${res.status}: ${errText.slice(0, 180)}`);
  });
}

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Curated Fighter Normalizer:
 * When curated=true (Trending / New / Auto-Matched Arenas), filters out dust/dead/spam pools
 * and enforces real Solana DEX battle quality:
 *  - Liquidity >= $25,000
 *  - 1h Volume >= $5,000
 *  - 1h Transactions >= 15
 *  - Excludes stables, majors, and LSTs
 */
export function normalizePools(payload, { curated = true } = {}) {
  const rawData = payload?.data;
  const rows = Array.isArray(rawData) ? rawData : rawData ? [rawData] : [];
  const included = Array.isArray(payload?.included) ? payload.included : [];
  const tokenMap = new Map();
  const dexMap = new Map();

  for (const item of included) {
    if (item.type === 'token') tokenMap.set(item.id, item.attributes || {});
    if (item.type === 'dex') dexMap.set(item.id, item.attributes || {});
  }

  const bestByMint = new Map();
  const relaxed = [];

  for (const row of rows) {
    const attrs = row.attributes || {};
    const rels = row.relationships || {};
    const baseTokenId = rels?.base_token?.data?.id || '';
    const dexId = rels?.dex?.data?.id || '';
    const baseToken = tokenMap.get(baseTokenId) || {};
    const dex = dexMap.get(dexId) || {};

    const mint = baseToken.address || baseTokenId.replace(/^solana_/, '') || '';
    const poolAddress = attrs.address || '';
    if (!mint || !poolAddress) continue;
    if (EXCLUDED_MINTS.has(mint)) continue;

    const symbol = (baseToken.symbol || (attrs.name || '').split('/')[0] || 'TOKEN').trim().toUpperCase().slice(0, 14);
    if (EXCLUDED_SYMBOLS.has(symbol)) continue;

    const name = (baseToken.name || symbol).trim();
    const priceUsd = num(attrs.base_token_price_usd);
    const reserveUsd = num(attrs.reserve_in_usd);
    const fdvUsd = num(attrs.fdv_usd || attrs.market_cap_usd);
    const vol5m = num(attrs.volume_usd?.m5);
    const vol1h = num(attrs.volume_usd?.h1);
    const vol24h = num(attrs.volume_usd?.h24);
    const change5m = num(attrs.price_change_percentage?.m5);
    const change1h = num(attrs.price_change_percentage?.h1);
    const change24h = num(attrs.price_change_percentage?.h24);

    if (priceUsd <= 0) continue;

    const tx5m = attrs.transactions?.m5 || {};
    const tx1h = attrs.transactions?.h1 || {};
    const buys5m = num(tx5m.buys);
    const sells5m = num(tx5m.sells);
    const buys1h = num(tx1h.buys);
    const sells1h = num(tx1h.sells);
    const totalTx1h = buys1h + sells1h;
    const totalTx5m = buys5m + sells5m;
    const buyPressurePct = totalTx1h > 0 ? Math.round((buys1h / totalTx1h) * 100) : 50;

    // RPG Fighter stats (15-99) driven by live CoinGecko Onchain metrics
    const momScore = Math.tanh(change5m / 8) * 24 + Math.tanh(change1h / 25) * 14;
    const volScore = Math.min(22, Math.log10(Math.max(10, vol1h)) * 3.6);
    const atk = Math.round(clamp(46 + momScore + volScore, 15, 99));

    const liqRatio = fdvUsd > 0 ? Math.min(40, (reserveUsd / fdvUsd) * 100) : 5;
    const def = Math.round(
      clamp(Math.log10(Math.max(100, reserveUsd)) * 13.5 + Math.min(22, liqRatio * 1.1), 15, 98),
    );

    const velocityScore = Math.min(28, Math.log10(Math.max(1, totalTx1h + totalTx5m * 4 + 1)) * 9.2);
    const spd = Math.round(clamp(buyPressurePct * 0.72 + velocityScore, 15, 99));
    const power = Math.round(atk * 0.38 + def * 0.27 + spd * 0.35);

    const fighter = {
      id: poolAddress,
      poolAddress,
      mint,
      symbol,
      name,
      imageUrl: baseToken.image_url && baseToken.image_url !== 'missing.png' ? baseToken.image_url : null,
      dex: dex.name || dexId || 'Solana DEX',
      poolName: attrs.name || `${symbol} / SOL`,
      createdAt: attrs.pool_created_at || null,
      priceUsd,
      reserveUsd,
      fdvUsd,
      vol5m,
      vol1h,
      vol24h,
      change5m,
      change1h,
      change24h,
      buys5m,
      sells5m,
      buys1h,
      sells1h,
      buyPressurePct,
      stats: { atk, def, spd, power },
    };

    relaxed.push(fighter);

    // Quality gate for curated arena rooms (prevents spam/dead/honeypot micro-pools)
    if (curated) {
      if (reserveUsd < 25_000) continue;
      if (vol1h < 5_000 && vol24h < 25_000) continue;
      if (totalTx1h < 15) continue;
      if (fdvUsd > 0 && fdvUsd < 50_000) continue;
    }

    const existing = bestByMint.get(mint);
    if (!existing || fighter.reserveUsd > existing.reserveUsd) {
      bestByMint.set(mint, fighter);
    }
  }

  let fighters = Array.from(bestByMint.values());

  // Graceful fallback if CoinGecko new_pools temporarily has <8 ultra-fresh pools meeting strict 1h vol
  if (curated && fighters.length < 8 && relaxed.length > 0) {
    const seen = new Set(fighters.map((f) => f.mint));
    for (const f of relaxed) {
      if (!seen.has(f.mint) && f.reserveUsd >= 10_000) {
        seen.add(f.mint);
        fighters.push(f);
      }
      if (fighters.length >= 12) break;
    }
  }

  // Deduplicate identical symbols (keep highest liquidity) and rank by live action tempo
  const bySymbol = new Map();
  for (const f of fighters) {
    const prev = bySymbol.get(f.symbol);
    if (!prev || f.reserveUsd > prev.reserveUsd) bySymbol.set(f.symbol, f);
  }

  return Array.from(bySymbol.values()).sort((a, b) => {
    const scoreA = Math.log10(Math.max(10, a.vol1h)) * 18 + (a.buys5m + a.sells5m) * 0.4 + a.stats.power * 0.5;
    const scoreB = Math.log10(Math.max(10, b.vol1h)) * 18 + (b.buys5m + b.sells5m) * 0.4 + b.stats.power * 0.5;
    return scoreB - scoreA;
  });
}
