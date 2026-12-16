import React from 'react';
import { AuthProvider } from './context/AuthContext.tsx';
import { GameSettingsProvider } from './context/GameSettingsContext.tsx';
import { RouterProvider, useRouter, Link } from './lib/router.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages.tsx';
import { LeaguesPage } from './pages/GamePages.tsx';
import { TournamentHubPage } from './pages/TournamentHubPage.tsx';
import { MatchCenterPage } from './pages/MatchCenterPage.tsx';
import { GameHomePage } from './pages/GameHomePage.tsx';
import { PlayHubPage } from './pages/PlayHubPage.tsx';
import { FranchiseHQPage } from './pages/FranchiseHQPage.tsx';
import { AchievementsPage, ProfilePage } from './pages/CareerProgressionPages.tsx';
import { CareerModePage } from './pages/CareerModePage.tsx';
import { PlayerDiscoveryPage } from './pages/PlayerDiscoveryPage.tsx';
import { AnalyticsHubPage } from './pages/AnalyticsHubPage.tsx';
import { GameSettingsPage } from './pages/GameSettingsPage.tsx';
import { GameModesPage } from './pages/GameModesPage.tsx';
import { SoloAuctionSetupPage } from './pages/SoloAuctionSetupPage.tsx';
import { ChallengeArenaPage } from './pages/ChallengeArenaPage.tsx';
import { MultiplayerLobbyPage } from './pages/MultiplayerLobbyPage.tsx';
import { AuctionRoomPage } from './pages/AuctionRoomPage.tsx';
import { AdminLoginPage } from './pages/admin/AdminLoginPage.tsx';
import { AdminPlayersPage } from './pages/admin/AdminPlayersPage.tsx';
import { AdminDraftBatchesPage } from './pages/admin/AdminDraftBatchesPage.tsx';
import { AdminAuctionsPage } from './pages/admin/AdminAuctionsPage.tsx';
import { AdminChallengesPage } from './pages/admin/AdminChallengesPage.tsx';
import { AdminAiManagementPage } from './pages/admin/AdminAiManagementPage.tsx';
import { AdminGameHubPage } from './pages/admin/AdminGameHubPage.tsx';
import { AdminAnalyticsPage } from './pages/admin/AdminAnalyticsPage.tsx';
import { FranchiseSquadDetailPage } from './pages/franchise/FranchiseSquadDetailPage.tsx';
import { FranchisePlayingXIPage } from './pages/franchise/FranchisePlayingXIPage.tsx';
import { FranchiseStrategyPage } from './pages/franchise/FranchiseStrategyPage.tsx';
import { FranchiseTransactionsPage } from './pages/franchise/FranchiseTransactionsPage.tsx';
import { FranchiseHistoryPage } from './pages/franchise/FranchiseHistoryPage.tsx';
import { FranchiseTrainingMedicalPage } from './pages/franchise/FranchiseTrainingMedicalPage.tsx';
import { FranchiseFacilitiesPage } from './pages/franchise/FranchiseFacilitiesPage.tsx';
import { FranchiseContractsPage } from './pages/franchise/FranchiseContractsPage.tsx';
import { AdminFranchisesPage } from './pages/admin/AdminFranchisesPage.tsx';
import { AdminSquadRulesPage } from './pages/admin/AdminSquadRulesPage.tsx';
import { AdminAuctionPacingPage } from './pages/admin/AdminAuctionPacingPage.tsx';
import { AdminTournamentsPage } from './pages/admin/AdminTournamentsPage.tsx';
import { AdminSimulationPage } from './pages/admin/AdminSimulationPage.tsx';
import { AdminCareerConfigPage } from './pages/admin/AdminCareerConfigPage.tsx';
import { AdminGameplaySystemsPage } from './pages/admin/AdminGameplaySystemsPage.tsx';
import {
  AdminAnnouncementsPlaceholder,
  AdminAuditLogsPage,
  AdminDashboardPage,
  AdminEconomyPlaceholder,
  AdminLeaguesPlaceholder,
  AdminRolesPage,
  AdminSettingsPage,
  AdminUsersPage,
  AdminAchievementsPlaceholder,
} from './pages/admin/AdminPages.tsx';

function NotFoundView() {
  return (
    <div className="min-h-screen bg-[#F8F6F0] text-[#0B1B33] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-[#E2DDD3] p-8 text-center">
        <p className="font-display-sans text-xs font-semibold uppercase tracking-widest text-[#1E40AF]">
          404 · Route Not Found
        </p>
        <h1 className="mt-2 font-editorial text-3xl font-bold text-[#0B1B33]">
          Out of Bounds
        </h1>
        <p className="mt-3 text-sm text-[#475569]">
          The requested page does not exist in Cricket Auction Arena.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to="/"
            className="bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-xs px-5 py-2.5 transition-colors"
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
    <RouterProvider>
      <AuthProvider>
        <GameSettingsProvider>
          <AppRoutes />
        </GameSettingsProvider>
      </AuthProvider>
    </RouterProvider>
  );
}
