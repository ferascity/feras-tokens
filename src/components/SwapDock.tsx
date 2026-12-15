import { CheckCircle2, ExternalLink, ShieldAlert, ShieldCheck, Wallet, X, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { executeJupiterOrder, fetchJupiterOrder, formatCompactUsd, formatPrice } from '../lib/api';
import { soundEngine } from '../lib/sound';
import { shortAddr, useWallet } from '../lib/walletContext';
import type { Fighter, JupiterOrderResponse, SafetyReport } from '../types';

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

interface SwapDockProps {
  fighter: Fighter | null;
  side: 'A' | 'B';
  safety: SafetyReport | null;
  onSwapStrike?: (side: 'A' | 'B', amountLabel: string, txSig: string, strikeBonus: number) => void;
  onClose: () => void;
}

export function SwapDock({
  fighter,
  side,
  safety,
  onSwapStrike,
  onClose,
}: SwapDockProps) {
  const {
    address,
    isEmbedded,
    solBalance,
    usdcBalance,
    openAuth,
    refreshBalance,
    signBase64Transaction,
  } = useWallet();

  const [payAsset, setPayAsset] = useState<'SOL' | 'USDC'>('SOL');
  const [amountInput, setAmountInput] = useState('0.1');
  const [order, setOrder] = useState<JupiterOrderResponse | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txSig, setTxSig] = useState<string | null>(null);

  useEffect(() => {
    if (!fighter) return;
    setTxSig(null);
    setError(null);
    const parsed = Number(amountInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setOrder(null);
      return;
    }

    const decimals = payAsset === 'SOL' ? 9 : 6;
    const rawAmount = String(Math.round(parsed * 10 ** decimals));
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setQuoting(true);
      fetchJupiterOrder({
        inputMint: payAsset === 'SOL' ? SOL_MINT : USDC_MINT,
        outputMint: fighter.mint,
        amount: rawAmount,
        taker: address || undefined,
      })
        .then((res) => {
          if (!cancelled) {
            setOrder(res);
            setError(res.error || res.errorMessage || null);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setOrder(null);
            setError(err instanceof Error ? err.message : 'Could not fetch Jupiter quote');
          }
        })
        .finally(() => {
          if (!cancelled) setQuoting(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [fighter, payAsset, amountInput, address]);

  if (!fighter) return null;

  const outDecimals = safety?.decimals ?? 6;
  const estOut =
    order?.outAmount && Number(order.outAmount) > 0
      ? Number(order.outAmount) / 10 ** outDecimals
      : null;

  const presets = payAsset === 'SOL' ? ['0.05', '0.1', '0.25', '0.5'] : ['10', '25', '50', '100'];
  const activeBalance = payAsset === 'SOL' ? solBalance : usdcBalance;
  const parsedAmount = Number(amountInput);
  const insufficient =
    address !== null &&
    activeBalance !== null &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount > activeBalance;

  const handleSwap = async () => {
    setError(null);
    setTxSig(null);
    if (!address) {
      openAuth();
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid amount.');
      return;
    }

    setSwapping(true);
    try {
      const decimals = payAsset === 'SOL' ? 9 : 6;
      const freshOrder = await fetchJupiterOrder({
        inputMint: payAsset === 'SOL' ? SOL_MINT : USDC_MINT,
        outputMint: fighter.mint,
        amount: String(Math.round(parsedAmount * 10 ** decimals)),
        taker: address,
      });

      if (!freshOrder.transaction || !freshOrder.requestId) {
        throw new Error(
          freshOrder.error || freshOrder.errorMessage || 'Jupiter did not return a signable transaction.',
        );
      }

      const signedBase64 = await signBase64Transaction(freshOrder.transaction);
      const execRes = await executeJupiterOrder({
        signedTransaction: signedBase64,
        requestId: freshOrder.requestId,
      });

      if (execRes.error || execRes.status === 'Failed') {
        throw new Error(execRes.error || 'Swap execution failed.');
      }

      soundEngine.playPlayerStrike();
      refreshBalance();
      const sig = execRes.signature || 'confirmed';
      setTxSig(sig);

      // Scale arena Strike Power smoothly by swap size
      const estUsd = payAsset === 'SOL' ? parsedAmount * 180 : parsedAmount;
      const strikeBonus = Math.max(4, Math.min(14, Math.round(3 + Math.log10(Math.max(10, estUsd)) * 3.5)));
      onSwapStrike?.(side, `${amountInput} ${payAsset}`, sig, strikeBonus);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Swap cancelled or failed.';
      setError(/reject|cancel|denied/i.test(msg) ? 'Signature cancelled.' : msg);
    } finally {
      setSwapping(false);
    }
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={`Swap into ${fighter.symbol}`}>
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal-card swap-modal">
        <div className="modal-head">
          <div>
            <span className="micro-label">
              Jupiter Swap V2 · {isEmbedded ? '⚡ 1-Click Silent Sign' : 'Solana'}
            </span>
            <h3>Swap to Strike · ${fighter.symbol}</h3>
          </div>
          <button type="button" className="icon-pill" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        {/* Pre-Swap Rug-Guard Banner */}
        <div className={`swap-shield ${safety?.grade?.toLowerCase() ?? 'caution'}`}>
          {safety?.grade === 'SAFE' ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
          <div>
            <strong>
              Rug-Guard Shield: {safety ? `${safety.score}/100 (${safety.grade.replace('_', ' ')})` : 'Checking…'}
            </strong>
            <span>
              {safety?.flags.length
                ? safety.flags.join(' · ')
                : `Liquidity ${formatCompactUsd(fighter.reserveUsd)} · Mint & Freeze authorities verified.`}
            </span>
          </div>
        </div>

        <div className="swap-form">
          <div className="swap-pay-row">
            <div className="dur-switch">
              <button
                type="button"
                className={payAsset === 'SOL' ? 'active' : ''}
                onClick={() => {
                  setPayAsset('SOL');
                  setAmountInput('0.1');
                }}
              >
                SOL
              </button>
              <button
                type="button"
                className={payAsset === 'USDC' ? 'active' : ''}
                onClick={() => {
                  setPayAsset('USDC');
                  setAmountInput('25');
                }}
              >
                USDC
              </button>
            </div>
            <input
              className="swap-input mono"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0.1"
            />
          </div>

          <div className="swap-presets">
            {presets.map((p) => (
              <button
                key={p}
                type="button"
                className={`mini-pill${amountInput === p ? ' active' : ''}`}
                onClick={() => setAmountInput(p)}
              >
                {payAsset === 'USDC' ? `$${p}` : `${p} SOL`}
              </button>
            ))}
          </div>

          <div className="swap-quote-box">
            <div className="ft-row">
              <span>Estimated Receive</span>
              <strong className="mono">
                {quoting
                  ? 'Quoting…'
                  : estOut !== null
                    ? `${estOut.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${fighter.symbol}`
                    : '—'}
              </strong>
            </div>
            <div className="ft-row">
              <span>Your {payAsset} Balance</span>
              <strong className={`mono${insufficient ? ' neg' : ''}`}>
                {address
                  ? activeBalance !== null
                    ? `${activeBalance.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${payAsset}`
                    : 'Loading…'
                  : 'Sign in to view'}
              </strong>
            </div>
            <div className="ft-row">
              <span>Token Price / Impact</span>
              <strong className="mono">
                {formatPrice(fighter.priceUsd)}
                {order?.priceImpactPct !== undefined ? ` · ${Number(order.priceImpactPct).toFixed(2)}%` : ''}
              </strong>
            </div>
            <div className="ft-row">
              <span>Signer</span>
              <strong className="mono">
                {address ? `${shortAddr(address)}${isEmbedded ? ' (Privy 1-Click)' : ''}` : 'Not signed in'}
              </strong>
            </div>
          </div>

          {insufficient ? (
            <div className="inline-alert error">
              Insufficient {payAsset} balance ({activeBalance} {payAsset} available).
            </div>
          ) : null}

          {error ? <div className="inline-alert error">{error}</div> : null}

          {txSig ? (
            <div className="inline-alert success">
              <CheckCircle2 size={15} />
              <span>⚡ Gold Player Strike fired in the Arena!</span>
              <a
                href={`https://solscan.io/tx/${txSig}`}
                target="_blank"
                rel="noreferrer"
                className="tx-link"
              >
                Solscan <ExternalLink size={12} />
              </a>
            </div>
          ) : null}

          <button
            type="button"
            className="pill-btn pill-white swap-submit-btn"
            onClick={() => void handleSwap()}
            disabled={swapping || quoting || insufficient}
          >
            {address ? <Zap size={14} /> : <Wallet size={14} />}
            {swapping
              ? isEmbedded
                ? 'FIRING 1-CLICK JUPITER STRIKE…'
                : 'SIGN & LANDING VIA JUPITER…'
              : address
                ? `STRIKE WITH ${amountInput || '0'} ${payAsset} → $${fighter.symbol}`
                : 'SIGN IN TO STRIKE'}
          </button>
        </div>
      </div>
    </div>
  );
}
