import type { BattleFeedResponse, Fighter, SafetyReport } from '../types';

export interface CombatPillar {
  key: 'momentum' | 'buyFlow' | 'armor' | 'velocity';
  label: string;
  weightPct: number;
  /** 0-100 share for Corner A (50 = dead even, >50 = Corner A leads) */
  shareA: number;
  detailA: string;
  detailB: string;
  leader: 'A' | 'B' | 'EVEN';
}

export interface CombatEvaluation {
  /** Final live dominance score for Corner A (10-90) */
  dominanceA: number;
  /** Armor damage multiplier when receiving hits (vulnerable <50 shield takes 1.35x; safe >=75 takes 0.85x) */
  damageTakenMultA: number;
  damageTakenMultB: number;
  pillars: CombatPillar[];
  /** Crisp 1-line explanation of WHY the leader is winning */
  winningReason: string;
  leader: 'A' | 'B';
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function fmtCompact(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '$0';
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
  return `$${Math.round(v)}`;
}

/**
 * Deterministic 4-Pillar Combat Engine for Feras Tokens:
 *  1. MOMENTUM (35%) — CoinGecko 1m OHLCV round delta + 5m price trend
 *  2. BUY FLOW (30%) — Live CoinGecko DEX trades net USD flow + 1h buy/sell pressure
 *  3. RUG-GUARD ARMOR (20%) — Live Solana RPC safety shield + pool liquidity depth
 *  4. VELOCITY (15%) — 5m/1h trading activity & volume tempo
 *  + Live Jupiter Swap Player Strike bonus (real user swaps tip close rounds!)
 */
export function evaluateCombat(
  fighterA: Fighter,
  fighterB: Fighter,
  safetyA: SafetyReport | null,
  safetyB: SafetyReport | null,
  battle: BattleFeedResponse | null,
  playerStrikeBoost = 0,
): CombatEvaluation {
  // 1. MOMENTUM (35%)
  const seriesA = battle?.seriesA ?? [];
  const seriesB = battle?.seriesB ?? [];
  const ohlcvA = seriesA.length ? seriesA[seriesA.length - 1].pctFromStart : fighterA.change5m;
  const ohlcvB = seriesB.length ? seriesB[seriesB.length - 1].pctFromStart : fighterB.change5m;
  const momRawA = ohlcvA * 0.65 + fighterA.change5m * 0.35;
  const momRawB = ohlcvB * 0.65 + fighterB.change5m * 0.35;
  const momentumShareA = clamp(50 + Math.tanh((momRawA - momRawB) / 5.5) * 40, 10, 90);

  // 2. BUY FLOW (30%)
  const netA = (battle?.flow.buyVolA ?? 0) - (battle?.flow.sellVolA ?? 0);
  const netB = (battle?.flow.buyVolB ?? 0) - (battle?.flow.sellVolB ?? 0);
  const flowScale = Math.abs(netA) + Math.abs(netB) + 500;
  const netFlowEdge = ((netA - netB) / flowScale) * 28;
  const pressureEdge = ((fighterA.buyPressurePct - fighterB.buyPressurePct) / 100) * 32;
  const buyFlowShareA = clamp(50 + netFlowEdge + pressureEdge, 10, 90);

  // 3. RUG-GUARD ARMOR (20%)
  const shieldA = safetyA?.score ?? 65;
  const shieldB = safetyB?.score ?? 65;
  const liqA = Math.log10(Math.max(100, fighterA.reserveUsd)) * 14;
  const liqB = Math.log10(Math.max(100, fighterB.reserveUsd)) * 14;
  const armorScoreA = shieldA * 0.65 + liqA * 0.35;
  const armorScoreB = shieldB * 0.65 + liqB * 0.35;
  const armorShareA = clamp(50 + Math.tanh((armorScoreA - armorScoreB) / 22) * 38, 12, 88);

  // 4. VELOCITY (15%)
  const velA = Math.log10(Math.max(1, fighterA.vol1h + 10)) * 12 + Math.log10(Math.max(1, fighterA.buys5m + fighterA.sells5m + 1)) * 16;
  const velB = Math.log10(Math.max(1, fighterB.vol1h + 10)) * 12 + Math.log10(Math.max(1, fighterB.buys5m + fighterB.sells5m + 1)) * 16;
  const velocityShareA = clamp(50 + Math.tanh((velA - velB) / 20) * 36, 14, 86);

  // Weighted composite + live Jupiter Player Strike boost
  const rawDominanceA =
    momentumShareA * 0.35 +
    buyFlowShareA * 0.3 +
    armorShareA * 0.2 +
    velocityShareA * 0.15 +
    playerStrikeBoost;

  const dominanceA = clamp(rawDominanceA, 10, 90);
  const leader: 'A' | 'B' = dominanceA >= 50 ? 'A' : 'B';

  const pillars: CombatPillar[] = [
    {
      key: 'momentum',
      label: 'Momentum',
      weightPct: 35,
      shareA: Math.round(momentumShareA),
      detailA: `${ohlcvA >= 0 ? '+' : ''}${ohlcvA.toFixed(1)}%`,
      detailB: `${ohlcvB >= 0 ? '+' : ''}${ohlcvB.toFixed(1)}%`,
      leader: momentumShareA > 52 ? 'A' : momentumShareA < 48 ? 'B' : 'EVEN',
    },
    {
      key: 'buyFlow',
      label: 'Buy Flow',
      weightPct: 30,
      shareA: Math.round(buyFlowShareA),
      detailA: `${fighterA.buyPressurePct}% buys`,
      detailB: `${fighterB.buyPressurePct}% buys`,
      leader: buyFlowShareA > 52 ? 'A' : buyFlowShareA < 48 ? 'B' : 'EVEN',
    },
    {
      key: 'armor',
      label: 'Rug Armor',
      weightPct: 20,
      shareA: Math.round(armorShareA),
      detailA: `${shieldA} · ${fmtCompact(fighterA.reserveUsd)}`,
      detailB: `${shieldB} · ${fmtCompact(fighterB.reserveUsd)}`,
      leader: armorShareA > 52 ? 'A' : armorShareA < 48 ? 'B' : 'EVEN',
    },
    {
      key: 'velocity',
      label: 'Velocity',
      weightPct: 15,
      shareA: Math.round(velocityShareA),
      detailA: `${fmtCompact(fighterA.vol1h)}/h`,
      detailB: `${fmtCompact(fighterB.vol1h)}/h`,
      leader: velocityShareA > 52 ? 'A' : velocityShareA < 48 ? 'B' : 'EVEN',
    },
  ];

  // Armor damage multipliers (vulnerable tokens take 1.35x slash damage!)
  const damageTakenMultA = shieldA < 50 ? 1.35 : shieldA >= 75 ? 0.85 : 1.0;
  const damageTakenMultB = shieldB < 50 ? 1.35 : shieldB >= 75 ? 0.85 : 1.0;

  // Build crisp 1-line explanation of why the leader is winning
  const leaderSym = leader === 'A' ? fighterA.symbol : fighterB.symbol;
  const topPillars = [...pillars]
    .filter((p) => p.leader === leader)
    .sort((x, y) => Math.abs(y.shareA - 50) * y.weightPct - Math.abs(x.shareA - 50) * x.weightPct)
    .slice(0, 2);

  const reasonParts = topPillars.map((p) => `${p.label} (${leader === 'A' ? p.detailA : p.detailB})`);
  if (Math.abs(playerStrikeBoost) >= 4 && ((leader === 'A' && playerStrikeBoost > 0) || (leader === 'B' && playerStrikeBoost < 0))) {
    reasonParts.push('Jupiter Player Strike');
  }

  const winningReason =
    reasonParts.length > 0
      ? `$${leaderSym} leads via ${reasonParts.join(' + ')}`
      : `$${leaderSym} holds a razor-thin edge in live Solana flow`;

  return {
    dominanceA,
    damageTakenMultA,
    damageTakenMultB,
    pillars,
    winningReason,
    leader,
  };
}
