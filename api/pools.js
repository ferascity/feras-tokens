import { fetchOnchain, normalizePools } from './_lib/coingecko.js';

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const tab = (url.searchParams.get('tab') || 'trending').toLowerCase();
    const q = (url.searchParams.get('q') || '').trim();
    const address = (url.searchParams.get('address') || '').trim();

    let path = '/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1';
    let curated = true;
    if (tab === 'new') {
      path = '/networks/solana/new_pools?include=base_token,quote_token,dex&page=1';
    } else if (tab === 'pool' && address) {
      path = `/networks/solana/pools/${encodeURIComponent(address)}?include=base_token,quote_token,dex`;
      curated = false;
    } else if (tab === 'search' && q) {
      path = `/search/pools?query=${encodeURIComponent(q)}&network=solana&include=base_token,quote_token,dex&page=1`;
      curated = false;
    }

    const { json, source } = await fetchOnchain(path, tab === 'search' ? 10_000 : 15_000);
    const fighters = normalizePools(json, { curated });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=20');
    res.end(
      JSON.stringify({
        source,
        tab,
        curated,
        filterRules: curated ? 'Min $25K liq · Min $5K 1h vol · Min 15 tx/h · No stables/majors' : 'Direct lookup',
        count: fighters.length,
        fighters,
      }),
    );
  } catch (error) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Failed to load pools' }));
  }
}
