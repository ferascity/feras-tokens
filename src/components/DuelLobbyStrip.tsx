import { Plus, Swords } from 'lucide-react';
import type { DuelRoom } from '../types';

interface DuelLobbyStripProps {
  rooms: DuelRoom[];
  activeRoomId: string;
  nowMs: number;
  userBackedRooms: Record<string, { side: 'A' | 'B'; amountSol: number }>;
  onSelectRoom: (roomId: string) => void;
  onCreateCustomRoom: () => void;
}

export function DuelLobbyStrip({
  rooms,
  activeRoomId,
  nowMs,
  userBackedRooms,
  onSelectRoom,
  onCreateCustomRoom,
}: DuelLobbyStripProps) {
  if (rooms.length === 0) return null;

  return (
    <div className="lobby-strip" role="tablist" aria-label="Live simultaneous Solana token duels">
      <div className="lobby-label mono">
        <Swords size={12} />
        <span>LIVE ARENAS ({rooms.length})</span>
      </div>

      <div className="lobby-scroll">
        {rooms.map((room) => {
          const isActive = room.id === activeRoomId;
          const remaining = Math.max(0, Math.ceil((room.endsAt - nowMs) / 1000));
          const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
          const ss = String(remaining % 60).padStart(2, '0');
          const backed = userBackedRooms[`${room.id}:r${room.roundNumber}`];

          return (
            <button
              key={room.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`lobby-chip${isActive ? ' active' : ''}${backed ? ' has-stake' : ''}`}
              onClick={() => onSelectRoom(room.id)}
            >
              <span className="lobby-dot" />
              <span className="lobby-pair mono">
                ${room.fighterA.symbol} <em>vs</em> ${room.fighterB.symbol}
              </span>
              <span className="lobby-meta mono">
                {remaining > 0 ? `${mm}:${ss}` : 'K.O.'}
              </span>
              {backed ? (
                <span className="lobby-stake mono">{backed.amountSol} SOL</span>
              ) : (
                <span className="lobby-dur mono">
                  {room.durationSec === 180 ? '3m' : `${room.durationSec}s`}
                </span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          className="lobby-chip lobby-add"
          onClick={onCreateCustomRoom}
          title="Open a fresh independent live duel room"
        >
          <Plus size={12} />
          <span className="mono">New Duel</span>
        </button>
      </div>
    </div>
  );
}
