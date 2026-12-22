import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Shield, Users, X, XCircle } from 'lucide-react';
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import type {
  AuctionFranchiseState,
  AuctionLotState,
  AuctionRoomState,
} from '../../types/domain.ts';

export interface FranchiseSquadMember {
  playerId: string;
  playerName: string;
  role: string;
  nationality: string;
  isOverseas: boolean;
  overallRating: number;
  price: number;
  lotOrder: number;
  lotId: string;
}

export function getFullSquadForFranchise(
  room: AuctionRoomState,
  franchise: AuctionFranchiseState,
): FranchiseSquadMember[] {
  const byPlayerId = new Map<string, FranchiseSquadMember>();

  for (const lot of room.lots) {
    if (lot.status !== 'sold' || lot.soldToFranchiseId !== franchise.id) continue;
    byPlayerId.set(lot.playerId, {
      playerId: lot.playerId,
      playerName: lot.player.fullName,
      role: lot.player.primaryRole,
      nationality: lot.player.nationality,
      isOverseas: lot.player.market.overseasClassification === 'Overseas',
      overallRating: lot.player.ratings.overallRating,
      price: lot.soldPrice ?? lot.currentBid,
      lotOrder: lot.lotOrder,
      lotId: lot.id,
    });
  }

  for (const rp of franchise.recentPurchases) {
    if (!byPlayerId.has(rp.playerId)) {
      byPlayerId.set(rp.playerId, {
        playerId: rp.playerId,
        playerName: rp.playerName,
        role: rp.role,
        nationality: '',
        isOverseas: false,
        overallRating: 0,
        price: rp.price,
        lotOrder: 0,
        lotId: '',
      });
    }
  }

  return Array.from(byPlayerId.values()).sort((a, b) => b.price - a.price || a.lotOrder - b.lotOrder);
}

export function AllTeamSquadsModal({
  room,
  myUserId,
  concludedLot,
  autoShowAfterLot,
  onToggleAutoShow,
  onClose,
}: {
  room: AuctionRoomState;
  myUserId?: string | null;
  concludedLot?: AuctionLotState | null;
  autoShowAfterLot: boolean;
  onToggleAutoShow: (next: boolean) => void;
  onClose: () => void;
}) {
  const [selectedFranchiseId, setSelectedFranchiseId] = useState<string>('all');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const currency = room.rules.currency;

  const squadEntries = useMemo(
    () =>
      room.franchises.map((franchise) => ({
        franchise,
        members: getFullSquadForFranchise(room, franchise),
      })),
    [room],
  );

  const totalSigned = useMemo(
    () => squadEntries.reduce((sum, entry) => sum + entry.members.length, 0),
    [squadEntries],
  );

  const completedLotsCount = useMemo(
    () => room.lots.filter((l) => l.status === 'sold' || l.status === 'unsold').length,
    [room.lots],
  );

  const visibleEntries =
    selectedFranchiseId === 'all'
      ? squadEntries
      : squadEntries.filter((e) => e.franchise.id === selectedFranchiseId);

  const winnerFranchise = concludedLot?.soldToFranchiseId
    ? room.franchises.find((f) => f.id === concludedLot.soldToFranchiseId) ?? null
    : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1B33]/80 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Every Team's Full Squad"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#F8F6F0] border-2 border-[#D4AF37] rounded-xl overflow-hidden w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="shrink-0 bg-[#0B1B33] text-white px-4 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display-sans text-[10px] uppercase tracking-[0.2em] text-[#D4AF37] font-semibold flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Live Squad Tracker · {room.franchises.length} Teams</span>
            </p>
            <h3 className="font-editorial text-lg sm:text-xl font-bold mt-0.5 truncate">
              Every Team&apos;s Complete Squad
            </h3>
            <p className="font-mono text-[11px] text-slate-300 mt-0.5 tabular-nums">
              {totalSigned} players acquired · {completedLotsCount}/{room.lots.length} lots completed
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 font-display-sans cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoShowAfterLot}
                onChange={(e) => onToggleAutoShow(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              <span>Auto-show after each player</span>
            </label>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 py-2 rounded cursor-pointer whitespace-nowrap"
            >
              <span>Continue Auction</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close all squads view"
              className="text-slate-300 hover:text-white p-1.5 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Concluded Lot Banner */}
        {concludedLot && (
          <div
            className={`shrink-0 px-4 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
              concludedLot.status === 'sold'
                ? 'bg-[#16A34A]/10 border-[#16A34A]/30 text-[#0B1B33]'
                : 'bg-[#F59E0B]/10 border-[#F59E0B]/40 text-[#0B1B33]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {concludedLot.status === 'sold' ? (
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="w-4 h-4 text-[#B45309] shrink-0" aria-hidden="true" />
              )}
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-current shrink-0">
                {concludedLot.status === 'sold' ? 'SOLD' : 'UNSOLD'}
              </span>
              <span className="font-editorial font-bold text-sm truncate">
                {concludedLot.player.fullName}
              </span>
              <span className="text-[#475569] hidden sm:inline">
                ({concludedLot.player.primaryRole} · OVR {concludedLot.player.ratings.overallRating})
              </span>
            </div>

            {concludedLot.status === 'sold' && winnerFranchise ? (
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-2.5 h-2.5 inline-block" style={{ backgroundColor: winnerFranchise.accentHex }} />
                <span className="font-display-sans font-bold text-[#0B1B33]">
                  {winnerFranchise.franchiseName}
                </span>
                <span className="font-mono font-bold text-[#15803D] tabular-nums">
                  {formatAuctionMoney(concludedLot.soldPrice ?? concludedLot.currentBid, currency)}
                </span>
              </div>
            ) : (
              <span className="font-mono text-[11px] text-[#B45309] shrink-0">
                Base {formatAuctionMoney(concludedLot.basePrice, currency)} · Remained unsold
              </span>
            )}
          </div>
        )}

        {/* Team Filter Bar */}
        <div className="shrink-0 bg-white border-b border-[#E2DDD3] px-4 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto hud-scroll">
          <button
            type="button"
            onClick={() => setSelectedFranchiseId('all')}
            className={`px-2.5 py-1 text-[11px] font-display-sans font-bold border whitespace-nowrap cursor-pointer ${
              selectedFranchiseId === 'all'
                ? 'bg-[#0B1B33] text-[#D4AF37] border-[#0B1B33]'
                : 'bg-[#F8F6F0] text-[#475569] border-[#CBD5E1] hover:border-[#0B1B33]'
            }`}
          >
            All Teams ({room.franchises.length})
          </button>
          {squadEntries.map(({ franchise, members }) => {
            const active = selectedFranchiseId === franchise.id;
            const isMine = Boolean(myUserId && franchise.ownerUserId === myUserId);
            return (
              <button
                key={franchise.id}
                type="button"
                onClick={() => setSelectedFranchiseId(franchise.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-display-sans font-semibold border whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0B1B33] text-white border-[#0B1B33]'
                    : isMine
                      ? 'bg-[#1E40AF]/10 text-[#1E40AF] border-[#1E40AF]/40 hover:border-[#1E40AF]'
                      : 'bg-white text-[#0B1B33] border-[#CBD5E1] hover:border-[#0B1B33]'
                }`}
              >
                <span className="w-2 h-2 shrink-0" style={{ backgroundColor: franchise.accentHex }} />
                <span>{franchise.franchiseName}</span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">
                  {members.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* Squads Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-3 sm:p-5">
          <div
            className={`grid gap-3 ${
              visibleEntries.length === 1
                ? 'grid-cols-1 max-w-3xl mx-auto'
                : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
            }`}
          >
            {visibleEntries.map(({ franchise, members }) => {
              const isMine = Boolean(myUserId && franchise.ownerUserId === myUserId);
              const isWinner = Boolean(winnerFranchise && winnerFranchise.id === franchise.id);
              const arCount =
                (franchise.roleCounts['Batting All-rounder'] ?? 0) +
                (franchise.roleCounts['Bowling All-rounder'] ?? 0);
              const bowlCount =
                (franchise.roleCounts['Fast Bowler'] ?? 0) +
                (franchise.roleCounts['Spin Bowler'] ?? 0);

              return (
                <div
                  key={franchise.id}
                  className={`bg-white border rounded-lg overflow-hidden flex flex-col ${
                    isWinner
                      ? 'border-[#16A34A] ring-2 ring-[#16A34A]/25'
                      : isMine
                        ? 'border-[#1E40AF] ring-1 ring-[#1E40AF]/20'
                        : 'border-[#E2DDD3]'
                  }`}
                >
                  {/* Team Card Header */}
                  <div className="p-3 border-b border-[#E2DDD3] bg-[#F8F6F0]/70">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 shrink-0"
                            style={{ backgroundColor: franchise.accentHex }}
                          />
                          <h4 className="font-editorial text-sm font-bold text-[#0B1B33] truncate">
                            {franchise.franchiseName}
                          </h4>
                          {isMine && (
                            <span className="font-mono text-[9px] font-bold uppercase px-1 py-0.5 bg-[#1E40AF] text-white shrink-0">
                              You
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-[#475569] mt-0.5 truncate">
                          {franchise.ownerDisplayName} · {franchise.city}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-xs font-bold text-[#0B1B33] tabular-nums">
                          {formatAuctionMoney(franchise.remainingPurse, currency)}
                        </p>
                        <p className="text-[10px] font-mono text-[#475569] tabular-nums">
                          Spent {formatAuctionMoney(franchise.totalSpent, currency)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2 pt-2 border-t border-[#E2DDD3]/80 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#475569] tabular-nums">
                      <span className="font-bold text-[#0B1B33]">
                        Squad {members.length}/{room.rules.maxSquadSize}
                      </span>
                      <span>
                        OS {franchise.overseasCount}/{room.rules.maxOverseas}
                      </span>
                      <span>BAT {franchise.roleCounts['Batter'] ?? 0}</span>
                      <span>WK {franchise.roleCounts['Wicketkeeper Batter'] ?? 0}</span>
                      <span>AR {arCount}</span>
                      <span>BOWL {bowlCount}</span>
                    </div>
                  </div>

                  {/* Full Player Roster List */}
                  <div className="divide-y divide-[#E2DDD3]/70 text-xs max-h-72 overflow-y-auto hud-scroll">
                    {members.length === 0 ? (
                      <div className="p-4 flex items-center gap-2 text-[#475569] text-xs">
                        <Shield className="w-3.5 h-3.5 opacity-50 shrink-0" aria-hidden="true" />
                        <span>No players acquired yet.</span>
                      </div>
                    ) : (
                      members.map((m) => {
                        const isJustSigned = Boolean(
                          concludedLot && concludedLot.status === 'sold' && concludedLot.playerId === m.playerId,
                        );
                        return (
                          <div
                            key={m.playerId}
                            className={`px-3 py-2 flex items-center justify-between gap-2 ${
                              isJustSigned ? 'bg-[#16A34A]/10' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="font-display-sans font-semibold text-[#0B1B33] truncate flex items-center gap-1.5">
                                <span className="truncate">{m.playerName}</span>
                                {isJustSigned && (
                                  <span className="font-mono text-[9px] font-bold uppercase px-1 py-0.5 bg-[#16A34A] text-white shrink-0">
                                    NEW
                                  </span>
                                )}
                                {m.isOverseas && (
                                  <span className="font-mono text-[9px] font-semibold uppercase px-1 py-0.5 border border-[#B45309]/40 text-[#B45309] shrink-0">
                                    OS
                                  </span>
                                )}
                              </p>
                              <p className="text-[10px] text-[#475569] truncate">
                                {m.role}
                                {m.overallRating > 0 ? ` · OVR ${m.overallRating}` : ''}
                                {m.nationality ? ` · ${m.nationality}` : ''}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-[#1E40AF] text-[11px] tabular-nums shrink-0">
                              {formatAuctionMoney(m.price, currency)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
