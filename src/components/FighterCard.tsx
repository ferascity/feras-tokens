import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Lock,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { formatCompactUsd, formatPct, formatPrice } from '../lib/api';
import type { DuelPoolState, Fighter, SafetyReport } from '../types';

const STAKE_PRESETS = [0.05, 0.1, 0.25, 0.5];

interface FighterCardProps {
  side: 'A' | 'B';
  fighter: Fighter;
  opponentSymbol: string;
  safety: SafetyReport | null;
  pool: DuelPoolState | null;
  selectedStakeSol: number;
  onChangeStakeSol: (sol: number) => void;
  staking: boolean;
  backedSide: 'A' | 'B' | null;
  userStakeSol: number;
  isWinner: boolean;
  isLeading: boolean;
  kingStreak?: number;
  hitFlash: 'hit' | 'crit' | null;
  roundSettled: boolean;
  onBackWithSol: () => void;
  onChangeFighter: () => void;
  onOpenSwap: () => void;
}

export function FighterCard({
  side,
  fighter,
  opponentSymbol,
  safety,
  pool,
  selectedStakeSol,
  onChangeStakeSol,
  staking,
  backedSide,
  userStakeSol,
  isWinner,
  isLeading,
  kingStreak = 0,
  hitFlash,
  roundSettled,
  onBackWithSol,
  onChangeFighter,
  onOpenSwap,
}: FighterCardProps) {
  const [expanded, setExpanded] = useState(false);

  const accentClass = side === 'A' ? 'corner-a' : 'corner-b';
  const positive = fighter.change1h >= 0;
  const isBackedThisSide = backedSide === side;
  const isLockedOpposite = backedSide !== null && backedSide !== side;

  const sidePoolSol = side === 'A' ? (pool?.poolA ?? 1.2) : (pool?.poolB ?? 1.2);
  const sideOdds = side === 'A' ? (pool?.multA ?? 1.96) : (pool?.multB ?? 1.96);
  const estReturnSol = Number((selectedStakeSol * sideOdds).toFixed(3));

  return (
    <article
      className={`fighter-card ${accentClass}${isBackedThisSide ? ' picked' : ''}${
        isLockedOpposite ? ' locked-side' : ''
      }${isWinner ? ' winner' : ''}${hitFlash ? ` flash-${hitFlash}` : ''}`}
    >
      {/* Clean Identity Row */}
      <div className="fighter-head">
        <div className="fighter-avatar">
          {fighter.imageUrl ? (
            <img src={fighter.imageUrl} alt={fighter.symbol} loading="lazy" />
          ) : (
            <span>{fighter.symbol.slice(0, 2)}</span>
          )}
        </div>
        <div className="fighter-identity">
          <div className="fighter-title-row">
            <h3>${fighter.symbol}</h3>
            {kingStreak > 0 ? (
              <span className="king-pill mono">
                <Crown size={10} /> ×{kingStreak}
              </span>
            ) : isWinner ? (
              <span className="tier-pill">WIN</span>
            ) : isLeading ? (
              <span className="tier-pill">LEAD</span>
            ) : null}
          </div>
          <div className="fighter-sub-row mono">
            <span>{formatPrice(fighter.priceUsd)}</span>
            <em className={positive ? 'pos' : 'neg'}>{formatPct(fighter.change1h)}</em>
          </div>
        </div>
        <button
          type="button"
          className="icon-pill"
          onClick={onChangeFighter}
          title="Change token"
          aria-label={`Change Corner ${side} token`}
        >
          <ArrowLeftRight size={13} />
        </button>
      </div>

      {/* Compact 3-Stat Strip: Power · Buys · Shield */}
      <div className="mini-stat-strip mono">
        <div className="mini-stat">
          <span>PWR</span>
          <strong>{fighter.stats.power}</strong>
        </div>
        <div className="mini-stat">
          <span>BUYS</span>
          <strong>{fighter.buyPressurePct}%</strong>
        </div>
        <div className={`mini-stat shield ${safety?.grade?.toLowerCase() ?? ''}`}>
          <span>SHIELD</span>
          <strong>
            {safety?.grade === 'SAFE' ? (
              <ShieldCheck size={11} />
            ) : safety?.grade === 'HIGH_RISK' ? (
              <ShieldAlert size={11} />
            ) : (
              <ShieldQuestion size={11} />
            )}
            {safety ? safety.score : '…'}
          </strong>
        </div>
      </div>

      {/* Parimutuel SOL Pool & Quick Stake */}
      <div className={`pool-stake-box${isBackedThisSide ? ' active' : ''}`}>
        <div className="pool-stake-top">
          <div>
            <span className="micro-label">POOL</span>
            <strong className="mono">{sidePoolSol.toFixed(2)} SOL</strong>
          </div>
          <div className="pool-odds-right">
            <span className="micro-label">PAYOUT</span>
            <strong className="mono odds-val">{sideOdds.toFixed(2)}×</strong>
          </div>
        </div>

        {!isLockedOpposite ? (
          <div className="stake-presets">
            {STAKE_PRESETS.map((amt) => (
              <button
                key={amt}
                type="button"
                className={`stake-chip mono${selectedStakeSol === amt ? ' active' : ''}`}
                onClick={() => onChangeStakeSol(amt)}
                disabled={staking || roundSettled}
              >
                {amt}
              </button>
            ))}
          </div>
        ) : null}

        <div className="pool-est-row mono">
          {isBackedThisSide ? (
            <>
              <span>Backed {userStakeSol.toFixed(2)} SOL</span>
              <strong>Win {(userStakeSol * sideOdds).toFixed(3)}</strong>
            </>
          ) : isLockedOpposite ? (
            <span className="locked-note">Locked · Backing ${opponentSymbol}</span>
          ) : (
            <>
              <span>Est. Win</span>
              <strong>{estReturnSol} SOL</strong>
            </>
          )}
        </div>
      </div>

      {/* Primary Action Pills */}
      <div className="fighter-ctas">
        <button
          type="button"
          className={`pill-btn ${isLockedOpposite ? 'pill-locked' : 'pill-white'}`}
          onClick={onBackWithSol}
          disabled={isLockedOpposite || staking || roundSettled}
          title={
            isLockedOpposite
              ? `Locked: already backing $${opponentSymbol}`
              : `Back $${fighter.symbol} with ${selectedStakeSol} SOL`
          }
        >
          {isLockedOpposite ? (
            <>
              <Lock size={13} />
              LOCKED
            </>
          ) : staking ? (
            'SIGNING…'
          ) : isBackedThisSide ? (
            <>
              <Check size={13} />
              +{selectedStakeSol} SOL
            </>
          ) : (
            `BACK ${selectedStakeSol} SOL`
          )}
        </button>

        <button
          type="button"
          className="pill-btn pill-swap"
          onClick={onOpenSwap}
          title={`Jupiter Swap Strike into $${fighter.symbol}`}
        >
          <Zap size={13} />
          STRIKE
        </button>
      </div>

      {/* Collapsible On-Chain Details (Hidden by default to keep card ultra-clean) */}
      <button
        type="button"
        className="details-toggle mono"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <span>{expanded ? 'Hide Stats' : 'On-Chain Stats'}</span>
        {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>

      {expanded ? (
        <div className="fighter-table">
          <div className="ft-row">
            <span>ATK / DEF / SPD</span>
            <strong className="mono">
              {fighter.stats.atk} / {fighter.stats.def} / {fighter.stats.spd}
            </strong>
          </div>
          <div className="ft-row">
            <span>Liquidity</span>
            <strong className="mono">{formatCompactUsd(fighter.reserveUsd)}</strong>
          </div>
          <div className="ft-row">
            <span>1h Volume</span>
            <strong className="mono">{formatCompactUsd(fighter.vol1h)}</strong>
          </div>
          <div className="ft-row">
            <span>Rug-Guard</span>
            <strong className={`safety-inline ${safety?.grade?.toLowerCase() ?? ''}`}>
              {safety
                ? safety.grade === 'SAFE'
                  ? 'Mint & Freeze Revoked'
                  : safety.flags[0] || safety.grade
                : 'Scanning…'}
            </strong>
          </div>
        </div>
      ) : null}
    </article>
  );
}
