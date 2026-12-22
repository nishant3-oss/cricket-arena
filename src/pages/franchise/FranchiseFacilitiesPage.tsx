import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpCircle, CheckCircle2, Wrench } from 'lucide-react';
import { GameLayout } from '../../components/layout/GameLayout.tsx';
import { FranchiseHqHeader } from '../../components/franchise/FranchiseHqShell.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import type {
  FranchiseFacilityKey,
  FranchiseFacilityState,
  PurseSnapshot,
} from '../../types/domain.ts';

export function FranchiseFacilitiesPage() {
  const [facilities, setFacilities] = useState<FranchiseFacilityState[]>([]);
  const [purse, setPurse] = useState<PurseSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [upgradingKey, setUpgradingKey] = useState<FranchiseFacilityKey | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const loadFacilities = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        facilities: FranchiseFacilityState[];
        purse: PurseSnapshot;
      }>('/api/franchise/facilities');
      setFacilities(res.facilities);
      setPurse(res.purse);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load franchise facilities.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFacilities();
  }, [loadFacilities]);

  const handleUpgrade = async (key: FranchiseFacilityKey) => {
    setUpgradingKey(key);
    setNotice(null);
    try {
      const res = await apiRequest<{
        facility: FranchiseFacilityState;
        facilities: FranchiseFacilityState[];
        purse: PurseSnapshot;
      }>(`/api/franchise/facilities/${key}/upgrade`, {
        method: 'POST',
        body: {},
      });
      setFacilities(res.facilities);
      setPurse(res.purse);
      setNotice({
        type: 'success',
        title: `${res.facility.name} Upgraded`,
        message: `Expanded to Level ${res.facility.level}: ${res.facility.effectSummary}`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Facility upgrade failed.',
      });
    } finally {
      setUpgradingKey(null);
    }
  };

  return (
    <GameLayout
      title="Franchise Facilities & Infrastructure"
      subtitle="Invest franchise funds into Training, Scouting, Medical, Youth Academy, and Analytics centers."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <FranchiseHqHeader
          rightMeta={
            purse && (
              <div className="bg-[#081529]/90 border border-[#243B61] rounded-md px-3 sm:px-4 py-1.5 sm:py-2 text-right">
                <p className="text-[9px] uppercase text-slate-400">Available Purse</p>
                <p className="font-mono text-sm sm:text-base font-bold text-[#D4AF37] tabular-nums">
                  {formatAuctionMoney(purse.remainingPurse, purse.currency)}
                </p>
              </div>
            )
          }
        />

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Loading franchise infrastructure..." />
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto hud-scroll grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 pr-1 content-start">
            {facilities.map((fac) => {
              const maxed = fac.level >= fac.maxLevel;
              const isBusy = upgradingKey === fac.key;
              const canAfford = purse ? purse.remainingPurse >= fac.upgradeCost : true;
              return (
                <EditorialCard key={fac.key} className="rounded-lg p-3 sm:p-4 flex flex-col justify-between gap-2.5 sm:gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2 border-b border-[#E2DDD3] pb-2">
                      <div>
                        <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                          {fac.department}
                        </p>
                        <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">{fac.name}</h3>
                      </div>
                      <span className="rounded bg-[#0B1B33] text-[#D4AF37] font-mono text-xs font-bold px-2.5 py-1 shrink-0 tabular-nums">
                        Lv.{fac.level}/{fac.maxLevel}
                      </span>
                    </div>

                    {/* Level Blocks */}
                    <div className="mt-2 grid grid-cols-5 gap-1">
                      {Array.from({ length: fac.maxLevel }).map((_, idx) => (
                        <div
                          key={idx}
                          className={`h-1.5 rounded-sm ${idx < fac.level ? 'bg-[#D4AF37]' : 'bg-[#E2DDD3]'}`}
                        />
                      ))}
                    </div>

                    <div className="mt-2.5 space-y-1.5 sm:space-y-2 text-xs">
                      <div className="p-2 sm:p-2.5 rounded-md bg-[#F8F6F0] border border-[#E2DDD3]">
                        <p className="text-[10px] uppercase font-display-sans font-bold text-[#475569]">
                          Active Bonus
                        </p>
                        <p className="text-[#0B1B33] font-medium mt-0.5">{fac.effectSummary}</p>
                      </div>
                      {fac.nextLevelEffectSummary && (
                        <div className="p-2 sm:p-2.5 rounded-md bg-[#1E40AF]/5 border border-[#1E40AF]/25">
                          <p className="text-[10px] uppercase font-display-sans font-bold text-[#1E40AF]">
                            Next Level Preview (Lv.{fac.level + 1})
                          </p>
                          <p className="text-[#0B1B33] mt-0.5">{fac.nextLevelEffectSummary}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[#E2DDD3] flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="text-[10px] text-[#475569]">Total Invested</p>
                      <p className="font-mono font-bold text-[#0B1B33] tabular-nums">
                        {formatAuctionMoney(fac.totalInvested, fac.currency)}
                      </p>
                    </div>
                    {maxed ? (
                      <span className="inline-flex items-center gap-1 text-[#16A34A] font-display-sans font-bold">
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Max Tier</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || !canAfford}
                        onClick={() => void handleUpgrade(fac.key)}
                        className="inline-flex items-center gap-1.5 bg-[#0B1B33] hover:bg-[#1E40AF] disabled:opacity-45 text-white font-display-sans font-bold text-xs px-3 py-2 min-h-[38px] rounded-md cursor-pointer"
                      >
                        <ArrowUpCircle className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                        <span>
                          {isBusy
                            ? 'Upgrading...'
                            : `Upgrade (${formatAuctionMoney(fac.upgradeCost, fac.currency)})`}
                        </span>
                      </button>
                    )}
                  </div>
                </EditorialCard>
              );
            })}

            {facilities.length === 0 && (
              <EditorialCard className="rounded-lg p-6 text-center col-span-full">
                <Wrench className="w-7 h-7 text-[#1E40AF] mx-auto mb-2" />
                <p className="font-editorial text-lg font-bold text-[#0B1B33]">No Facilities Configured</p>
              </EditorialCard>
            )}
          </div>
        )}
      </div>
    </GameLayout>
  );
}
