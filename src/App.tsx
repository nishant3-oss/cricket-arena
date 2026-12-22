import React, { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from 'react';
import { AuthProvider } from './context/AuthContext.tsx';
import { GameSettingsProvider } from './context/GameSettingsContext.tsx';
import { OnlineStatusProvider } from './context/OnlineStatusContext.tsx';
import { RouterProvider, useRouter, Link } from './lib/router.tsx';
import { LoadingStateBlock } from './components/ui/EditorialPrimitives.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages.tsx';

const LeaguesPage = lazy(() =>
  import('./pages/GamePages.tsx').then((m) => ({ default: m.LeaguesPage })),
);
const TournamentHubPage = lazy(() =>
  import('./pages/TournamentHubPage.tsx').then((m) => ({ default: m.TournamentHubPage })),
);
const MatchCenterPage = lazy(() =>
  import('./pages/MatchCenterPage.tsx').then((m) => ({ default: m.MatchCenterPage })),
);
const GameHomePage = lazy(() =>
  import('./pages/GameHomePage.tsx').then((m) => ({ default: m.GameHomePage })),
);
const PlayHubPage = lazy(() =>
  import('./pages/PlayHubPage.tsx').then((m) => ({ default: m.PlayHubPage })),
);
const FranchiseHQPage = lazy(() =>
  import('./pages/FranchiseHQPage.tsx').then((m) => ({ default: m.FranchiseHQPage })),
);
const AchievementsPage = lazy(() =>
  import('./pages/CareerProgressionPages.tsx').then((m) => ({ default: m.AchievementsPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/CareerProgressionPages.tsx').then((m) => ({ default: m.ProfilePage })),
);
const CareerModePage = lazy(() =>
  import('./pages/CareerModePage.tsx').then((m) => ({ default: m.CareerModePage })),
);
const PlayerDiscoveryPage = lazy(() =>
  import('./pages/PlayerDiscoveryPage.tsx').then((m) => ({ default: m.PlayerDiscoveryPage })),
);
const AnalyticsHubPage = lazy(() =>
  import('./pages/AnalyticsHubPage.tsx').then((m) => ({ default: m.AnalyticsHubPage })),
);
const GameSettingsPage = lazy(() =>
  import('./pages/GameSettingsPage.tsx').then((m) => ({ default: m.GameSettingsPage })),
);
const GameModesPage = lazy(() =>
  import('./pages/GameModesPage.tsx').then((m) => ({ default: m.GameModesPage })),
);
const SoloAuctionSetupPage = lazy(() =>
  import('./pages/SoloAuctionSetupPage.tsx').then((m) => ({ default: m.SoloAuctionSetupPage })),
);
const ChallengeArenaPage = lazy(() =>
  import('./pages/ChallengeArenaPage.tsx').then((m) => ({ default: m.ChallengeArenaPage })),
);
const MultiplayerLobbyPage = lazy(() =>
  import('./pages/MultiplayerLobbyPage.tsx').then((m) => ({ default: m.MultiplayerLobbyPage })),
);
const AuctionRoomPage = lazy(() =>
  import('./pages/AuctionRoomPage.tsx').then((m) => ({ default: m.AuctionRoomPage })),
);
const FranchiseSquadDetailPage = lazy(() =>
  import('./pages/franchise/FranchiseSquadDetailPage.tsx').then((m) => ({
    default: m.FranchiseSquadDetailPage,
  })),
);
const FranchisePlayingXIPage = lazy(() =>
  import('./pages/franchise/FranchisePlayingXIPage.tsx').then((m) => ({
    default: m.FranchisePlayingXIPage,
  })),
);
const FranchiseStrategyPage = lazy(() =>
  import('./pages/franchise/FranchiseStrategyPage.tsx').then((m) => ({
    default: m.FranchiseStrategyPage,
  })),
);
const FranchiseTransactionsPage = lazy(() =>
  import('./pages/franchise/FranchiseTransactionsPage.tsx').then((m) => ({
    default: m.FranchiseTransactionsPage,
  })),
);
const FranchiseHistoryPage = lazy(() =>
  import('./pages/franchise/FranchiseHistoryPage.tsx').then((m) => ({
    default: m.FranchiseHistoryPage,
  })),
);
const FranchiseTrainingMedicalPage = lazy(() =>
  import('./pages/franchise/FranchiseTrainingMedicalPage.tsx').then((m) => ({
    default: m.FranchiseTrainingMedicalPage,
  })),
);
const FranchiseFacilitiesPage = lazy(() =>
  import('./pages/franchise/FranchiseFacilitiesPage.tsx').then((m) => ({
    default: m.FranchiseFacilitiesPage,
  })),
);
const FranchiseContractsPage = lazy(() =>
  import('./pages/franchise/FranchiseContractsPage.tsx').then((m) => ({
    default: m.FranchiseContractsPage,
  })),
);

const AdminLoginPage = lazy(() =>
  import('./pages/admin/AdminLoginPage.tsx').then((m) => ({ default: m.AdminLoginPage })),
);
const AdminPlayersPage = lazy(() =>
  import('./pages/admin/AdminPlayersPage.tsx').then((m) => ({ default: m.AdminPlayersPage })),
);
const AdminDraftBatchesPage = lazy(() =>
  import('./pages/admin/AdminDraftBatchesPage.tsx').then((m) => ({
    default: m.AdminDraftBatchesPage,
  })),
);
const AdminAuctionsPage = lazy(() =>
  import('./pages/admin/AdminAuctionsPage.tsx').then((m) => ({ default: m.AdminAuctionsPage })),
);
const AdminChallengesPage = lazy(() =>
  import('./pages/admin/AdminChallengesPage.tsx').then((m) => ({
    default: m.AdminChallengesPage,
  })),
);
const AdminAiManagementPage = lazy(() =>
  import('./pages/admin/AdminAiManagementPage.tsx').then((m) => ({
    default: m.AdminAiManagementPage,
  })),
);
const AdminGameHubPage = lazy(() =>
  import('./pages/admin/AdminGameHubPage.tsx').then((m) => ({ default: m.AdminGameHubPage })),
);
const AdminAnalyticsPage = lazy(() =>
  import('./pages/admin/AdminAnalyticsPage.tsx').then((m) => ({ default: m.AdminAnalyticsPage })),
);
const AdminFranchisesPage = lazy(() =>
  import('./pages/admin/AdminFranchisesPage.tsx').then((m) => ({
    default: m.AdminFranchisesPage,
  })),
);
const AdminSquadRulesPage = lazy(() =>
  import('./pages/admin/AdminSquadRulesPage.tsx').then((m) => ({
    default: m.AdminSquadRulesPage,
  })),
);
const AdminAuctionPacingPage = lazy(() =>
  import('./pages/admin/AdminAuctionPacingPage.tsx').then((m) => ({
    default: m.AdminAuctionPacingPage,
  })),
);
const AdminTournamentsPage = lazy(() =>
  import('./pages/admin/AdminTournamentsPage.tsx').then((m) => ({
    default: m.AdminTournamentsPage,
  })),
);
const AdminSimulationPage = lazy(() =>
  import('./pages/admin/AdminSimulationPage.tsx').then((m) => ({
    default: m.AdminSimulationPage,
  })),
);
const AdminCareerConfigPage = lazy(() =>
  import('./pages/admin/AdminCareerConfigPage.tsx').then((m) => ({
    default: m.AdminCareerConfigPage,
  })),
);
const AdminGameplaySystemsPage = lazy(() =>
  import('./pages/admin/AdminGameplaySystemsPage.tsx').then((m) => ({
    default: m.AdminGameplaySystemsPage,
  })),
);
const AdminAnnouncementsPlaceholder = lazy(() =>
  import('./pages/admin/AdminPages.tsx').then((m) => ({
    default: m.AdminAnnouncementsPlaceholder,
  })),
);
const AdminAuditLogsPage = lazy(() =>
  import('./pages/admin/AdminPages.tsx').then((m) => ({ default: m.AdminAuditLogsPage })),
);
const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminPages.tsx').then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminEconomyPlaceholder = lazy(() =>
  import('./pages/admin/AdminPages.tsx').then((m) => ({ default: m.AdminEconomyPlaceholder })),
);
const AdminLeaguesPlaceholder = lazy(() =>
  import('./pages/admin/AdminPages.tsx').then((m) => ({ default: m.AdminLeaguesPlaceholder })),
);
const AdminRolesPage = lazy(() =>
  import('./pages/admin/AdminPages.tsx').then((m) => ({ default: m.AdminRolesPage })),
);
const AdminSettingsPage = lazy(() =>
  import('./pages/admin/AdminPages.tsx').then((m) => ({ default: m.AdminSettingsPage })),
);
const AdminUsersPage = lazy(() =>
  import('./pages/admin/AdminPages.tsx').then((m) => ({ default: m.AdminUsersPage })),
);
const AdminAchievementsPlaceholder = lazy(() =>
  import('./pages/admin/AdminPages.tsx').then((m) => ({
    default: m.AdminAchievementsPlaceholder,
  })),
);

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ArenaErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Cricket Auction Arena runtime error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-dvh w-screen overflow-hidden bg-[#081529] text-white flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#0B1B33] border border-[#D4AF37]/60 p-6 text-center shadow-2xl space-y-4">
            <p className="font-display-sans text-xs font-bold uppercase tracking-widest text-[#D4AF37]">
              Arena Recovery Mode
            </p>
            <h1 className="font-editorial text-2xl font-bold text-white">
              Broadcast Feed Interrupted
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 min-h-[38px] cursor-pointer"
              >
                Reload Arena
              </button>
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                  window.history.pushState({}, '', '/home');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }}
                className="rounded-md border border-white/30 hover:border-white text-white font-display-sans font-semibold text-xs px-4 min-h-[38px] cursor-pointer"
              >
                Return to Main Menu
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RouteFallback() {
  return (
    <div className="h-dvh w-screen overflow-hidden bg-[#081529] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <LoadingStateBlock label="Entering Cricket Auction Arena..." />
      </div>
    </div>
  );
}

function NotFoundView() {
  return (
    <div className="h-dvh w-screen overflow-hidden bg-[#F8F6F0] text-[#0B1B33] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-md w-full rounded-xl bg-white border border-[#E2DDD3] p-6 sm:p-8 text-center shadow-lg">
        <p className="font-display-sans text-xs font-semibold uppercase tracking-widest text-[#1E40AF]">
          404 · Route Not Found
        </p>
        <h1 className="mt-2 font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B33]">
          Out of Bounds
        </h1>
        <p className="mt-3 text-sm text-[#475569]">
          The requested page does not exist in Cricket Auction Arena.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to="/"
            className="rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-xs px-5 py-2.5 transition-colors"
          >
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}

function AppRoutes() {
  const { pathname } = useRouter();

  // Strip trailing slash except root
  const route = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  if (route.startsWith('/auctions/') && route !== '/auctions/solo' && route !== '/auctions/multiplayer') {
    const auctionId = route.slice('/auctions/'.length);
    if (auctionId && !auctionId.includes('/')) {
      return <AuctionRoomPage auctionId={auctionId} />;
    }
  }

  if (route.startsWith('/franchise/squad/')) {
    const playerId = route.slice('/franchise/squad/'.length);
    if (playerId && !playerId.includes('/')) {
      return <FranchiseSquadDetailPage playerId={decodeURIComponent(playerId)} />;
    }
  }

  if (route.startsWith('/admin/franchises/')) {
    const franchiseId = route.slice('/admin/franchises/'.length);
    if (franchiseId && !franchiseId.includes('/')) {
      return <AdminFranchisesPage franchiseId={decodeURIComponent(franchiseId)} />;
    }
  }

  if (route.startsWith('/tournaments/')) {
    const tournamentId = route.slice('/tournaments/'.length);
    if (tournamentId && !tournamentId.includes('/')) {
      return <TournamentHubPage tournamentId={decodeURIComponent(tournamentId)} />;
    }
  }

  if (route.startsWith('/matches/')) {
    const matchId = route.slice('/matches/'.length);
    if (matchId && !matchId.includes('/')) {
      return <MatchCenterPage matchId={decodeURIComponent(matchId)} />;
    }
  }

  switch (route) {
    // Public & Player Authentication
    case '/':
      return <LandingPage />;
    case '/login':
      return <LoginPage />;
    case '/register':
      return <RegisterPage />;
    case '/reset-password':
      return <ResetPasswordPage />;

    // Protected Main Game Application — Franchise Headquarters & Interactive Hub
    case '/home':
      return <GameHomePage />;
    case '/play':
      return <PlayHubPage />;
    case '/players':
      return <PlayerDiscoveryPage />;
    case '/leagues':
      return <LeaguesPage />;
    case '/franchise':
      return <FranchiseHQPage initialTab="overview" />;
    case '/franchise/squad':
    case '/squad':
      return <FranchiseHQPage initialTab="squad" />;
    case '/franchise/playing-xi':
      return <FranchisePlayingXIPage />;
    case '/franchise/training':
      return <FranchiseTrainingMedicalPage />;
    case '/franchise/facilities':
      return <FranchiseFacilitiesPage />;
    case '/franchise/contracts':
      return <FranchiseContractsPage />;
    case '/franchise/strategy':
      return <FranchiseStrategyPage />;
    case '/franchise/finances':
      return <FranchiseHQPage initialTab="finances" />;
    case '/franchise/transactions':
      return <FranchiseTransactionsPage />;
    case '/franchise/history':
      return <FranchiseHistoryPage />;
    case '/analytics':
    case '/records':
      return <AnalyticsHubPage />;
    case '/settings':
      return <GameSettingsPage />;
    case '/game-modes':
    case '/auctions':
      return <GameModesPage />;
    case '/auctions/solo':
      return <SoloAuctionSetupPage />;
    case '/auctions/multiplayer':
      return <MultiplayerLobbyPage />;
    case '/challenges':
    case '/game-modes/challenges':
      return <ChallengeArenaPage />;
    case '/tournaments':
      return <TournamentHubPage />;
    case '/career':
      return <CareerModePage />;
    case '/achievements':
      return <AchievementsPage />;
    case '/profile':
      return <ProfilePage />;

    // Isolated Admin Control Center
    case '/admin/login':
      return <AdminLoginPage />;
    case '/admin':
      return <AdminDashboardPage />;
    case '/admin/analytics':
      return <AdminAnalyticsPage />;
    case '/admin/players':
      return <AdminPlayersPage />;
    case '/admin/player-drafts':
      return <AdminDraftBatchesPage />;
    case '/admin/leagues':
      return <AdminLeaguesPlaceholder />;
    case '/admin/franchises':
      return <AdminFranchisesPage />;
    case '/admin/squad-management':
      return <AdminSquadRulesPage mode="management" />;
    case '/admin/squad-rules':
      return <AdminSquadRulesPage mode="rules" />;
    case '/admin/gameplay-systems':
      return <AdminGameplaySystemsPage />;
    case '/admin/auctions':
      return <AdminAuctionsPage />;
    case '/admin/auction-pacing':
      return <AdminAuctionPacingPage />;
    case '/admin/ai-management':
    case '/admin/ai-management/personas':
      return <AdminAiManagementPage initialTab="personas" />;
    case '/admin/ai-management/difficulty':
      return <AdminAiManagementPage initialTab="difficulty" />;
    case '/admin/ai-management/valuation':
      return <AdminAiManagementPage initialTab="valuation" />;
    case '/admin/ai-management/strategies':
      return <AdminAiManagementPage initialTab="strategies" />;
    case '/admin/challenges':
      return <AdminChallengesPage />;
    case '/admin/game-hub':
      return <AdminGameHubPage />;
    case '/admin/tournaments':
      return <AdminTournamentsPage />;
    case '/admin/users':
      return <AdminUsersPage />;
    case '/admin/announcements':
      return <AdminAnnouncementsPlaceholder />;
    case '/admin/career-config':
      return <AdminCareerConfigPage />;
    case '/admin/achievements':
      return <AdminAchievementsPlaceholder />;
    case '/admin/economy':
      return <AdminEconomyPlaceholder />;
    case '/admin/simulation':
      return <AdminSimulationPage />;
    case '/admin/audit-logs':
      return <AdminAuditLogsPage />;
    case '/admin/roles':
      return <AdminRolesPage />;
    case '/admin/settings':
      return <AdminSettingsPage />;

    default:
      return <NotFoundView />;
  }
}

export default function App() {
  return (
    <ArenaErrorBoundary>
      <RouterProvider>
        <AuthProvider>
          <OnlineStatusProvider>
            <GameSettingsProvider>
              <Suspense fallback={<RouteFallback />}>
                <AppRoutes />
              </Suspense>
            </GameSettingsProvider>
          </OnlineStatusProvider>
        </AuthProvider>
      </RouterProvider>
    </ArenaErrorBoundary>
  );
}
