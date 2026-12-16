import React, { useCallback, useEffect, useState } from 'react';
import { Award, Plus, Power, RotateCcw, Swords, X } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  StatusText,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { formatAuctionMoney, LEAGUE_AUCTION_PRESETS } from '../../lib/auctionRules.ts';
import type { AiDifficulty, AuctionFormat, ChallengeDefinition, ChallengeObjectiveType } from '../../types/domain.ts';

export function AdminChallengesPage() {
  const [challenges, setChallenges] = useState<ChallengeDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [difficulty, setDifficulty] = useState<AiDifficulty>('Normal');
  const [leagueCode, setLeagueCode] = useState('IND');
  const [auctionFormat, setAuctionFormat] = useState<AuctionFormat>('custom');
  const [startingPurse, setStartingPurse] = useState(4000000);
  const [bidTimerSeconds, setBidTimerSeconds] = useState(14);
  const [minSquadSize, setMinSquadSize] = useState(2);
  const [maxSquadSize, setMaxSquadSize] = useState(5);
  const [rewardXp, setRewardXp] = useState(400);
  const [rewardReputation, setRewardReputation] = useState(160);
  const [objType, setObjType] = useState<ChallengeObjectiveType>('min_avg_ovr');
  const [objTarget, setObjTarget] = useState(78);
  const [objLabel, setObjLabel] = useState('Achieve an average squad OVR of 78+');
  const [saving, setSaving] = useState(false);

  const loadChallenges = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ challenges: ChallengeDefinition[] }>('/api/admin/challenges');
      setChallenges(res.challenges);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load challenges.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges]);

  const handleToggle = async (chal: ChallengeDefinition, field: 'isActive' | 'isReplayable') => {
    try {
      await apiRequest(`/api/admin/challenges/${chal.id}`, {
        method: 'PATCH',
        body: { [field]: !chal[field] },
      });
      await loadChallenges();
      setNotice({
        type: 'success',
        message: `Updated ${chal.code} configuration.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Update failed.',
      });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const league = LEAGUE_AUCTION_PRESETS[leagueCode] ?? LEAGUE_AUCTION_PRESETS.IND;
    try {
      const res = await apiRequest<{ challenge: ChallengeDefinition }>('/api/admin/challenges', {
        method: 'POST',
        body: {
          name: name.trim(),
          description: description.trim() || 'Admin custom tactical auction scenario.',
          difficulty,
          aiDifficulty: difficulty,
          leagueCode,
          leagueName: league.leagueName,
          currency: league.currency,
          auctionFormat,
          startingPurse,
          minSquadSize,
          maxSquadSize,
          maxOverseas: 3,
          franchiseCount: 4,
          bidTimerSeconds,
          rewardXp,
          rewardReputation,
          objectives: [
            { id: `obj-${Date.now()}-1`, label: `Sign at least ${minSquadSize} players`, type: 'min_squad_size', targetValue: minSquadSize },
            { id: `obj-${Date.now()}-2`, label: objLabel.trim(), type: objType, targetValue: objTarget },
          ],
        },
      });
      setNotice({
        type: 'success',
        message: `Published new challenge ${res.challenge.code}: ${res.challenge.name}`,
      });
      setShowCreate(false);
      setName('');
      setDescription('');
      await loadChallenges();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to create challenge.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout sectionTitle="Challenge Arena Management" breadcrumb="Challenges">
      <div className="space-y-6">
        <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-300">
            Configure active tactical scenarios, squad objectives, purse caps, and XP/Reputation payouts.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Create Challenge</span>
          </button>
        </div>

        {loading ? (
          <LoadingStateBlock dark label="Loading challenge catalog..." />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {challenges.map((c) => (
              <EditorialCard dark key={c.id} className="p-5 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3 border-b border-[#1F3352] pb-3">
                    <div>
                      <p className="font-mono text-[11px] text-[#D4AF37]">
                        {c.code} · {c.difficulty} AI · {c.leagueName}
                      </p>
                      <h3 className="font-editorial text-lg font-bold text-white mt-0.5">{c.name}</h3>
                    </div>
                    <StatusText label={c.isActive ? 'Active' : 'Disabled'} tone={c.isActive ? 'success' : 'error'} />
                  </div>

                  <p className="text-xs text-slate-300">{c.description}</p>

                  <div className="grid grid-cols-3 gap-2 bg-[#0B1B33] border border-[#1F3352] p-3 text-xs">
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase">Purse</p>
                      <p className="font-mono font-bold text-white">
                        {formatAuctionMoney(c.startingPurse, c.currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase">Squad Bounds</p>
                      <p className="font-mono font-bold text-white">
                        {c.minSquadSize}–{c.maxSquadSize}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase">Rewards</p>
                      <p className="font-mono font-bold text-[#D4AF37]">
                        +{c.rewardXp} XP / +{c.rewardReputation} Rep
                      </p>
                    </div>
                  </div>

                  <ul className="space-y-1 text-xs text-slate-300">
                    {c.objectives.map((o) => (
                      <li key={o.id} className="flex items-center gap-2">
                        <Award className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
                        <span>{o.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 pt-3 border-t border-[#1F3352] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-400">
                    Timer: {c.bidTimerSeconds}s · {c.franchiseCount} clubs
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggle(c, 'isReplayable')}
                      className="inline-flex items-center gap-1 border border-[#1F3352] hover:border-white px-2.5 py-1.5 text-slate-200 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3 text-[#D4AF37]" />
                      <span>{c.isReplayable ? 'Replayable' : 'Single Attempt'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggle(c, 'isActive')}
                      className={`inline-flex items-center gap-1 border px-2.5 py-1.5 cursor-pointer ${
                        c.isActive
                          ? 'border-red-400/50 text-red-200 hover:bg-red-500/20'
                          : 'border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/20'
                      }`}
                    >
                      <Power className="w-3 h-3" />
                      <span>{c.isActive ? 'Disable' : 'Activate'}</span>
                    </button>
                  </div>
                </div>
              </EditorialCard>
            ))}
          </div>
        )}

        {showCreate && (
          <div
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-[#0B1B33] border border-[#2A4166] text-white w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl">
              <div className="px-6 py-4 border-b border-[#1F3352] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Swords className="w-4 h-4 text-[#D4AF37]" />
                  <h3 className="font-editorial text-lg font-bold">New Challenge Scenario</h3>
                </div>
                <button type="button" onClick={() => setShowCreate(false)} className="text-slate-300 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreate} className="p-6 space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">Challenge Title</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Challenge 09 — Death Bowling Duel"
                    className="w-full px-3 py-2 bg-[#122645] border border-[#2A4166] text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 bg-[#122645] border border-[#2A4166] text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-200 mb-1">League</label>
                    <select
                      value={leagueCode}
                      onChange={(e) => setLeagueCode(e.target.value)}
                      className="w-full px-3 py-2 bg-[#122645] border border-[#2A4166] text-white"
                    >
                      {Object.values(LEAGUE_AUCTION_PRESETS).map((lg) => (
                        <option key={lg.leagueCode} value={lg.leagueCode}>
                          {lg.leagueName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-200 mb-1">AI Difficulty</label>
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as AiDifficulty)}
                      className="w-full px-3 py-2 bg-[#122645] border border-[#2A4166] text-white"
                    >
                      <option value="Easy">Easy</option>
                      <option value="Normal">Normal</option>
                      <option value="Hard">Hard</option>
                      <option value="Expert">Expert</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-200 mb-1">Purse</label>
                    <input
                      type="number"
                      value={startingPurse}
                      onChange={(e) => setStartingPurse(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-[#122645] border border-[#2A4166] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-200 mb-1">Min Squad</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={minSquadSize}
                      onChange={(e) => setMinSquadSize(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-[#122645] border border-[#2A4166] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-200 mb-1">Timer (sec)</label>
                    <input
                      type="number"
                      min={5}
                      max={45}
                      value={bidTimerSeconds}
                      onChange={(e) => setBidTimerSeconds(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-[#122645] border border-[#2A4166] text-white font-mono"
                    />
                  </div>
                </div>

                <div className="p-3 bg-[#122645] border border-[#2A4166] space-y-2.5">
                  <p className="font-bold text-[#D4AF37] uppercase tracking-wider text-[11px]">
                    Primary Evaluation Objective
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <select
                      value={objType}
                      onChange={(e) => setObjType(e.target.value as ChallengeObjectiveType)}
                      className="px-2.5 py-2 bg-[#0B1B33] border border-[#2A4166] text-white"
                    >
                      <option value="min_avg_ovr">Minimum Avg OVR</option>
                      <option value="max_spend_pct">Max Spend %</option>
                      <option value="min_remaining_purse">Min Remaining Purse</option>
                      <option value="min_domestic_players">Min Domestic Players</option>
                    </select>
                    <input
                      type="number"
                      value={objTarget}
                      onChange={(e) => setObjTarget(Number(e.target.value))}
                      className="px-2.5 py-2 bg-[#0B1B33] border border-[#2A4166] text-white font-mono"
                    />
                  </div>
                  <input
                    type="text"
                    value={objLabel}
                    onChange={(e) => setObjLabel(e.target.value)}
                    placeholder="Objective description"
                    className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#2A4166] text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-200 mb-1">Reward XP</label>
                    <input
                      type="number"
                      value={rewardXp}
                      onChange={(e) => setRewardXp(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-[#122645] border border-[#2A4166] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-200 mb-1">Reward Reputation</label>
                    <input
                      type="number"
                      value={rewardReputation}
                      onChange={(e) => setRewardReputation(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-[#122645] border border-[#2A4166] text-white font-mono"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-[#1F3352]">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="px-4 py-2 border border-[#2A4166] text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 bg-[#D4AF37] text-[#0B1B33] font-bold cursor-pointer"
                  >
                    {saving ? 'Publishing...' : 'Publish Challenge'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
