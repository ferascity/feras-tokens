# Feras Tokens — Long-Tail Battle Arena (`tokens.feras.fun`)

Built for **Long Tail: A CoinGecko API Hackathon on Solana** (with Superteam).

**Feras Tokens** turns Solana's long-tail micro-cap market into a live, playable **60fps 1v1 Arcade Token Battle Arena**. Two trending or newly launched Solana tokens physically battle inside a Mortal Kombat × Coin Slice fight ring — every live DEX buy from **CoinGecko Onchain API** fires a plasma slash, whale buys unleash super beams with screen-shake, Rug-Guard RPC scores render rotating energy shields (or cracked red vulnerable rings), and the winning coin slices the loser in half on **K.O.** Executing a **1-click Jupiter Swap V2** fires a radiant **Gold Player Strike** hyper-beam right inside the arena.

## Arcade & Viral X Features
- **60fps Canvas Fight Ring (`FightCanvas.tsx`)**: Dual arcade HP bars with damage trails, live DEX buy slashes & combo counters, whale super beams, rotating Rug-Guard hex shields, and a **Coin Slice K.O. Finisher**.
- **Swap to Strike (`SwapDock.tsx`)**: Landing a real SOL/USDC swap via **Jupiter Swap V2** fires a gold **`⚡ PLAYER STRIKE!`** beam across the ring and awards `+150 XP`.
- **1-Click Viral Exports**: Download a **5-second `.webm` fight highlight clip** directly from the canvas (`canvas.captureStream`), export a `1200×630` **PNG Battle Card**, or click **Post X** with auto-synced matchup deep links (`/?a=<poolA>&b=<poolB>`).
- **King of the Hill Mode**: Winner stays in Corner A with a live `👑 ×N` streak while the next CoinGecko trending Solana micro-cap enters Corner B.
- **Built-In Web Audio**: Smooth obsidian ambient background music + katana slashes, whale crit impacts, gold Player Strike beam, and metallic K.O. slice SFX.

---

## How CoinGecko Onchain API Powers Every Core Loop
All CoinGecko calls run server-side through Vercel Serverless Functions (`/api/*`) so API keys are never exposed in the browser:

1. **Long-Tail Discovery (`/api/pools`)**:
   - `GET /onchain/networks/solana/trending_pools?include=base_token,quote_token,dex`
   - `GET /onchain/networks/solana/new_pools?include=base_token,quote_token,dex`
   - `GET /onchain/search/pools?query={q}&network=solana&include=base_token,quote_token,dex`
2. **Real-Time Combat Feed & Racing Chart (`/api/battle`)**:
   - `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=1&limit=24`
   - `GET /onchain/networks/solana/pools/{pool}/trades?trade_volume_in_usd_greater_than=25`
   - Live DEX buys deal power hits, whale swaps (`>$1,000`) trigger `CRITICAL HIT!` bursts & audio effects, and 1m OHLCV drives the live dual-momentum racing chart.
3. **Solana RPC Rug-Guard Shield (`/api/safety`)**:
   - Combines CoinGecko pool reserve USD with Solana Mainnet RPC `getAccountInfo` (`mintAuthority`, `freezeAuthority`) and `getTokenLargestAccounts` (top-10 holder concentration) into a `0–100` safety shield displayed both on Fighter cards and inside the pre-swap check.
4. **AI Fight Referee (`/api/ai-referee`)**:
   - Synthesizes CoinGecko Onchain orderflow, liquidity, and Rug-Guard checks into a live tactical edge verdict (supports Gemini/OpenAI or instant deterministic tactical engine).
5. **1-Click Jupiter Swap V2 (`/api/jupiter-order` & `/api/jupiter-execute`)**:
   - Quotes and executes SOL or USDC → any long-tail fighter mint via Jupiter Swap API V2 (`/swap/v2/order` & `/swap/v2/execute`), signed directly in Phantom, Solflare, or Backpack.

---

## Local Development

```bash
cp .env.example .env
# Add COINGECKO_API_KEY and JUPITER_API_KEY to .env
npm install
npm run dev
```

Open `http://localhost:5178`.

## Deploy to Vercel (`tokens.feras.fun`)
1. Push this repository to GitHub (e.g. `ferascity/feras-tokens`).
2. Import into Vercel and add Environment Variables:
   - `COINGECKO_API_KEY` (your CoinGecko Analyst / Pro API key)
   - `COINGECKO_API_TIER` (`pro` for Analyst/Pro keys, or `demo` for Demo keys)
   - `JUPITER_API_KEY` (from `https://developers.jup.ag/portal`)
   - `SOLANA_RPC_URL` (Helius / QuickNode Mainnet RPC recommended)
   - Optional: `GEMINI_API_KEY` or `OPENAI_API_KEY`
3. Attach custom domain **`tokens.feras.fun`** in Vercel Domains (`CNAME` `tokens` → `cname.vercel-dns.com`).
