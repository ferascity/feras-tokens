import { PrivyProvider, type PrivyClientConfig } from '@privy-io/react-auth';
import { toSolanaWalletConnectors } from '@privy-io/react-auth/solana';
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit';
import type { ReactNode } from 'react';
import { PRIVY_APP_ID } from './config';

const solanaConnectors = toSolanaWalletConnectors({ shouldAutoConnect: true });

const MAINNET_RPC_URL =
  import.meta.env.VITE_SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
const MAINNET_WS_URL = MAINNET_RPC_URL.replace(/^http/i, 'ws');

const DEVNET_RPC_URL =
  import.meta.env.VITE_SOLANA_DEVNET_RPC_URL?.trim() || 'https://api.devnet.solana.com';
const DEVNET_WS_URL = DEVNET_RPC_URL.replace(/^http/i, 'ws');

const solanaRpcs = {
  'solana:mainnet': {
    rpc: createSolanaRpc(MAINNET_RPC_URL),
    rpcSubscriptions: createSolanaRpcSubscriptions(MAINNET_WS_URL),
    blockExplorerUrl: 'https://solscan.io',
  },
  'solana:devnet': {
    rpc: createSolanaRpc(DEVNET_RPC_URL),
    rpcSubscriptions: createSolanaRpcSubscriptions(DEVNET_WS_URL),
    blockExplorerUrl: 'https://solscan.io',
  },
} as NonNullable<PrivyClientConfig['solana']>['rpcs'];

export function TokensPrivyProvider({ children }: { children: ReactNode }) {
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ['email', 'google', 'wallet'],
        appearance: {
          theme: 'dark',
          accentColor: '#7ef04e',
          logo: '/logo.png',
          walletChainType: 'solana-only',
          landingHeader: 'Enter Feras Tokens',
          loginMessage: 'Sign in with Google, Email, or Solana Wallet for 1-click SOL Backing & Strikes.',
        },
        solana: {
          rpcs: solanaRpcs,
        },
        embeddedWallets: {
          // Silent 1-click signing for Google & Email users — zero popup lag during 30s duels!
          showWalletUIs: false,
          solana: { createOnLogin: 'users-without-wallets' },
        },
        externalWallets: {
          solana: { connectors: solanaConnectors },
        },
      }}
    >
      {children}
    </PrivyProvider>
  );
}
