import React, { useCallback, useEffect, useState } from 'react';
import { Info, Save, Sliders } from 'lucide-react';
import { GameLayout } from '../../components/layout/GameLayout.tsx';
import { FranchiseHqHeader } from '../../components/franchise/FranchiseHqShell.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import type {
  BattingApproach,
  BowlingApproach,
  FranchiseChemistryReport,
  FranchiseStrategyConfig,
  LeagueSquadRuleConfig,
  SquadBalanceReport,
  TeamPhilosophy,
} from '../../types/domain.ts';

export function FranchiseStrategyPage() {
  const [strategy, setStrategy] = useState<FranchiseStrategyConfig | null>(null);
  const [chemistry, setChemistry] = useState<FranchiseChemistryReport | null>(null);
  const [balance, setBalance] = useState<SquadBalanceReport | null>(null);
  const [rules, setRules] = useState<LeagueSquadRuleConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [mobilePane, setMobilePane] = useState<'blueprint' | 'chemistry'>('blueprint');

  const [battingApproach, setBattingApproach] = useState<BattingApproach>('Balanced');
  const [bowlingApproach, setBowlingApproach] = useState<BowlingApproach>('Balanced');
  const [teamPhilosophy, setTeamPhilosophy] = useState<TeamPhilosophy>('Balanced');
  const [powerplayNote, setPowerplayNote] = useState('');
  const [deathOversNote, setDeathOversNote] = useState('');

  const loadStrategy = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        strategy: FranchiseStrategyConfig;
        chemistryReport: FranchiseChemistryReport;
        balanceReport: SquadBalanceReport;
        leagueRules: LeagueSquadRuleConfig;
      }>('/api/franchise/strategy');
      setStrategy(res.strategy);
      setChemistry(res.chemistryReport);
      setBalance(res.balanceReport);
      setRules(res.leagueRules);
      setBattingApproach(res.strategy.battingApproach);
      setBowlingApproach(res.strategy.bowlingApproach);
      setTeamPhilosophy(res.strategy.teamPhilosophy);
      setPowerplayNote(res.strategy.powerplayNote);
      setDeathOversNote(res.strategy.deathOversNote);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load franchise strategy.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStrategy();
  }, [loadStrategy]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{
        strategy: FranchiseStrategyConfig;
        chemistryReport: FranchiseChemistryReport;
      }>('/api/franchise/strategy', {
        method: 'PUT',
        body: {
          leagueCode: rules?.leagueCode,
          battingApproach,
          bowlingApproach,
          teamPhilosophy,
          powerplayNote,
          deathOversNote,
        },
      });
      setStrategy(res.strategy);
      setChemistry(res.chemistryReport);
      setNotice({
        type: 'success',
        title: 'Strategy & Chemistry Updated',
        message: 'Tactical blueprint saved and team chemistry recalculated.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save strategy.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <GameLayout
      title="Team Strategy & Chemistry"
      subtitle="Align batting tempo, bowling focus, and roster philosophy with your squad composition."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <FranchiseHqHeader leagueLabel={rules?.leagueName} />

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading || !strategy || !chemistry ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Calculating tactical fit and chemistry..." />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
            <div className="shrink-0 flex lg:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobilePane('blueprint')}
                className={`flex-1 py-2 min-h-[38px] rounded-md text-xs font-display-sans font-bold cursor-pointer ${
                  mobilePane === 'blueprint' ? 'bg-[#0B1B33] text-white' : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Tactical Blueprint
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('chemistry')}
                className={`flex-1 py-2 min-h-[38px] rounded-md text-xs font-display-sans font-bold cursor-pointer ${
                  mobilePane === 'chemistry' ? 'bg-[#0B1B33] text-white' : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Chemistry ({chemistry.overallScore}/100)
              </button>
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 overflow-hidden">
              {/* Strategy Editor */}
              <EditorialCard
                className={`lg:col-span-7 rounded-lg p-3 sm:p-4 flex-col min-h-0 overflow-hidden ${
                  mobilePane === 'blueprint' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2.5">
                  <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                    Tactical Blueprint
                  </p>
                  <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                    Matchday Approach &amp; Club Philosophy
                  </h3>
                </div>

                <form onSubmit={handleSave} className="flex-1 min-h-0 overflow-y-auto hud-scroll pr-1 space-y-3 sm:space-y-4">
                  <div>
                    <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
                      Batting Approach
                    </p>
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                      {(['Aggressive', 'Balanced', 'Conservative'] as BattingApproach[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setBattingApproach(opt)}
                          className={`p-2 sm:p-2.5 rounded-md border text-left text-xs cursor-pointer ${
                            battingApproach === opt
                              ? 'border-[#1E40AF] bg-[#1E40AF]/10 font-bold text-[#0B1B33]'
                              : 'border-[#E2DDD3] bg-white text-[#475569]'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
                      Bowling Approach
                    </p>
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                      {(['Pace-focused', 'Spin-focused', 'Balanced'] as BowlingApproach[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setBowlingApproach(opt)}
                          className={`p-2 sm:p-2.5 rounded-md border text-left text-xs cursor-pointer ${
                            bowlingApproach === opt
                              ? 'border-[#1E40AF] bg-[#1E40AF]/10 font-bold text-[#0B1B33]'
                              : 'border-[#E2DDD3] bg-white text-[#475569]'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
                      Team Philosophy
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
                      {(['Youth development', 'Experienced', 'Balanced', 'Star-driven'] as TeamPhilosophy[]).map(
                        (opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setTeamPhilosophy(opt)}
                            className={`p-2 sm:p-2.5 rounded-md border text-left text-xs cursor-pointer ${
                              teamPhilosophy === opt
                                ? 'border-[#0B1B33] bg-[#0B1B33] text-white font-bold'
                                : 'border-[#E2DDD3] bg-white text-[#475569]'
                            }`}
                          >
                            {opt}
                          </button>
                        ),
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                    <div>
                      <label className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                        Powerplay Plan
                      </label>
                      <textarea
                        rows={2}
                        value={powerplayNote}
                        onChange={(e) => setPowerplayNote(e.target.value)}
                        maxLength={220}
                        className="w-full px-3 py-2 border border-[#CBD5E1] rounded-md text-xs text-[#0B1B33]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                        Death Overs Plan
                      </label>
                      <textarea
                        rows={2}
                        value={deathOversNote}
                        onChange={(e) => setDeathOversNote(e.target.value)}
                        maxLength={220}
                        className="w-full px-3 py-2 border border-[#CBD5E1] rounded-md text-xs text-[#0B1B33]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-bold text-xs px-5 py-2.5 min-h-[38px] cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                    <span>{saving ? 'Saving Strategy...' : 'Save Tactical Strategy'}</span>
                  </button>
                </form>
              </EditorialCard>

              {/* Chemistry Breakdown */}
              <div
                className={`lg:col-span-5 flex-col gap-2.5 sm:gap-3 min-h-0 overflow-hidden ${
                  mobilePane === 'chemistry' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                <EditorialCard dark className="flex-1 min-h-0 rounded-lg p-3 sm:p-4 flex flex-col overflow-hidden">
                  <div className="shrink-0 flex items-center justify-between border-b border-[#1F3352] pb-2">
                    <div>
                      <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                        Explainable Chemistry Model
                      </p>
                      <h3 className="font-editorial text-lg sm:text-xl font-bold text-white">{chemistry.label}</h3>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-xl sm:text-2xl font-bold text-[#D4AF37]">{chemistry.overallScore}/100</p>
                      <p className="text-[11px] text-slate-300">
                        Modifier: {chemistry.ratingModifier >= 0 ? `+${chemistry.ratingModifier}` : chemistry.ratingModifier} OVR
                      </p>
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto hud-scroll space-y-2.5 pr-1 mt-2.5">
                    {chemistry.factors.map((f) => {
                      const pct = Math.min(100, Math.round((f.score / Math.max(1, f.maxScore)) * 100));
                      return (
                        <div key={f.key} className="space-y-1 text-xs">
                          <div className="flex justify-between font-display-sans">
                            <span className="font-semibold text-white">{f.label}</span>
                            <span className="font-mono text-[#D4AF37] tabular-nums">
                              {f.score}/{f.maxScore}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#081529] w-full overflow-hidden">
                            <div className="h-full bg-[#D4AF37]" style={{ width: `${pct}%` }} />
                          </div>
                          <p className="text-[11px] text-slate-300">{f.explanation}</p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="shrink-0 mt-2.5 p-2.5 rounded-md bg-[#122645] border border-[#2A4166] text-[11px] text-slate-200 flex items-start gap-2">
                    <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{chemistry.simulationNotice}</span>
                  </div>
                </EditorialCard>

                {balance && (
                  <EditorialCard className="shrink-0 rounded-lg p-3 sm:p-3.5 text-xs space-y-1">
                    <div className="flex items-center gap-2 text-[#0B1B33]">
                      <Sliders className="w-3.5 h-3.5 text-[#1E40AF]" aria-hidden="true" />
                      <h4 className="font-display-sans font-bold uppercase tracking-wider text-[11px]">
                        Squad Composition Snapshot
                      </h4>
                    </div>
                    <p className="text-[#475569]">
                      Pace: <strong className="text-[#0B1B33]">{balance.depthCounts.paceBowlers}</strong> · Spin:{' '}
                      <strong className="text-[#0B1B33]">{balance.depthCounts.spinBowlers}</strong> · All-Rounders:{' '}
                      <strong className="text-[#0B1B33]">{balance.depthCounts.allRounders}</strong>
                    </p>
                  </EditorialCard>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
