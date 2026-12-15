import './polyfills';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { TokensPrivyProvider } from './lib/privy';
import { WalletProvider } from './lib/walletContext';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TokensPrivyProvider>
      <WalletProvider>
        <App />
      </WalletProvider>
    </TokensPrivyProvider>
  </StrictMode>,
);
