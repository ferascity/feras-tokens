import { usePrivy } from '@privy-io/react-auth';
import {
  useCreateWallet,
  useSignTransaction,
  useWallets,
} from '@privy-io/react-auth/solana';
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AuthModal } from '../components/AuthModal';
import { fetchWalletBalance, solanaRpcCall } from './api';
import { DUEL_POOL_TREASURY, PRIVY_SOLANA_CHAIN } from './config';

interface WalletContextValue {
  ready: boolean;
  authenticated: boolean;
  address: string | null;
  walletName: string | null;
  userLabel: string | null;
  isEmbedded: boolean;
  solBalance: number | null;
  usdcBalance: number | null;
  openAuth: () => void;
  logout: () => Promise<void>;
  refreshBalance: () => void;
  signBase64Transaction: (base64Tx: string, chain?: 'solana:mainnet' | 'solana:devnet') => Promise<string>;
  sendSolStake: (amountSol: number, treasuryAddress?: string) => Promise<string>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

function fromBase64(b64: string): Uint8Array {
  const bin = window.atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return window.btoa(bin);
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, logout: privyLogout } = usePrivy();
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();
  const { createWallet } = useCreateWallet();

  const [authOpen, setAuthOpen] = useState(false);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [usdcBalance, setUsdcBalance] = useState<number | null>(null);
  const [balanceTick, setBalanceTick] = useState(0);

  // Prefer Privy embedded Solana wallet (1-click silent signing!), fallback to connected external wallet
  const solanaWallet =
    wallets.find((w) => /privy/i.test(w.standardWallet.name)) ?? wallets[0] ?? null;

  // Read linked Solana wallet address immediately from user profile (0ms hydration delay)
  const linkedAddress = useMemo(() => {
    const accounts = user?.linkedAccounts ?? [];
    for (const acc of accounts) {
      if (
        acc.type === 'wallet' &&
        'chainType' in acc &&
        acc.chainType === 'solana' &&
        'address' in acc &&
        typeof acc.address === 'string'
      ) {
        return acc.address;
      }
    }
    return null;
  }, [user]);

  const address = solanaWallet?.address ?? linkedAddress ?? null;
  const isEmbedded = Boolean(
    solanaWallet ? /privy/i.test(solanaWallet.standardWallet.name) : linkedAddress,
  );
  const walletName = solanaWallet?.standardWallet?.name ?? (linkedAddress ? 'Privy' : null);
  const email = user?.email?.address ?? user?.google?.email ?? null;
  const userLabel = email ?? (address ? shortAddr(address) : null);

  // Auto-provision embedded Solana wallet if user signed in via Google/Email without one
  useEffect(() => {
    if (!authenticated || address) return;
    void createWallet().catch(() => {});
  }, [authenticated, address, createWallet]);

  // Fetch SOL + USDC balance through server proxy (/api/balance)
  useEffect(() => {
    if (!address) {
      setSolBalance(null);
      setUsdcBalance(null);
      return;
    }
    let cancelled = false;
    fetchWalletBalance(address)
      .then((res) => {
        if (!cancelled) {
          setSolBalance(res.sol);
          setUsdcBalance(res.usdc);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [address, balanceTick]);

  const refreshBalance = useCallback(() => {
    setBalanceTick((n) => n + 1);
  }, []);

  const openAuth = useCallback(() => {
    setAuthOpen(true);
  }, []);

  const logout = useCallback(async () => {
    await privyLogout();
    setSolBalance(null);
    setUsdcBalance(null);
  }, [privyLogout]);

  const signBase64Transaction = useCallback(
    async (base64Tx: string, chain: 'solana:mainnet' | 'solana:devnet' = 'solana:mainnet'): Promise<string> => {
      if (!solanaWallet) {
        throw new Error('Wallet is still initializing — please try again in a second.');
      }
      const rawBytes = fromBase64(base64Tx);
      const { signedTransaction } = await signTransaction({
        transaction: rawBytes,
        wallet: solanaWallet,
        chain,
        options: {
          uiOptions: { showWalletUIs: !isEmbedded },
        },
      });
      return toBase64(new Uint8Array(signedTransaction));
    },
    [solanaWallet, signTransaction, isEmbedded],
  );

  // 1-Click On-Chain SOL Stake into the Duel Pool Escrow (uses configured SOLANA_CLUSTER)
  const sendSolStake = useCallback(
    async (amountSol: number, treasuryAddress = DUEL_POOL_TREASURY): Promise<string> => {
      if (!address || !solanaWallet) {
        throw new Error('Sign in to back a fighter with SOL.');
      }
      const lamports = Math.round(amountSol * LAMPORTS_PER_SOL);
      if (!Number.isFinite(lamports) || lamports <= 0) {
        throw new Error('Enter a valid SOL amount.');
      }

      const bh = await solanaRpcCall<{ value: { blockhash: string } }>('getLatestBlockhash', [
        { commitment: 'confirmed' },
      ]);
      const blockhash = bh?.value?.blockhash;
      if (!blockhash) throw new Error('Could not fetch Solana blockhash.');

      const tx = new Transaction();
      tx.feePayer = new PublicKey(address);
      tx.recentBlockhash = blockhash;
      tx.add(
        SystemProgram.transfer({
          fromPubkey: new PublicKey(address),
          toPubkey: new PublicKey(treasuryAddress),
          lamports,
        }),
      );

      const serialized = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
      const { signedTransaction } = await signTransaction({
        transaction: new Uint8Array(serialized),
        wallet: solanaWallet,
        chain: PRIVY_SOLANA_CHAIN,
        options: {
          uiOptions: { showWalletUIs: !isEmbedded },
        },
      });

      const signedB64 = toBase64(new Uint8Array(signedTransaction));
      const signature = await solanaRpcCall<string>('sendRawTransaction', [
        signedB64,
        { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 },
      ]);

      // Optimistically update local SOL balance immediately for instant feedback
      setSolBalance((prev) => (prev !== null ? Math.max(0, Number((prev - amountSol - 0.00001).toFixed(4))) : prev));
      window.setTimeout(() => setBalanceTick((n) => n + 1), 2200);
      return signature;
    },
    [address, solanaWallet, signTransaction, isEmbedded],
  );

  const value = useMemo<WalletContextValue>(
    () => ({
      ready,
      authenticated,
      address,
      walletName,
      userLabel,
      isEmbedded,
      solBalance,
      usdcBalance,
      openAuth,
      logout,
      refreshBalance,
      signBase64Transaction,
      sendSolStake,
    }),
    [
      ready,
      authenticated,
      address,
      walletName,
      userLabel,
      isEmbedded,
      solBalance,
      usdcBalance,
      openAuth,
      logout,
      refreshBalance,
      signBase64Transaction,
      sendSolStake,
    ],
  );

  return (
    <WalletContext.Provider value={value}>
      {children}
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used inside WalletProvider');
  return ctx;
}
