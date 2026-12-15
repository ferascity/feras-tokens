import {
  ArrowLeftRight,
  BarChart3,
  Check,
  Coins,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { formatCompactUsd, formatPct } from '../lib/api';
import type { CombatEvaluation } from '../lib/combat';
import type {
  BattleFeedResponse,
  DuelPoolState,
  Fighter,
  RefereeVerdict,
  SafetyReport,
} from '../types';

const MOBILE_STAKES = [0.05, 0.1, 0.25, 0.5];

interface MobileArenaDockProps {
  fighterA: Fighter;
  fighterB: Fighter;
  safetyA: SafetyReport | null;
  safetyB: SafetyReport | null;
  pool: DuelPoolState | null;
  combat: CombatEvaluation;
  battle: BattleFeedResponse | null;
  verdict: RefereeVerdict | null;
  stakeSol: number;
  onChangeStakeSol: (sol: number) => void;
  stakingSide: 'A' | 'B' | null;
  backedSide: 'A' | 'B' | null;
  userStakeSol: number;
  roundSettled: boolean;
  onBackSide: (side: 'A' | 'B') => void;
  onOpenSwap: (side: 'A' | 'B') => void;
  onChangeFighter: (side: 'A' | 'B') => void;
}

export function MobileArenaDock({
  fighterA,
  fighterB,
  safetyA,
  safetyB,
  pool,
  combat,
  battle,
  verdict,
  stakeSol,
  onChangeStakeSol,
  stakingSide,
  backedSide,
  userStakeSol,
  roundSettled,
  onBackSide,
  onOpenSwap,
  onChangeFighter,
}: MobileArenaDockProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<'edge' | 'feed'>('edge');

  const totalPot = pool?.totalPool ?? 2.4;
  const oddsA = pool?.multA ?? 1.96;
  const oddsB = pool?.multB ?? 1.96;
  const lockedA = backedSide === 'B';
  const lockedB = backedSide === 'A';

  return (
    <>
      <section className="mobile-dock" aria-label="Quick SOL Backing & Strike Dock">
        {/* Shared Stake Selector + Pot Row */}
        <div className="mdock-top">
          <div className="mdock-pot mono">
            <Coins size={12} />
            <strong>{totalPot.toFixed(2)} SOL</strong>
          </div>

          <div className="mdock-stakes">
            {MOBILE_STAKES.map((amt) => (
              <button
                key={amt}
                type="button"
                className={`stake-chip mono${stakeSol === amt ? ' active' : ''}`}
                onClick={() => onChangeStakeSol(amt)}
                disabled={stakingSide !== null || roundSettled}
              >
                {amt}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="mdock-intel-btn mono"
            onClick={() => setSheetOpen(true)}
            aria-label="Open Edge, Stats and Live Feed"
          >
            <BarChart3 size={12} />
            <span>Stats</span>
          </button>
        </div>

        {/* Side-by-Side Corner A & Corner B Quick Cards */}
        <div className="mdock-sides">
          {/* Corner A */}
          <div className={`mdock-card corner-a${backedSide === 'A' ? ' picked' : ''}${lockedA ? ' locked-side' : ''}`}>
            <div className="mdock-card-head">
              <button
                type="button"
                className="mdock-sym"
                onClick={() => onChangeFighter('A')}
                title="Swap Corner A token"
              >
                <strong>${fighterA.symbol}</strong>
                <ArrowLeftRight size={10} />
              </button>
              <span className="mdock-odds mono">{oddsA.toFixed(2)}×</span>
            </div>

            <div className="mdock-sub mono">
              <span className={fighterA.change1h >= 0 ? 'pos' : 'neg'}>{formatPct(fighterA.change1h)}</span>
              <span className={`mdock-shield ${safetyA?.grade?.toLowerCase() ?? ''}`}>
                {safetyA?.grade === 'HIGH_RISK' ? <ShieldAlert size={10} /> : <ShieldCheck size={10} />}
                {safetyA ? safetyA.score : '…'}
              </span>
            </div>

            <div className="mdock-btns">
              <button
                type="button"
                className={`pill-btn mdock-back ${lockedA ? 'pill-locked' : 'pill-white'}`}
                onClick={() => onBackSide('A')}
                disabled={lockedA || stakingSide !== null || roundSettled}
              >
                {lockedA ? (
                  <>
                    <Lock size={11} /> LOCKED
                  </>
                ) : stakingSide === 'A' ? (
                  '…'
                ) : backedSide === 'A' ? (
                  <>
                    <Check size={11} /> {userStakeSol.toFixed(2)}
                  </>
                ) : (
                  `BACK ${stakeSol}`
                )}
              </button>
              <button
                type="button"
                className="pill-btn pill-swap mdock-strike"
                onClick={() => onOpenSwap('A')}
                aria-label={`Jupiter Strike $${fighterA.symbol}`}
              >
                <Zap size={12} />
              </button>
            </div>
          </div>

          {/* Corner B */}
          <div className={`mdock-card corner-b${backedSide === 'B' ? ' picked' : ''}${lockedB ? ' locked-side' : ''}`}>
            <div className="mdock-card-head">
              <button
                type="button"
                className="mdock-sym"
                onClick={() => onChangeFighter('B')}
                title="Swap Corner B token"
              >
                <strong>${fighterB.symbol}</strong>
                <ArrowLeftRight size={10} />
              </button>
              <span className="mdock-odds mono">{oddsB.toFixed(2)}×</span>
            </div>

            <div className="mdock-sub mono">
              <span className={fighterB.change1h >= 0 ? 'pos' : 'neg'}>{formatPct(fighterB.change1h)}</span>
              <span className={`mdock-shield ${safetyB?.grade?.toLowerCase() ?? ''}`}>
                {safetyB?.grade === 'HIGH_RISK' ? <ShieldAlert size={10} /> : <ShieldCheck size={10} />}
                {safetyB ? safetyB.score : '…'}
              </span>
            </div>

            <div className="mdock-btns">
              <button
                type="button"
                className={`pill-btn mdock-back ${lockedB ? 'pill-locked' : 'pill-white'}`}
                onClick={() => onBackSide('B')}
                disabled={lockedB || stakingSide !== null || roundSettled}
              >
                {lockedB ? (
                  <>
                    <Lock size={11} /> LOCKED
                  </>
                ) : stakingSide === 'B' ? (
                  '…'
                ) : backedSide === 'B' ? (
                  <>
                    <Check size={11} /> {userStakeSol.toFixed(2)}
                  </>
                ) : (
                  `BACK ${stakeSol}`
                )}
              </button>
              <button
                type="button"
                className="pill-btn pill-swap mdock-strike"
                onClick={() => onOpenSwap('B')}
                aria-label={`Jupiter Strike $${fighterB.symbol}`}
              >
                <Zap size={12} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Slide-Up Mobile Details Sheet (4-Pillar Edge + AI Referee + Live Feed) */}
      {sheetOpen ? (
        <div className="modal-overlay mobile-sheet-overlay" role="dialog" aria-modal="true" aria-label="Duel stats and feed">
          <div className="modal-backdrop" onClick={() => setSheetOpen(false)} />
          <div className="modal-card mobile-sheet">
            <div className="modal-head">
              <div className="intel-tabs">
                <button
                  type="button"
                  className={sheetTab === 'edge' ? 'active' : ''}
                  onClick={() => setSheetTab('edge')}
                >
                  4-Pillar Edge
                </button>
                <button
                  type="button"
                  className={sheetTab === 'feed' ? 'active' : ''}
                  onClick={() => setSheetTab('feed')}
                >
                  Live Trades
                </button>
              </div>
              <button type="button" className="icon-pill" onClick={() => setSheetOpen(false)} aria-label="Close">
                <X size={14} />
              </button>
            </div>

            {sheetTab === 'edge' ? (
              <div className="sheet-body">
                <p className={`pillars-reason side-${combat.leader.toLowerCase()}`}>{combat.winningReason}</p>
                <div className="pillars-grid">
                  {combat.pillars.map((p) => (
                    <div className="pillar-row" key={p.key}>
                      <div className="pillar-meta">
                        <span className="pillar-val-a mono">{p.detailA}</span>
                        <span className="pillar-name mono">{p.label}</span>
                        <span className="pillar-val-b mono">{p.detailB}</span>
                      </div>
                      <div className="pillar-track">
                        <div className="pillar-fill-a" style={{ width: `${p.shareA}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                {verdict ? (
                  <div className="referee-inline">
                    <Sparkles size={12} />
                    <span>{verdict.verdict}</span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="sheet-body">
                <div className="combat-list">
                  {battle && battle.feed.length > 0 ? (
                    battle.feed.slice(0, 6).map((ev) => (
                      <div className={`combat-row side-${ev.side.toLowerCase()} ${ev.kind}${ev.isWhale ? ' whale' : ''}`} key={ev.id}>
                        <span className="combat-badge mono">
                          {ev.isWhale ? 'CRIT' : ev.kind === 'buy' ? 'HIT' : 'DMG'}
                        </span>
                        <span className="combat-sym mono">${ev.symbol}</span>
                        <span className="combat-desc">
                          {ev.kind === 'buy' ? 'Buy' : 'Sell'} {formatCompactUsd(ev.usd)}
                        </span>
                        <span className="combat-dmg mono">
                          {ev.kind === 'buy' ? `+${ev.damage}` : `-${ev.damage}`}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="combat-empty">Syncing live trades…</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
