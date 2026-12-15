import {
  Coins,
  Crown,
  Download,
  Flame,
  RefreshCw,
  Share2,
  Shuffle,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useState } from 'react';
import { formatCompactUsd, formatPct } from '../lib/api';
import type { CombatEvaluation } from '../lib/combat';
import type {
  BattleFeedResponse,
  CombatEvent,
  DuelPoolState,
  DuelSettlement,
  Fighter,
  OhlcvPoint,
  RefereeVerdict,
  SafetyReport,
} from '../types';
import { FightCanvas } from './FightCanvas';

interface BattleStageProps {
  fighterA: Fighter;
  fighterB: Fighter;
  safetyA: SafetyReport | null;
  safetyB: SafetyReport | null;
  battle: BattleFeedResponse | null;
  verdict: RefereeVerdict | null;
  combat: CombatEvaluation;
  pool: DuelPoolState | null;
  settlement: DuelSettlement | null;
  roundNumber: number;
  roundSeconds: number;
  timeLeft: number;
  nextRoundIn: number | null;
  winnerSide: 'A' | 'B' | null;
  kingStreakA: number;
  combatEvent: CombatEvent | null;
  critBanner: { side: 'A' | 'B'; text: string } | null;
  loadingBattle: boolean;
  onChangeDuration: (sec: number) => void;
  onNextChallenger: () => void;
  onRematchNow: () => void;
  onRandomize: () => void;
  onRefresh: () => void;
  onDownloadCard: () => void;
  onShareX: () => void;
}

function buildPolyline(points: OhlcvPoint[], minY: number, maxY: number, width: number, height: number): string {
  if (points.length === 0) return '';
  const padX = 8;
  const padY = 10;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;
  const span = Math.max(0.2, maxY - minY);
  return points
    .map((pt, idx) => {
      const x = padX + (points.length === 1 ? usableW / 2 : (idx / (points.length - 1)) * usableW);
      const y = padY + usableH - ((pt.pctFromStart - minY) / span) * usableH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function BattleStage({
  fighterA,
  fighterB,
  safetyA,
  safetyB,
  battle,
  verdict,
  combat,
  pool,
  settlement,
  roundNumber,
  roundSeconds,
  timeLeft,
  nextRoundIn,
  winnerSide,
  kingStreakA,
  combatEvent,
  critBanner,
  loadingBattle,
  onChangeDuration,
  onNextChallenger,
  onRematchNow,
  onRandomize,
  onRefresh,
  onDownloadCard,
  onShareX,
}: BattleStageProps) {
  const [activeTab, setActiveTab] = useState<'edge' | 'chart' | 'feed'>('edge');

  const seriesA = battle?.seriesA ?? [];
  const seriesB = battle?.seriesB ?? [];
  const allPcts = [...seriesA.map((p) => p.pctFromStart), ...seriesB.map((p) => p.pctFromStart), 0.5, -0.5];
  const minY = Math.min(...allPcts);
  const maxY = Math.max(...allPcts);
  const chartW = 540;
  const chartH = 104;
  const lineA = buildPolyline(seriesA, minY, maxY, chartW, chartH);
  const lineB = buildPolyline(seriesB, minY, maxY, chartW, chartH);
  const lastPctA = seriesA.length ? seriesA[seriesA.length - 1].pctFromStart : fighterA.change5m;
  const lastPctB = seriesB.length ? seriesB[seriesB.length - 1].pctFromStart : fighterB.change5m;

  const mm = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const ss = String(timeLeft % 60).padStart(2, '0');
  const isLive = winnerSide === null;
  const totalPot = pool?.totalPool ?? 2.4;

  return (
    <section className="stage-card">
      {/* Compact Stage Header */}
      <div className="stage-top">
        <div className="stage-status">
          <span className={`live-chip${isLive ? ' active' : ''}`}>
            <span className="dot" />
            {isLive
              ? `LIVE · R${roundNumber}`
              : nextRoundIn !== null
                ? `K.O. · ${nextRoundIn}s`
                : 'K.O.'}
          </span>
          <span className="stage-timer mono">
            {mm}:{ss}
          </span>
        </div>

        <div className="stage-controls">
          <div className="dur-switch" role="group" aria-label="Round duration">
            {[30, 60, 180].map((sec) => (
              <button
                key={sec}
                type="button"
                className={roundSeconds === sec ? 'active' : ''}
                onClick={() => onChangeDuration(sec)}
              >
                {sec === 180 ? '3m' : `${sec}s`}
              </button>
            ))}
          </div>
          <button type="button" className="icon-pill" onClick={onRandomize} title="Shuffle matchup" aria-label="Shuffle">
            <Shuffle size={13} />
          </button>
          <button
            type="button"
            className="icon-pill"
            onClick={onRefresh}
            disabled={loadingBattle}
            title="Refresh live feed"
            aria-label="Refresh"
          >
            <RefreshCw size={13} className={loadingBattle ? 'spin' : ''} />
          </button>
          <button type="button" className="icon-pill" onClick={onShareX} title="Post to X" aria-label="Post to X">
            <Share2 size={13} />
          </button>
          <button type="button" className="icon-pill" onClick={onDownloadCard} title="Download PNG card" aria-label="Download PNG">
            <Download size={13} />
          </button>
        </div>
      </div>

      {/* 60fps Mortal Kombat × Coin Slice Canvas Arena */}
      <FightCanvas
        fighterA={fighterA}
        fighterB={fighterB}
        safetyA={safetyA}
        safetyB={safetyB}
        dominanceA={combat.dominanceA}
        timeLeft={timeLeft}
        battleActive={isLive}
        winnerSide={winnerSide}
        kingStreakA={kingStreakA}
        combatEvent={combatEvent}
      />

      {critBanner ? (
        <div className={`crit-banner side-${critBanner.side.toLowerCase()}`}>
          <Flame size={13} />
          <span>{critBanner.text}</span>
        </div>
      ) : null}

      {/* Winner KO & Payout Banner */}
      {winnerSide ? (
        <div className={`winner-banner ${settlement?.won ? 'won' : settlement ? 'lost' : ''}`}>
          <div className="winner-banner-top">
            <Trophy size={15} />
            <div>
              <strong>
                ${winnerSide === 'A' ? fighterA.symbol : fighterB.symbol} SLICED $
                {winnerSide === 'A' ? fighterB.symbol : fighterA.symbol}
              </strong>
              <span>
                {settlement?.won
                  ? ` · WON ${settlement.payoutSol.toFixed(3)} SOL (+${settlement.profitSol.toFixed(3)} SOL)`
                  : settlement
                    ? ` · Pool settled to winners`
                    : ` · Winners split loser's SOL pool`}
              </span>
            </div>
          </div>
          <div className="winner-banner-actions">
            <button type="button" className="mini-pill king-cta" onClick={onNextChallenger}>
              <Crown size={11} />
              Next Challenger
            </button>
            <button type="button" className="mini-pill" onClick={onRematchNow}>
              Rematch
            </button>
            <button type="button" className="mini-pill" onClick={onShareX}>
              <Share2 size={11} />
              Post X
            </button>
          </div>
        </div>
      ) : null}

      {/* Desktop Compact Pot + Single Tabbed Drawer (Hidden on Mobile Zero-Scroll View) */}
      <div className="stage-desktop-intel">
        <div className="pot-tab-bar">
          <div className="pot-inline mono">
            <Coins size={12} />
            <strong>{totalPot.toFixed(2)} SOL</strong>
            <span className="pot-muted">POT</span>
          </div>

          <div className="intel-tabs" role="tablist">
            {(
              [
                ['edge', 'Edge'],
                ['chart', 'Chart'],
                ['feed', `Feed (${battle?.feed.length ?? 0})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                className={activeTab === key ? 'active' : ''}
                onClick={() => setActiveTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {activeTab === 'edge' ? (
          <div className="intel-panel">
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
                <span>{verdict.headline}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {activeTab === 'chart' ? (
          <div className="intel-panel">
            <div className="race-chart-head">
              <span className="micro-label">1m OHLCV Race</span>
              <div className="race-legend mono">
                <span className="leg-a">
                  <i /> ${fighterA.symbol} {formatPct(lastPctA)}
                </span>
                <span className="leg-b">
                  <i /> ${fighterB.symbol} {formatPct(lastPctB)}
                </span>
              </div>
            </div>
            <svg className="race-svg" viewBox={`0 0 ${chartW} ${chartH}`} preserveAspectRatio="none">
              <line
                x1="0"
                y1={chartH / 2}
                x2={chartW}
                y2={chartH / 2}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="4 4"
              />
              {lineA ? (
                <polyline fill="none" stroke="#4ade80" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={lineA} />
              ) : null}
              {lineB ? (
                <polyline fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={lineB} />
              ) : null}
            </svg>
          </div>
        ) : null}

        {activeTab === 'feed' ? (
          <div className="intel-panel">
            <div className="combat-list">
              {battle && battle.feed.length > 0 ? (
                battle.feed.slice(0, 4).map((ev) => (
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
                <div className="combat-empty">Syncing live Solana DEX trades…</div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
