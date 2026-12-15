import { fetchOnchain } from './_lib/coingecko.js';

function parseOhlcv(payload) {
  const list = payload?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list) || list.length === 0) return [];
  // GeckoTerminal returns newest first: [timestamp, open, high, low, close, volume]
  const ordered = list
    .map((row) => ({
      ts: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }))
    .filter((c) => Number.isFinite(c.close) && c.close > 0)
    .reverse();

  if (ordered.length === 0) return [];
  const base = ordered[0].open || ordered[0].close;
  return ordered.map((c) => ({
    ...c,
    pctFromStart: base > 0 ? Number((((c.close - base) / base) * 100).toFixed(3)) : 0,
  }));
}

function parseTrades(payload, sideLabel, symbol) {
  const list = Array.isArray(payload?.data) ? payload.data : [];
  return list.slice(0, 14).map((row) => {
    const a = row.attributes || {};
    const usd = Number(a.volume_in_usd || 0);
    const kind = a.kind === 'buy' ? 'buy' : 'sell';
    const isWhale = usd >= 1000;
    return {
      id: row.id || `${sideLabel}-${a.tx_hash || Math.random()}`,
      side: sideLabel,
      symbol,
      kind,
      usd: Number(usd.toFixed(2)),
      priceUsd: Number(a.price_to_in_usd || a.price_from_in_usd || 0),
      txHash: a.tx_hash || '',
      timestamp: a.block_timestamp || new Date().toISOString(),
      isWhale,
      damage: Math.max(1, Math.min(18, Math.round(Math.log10(Math.max(10, usd)) * (isWhale ? 5 : 2.5)))),
    };
  });
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const poolA = (url.searchParams.get('poolA') || '').trim();
    const poolB = (url.searchParams.get('poolB') || '').trim();
    const symA = (url.searchParams.get('symA') || 'LEFT').trim();
    const symB = (url.searchParams.get('symB') || 'RIGHT').trim();

    if (!poolA || !poolB) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'poolA and poolB are required' }));
      return;
    }

    const [ohlcvARes, ohlcvBRes, tradesARes, tradesBRes] = await Promise.all([
      fetchOnchain(`/networks/solana/pools/${encodeURIComponent(poolA)}/ohlcv/minute?aggregate=1&limit=24`, 12_000).catch(() => null),
      fetchOnchain(`/networks/solana/pools/${encodeURIComponent(poolB)}/ohlcv/minute?aggregate=1&limit=24`, 12_000).catch(() => null),
      fetchOnchain(`/networks/solana/pools/${encodeURIComponent(poolA)}/trades?trade_volume_in_usd_greater_than=25`, 8_000).catch(() => null),
      fetchOnchain(`/networks/solana/pools/${encodeURIComponent(poolB)}/trades?trade_volume_in_usd_greater_than=25`, 8_000).catch(() => null),
    ]);

    const seriesA = parseOhlcv(ohlcvARes?.json);
    const seriesB = parseOhlcv(ohlcvBRes?.json);
    const tradesA = parseTrades(tradesARes?.json, 'A', symA);
    const tradesB = parseTrades(tradesBRes?.json, 'B', symB);

    const feed = [...tradesA, ...tradesB]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 18);

    const buyVolA = tradesA.filter((t) => t.kind === 'buy').reduce((s, t) => s + t.usd, 0);
    const sellVolA = tradesA.filter((t) => t.kind === 'sell').reduce((s, t) => s + t.usd, 0);
    const buyVolB = tradesB.filter((t) => t.kind === 'buy').reduce((s, t) => s + t.usd, 0);
    const sellVolB = tradesB.filter((t) => t.kind === 'sell').reduce((s, t) => s + t.usd, 0);

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 's-maxage=6, stale-while-revalidate=12');
    res.end(
      JSON.stringify({
        source: ohlcvARes?.source || tradesARes?.source || 'coingecko',
        fetchedAt: new Date().toISOString(),
        seriesA,
        seriesB,
        feed,
        flow: {
          buyVolA: Number(buyVolA.toFixed(2)),
          sellVolA: Number(sellVolA.toFixed(2)),
          buyVolB: Number(buyVolB.toFixed(2)),
          sellVolB: Number(sellVolB.toFixed(2)),
        },
      }),
    );
  } catch (error) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Battle feed error' }));
  }
}
