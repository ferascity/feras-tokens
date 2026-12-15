/**
 * Parimutuel Winner-Takes-Loser-Pool engine for independent Feras Token Duels.
 *
 * Rules:
 *  - Every independent duel room & round has its own SOL pool (poolA vs poolB).
 *  - Strict One-Side Lock: Once a wallet backs Corner A in a round, it CANNOT back Corner B
 *    (it may only add more SOL to Corner A).
 *  - Settlement Math (2% fee on the LOSING pool only — winners ALWAYS profit):
 *      losingPool = winner === 'A' ? poolB : poolA
 *      winningPool = winner === 'A' ? poolA : poolB
 *      fee = losingPool * 0.02
 *      netPot = winningPool + (losingPool - fee)
 *      winnerPayout = (userStake / winningPool) * netPot
 */

const ROOM_POOLS = new Map();
const FEE_RATE = 0.02;

function hashSeed(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getOrCreatePool(duelKey) {
  let pool = ROOM_POOLS.get(duelKey);
  if (!pool) {
    // Seed balanced house liquidity so every live duel immediately has real opposing odds
    const h = hashSeed(duelKey);
    const seedA = Number((0.85 + ((h % 130) / 100)).toFixed(2));
    const seedB = Number((0.85 + (((h >> 7) % 130) / 100)).toFixed(2));
    pool = {
      duelKey,
      poolA: seedA,
      poolB: seedB,
      backersA: 3 + (h % 6),
      backersB: 3 + ((h >> 4) % 6),
      positions: new Map(), // wallet -> { side: 'A'|'B', amountSol, txSignatures: [] }
      settled: false,
      winner: null,
      createdAt: Date.now(),
    };
    ROOM_POOLS.set(duelKey, pool);
    // Keep memory tidy
    if (ROOM_POOLS.size > 250) {
      const oldestKey = ROOM_POOLS.keys().next().value;
      ROOM_POOLS.delete(oldestKey);
    }
  }
  return pool;
}

function computeOdds(poolA, poolB) {
  const safeA = Math.max(0.01, poolA);
  const safeB = Math.max(0.01, poolB);
  const multA = Number(((safeA + safeB * (1 - FEE_RATE)) / safeA).toFixed(2));
  const multB = Number(((safeB + safeA * (1 - FEE_RATE)) / safeB).toFixed(2));
  return { multA, multB };
}

function serializePool(pool, wallet) {
  const { multA, multB } = computeOdds(pool.poolA, pool.poolB);
  const pos = wallet ? pool.positions.get(wallet) || null : null;
  let estPayoutSol = 0;
  if (pos) {
    const mult = pos.side === 'A' ? multA : multB;
    estPayoutSol = Number((pos.amountSol * mult).toFixed(4));
  }
  return {
    duelKey: pool.duelKey,
    poolA: Number(pool.poolA.toFixed(4)),
    poolB: Number(pool.poolB.toFixed(4)),
    totalPool: Number((pool.poolA + pool.poolB).toFixed(4)),
    backersA: pool.backersA,
    backersB: pool.backersB,
    multA,
    multB,
    feePct: FEE_RATE * 100,
    settled: pool.settled,
    winner: pool.winner,
    userPosition: pos
      ? {
          side: pos.side,
          amountSol: Number(pos.amountSol.toFixed(4)),
          estPayoutSol,
          txSignatures: pos.txSignatures,
        }
      : null,
  };
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  try {
    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://localhost');
      const duelKey = (url.searchParams.get('duelKey') || '').trim();
      const wallet = (url.searchParams.get('wallet') || '').trim();
      if (!duelKey) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'duelKey is required' }));
        return;
      }
      const pool = getOrCreatePool(duelKey);
      res.statusCode = 200;
      res.end(JSON.stringify(serializePool(pool, wallet)));
      return;
    }

    if (req.method === 'POST') {
      const body = await readJson(req);
      const action = String(body.action || 'back');
      const duelKey = String(body.duelKey || '').trim();
      const wallet = String(body.wallet || '').trim();

      if (!duelKey) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'duelKey is required' }));
        return;
      }

      const pool = getOrCreatePool(duelKey);

      if (action === 'settle') {
        const winner = body.winner === 'B' ? 'B' : 'A';
        pool.settled = true;
        pool.winner = winner;
        const pos = wallet ? pool.positions.get(wallet) || null : null;
        let settlement = null;
        if (pos) {
          const winningPool = winner === 'A' ? pool.poolA : pool.poolB;
          const losingPool = winner === 'A' ? pool.poolB : pool.poolA;
          const won = pos.side === winner;
          const netPot = winningPool + losingPool * (1 - FEE_RATE);
          const payoutSol = won ? Number(((pos.amountSol / Math.max(0.0001, winningPool)) * netPot).toFixed(4)) : 0;
          const profitSol = won ? Number((payoutSol - pos.amountSol).toFixed(4)) : Number((-pos.amountSol).toFixed(4));
          settlement = { won, stakeSol: pos.amountSol, payoutSol, profitSol, side: pos.side, winner };
        }
        res.statusCode = 200;
        res.end(JSON.stringify({ ...serializePool(pool, wallet), settlement }));
        return;
      }

      // action === 'back'
      const side = body.side === 'B' ? 'B' : body.side === 'A' ? 'A' : null;
      const amountSol = Number(body.amountSol || 0);
      const txSignature = String(body.txSignature || '').trim();

      if (!wallet || !side || !Number.isFinite(amountSol) || amountSol <= 0) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'wallet, side (A|B), and positive amountSol are required' }));
        return;
      }
      if (pool.settled) {
        res.statusCode = 409;
        res.end(JSON.stringify({ error: 'This round has already settled — wait for the next round.' }));
        return;
      }

      const existing = pool.positions.get(wallet);
      if (existing && existing.side !== side) {
        res.statusCode = 409;
        res.end(
          JSON.stringify({
            error: `One-side lock active: you are already backing Corner ${existing.side} in this round.`,
          }),
        );
        return;
      }

      if (side === 'A') {
        pool.poolA += amountSol;
        if (!existing) pool.backersA += 1;
      } else {
        pool.poolB += amountSol;
        if (!existing) pool.backersB += 1;
      }

      if (existing) {
        existing.amountSol += amountSol;
        if (txSignature) existing.txSignatures.push(txSignature);
      } else {
        pool.positions.set(wallet, {
          side,
          amountSol,
          txSignatures: txSignature ? [txSignature] : [],
        });
      }

      res.statusCode = 200;
      res.end(JSON.stringify(serializePool(pool, wallet)));
      return;
    }

    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
  } catch (error) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Duel pool error' }));
  }
}
