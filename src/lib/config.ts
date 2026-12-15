/**
 * ── 1-LINE SOL NETWORK SWITCH ────────────────────────────────────────────────
 * Change VITE_SOLANA_CLUSTER in .env (or edit DEFAULT_SOLANA_CLUSTER below):
 *   - 'devnet'  → Free SOL for demos & testing (no devnet badge shown in UI)
 *   - 'mainnet' → Live Solana Mainnet SOL
 */
const DEFAULT_SOLANA_CLUSTER: 'mainnet' | 'devnet' = 'devnet';

export const SOLANA_CLUSTER: 'mainnet' | 'devnet' =
  (import.meta.env.VITE_SOLANA_CLUSTER || DEFAULT_SOLANA_CLUSTER).trim().toLowerCase() === 'mainnet'
    ? 'mainnet'
    : 'devnet';

export const PRIVY_SOLANA_CHAIN: 'solana:mainnet' | 'solana:devnet' =
  SOLANA_CLUSTER === 'mainnet' ? 'solana:mainnet' : 'solana:devnet';

export const DUEL_POOL_TREASURY =
  import.meta.env.VITE_DUEL_POOL_TREASURY?.trim() ||
  '7YYLhyNT9UbmmnkXjQXh2KWZEWWf4co1DntQMPRAdC31';

export const PRIVY_APP_ID =
  import.meta.env.VITE_PRIVY_APP_ID?.trim() || 'cmvtpoxdq00ls0hl3kv9amzj5';

export const SOLANA_EXPLORER_TX = (sig: string) =>
  SOLANA_CLUSTER === 'mainnet'
    ? `https://solscan.io/tx/${sig}`
    : `https://solscan.io/tx/${sig}?cluster=devnet`;
