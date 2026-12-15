export interface FighterStats {
  atk: number;
  def: number;
  spd: number;
  power: number;
}

export interface Fighter {
  id: string;
  poolAddress: string;
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  dex: string;
  poolName: string;
  createdAt: string | null;
  priceUsd: number;
  reserveUsd: number;
  fdvUsd: number;
  vol5m: number;
  vol1h: number;
  vol24h: number;
  change5m: number;
  change1h: number;
  change24h: number;
  buys5m: number;
  sells5m: number;
  buys1h: number;
  sells1h: number;
  buyPressurePct: number;
  stats: FighterStats;
}

export interface SafetyReport {
  mint: string;
  score: number;
  grade: 'SAFE' | 'CAUTION' | 'HIGH_RISK';
  decimals: number;
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
  top10Pct: number | null;
  isToken2022?: boolean;
  flags: string[];
}

export interface OhlcvPoint {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  pctFromStart: number;
}

export interface TradeEvent {
  id: string;
  side: 'A' | 'B';
  symbol: string;
  kind: 'buy' | 'sell';
  usd: number;
  priceUsd: number;
  txHash: string;
  timestamp: string;
  isWhale: boolean;
  damage: number;
}

export interface BattleFeedResponse {
  source: string;
  fetchedAt: string;
  seriesA: OhlcvPoint[];
  seriesB: OhlcvPoint[];
  feed: TradeEvent[];
  flow: {
    buyVolA: number;
    sellVolA: number;
    buyVolB: number;
    sellVolB: number;
  };
}

export interface RefereeVerdict {
  edge: 'A' | 'B';
  headline: string;
  verdict: string;
  model: string;
}

export interface JupiterOrderResponse {
  requestId?: string;
  transaction?: string;
  inAmount?: string;
  outAmount?: string;
  priceImpactPct?: string | number;
  slippageBps?: number;
  router?: string;
  error?: string;
  errorMessage?: string;
}

export interface PlayerProgress {
  xp: number;
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
}

export interface CombatEvent {
  seq: number;
  side: 'A' | 'B';
  kind: 'buy' | 'sell' | 'whale_buy' | 'whale_sell' | 'player_strike' | 'ko';
  amountText: string;
  damage: number;
  combo?: number;
  label?: string;
}

export interface DuelPosition {
  side: 'A' | 'B';
  amountSol: number;
  estPayoutSol: number;
  txSignatures: string[];
}

export interface DuelPoolState {
  duelKey: string;
  poolA: number;
  poolB: number;
  totalPool: number;
  backersA: number;
  backersB: number;
  multA: number;
  multB: number;
  feePct: number;
  settled: boolean;
  winner: 'A' | 'B' | null;
  userPosition: DuelPosition | null;
}

export interface DuelSettlement {
  won: boolean;
  stakeSol: number;
  payoutSol: number;
  profitSol: number;
  side: 'A' | 'B';
  winner: 'A' | 'B';
}

export interface DuelRoom {
  id: string;
  label: string;
  fighterA: Fighter;
  fighterB: Fighter;
  durationSec: number;
  roundNumber: number;
  endsAt: number;
  kingStreakA: number;
}
