import React, { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Lock, Mail, ShieldAlert, ShieldCheck, User } from 'lucide-react';
import { Link, useRouter } from '../../lib/router.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { ApiError } from '../../lib/api.ts';
import { BrandWordmark } from '../../components/ui/BrandMark.tsx';
import {
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import type { AuthAdminStatus } from '../../types/domain.ts';

export function AdminLoginPage() {
  const { admin, adminSessionNotice, clearAdminSessionNotice, getAdminStatus, claimSuperAdmin, loginAdmin } = useAuth();
  const { navigate } = useRouter();
  const [status, setStatus] = useState<AuthAdminStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  useEffect(() => {
    if (adminSessionNotice) {
      setNotice({ type: 'warning', message: adminSessionNotice });
      clearAdminSessionNotice();
    }
  }, [adminSessionNotice, clearAdminSessionNotice]);

  useEffect(() => {
    if (admin) {
      navigate('/admin', { replace: true });
      return;
    }
    let mounted = true;
    getAdminStatus()
      .then((res) => {
        if (mounted) setStatus(res);
      })
      .catch(() => {
        if (mounted) {
          setNotice({ type: 'error', message: 'Unable to check administrator initialization status.' });
        }
      })
      .finally(() => {
        if (mounted) setLoadingStatus(false);
      });
    return () => {
      mounted = false;
    };
  }, [admin, getAdminStatus, navigate]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (password.length < 8) {
      setNotice({ type: 'error', message: 'Password must be at least 8 characters.' });
      return;
    }
    if (password !== confirmPassword) {
      setNotice({ type: 'error', message: 'Passwords do not match.' });
      return;
    }
    setSubmitting(true);
    try {
      await claimSuperAdmin({ email, fullName, password });
      navigate('/admin', { replace: true });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to claim Super Admin access.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSubmitting(true);
    try {
      await loginAdmin(email, password);
      navigate('/admin', { replace: true });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Administrator sign-in failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1B33] text-white flex flex-col justify-center items-center p-6">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <Link to="/" className="inline-block">
            <BrandWordmark dark />
          </Link>
          <p className="mt-3 font-display-sans text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
            Restricted Admin Control Center
          </p>
        </div>

        {loadingStatus ? (
          <LoadingStateBlock dark label="Checking administrator provisioning status..." />
        ) : status?.requiresFirstRunClaim ? (
          <div className="bg-[#101F36] border border-[#1F3352] p-7 sm:p-8">
            <div className="flex items-start gap-3 border-b border-[#1F3352] pb-4 mb-5">
              <KeyRound className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h1 className="font-editorial text-2xl font-bold text-white">
                  Claim Initial Super Admin
                </h1>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                  No administrator has been provisioned yet. Set the initial Super Admin
                  credentials below. This one-time bootstrap locks permanently once claimed.
                </p>
              </div>
            </div>

            {notice && (
              <div className="mb-5">
                <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />
              </div>
            )}

            <form onSubmit={handleClaim} className="space-y-4">
              <div>
                <label htmlFor="claim-name" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                  Administrator Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="claim-name"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="League Commissioner"
                    className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="claim-email" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                  Administrator Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="claim-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@cricketauctionarena.com"
                    className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="claim-password" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                  Super Admin Password (min. 8 characters)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="claim-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="claim-confirm" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="claim-confirm"
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-60 text-[#0B1B33] font-display-sans font-bold text-sm py-3 transition-colors cursor-pointer"
              >
                {submitting ? 'Provisioning Super Admin...' : 'Claim Super Admin & Enter'}
              </button>
            </form>
          </div>
        ) : (
          <div className="bg-[#101F36] border border-[#1F3352] p-7 sm:p-8">
            <div className="flex items-start gap-3 border-b border-[#1F3352] pb-4 mb-5">
              <ShieldCheck className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h1 className="font-editorial text-2xl font-bold text-white">
                  Administrator Sign In
                </h1>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                  Authorized personnel only. All login events and configuration edits are recorded
                  in the audit trail.
                </p>
              </div>
            </div>

            {status?.envPasscodeConfigured && (
              <div className="mb-5 border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3.5 py-2.5 text-xs text-slate-200 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {status.lockedEmailConfigured
                    ? 'Locked Super Admin environment verification is active.'
                    : 'Server environment passcode verification is active for Super Admin login.'}
                </span>
              </div>
            )}

            {notice && (
              <div className="mb-5">
                <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                  Administrator Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="admin-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@cricketauctionarena.com"
                    className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                  Password / Passcode
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="admin-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-60 text-[#0B1B33] font-display-sans font-bold text-sm py-3 transition-colors cursor-pointer"
              >
                {submitting ? 'Verifying Credentials...' : 'Sign In to Control Center'}
              </button>
            </form>
          </div>
        )}

        <div className="mt-6 text-center text-xs text-slate-400">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 hover:text-[#D4AF37] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Cricket Auction Arena</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
