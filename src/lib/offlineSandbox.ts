// ============================================================================
// OFFLINE PRACTICE SANDBOX (CASUAL / UNRANKED — ZERO ONLINE OR RANK IMPACT)
// ============================================================================
// Strictly local simulation for offline or warm-up drills. Never touches:
// - Competitive Rank / MMR / Seasonal Leaderboards
// - Official Online Leagues
// - Online Career Progression or Franchise Records

export interface OfflinePracticeMatchResult {
  id: string;
  format: 'T20' | 'T10';
  pitchType: 'Batting Paradise' | 'Balanced Deck' | 'Turning Track' | 'Green Seam';
  userTeamName: string;
  aiOpponentName: string;
  userScore: string;
  aiScore: string;
  winner: 'user' | 'ai' | 'tie';
  marginSummary: string;
  topPerformer: string;
  simulatedAt: string;
  rankedImpactNote: 'UNRANKED OFFLINE PRACTICE — NO RANK OR LEAGUE IMPACT';
}

const OFFLINE_PRACTICE_DRILLS_KEY = 'caa_offline_practice_recent_v1';

const AI_PRACTICE_SQUADS = [
  { name: 'Practice XI · Pace Attack', baseStrength: 78 },
  { name: 'Practice XI · Spin Quartet', baseStrength: 79 },
  { name: 'Practice XI · Power Hitters', baseStrength: 81 },
  { name: 'Practice XI · Academy Select', baseStrength: 74 },
];

export function runOfflinePracticeSimulation(params: {
  userTeamName: string;
  format: 'T20' | 'T10';
  pitchType: OfflinePracticeMatchResult['pitchType'];
  aggression: 'Balanced' | 'Aggressive' | 'Defensive';
}): OfflinePracticeMatchResult {
  const maxOvers = params.format === 'T10' ? 10 : 20;
  const ai = AI_PRACTICE_SQUADS[Math.floor(Math.random() * AI_PRACTICE_SQUADS.length)];
  const pitchFactor =
    params.pitchType === 'Batting Paradise'
      ? 1.14
      : params.pitchType === 'Turning Track' || params.pitchType === 'Green Seam'
        ? 0.88
        : 1.0;

  const baseRate = params.format === 'T10' ? 9.4 : 8.2;
  const aggrBonus = params.aggression === 'Aggressive' ? 0.8 : params.aggression === 'Defensive' ? -0.5 : 0.1;

  const userRuns = Math.max(
    55,
    Math.round(maxOvers * (baseRate + aggrBonus + (Math.random() * 2.2 - 1.0)) * pitchFactor),
  );
  const userWickets = Math.min(
    9,
    Math.max(2, Math.round((params.aggression === 'Aggressive' ? 5.5 : 3.8) + Math.random() * 3)),
  );

  const aiRuns = Math.max(
    52,
    Math.round(maxOvers * (baseRate + (ai.baseStrength - 78) * 0.12 + (Math.random() * 2.3 - 1.1)) * pitchFactor),
  );
  const aiWickets = Math.min(9, Math.max(2, Math.round(3.5 + Math.random() * 4.5)));

  const winner: OfflinePracticeMatchResult['winner'] =
    userRuns > aiRuns ? 'user' : aiRuns > userRuns ? 'ai' : 'tie';
  const diff = Math.abs(userRuns - aiRuns);

  const marginSummary =
    winner === 'tie'
      ? 'Match tied in offline practice drill.'
      : winner === 'user'
        ? `${params.userTeamName} won practice drill by ${diff} runs.`
        : `${ai.name} won practice drill by ${diff} runs.`;

  const result: OfflinePracticeMatchResult = {
    id: `off-${Date.now().toString(36)}`,
    format: params.format,
    pitchType: params.pitchType,
    userTeamName: params.userTeamName || 'My Practice XI',
    aiOpponentName: ai.name,
    userScore: `${userRuns}/${userWickets} (${maxOvers}.0 ov)`,
    aiScore: `${aiRuns}/${aiWickets} (${maxOvers}.0 ov)`,
    winner,
    marginSummary,
    topPerformer: winner === 'user' ? 'Practice Top-Order Anchor (64* off 39)' : 'Practice Strike Bowler (3/22)',
    simulatedAt: new Date().toISOString(),
    rankedImpactNote: 'UNRANKED OFFLINE PRACTICE — NO RANK OR LEAGUE IMPACT',
  };

  try {
    const existing = loadOfflinePracticeHistory();
    localStorage.setItem(OFFLINE_PRACTICE_DRILLS_KEY, JSON.stringify([result, ...existing].slice(0, 6)));
  } catch {
    // ignore storage quota errors
  }

  return result;
}

export function loadOfflinePracticeHistory(): OfflinePracticeMatchResult[] {
  try {
    const raw = localStorage.getItem(OFFLINE_PRACTICE_DRILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflinePracticeMatchResult[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
