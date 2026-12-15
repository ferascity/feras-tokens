import { Search, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { fetchPools, formatCompactUsd, formatPct, formatPrice } from '../lib/api';
import type { Fighter } from '../types';

interface FighterPickerProps {
  open: boolean;
  targetSide: 'A' | 'B';
  initialFighters: Fighter[];
  excludedMint: string;
  onSelect: (fighter: Fighter) => void;
  onClose: () => void;
}

export function FighterPicker({
  open,
  targetSide,
  initialFighters,
  excludedMint,
  onSelect,
  onClose,
}: FighterPickerProps) {
  const [tab, setTab] = useState<'trending' | 'new' | 'search'>('trending');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Fighter[]>(initialFighters);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (tab === 'trending' && initialFighters.length > 0) {
      setItems(initialFighters);
      return;
    }
    if (tab === 'search' && !query.trim()) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchPools(tab, query)
      .then((res) => {
        if (!cancelled) setItems(res.fighters);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load pools');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, initialFighters]);

  if (!open) return null;

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setTab('search');
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPools('search', query.trim());
      setItems(res.fighters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Draft Solana Token Fighter">
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal-card picker-modal">
        <div className="modal-head">
          <div>
            <span className="micro-label">CoinGecko Onchain · Solana Long-Tail</span>
            <h3>Draft Corner {targetSide} Fighter</h3>
          </div>
          <button type="button" className="icon-pill" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <div className="picker-bar">
          <div className="picker-tabs">
            <button
              type="button"
              className={tab === 'trending' ? 'active' : ''}
              onClick={() => setTab('trending')}
            >
              Trending
            </button>
            <button
              type="button"
              className={tab === 'new' ? 'active' : ''}
              onClick={() => setTab('new')}
            >
              New Pools
            </button>
          </div>

          <form className="picker-search" onSubmit={(e) => void handleSearch(e)}>
            <Search size={14} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ticker or mint address…"
            />
          </form>
        </div>

        {error ? <div className="inline-alert error">{error}</div> : null}

        <div className="picker-list">
          {loading ? (
            <div className="picker-empty">Scanning CoinGecko Solana pools…</div>
          ) : items.length === 0 ? (
            <div className="picker-empty">No matching Solana pools found.</div>
          ) : (
            items
              .filter((f) => f.mint !== excludedMint)
              .map((f) => (
                <button
                  key={f.poolAddress}
                  type="button"
                  className="picker-item"
                  onClick={() => {
                    onSelect(f);
                    onClose();
                  }}
                >
                  <div className="picker-item-left">
                    <span className="picker-avatar">
                      {f.imageUrl ? <img src={f.imageUrl} alt="" /> : f.symbol.slice(0, 2)}
                    </span>
                    <div>
                      <strong>${f.symbol}</strong>
                      <small>
                        {f.name.slice(0, 24)} · {f.dex}
                      </small>
                    </div>
                  </div>
                  <div className="picker-item-right mono">
                    <span>{formatPrice(f.priceUsd)}</span>
                    <em className={f.change1h >= 0 ? 'pos' : 'neg'}>{formatPct(f.change1h)}</em>
                    <small>Liq {formatCompactUsd(f.reserveUsd)}</small>
                  </div>
                </button>
              ))
          )}
        </div>
      </div>
    </div>
  );
}
