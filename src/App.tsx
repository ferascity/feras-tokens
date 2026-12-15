import { Check, Copy, ExternalLink, Flame, LogOut, Music, Trophy, Volume2, VolumeX, Wallet } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BattleStage } from './components/BattleStage';
import { DuelLobbyStrip } from './components/DuelLobbyStrip';
import { FighterCard } from './components/FighterCard';
import { FighterPicker } from './components/FighterPicker';
import { MobileArenaDock } from './components/MobileArenaDock';
import { SwapDock } from './components/SwapDock';
import {
  fetchAiReferee,
  fetchBattleFeed,
  fetchDuelPool,
  fetchPools,
  fetchSafety,
  formatCompactUsd,
  settleDuelPool,
  submitDuelStake,
} from './lib/api';
import { evaluateCombat } from './lib/combat';
import { SOLANA_EXPLORER_TX } from './lib/config';
import { downloadBattleCardPng } from './lib/shareCard';
import { soundEngine } from './lib/sound';
import { shortAddr, useWallet } from './lib/walletContext';
import type {
  BattleFeedResponse,
  CombatEvent,
  DuelPoolState,
  DuelRoom,
  DuelSettlement,
  Fighter,
  PlayerProgress,
  RefereeVerdict,
  SafetyReport,
} from './types';

const PROGRESS_KEY = 'feras_tokens_progress_v1';
const ROOM_DURATIONS = [30, 60, 30, 60, 180];

function loadProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) return JSON.parse(raw) as PlayerProgress;
  } catch {
    // Ignore storage errors
  }
  return { xp: 0, wins: 0, losses: 0, streak: 0, bestStreak: 0 };
}

function buildInitialRooms(
  fighters: Fighter[],
  overrideA: Fighter | null,
  overrideB: Fighter | null,
): DuelRoom[] {
  const now = Date.now();
  const rooms: DuelRoom[] = [];
  const used = new Set<string>();

  if (overrideA && overrideB && overrideA.poolAddress !== overrideB.poolAddress) {
    used.add(overrideA.poolAddress);
    used.add(overrideB.poolAddress);
    rooms.push({
      id: 'arena-1',
      label: 'Arena 1',
      fighterA: overrideA,
      fighterB: overrideB,
      durationSec: 30,
      roundNumber: 1,
      endsAt: now + 30_000,
      kingStreakA: 0,
    });
  }

  const remaining = fighters.filter((f) => !used.has(f.poolAddress));
  for (let i = 0; i + 1 < remaining.length && rooms.length < 5; i += 2) {
    const idx = rooms.length;
    const durationSec = ROOM_DURATIONS[idx % ROOM_DURATIONS.length];
    // Stagger end times so every live arena is actively mid-duel
    const offsetSec = idx === 0 ? durationSec : Math.max(12, Math.round(durationSec * (0.45 + ((idx * 17) % 45) / 100)));
    rooms.push({
      id: `arena-${idx + 1}`,
      label: `Arena ${idx + 1}`,
      fighterA: remaining[i],
      fighterB: remaining[i + 1],
      durationSec,
      roundNumber: 1,
      endsAt: now + offsetSec * 1000,
      kingStreakA: 0,
    });
  }

  return rooms;
}

export default function App() {
  const {
    authenticated,
    address,
    userLabel,
    isEmbedded,
    solBalance,
    usdcBalance,
    openAuth,
    logout,
    sendSolStake,
  } = useWallet();

  const [walletMenuOpen, setWalletMenuOpen] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);

  const [poolList, setPoolList] = useState<Fighter[]>([]);
  const [dataSource, setDataSource] = useState<string>('coingecko');
  const [filterRules, setFilterRules] = useState<string>('');
  const [loadingPools, setLoadingPools] = useState(true);
  const [poolError, setPoolError] = useState<string | null>(null);

  // Independent simultaneous live duel rooms
  const [rooms, setRooms] = useState<DuelRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string>('arena-1');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? rooms[0] ?? null,
    [rooms, activeRoomId],
  );
  const fighterA = activeRoom?.fighterA ?? null;
  const fighterB = activeRoom?.fighterB ?? null;
  const duelKey = activeRoom ? `${activeRoom.id}:r${activeRoom.roundNumber}` : '';

  const [safetyA, setSafetyA] = useState<SafetyReport | null>(null);
  const [safetyB, setSafetyB] = useState<SafetyReport | null>(null);
  const [battle, setBattle] = useState<BattleFeedResponse | null>(null);
  const [loadingBattle, setLoadingBattle] = useState(false);
  const [verdict, setVerdict] = useState<RefereeVerdict | null>(null);

  // Parimutuel SOL Backing Pool state (per room/round, strict one-side lock!)
  const [poolState, setPoolState] = useState<DuelPoolState | null>(null);
  const [selectedStakeA, setSelectedStakeA] = useState(0.1);
  const [selectedStakeB, setSelectedStakeB] = useState(0.1);
  const [stakingSide, setStakingSide] = useState<'A' | 'B' | null>(null);
  const [stakeNotice, setStakeNotice] = useState<{ kind: 'error' | 'success'; text: string; sig?: string } | null>(null);
  const [userBackedRooms, setUserBackedRooms] = useState<Record<string, { side: 'A' | 'B'; amountSol: number }>>({});

  // Live Round KO & Auto-Next state
  const [winnerSide, setWinnerSide] = useState<'A' | 'B' | null>(null);
  const [settlement, setSettlement] = useState<DuelSettlement | null>(null);
  const [nextRoundIn, setNextRoundIn] = useState<number | null>(null);
  const [playerBoost, setPlayerBoost] = useState(0);
  const [progress, setProgress] = useState<PlayerProgress>(loadProgress);
  const defeatedPoolsRef = useRef<Set<string>>(new Set());
  const settledDuelKeyRef = useRef<string>('');

  // Visual combat juice & Canvas event stream
  const [hitFlashA, setHitFlashA] = useState<'hit' | 'crit' | null>(null);
  const [hitFlashB, setHitFlashB] = useState<'hit' | 'crit' | null>(null);
  const [critBanner, setCritBanner] = useState<{ side: 'A' | 'B'; text: string } | null>(null);
  const [combatEvent, setCombatEvent] = useState<CombatEvent | null>(null);
  const combatSeqRef = useRef(0);
  const comboRef = useRef<{ side: 'A' | 'B' | null; count: number }>({ side: null, count: 0 });
  const seenTradeIds = useRef<Set<string>>(new Set());

  // Audio toggles
  const [musicOn, setMusicOn] = useState(false);
  const [sfxOn, setSfxOn] = useState(true);

  // Modals
  const [pickerSide, setPickerSide] = useState<'A' | 'B' | null>(null);
  const [swapTarget, setSwapTarget] = useState<{ fighter: Fighter; side: 'A' | 'B' } | null>(null);

  const emitCombatEvent = useCallback((ev: Omit<CombatEvent, 'seq'>) => {
    combatSeqRef.current += 1;
    setCombatEvent({ ...ev, seq: combatSeqRef.current });
  }, []);

  // Save player progress
  useEffect(() => {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    } catch {
      // Ignore
    }
  }, [progress]);

  // Global 1-second always-live clock across all independent arenas
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      // Quietly auto-roll non-active rooms into their next round when they expire
      setRooms((prev) =>
        prev.map((room) => {
          if (room.id === activeRoomId) return room;
          if (room.endsAt <= now - 3000) {
            return {
              ...room,
              roundNumber: room.roundNumber + 1,
              endsAt: now + room.durationSec * 1000,
            };
          }
          return room;
        }),
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeRoomId]);

  // Initial load of curated CoinGecko Solana long-tail pools + multi-arena creation
  useEffect(() => {
    let cancelled = false;
    setLoadingPools(true);

    const params = new URLSearchParams(window.location.search);
    const paramA = params.get('a')?.trim() || '';
    const paramB = params.get('b')?.trim() || '';

    async function loadInitial() {
      try {
        const res = await fetchPools('trending');
        if (cancelled) return;
        setDataSource(res.source);
        setFilterRules(res.filterRules || '');
        setPoolList(res.fighters);

        const resolveParam = async (query: string): Promise<Fighter | null> => {
          if (!query) return null;
          const hit = res.fighters.find(
            (f) => f.poolAddress.toLowerCase() === query.toLowerCase() || f.mint.toLowerCase() === query.toLowerCase(),
          );
          if (hit) return hit;
          try {
            const direct = await fetchPools('pool', query);
            if (direct.fighters.length > 0) return direct.fighters[0];
          } catch {
            // Try search
          }
          try {
            const searched = await fetchPools('search', query);
            if (searched.fighters.length > 0) return searched.fighters[0];
          } catch {
            // Ignore
          }
          return null;
        };

        const [overrideA, overrideB] = await Promise.all([resolveParam(paramA), resolveParam(paramB)]);
        if (cancelled) return;

        const built = buildInitialRooms(res.fighters, overrideA, overrideB);
        setRooms(built);
        if (built.length > 0) setActiveRoomId(built[0].id);
      } catch (err) {
        if (!cancelled) setPoolError(err instanceof Error ? err.message : 'Failed to connect to CoinGecko API');
      } finally {
        if (!cancelled) setLoadingPools(false);
      }
    }

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep shareable deep-link query params in sync (?a=...&b=...)
  useEffect(() => {
    if (!fighterA || !fighterB) return;
    try {
      const nextUrl = `${window.location.pathname}?a=${encodeURIComponent(fighterA.poolAddress)}&b=${encodeURIComponent(fighterB.poolAddress)}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // Ignore history API restrictions
    }
  }, [fighterA?.poolAddress, fighterB?.poolAddress]);

  // Sync active duel's SOL parimutuel pool
  useEffect(() => {
    if (!duelKey) return;
    let cancelled = false;
    fetchDuelPool(duelKey, address)
      .then((res) => {
        if (!cancelled) {
          setPoolState(res);
          if (res.userPosition) {
            setUserBackedRooms((prev) => ({
              ...prev,
              [duelKey]: { side: res.userPosition!.side, amountSol: res.userPosition!.amountSol },
            }));
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [duelKey, address]);

  // Load Solana RPC Rug-Guard shields whenever active fighters change
  useEffect(() => {
    if (!fighterA) return;
    let cancelled = false;
    setSafetyA(null);
    fetchSafety(fighterA.mint, fighterA.reserveUsd)
      .then((rep) => {
        if (!cancelled) setSafetyA(rep);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fighterA?.mint, fighterA?.reserveUsd]);

  useEffect(() => {
    if (!fighterB) return;
    let cancelled = false;
    setSafetyB(null);
    fetchSafety(fighterB.mint, fighterB.reserveUsd)
      .then((rep) => {
        if (!cancelled) setSafetyB(rep);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fighterB?.mint, fighterB?.reserveUsd]);

  // 4-Pillar Deterministic Combat Evaluation
  const combat = useMemo(() => {
    if (!fighterA || !fighterB) {
      return {
        dominanceA: 50,
        damageTakenMultA: 1,
        damageTakenMultB: 1,
        pillars: [],
        winningReason: 'Loading curated Solana pools…',
        leader: 'A' as const,
      };
    }
    return evaluateCombat(fighterA, fighterB, safetyA, safetyB, battle, playerBoost);
  }, [fighterA, fighterB, safetyA, safetyB, battle, playerBoost]);

  const combatRef = useRef(combat);
  combatRef.current = combat;

  // Fetch AI Referee commentary once fighters & safety load
  useEffect(() => {
    if (!fighterA || !fighterB) return;
    let cancelled = false;
    fetchAiReferee(fighterA, fighterB, safetyA, safetyB, {
      dominanceA: combatRef.current.dominanceA,
      winningReason: combatRef.current.winningReason,
    })
      .then((res) => {
        if (!cancelled) setVerdict(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fighterA?.id, fighterB?.id, safetyA?.score, safetyB?.score]);

  const triggerHit = useCallback((side: 'A' | 'B', kind: 'hit' | 'crit', label?: string, combo = 1) => {
    if (side === 'A') {
      setHitFlashA(kind);
      window.setTimeout(() => setHitFlashA(null), 520);
    } else {
      setHitFlashB(kind);
      window.setTimeout(() => setHitFlashB(null), 520);
    }
    if (kind === 'crit') {
      soundEngine.playCrit();
      if (label) {
        setCritBanner({ side, text: label });
        window.setTimeout(() => setCritBanner(null), 3200);
      }
    } else {
      soundEngine.playSlash(side, combo);
    }
  }, []);

  // Load & poll live CoinGecko OHLCV + DEX trades -> drive 60fps Canvas slashes & combos
  const refreshBattle = useCallback(async () => {
    if (!fighterA || !fighterB) return;
    setLoadingBattle(true);
    try {
      const next = await fetchBattleFeed(fighterA, fighterB);
      setBattle(next);

      const isInitial = seenTradeIds.current.size === 0;
      const freshTrades = next.feed.filter((t) => !seenTradeIds.current.has(t.id));
      next.feed.forEach((t) => seenTradeIds.current.add(t.id));

      const toAnimate = isInitial ? next.feed.slice(0, 2) : freshTrades.slice(0, 4);
      toAnimate.forEach((trade, idx) => {
        window.setTimeout(() => {
          const amt = formatCompactUsd(trade.usd);
          const defenderMult =
            trade.side === 'A' ? combatRef.current.damageTakenMultB : combatRef.current.damageTakenMultA;
          const scaledDamage = Math.max(2, Math.round(trade.damage * defenderMult));

          if (trade.kind === 'buy') {
            if (comboRef.current.side === trade.side) {
              comboRef.current.count += 1;
            } else {
              comboRef.current = { side: trade.side, count: 1 };
            }
            const combo = comboRef.current.count;

            if (trade.isWhale) {
              if (!isInitial) {
                triggerHit(trade.side, 'crit', `WHALE CRIT! $${trade.symbol} +${amt} BUY`, combo);
              }
              emitCombatEvent({
                side: trade.side,
                kind: 'whale_buy',
                amountText: amt,
                damage: scaledDamage,
                combo,
                label: `$${trade.symbol} +${amt} WHALE BUY`,
              });
            } else {
              if (!isInitial) triggerHit(trade.side, 'hit', undefined, combo);
              emitCombatEvent({
                side: trade.side,
                kind: 'buy',
                amountText: amt,
                damage: scaledDamage,
                combo,
              });
            }
          } else {
            if (!isInitial && trade.isWhale) soundEngine.playShieldWarn();
            emitCombatEvent({
              side: trade.side,
              kind: trade.isWhale ? 'whale_sell' : 'sell',
              amountText: amt,
              damage: trade.damage,
            });
          }
        }, idx * 320);
      });
    } catch {
      // Keep last known battle state
    } finally {
      setLoadingBattle(false);
    }
  }, [fighterA, fighterB, triggerHit, emitCombatEvent]);

  // Reset visual state whenever active room or fighters change
  useEffect(() => {
    seenTradeIds.current.clear();
    comboRef.current = { side: null, count: 0 };
    setWinnerSide(null);
    setSettlement(null);
    setNextRoundIn(null);
    setPlayerBoost(0);
    setStakeNotice(null);
    void refreshBattle();
  }, [activeRoomId, fighterA?.id, fighterB?.id]);

  // Always-live 6s poll on the active duel
  useEffect(() => {
    if (!fighterA || !fighterB) return;
    const id = window.setInterval(() => {
      void refreshBattle();
    }, 6000);
    return () => window.clearInterval(id);
  }, [fighterA, fighterB, refreshBattle]);

  const timeLeft = activeRoom ? Math.max(0, Math.ceil((activeRoom.endsAt - nowMs) / 1000)) : 30;

  // Start next continuous round for the active room
  const startNextRound = useCallback((roomId: string, nextDuration?: number, nextFighters?: { a: Fighter; b: Fighter; streak: number }) => {
    const now = Date.now();
    setWinnerSide(null);
    setSettlement(null);
    setNextRoundIn(null);
    setPlayerBoost(0);
    setStakeNotice(null);
    setRooms((prev) =>
      prev.map((r) => {
        if (r.id !== roomId) return r;
        const dur = nextDuration ?? r.durationSec;
        return {
          ...r,
          fighterA: nextFighters ? nextFighters.a : r.fighterA,
          fighterB: nextFighters ? nextFighters.b : r.fighterB,
          kingStreakA: nextFighters ? nextFighters.streak : r.kingStreakA,
          durationSec: dur,
          roundNumber: r.roundNumber + 1,
          endsAt: now + dur * 1000,
        };
      }),
    );
    soundEngine.playBell();
  }, []);

  // Always-live KO trigger & Parimutuel Pool Settlement when active room hits 00:00
  useEffect(() => {
    if (!activeRoom || timeLeft > 0) return;
    if (settledDuelKeyRef.current === duelKey) return;
    settledDuelKeyRef.current = duelKey;

    const win: 'A' | 'B' = combatRef.current.dominanceA >= 50 ? 'A' : 'B';
    setWinnerSide(win);
    soundEngine.playKoSlice();
    window.setTimeout(() => soundEngine.playVictory(), 320);

    // Settle parimutuel pool & compute winner share of losing side's SOL pool
    void settleDuelPool({ duelKey, wallet: address, winner: win })
      .then((res) => {
        setPoolState(res);
        let settled = res.settlement;
        // Client fallback if serverless instance rotated mid-round
        const localPos = userBackedRooms[duelKey];
        if (!settled && localPos) {
          const won = localPos.side === win;
          const mult = win === 'A' ? res.multA : res.multB;
          const payoutSol = won ? Number((localPos.amountSol * mult).toFixed(4)) : 0;
          const profitSol = won ? Number((payoutSol - localPos.amountSol).toFixed(4)) : Number((-localPos.amountSol).toFixed(4));
          settled = { won, stakeSol: localPos.amountSol, payoutSol, profitSol, side: localPos.side, winner: win };
        }
        setSettlement(settled);

        if (settled) {
          setProgress((prev) => {
            const nextStreak = settled!.won ? prev.streak + 1 : 0;
            return {
              xp: prev.xp + (settled!.won ? 100 + nextStreak * 15 : 20),
              wins: prev.wins + (settled!.won ? 1 : 0),
              losses: prev.losses + (settled!.won ? 0 : 1),
              streak: nextStreak,
              bestStreak: Math.max(prev.bestStreak, nextStreak),
            };
          });
        }
      })
      .catch(() => {});

    // Auto-countdown 6 seconds after KO so the arena stays ALWAYS LIVE!
    setNextRoundIn(6);
  }, [activeRoom, timeLeft, duelKey, address, userBackedRooms]);

  // 6s post-KO auto-roll timer
  useEffect(() => {
    if (nextRoundIn === null || !activeRoom) return;
    if (nextRoundIn <= 0) {
      startNextRound(activeRoom.id);
      return;
    }
    const t = window.setTimeout(() => setNextRoundIn((n) => (n !== null ? n - 1 : null)), 1000);
    return () => window.clearTimeout(t);
  }, [nextRoundIn, activeRoom, startNextRound]);

  // 1-Click SOL Backing with Strict One-Side Lock
  const handleBackSide = async (side: 'A' | 'B') => {
    if (!activeRoom || !fighterA || !fighterB || winnerSide) return;
    setStakeNotice(null);

    if (!authenticated || !address) {
      openAuth();
      return;
    }

    const activePos = poolState?.userPosition || userBackedRooms[duelKey] || null;
    if (activePos && activePos.side !== side) {
      const oppSym = activePos.side === 'A' ? fighterA.symbol : fighterB.symbol;
      setStakeNotice({
        kind: 'error',
        text: `One-side lock: you are already backing $${oppSym} in Round #${activeRoom.roundNumber}.`,
      });
      return;
    }

    const amountSol = side === 'A' ? selectedStakeA : selectedStakeB;
    if (solBalance !== null && solBalance < amountSol + 0.001) {
      setStakeNotice({
        kind: 'error',
        text: `Insufficient SOL balance (${solBalance.toFixed(4)} SOL available). Fund your wallet with SOL to back this side.`,
      });
      return;
    }

    setStakingSide(side);
    try {
      const sig = await sendSolStake(amountSol);
      const updated = await submitDuelStake({
        duelKey,
        wallet: address,
        side,
        amountSol,
        txSignature: sig,
      });

      setPoolState(updated);
      const totalUserSol = updated.userPosition?.amountSol ?? (activePos ? activePos.amountSol + amountSol : amountSol);
      setUserBackedRooms((prev) => ({
        ...prev,
        [duelKey]: { side, amountSol: totalUserSol },
      }));

      const sym = side === 'A' ? fighterA.symbol : fighterB.symbol;
      soundEngine.playSlash(side, 2);
      emitCombatEvent({
        side,
        kind: 'buy',
        amountText: `${amountSol} SOL`,
        damage: Math.max(8, Math.round(amountSol * 45)),
        combo: 2,
      });
      setStakeNotice({
        kind: 'success',
        text: `Backed $${sym} with ${amountSol} SOL · Opposite corner locked for Round #${activeRoom.roundNumber}.`,
        sig,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not complete SOL stake.';
      setStakeNotice({
        kind: 'error',
        text: /reject|cancel|denied/i.test(msg) ? 'Signature cancelled.' : msg,
      });
    } finally {
      setStakingSide(null);
    }
  };

  // King of the Hill: Winner stays in Corner A with live Win Streak while next curated token challenges
  const handleNextChallenger = () => {
    if (!activeRoom || !fighterA || !fighterB || !winnerSide) return;
    const champ = winnerSide === 'A' ? fighterA : fighterB;
    const loser = winnerSide === 'A' ? fighterB : fighterA;
    const nextKingStreak = winnerSide === 'A' ? activeRoom.kingStreakA + 1 : 1;

    defeatedPoolsRef.current.add(loser.poolAddress);
    let candidates = poolList.filter(
      (f) => f.poolAddress !== champ.poolAddress && !defeatedPoolsRef.current.has(f.poolAddress),
    );
    if (candidates.length === 0) {
      defeatedPoolsRef.current.clear();
      candidates = poolList.filter((f) => f.poolAddress !== champ.poolAddress);
    }
    const challenger = candidates[0];
    if (!challenger) return;

    startNextRound(activeRoom.id, activeRoom.durationSec, {
      a: champ,
      b: challenger,
      streak: nextKingStreak,
    });
  };

  const handleCreateCustomRoom = () => {
    if (poolList.length < 2) return;
    const shuffled = [...poolList].sort(() => Math.random() - 0.5);
    const id = `arena-${rooms.length + 1}`;
    const newRoom: DuelRoom = {
      id,
      label: `Arena ${rooms.length + 1}`,
      fighterA: shuffled[0],
      fighterB: shuffled[1],
      durationSec: 30,
      roundNumber: 1,
      endsAt: Date.now() + 30_000,
      kingStreakA: 0,
    };
    setRooms((prev) => [...prev, newRoom]);
    setActiveRoomId(id);
    soundEngine.playBell();
  };

  const handleRandomize = () => {
    if (!activeRoom || poolList.length < 2) return;
    const shuffled = [...poolList].sort(() => Math.random() - 0.5);
    startNextRound(activeRoom.id, activeRoom.durationSec, {
      a: shuffled[0],
      b: shuffled[1],
      streak: 0,
    });
  };

  const handleSwapStrike = useCallback(
    (side: 'A' | 'B', amountLabel: string, _txSig: string, strikeBonus: number) => {
      const sym = side === 'A' ? fighterA?.symbol : fighterB?.symbol;
      setPlayerBoost((b) => Math.max(-22, Math.min(22, b + (side === 'A' ? strikeBonus : -strikeBonus))));
      setProgress((prev) => ({ ...prev, xp: prev.xp + 150 }));
      setCritBanner({
        side,
        text: `⚡ PLAYER STRIKE! YOU LANDED ${amountLabel} INTO $${sym || 'TOKEN'}`,
      });
      window.setTimeout(() => setCritBanner(null), 4000);

      emitCombatEvent({
        side,
        kind: 'player_strike',
        amountText: amountLabel,
        damage: strikeBonus * 3,
        label: `YOU LANDED ${amountLabel} INTO $${sym || 'TOKEN'}!`,
      });

      window.setTimeout(() => setSwapTarget(null), 1300);
    },
    [fighterA?.symbol, fighterB?.symbol, emitCombatEvent],
  );

  const handleDownloadCard = () => {
    if (!fighterA || !fighterB) return;
    const pos = poolState?.userPosition || userBackedRooms[duelKey] || null;
    void downloadBattleCardPng({
      fighterA,
      fighterB,
      safetyA,
      safetyB,
      dominanceA: combat.dominanceA,
      winnerSide,
      userPick: pos?.side ?? null,
      verdict,
    });
  };

  const handleShareX = () => {
    if (!fighterA || !fighterB) return;
    const pctA = Math.round(combat.dominanceA);
    const pctB = 100 - pctA;
    const shareUrl = `${window.location.origin}/?a=${encodeURIComponent(fighterA.poolAddress)}&b=${encodeURIComponent(fighterB.poolAddress)}`;

    const text = winnerSide
      ? winnerSide === 'A'
        ? `⚔️ $${fighterA.symbol} just SLICED $${fighterB.symbol} (${pctA}–${pctB}) and took the SOL pool on @ferasdotfun_!\n\n${combat.winningReason}. Enter the live arena:`
        : `⚔️ $${fighterB.symbol} just SLICED $${fighterA.symbol} (${pctB}–${pctA}) and took the SOL pool on @ferasdotfun_!\n\n${combat.winningReason}. Enter the live arena:`
      : `⚔️ LIVE SOLANA TOKEN DUEL: $${fighterA.symbol} (${pctA}%) vs $${fighterB.symbol} (${pctB}%)\n\n${combat.winningReason}. Back a side to win the opposing SOL pool on @ferasdotfun_:`;

    const intent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;
    window.open(intent, '_blank', 'noopener,noreferrer');
  };

  const handleCopyAddress = () => {
    if (!address) return;
    void navigator.clipboard.writeText(address);
    setCopiedAddr(true);
    window.setTimeout(() => setCopiedAddr(false), 1600);
  };

  const toggleMusic = () => {
    const playing = soundEngine.toggleMusic();
    setMusicOn(playing);
  };

  const toggleSfx = () => {
    const next = !sfxOn;
    setSfxOn(next);
    soundEngine.setSfxEnabled(next);
  };

  const activeUserPos = poolState?.userPosition || userBackedRooms[duelKey] || null;

  return (
    <div className="app">
      {/* Minimalistic Floating Obsidian Header */}
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-group">
            <a href="/" className="brand" title="Feras Tokens — Long-Tail Battle Arena">
              <img src="/logo.png" alt="Feras" width="28" height="28" />
              <span className="brand-word">Feras</span>
            </a>
            <span className="brand-badge mono">TOKENS</span>
          </div>

          <div className="topbar-right">
            <div className="xp-pill mono" title="Arena XP & Win Streak">
              <Trophy size={12} />
              <span>{progress.xp} XP</span>
              {progress.streak > 0 ? (
                <em className="streak">
                  <Flame size={11} />
                  {progress.streak}
                </em>
              ) : null}
            </div>

            <button
              type="button"
              className={`audio-pill${musicOn ? ' active' : ''}`}
              onClick={toggleMusic}
              title="Toggle smooth ambient battle music"
              aria-pressed={musicOn}
            >
              <Music size={13} />
              <span>Music</span>
            </button>

            <button
              type="button"
              className={`icon-pill${sfxOn ? ' active' : ''}`}
              onClick={toggleSfx}
              title={sfxOn ? 'Mute fight SFX' : 'Enable fight SFX'}
              aria-label="Toggle fight sound effects"
            >
              {sfxOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
            </button>

            <div className="wallet-anchor">
              <button
                type="button"
                className={`wallet-pill${authenticated ? ' connected' : ''}`}
                onClick={() => {
                  if (!authenticated) openAuth();
                  else setWalletMenuOpen((v) => !v);
                }}
              >
                <Wallet size={13} />
                <span className="mono">
                  {authenticated
                    ? solBalance !== null && address
                      ? `${solBalance.toFixed(2)} SOL · ${shortAddr(address)}`
                      : address
                        ? shortAddr(address)
                        : userLabel || 'Signed In'
                    : 'Sign In'}
                </span>
              </button>

              {authenticated && walletMenuOpen ? (
                <div className="wallet-popover">
                  <div className="wp-head">
                    <span className="micro-label">
                      {isEmbedded ? 'Privy 1-Click Solana Wallet' : 'Connected Solana Wallet'}
                    </span>
                    <strong className="mono">{address ? shortAddr(address) : 'Initializing…'}</strong>
                  </div>
                  <div className="wp-balances mono">
                    <span>{solBalance !== null ? `${solBalance.toFixed(4)} SOL` : '— SOL'}</span>
                    <span>{usdcBalance !== null ? `$${usdcBalance.toFixed(2)} USDC` : '— USDC'}</span>
                  </div>
                  <div className="wp-actions">
                    <button type="button" className="mini-pill" onClick={handleCopyAddress} disabled={!address}>
                      {copiedAddr ? <Check size={12} /> : <Copy size={12} />}
                      {copiedAddr ? 'Copied' : 'Copy Address'}
                    </button>
                    <button
                      type="button"
                      className="mini-pill wp-logout"
                      onClick={() => {
                        setWalletMenuOpen(false);
                        void logout();
                      }}
                    >
                      <LogOut size={12} />
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <main className="arena-wrap">
        {/* Simultaneous Independent Live Duels Lobby */}
        <DuelLobbyStrip
          rooms={rooms}
          activeRoomId={activeRoom?.id || ''}
          nowMs={nowMs}
          userBackedRooms={userBackedRooms}
          onSelectRoom={(id) => {
            setActiveRoomId(id);
            setStakeNotice(null);
          }}
          onCreateCustomRoom={handleCreateCustomRoom}
        />

        {poolError ? <div className="inline-alert error">{poolError}</div> : null}

        {stakeNotice ? (
          <div className={`inline-alert ${stakeNotice.kind}`}>
            <span>{stakeNotice.text}</span>
            {stakeNotice.sig ? (
              <a
                href={SOLANA_EXPLORER_TX(stakeNotice.sig)}
                target="_blank"
                rel="noreferrer"
                className="tx-link"
              >
                Solscan <ExternalLink size={12} />
              </a>
            ) : null}
          </div>
        ) : null}

        {loadingPools || !activeRoom || !fighterA || !fighterB ? (
          <div className="loading-grid">
            <div className="skeleton-card" />
            <div className="skeleton-card tall" />
            <div className="skeleton-card" />
          </div>
        ) : (
          <>
            <div className="battle-grid">
              <div className="desktop-fighter-slot">
                <FighterCard
                  side="A"
                  fighter={fighterA}
                  opponentSymbol={fighterB.symbol}
                  safety={safetyA}
                  pool={poolState}
                  selectedStakeSol={selectedStakeA}
                  onChangeStakeSol={setSelectedStakeA}
                  staking={stakingSide === 'A'}
                  backedSide={activeUserPos?.side ?? null}
                  userStakeSol={activeUserPos?.side === 'A' ? activeUserPos.amountSol : 0}
                  isWinner={winnerSide === 'A'}
                  isLeading={combat.dominanceA > 50.5}
                  kingStreak={activeRoom.kingStreakA}
                  hitFlash={hitFlashA}
                  roundSettled={winnerSide !== null}
                  onBackWithSol={() => void handleBackSide('A')}
                  onChangeFighter={() => setPickerSide('A')}
                  onOpenSwap={() => setSwapTarget({ fighter: fighterA, side: 'A' })}
                />
              </div>

              <BattleStage
                fighterA={fighterA}
                fighterB={fighterB}
                safetyA={safetyA}
                safetyB={safetyB}
                battle={battle}
                verdict={verdict}
                combat={combat}
                pool={poolState}
                settlement={settlement}
                roundNumber={activeRoom.roundNumber}
                roundSeconds={activeRoom.durationSec}
                timeLeft={timeLeft}
                nextRoundIn={nextRoundIn}
                winnerSide={winnerSide}
                kingStreakA={activeRoom.kingStreakA}
                combatEvent={combatEvent}
                critBanner={critBanner}
                loadingBattle={loadingBattle}
                onChangeDuration={(sec) => startNextRound(activeRoom.id, sec)}
                onNextChallenger={handleNextChallenger}
                onRematchNow={() => startNextRound(activeRoom.id)}
                onRandomize={handleRandomize}
                onRefresh={() => void refreshBattle()}
                onDownloadCard={handleDownloadCard}
                onShareX={handleShareX}
              />

              <div className="desktop-fighter-slot">
                <FighterCard
                  side="B"
                  fighter={fighterB}
                  opponentSymbol={fighterA.symbol}
                  safety={safetyB}
                  pool={poolState}
                  selectedStakeSol={selectedStakeB}
                  onChangeStakeSol={setSelectedStakeB}
                  staking={stakingSide === 'B'}
                  backedSide={activeUserPos?.side ?? null}
                  userStakeSol={activeUserPos?.side === 'B' ? activeUserPos.amountSol : 0}
                  isWinner={winnerSide === 'B'}
                  isLeading={combat.dominanceA < 49.5}
                  hitFlash={hitFlashB}
                  roundSettled={winnerSide !== null}
                  onBackWithSol={() => void handleBackSide('B')}
                  onChangeFighter={() => setPickerSide('B')}
                  onOpenSwap={() => setSwapTarget({ fighter: fighterB, side: 'B' })}
                />
              </div>
            </div>

            {/* Zero-Scroll Mobile Single-View Backing & Strike Dock */}
            <MobileArenaDock
              fighterA={fighterA}
              fighterB={fighterB}
              safetyA={safetyA}
              safetyB={safetyB}
              pool={poolState}
              combat={combat}
              battle={battle}
              verdict={verdict}
              stakeSol={selectedStakeA}
              onChangeStakeSol={(sol) => {
                setSelectedStakeA(sol);
                setSelectedStakeB(sol);
              }}
              stakingSide={stakingSide}
              backedSide={activeUserPos?.side ?? null}
              userStakeSol={activeUserPos?.amountSol ?? 0}
              roundSettled={winnerSide !== null}
              onBackSide={(side) => void handleBackSide(side)}
              onOpenSwap={(side) => setSwapTarget({ fighter: side === 'A' ? fighterA : fighterB, side })}
              onChangeFighter={(side) => setPickerSide(side)}
            />
          </>
        )}
      </main>

      <footer className="site-footer">
        <span className="mono" title={filterRules || 'Curated Solana pools'}>
          <a href="https://feras.fun">feras.fun</a> · tokens.feras.fun · {dataSource.replace('-', ' ').toUpperCase()}
        </span>
        <span className="mono">CoinGecko Onchain · Privy · Jupiter V2</span>
      </footer>

      {/* Mobile-Only Compact Bottom Footer */}
      <footer className="mobile-footer" aria-label="Feras Tokens info and links">
        <div className="mfoot-top">
          <div className="mfoot-status mono">
            <span className="mfoot-dot" aria-hidden="true" />
            <span>{progress.xp} XP</span>
            <span className="mfoot-sep">·</span>
            <span>
              {progress.wins}W–{progress.losses}L
            </span>
          </div>
          <div className="mfoot-links mono">
            <a href="https://feras.fun" target="_blank" rel="noreferrer">
              AI Chess <ExternalLink size={10} />
            </a>
            <a href="https://x.com/ferasdotfun_" target="_blank" rel="noreferrer">
              @ferasdotfun_
            </a>
          </div>
        </div>
        <p className="mfoot-note">
          Live CoinGecko buys drive every strike. Win the K.O. to split the opposing SOL pool.
        </p>
        <div className="mfoot-bottom mono">
          <span>tokens.feras.fun</span>
          <span>CoinGecko · Jupiter V2 · Privy</span>
        </div>
      </footer>

      <FighterPicker
        open={pickerSide !== null}
        targetSide={pickerSide || 'A'}
        initialFighters={poolList}
        excludedMint={pickerSide === 'A' ? fighterB?.mint || '' : fighterA?.mint || ''}
        onSelect={(selected) => {
          if (!activeRoom) return;
          if (pickerSide === 'A') {
            startNextRound(activeRoom.id, activeRoom.durationSec, {
              a: selected,
              b: activeRoom.fighterB,
              streak: 0,
            });
          } else {
            startNextRound(activeRoom.id, activeRoom.durationSec, {
              a: activeRoom.fighterA,
              b: selected,
              streak: activeRoom.kingStreakA,
            });
          }
        }}
        onClose={() => setPickerSide(null)}
      />

      <SwapDock
        fighter={swapTarget?.fighter || null}
        side={swapTarget?.side || 'A'}
        safety={swapTarget?.side === 'A' ? safetyA : safetyB}
        onSwapStrike={handleSwapStrike}
        onClose={() => setSwapTarget(null)}
      />
    </div>
  );
}
