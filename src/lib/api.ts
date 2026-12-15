import type {
  BattleFeedResponse,
  DuelPoolState,
  DuelSettlement,
  Fighter,
  JupiterOrderResponse,
  RefereeVerdict,
  SafetyReport,
} from '../types';
import { SOLANA_CLUSTER } from './config';

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || data?.errorMessage || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchPools(
  tab: 'trending' | 'new' | 'search' | 'pool',
  q = '',
): Promise<{ source: string; filterRules?: string; fighters: Fighter[] }> {
  const params = new URLSearchParams({ tab });
  if (tab === 'pool' && q.trim()) params.set('address', q.trim());
  else if (q.trim()) params.set('q', q.trim());
  return getJson(`/api/pools?${params.toString()}`);
}

export async function fetchWalletBalance(
  address: string,
): Promise<{ address: string; sol: number; usdc: number }> {
  const params = new URLSearchParams({ address, cluster: SOLANA_CLUSTER });
  return getJson(`/api/balance?${params.toString()}`);
}

export async function solanaRpcCall<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
  const res = await getJson<{ result?: T; error?: { message?: string } }>(
    `/api/rpc?cluster=${SOLANA_CLUSTER}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, params }),
    },
  );
  if (res.error) throw new Error(res.error.message || 'Solana RPC error');
  return res.result as T;
}

export async function fetchDuelPool(duelKey: string, wallet?: string | null): Promise<DuelPoolState> {
  const params = new URLSearchParams({ duelKey });
  if (wallet) params.set('wallet', wallet);
  return getJson(`/api/duel-pool?${params.toString()}`);
}

export async function submitDuelStake(payload: {
  duelKey: string;
  wallet: string;
  side: 'A' | 'B';
  amountSol: number;
  txSignature?: string;
}): Promise<DuelPoolState> {
  return getJson('/api/duel-pool', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'back', ...payload }),
  });
}

export async function settleDuelPool(payload: {
  duelKey: string;
  wallet?: string | null;
  winner: 'A' | 'B';
}): Promise<DuelPoolState & { settlement: DuelSettlement | null }> {
  return getJson('/api/duel-pool', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'settle', ...payload }),
  });
}

export async function fetchBattleFeed(
  fighterA: Fighter,
  fighterB: Fighter,
): Promise<BattleFeedResponse> {
  const params = new URLSearchParams({
    poolA: fighterA.poolAddress,
    poolB: fighterB.poolAddress,
    symA: fighterA.symbol,
    symB: fighterB.symbol,
  });
  return getJson(`/api/battle?${params.toString()}`);
}

export async function fetchSafety(mint: string, reserveUsd: number): Promise<SafetyReport> {
  const params = new URLSearchParams({
    mint,
    reserveUsd: String(Math.round(reserveUsd)),
  });
  return getJson(`/api/safety?${params.toString()}`);
}

export async function fetchAiReferee(
  fighterA: Fighter,
  fighterB: Fighter,
  safetyA: SafetyReport | null,
  safetyB: SafetyReport | null,
  combat?: { dominanceA: number; winningReason: string },
): Promise<RefereeVerdict> {
  return getJson('/api/ai-referee', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fighterA, fighterB, safetyA, safetyB, combat }),
  });
}

export async function fetchJupiterOrder(params: {
  inputMint: string;
  outputMint: string;
  amount: string;
  taker?: string;
}): Promise<JupiterOrderResponse> {
  const qs = new URLSearchParams({
    inputMint: params.inputMint,
    outputMint: params.outputMint,
    amount: params.amount,
  });
  if (params.taker) qs.set('taker', params.taker);
  return getJson(`/api/jupiter-order?${qs.toString()}`);
}

export async function executeJupiterOrder(params: {
  signedTransaction: string;
  requestId: string;
}): Promise<{ status?: string; signature?: string; error?: string }> {
  return getJson('/api/jupiter-execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export function formatPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price >= 1) return `$${price.toFixed(3)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  if (price >= 0.0001) return `$${price.toFixed(6)}`;
  return `$${price.toExponential(2)}`;
}

export function formatCompactUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '$0';
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${Math.round(value)}`;
}

export function formatPct(val: number): string {
  if (!Number.isFinite(val)) return '0.0%';
  return `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`;
}
