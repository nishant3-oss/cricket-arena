import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, KeyRound, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { Link, useRouter } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import { BrandWordmark } from '../components/ui/BrandMark.tsx';
import { NotificationBanner, type BannerNotice } from '../components/ui/EditorialPrimitives.tsx';

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { persistenceMode } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8F6F0] flex flex-col lg:flex-row">
      {/* Left Editorial Navy Panel */}
      <aside className="lg:w-5/12 bg-[#0B1B33] text-white p-8 sm:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#1F3352]">
        <div>
          <Link to="/" className="inline-block">
            <BrandWordmark dark />
          </Link>
          <p className="mt-10 font-display-sans text-xs font-semibold uppercase tracking-[0.16em] text-[#D4AF37]">
            Franchise Ownership Portal
          </p>
          <h1 className="mt-3 font-editorial text-3xl sm:text-4xl font-bold leading-tight text-balance">
            {title}
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed max-w-md">
            {subtitle}
          </p>
        </div>

        <div className="mt-10 pt-6 border-t border-[#1F3352] space-y-2 text-xs text-slate-300">
          <div className="flex items-center gap-2 text-[#D4AF37] font-display-sans font-semibold">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Authenticated Owner Session</span>
          </div>
          <p className="text-slate-400 leading-relaxed">
            Storage Mode:{' '}
            {persistenceMode === 'supabase'
              ? 'Supabase PostgreSQL'
              : 'Development Preview Store (local non-production session)'}
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-slate-200 hover:text-[#D4AF37] pt-2 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Return to Homepage</span>
          </Link>
        </div>
      </aside>

      {/* Right Form Canvas */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white border border-[#E2DDD3] p-7 sm:p-9">
          {children}
        </div>
      </main>
    </div>
  );
}

export function LoginPage() {
  const { player, loginPlayer } = useAuth();
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  useEffect(() => {
    if (player) {
      navigate('/home', { replace: true });
    }
  }, [player, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSubmitting(true);
    try {
      await loginPlayer(email, password);
      navigate('/home', { replace: true });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to sign in right now.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Welcome Back to the Pavilion."
      subtitle="Sign in to inspect your franchise charter, career reputation, and upcoming league calendar."
    >
      <div className="mb-6">
        <p className="font-display-sans text-xs font-semibold uppercase tracking-wider text-[#1E40AF]">
          Owner Sign In
        </p>
        <h2 className="mt-1 font-editorial text-2xl font-bold text-[#0B1B33]">
          Access Your Clubhouse
        </h2>
      </div>

      {notice && (
        <div className="mb-5">
          <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
            Email Address
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@franchise.com"
              className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-[#1A2333] bg-white"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="login-password" className="block text-xs font-display-sans font-semibold text-[#0B1B33]">
              Password
            </label>
            <Link to="/reset-password" className="text-xs text-[#1E40AF] hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-[#1A2333] bg-white"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 bg-[#0B1B33] hover:bg-[#1E40AF] disabled:opacity-60 text-white font-display-sans font-semibold text-sm py-3 transition-colors cursor-pointer"
        >
          <span>{submitting ? 'Signing In...' : 'Sign In to Arena'}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-[#E2DDD3] text-sm text-[#475569] flex items-center justify-between">
        <span>New franchise owner?</span>
        <Link to="/register" className="font-display-sans font-semibold text-[#1E40AF] hover:underline">
          Register Account
        </Link>
      </div>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { player, registerPlayer } = useAuth();
  const { navigate } = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [franchiseName, setFranchiseName] = useState('');
  const [franchiseCity, setFranchiseCity] = useState('');
  const [preferredRegion, setPreferredRegion] = useState('Global');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  useEffect(() => {
    if (player) {
      navigate('/home', { replace: true });
    }
  }, [player, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (password.length < 8) {
      setNotice({ type: 'error', message: 'Password must be at least 8 characters long.' });
      return;
    }
    setSubmitting(true);
    try {
      await registerPlayer({
        displayName,
        email,
        password,
        franchiseName: franchiseName || undefined,
        franchiseCity: franchiseCity || undefined,
        preferredRegion,
      });
      navigate('/home', { replace: true });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to register account.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Claim Your Franchise Ownership Charter."
      subtitle="Create your owner profile to begin your career in the starter circuit and prepare for upcoming auctions."
    >
      <div className="mb-6">
        <p className="font-display-sans text-xs font-semibold uppercase tracking-wider text-[#1E40AF]">
          New Owner Registration
        </p>
        <h2 className="mt-1 font-editorial text-2xl font-bold text-[#0B1B33]">
          Start Your Career
        </h2>
      </div>

      {notice && (
        <div className="mb-5">
          <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="reg-name" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
            Owner Display Name
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="reg-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Arjun Mehta"
              className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-[#1A2333]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-email" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
            Email Address
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="reg-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="arjun@clubhouse.com"
              className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-[#1A2333]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-password" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
            Password (min. 8 characters)
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-[#1A2333]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label htmlFor="reg-franchise" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
              Franchise Name (Optional)
            </label>
            <input
              id="reg-franchise"
              type="text"
              maxLength={80}
              value={franchiseName}
              onChange={(e) => setFranchiseName(e.target.value)}
              placeholder="Royal Falcons"
              className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none px-3 py-2.5 text-sm text-[#1A2333]"
            />
          </div>
          <div>
            <label htmlFor="reg-city" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
              Home City (Optional)
            </label>
            <input
              id="reg-city"
              type="text"
              maxLength={60}
              value={franchiseCity}
              onChange={(e) => setFranchiseCity(e.target.value)}
              placeholder="Melbourne"
              className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none px-3 py-2.5 text-sm text-[#1A2333]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-region" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
            Preferred Cricket Region
          </label>
          <select
            id="reg-region"
            value={preferredRegion}
            onChange={(e) => setPreferredRegion(e.target.value)}
            className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none px-3 py-2.5 text-sm text-[#1A2333] bg-white"
          >
            <option value="Global">Global Circuit</option>
            <option value="India">India</option>
            <option value="Australia">Australia</option>
            <option value="England">England</option>
            <option value="Pakistan">Pakistan</option>
            <option value="South Africa">South Africa</option>
            <option value="West Indies">Caribbean</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-60 text-[#0B1B33] font-display-sans font-bold text-sm py-3 transition-colors cursor-pointer"
        >
          <span>{submitting ? 'Creating Charter...' : 'Create Owner Account'}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-[#E2DDD3] text-sm text-[#475569] flex items-center justify-between">
        <span>Already registered?</span>
        <Link to="/login" className="font-display-sans font-semibold text-[#1E40AF] hover:underline">
          Sign In
        </Link>
      </div>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { navigate } = useRouter();
  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devTokenPreview, setDevTokenPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string; developmentResetToken?: string }>(
        '/api/auth/reset-password',
        { method: 'POST', body: { email } },
      );
      setDevTokenPreview(res.developmentResetToken ?? null);
      if (res.developmentResetToken) {
        setToken(res.developmentResetToken);
      }
      setNotice({ type: 'info', message: res.message });
      setStep('confirm');
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Could not initiate password reset.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>(
        '/api/auth/reset-password/confirm',
        { method: 'POST', body: { token, newPassword } },
      );
      setNotice({ type: 'success', message: res.message });
      setTimeout(() => navigate('/login'), 1200);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to reset password.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Recover Owner Account Access."
      subtitle="Request a time-limited verification code to update your franchise owner credentials."
    >
      <div className="mb-6">
        <p className="font-display-sans text-xs font-semibold uppercase tracking-wider text-[#1E40AF]">
          Password Recovery
        </p>
        <h2 className="mt-1 font-editorial text-2xl font-bold text-[#0B1B33]">
          {step === 'request' ? 'Reset Your Password' : 'Enter Verification Code'}
        </h2>
      </div>

      {notice && (
        <div className="mb-5">
          <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {devTokenPreview && (
        <div className="mb-5 border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-3 text-xs text-[#0B1B33]">
          <p className="font-display-sans font-semibold uppercase tracking-wide mb-1">
            Development Preview Recovery Code
          </p>
          <p className="font-mono-data break-all">{devTokenPreview}</p>
        </div>
      )}

      {step === 'request' ? (
        <form onSubmit={handleRequest} className="space-y-4">
          <div>
            <label htmlFor="reset-email" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
              Registered Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@franchise.com"
                className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-[#1A2333]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-[#0B1B33] hover:bg-[#1E40AF] disabled:opacity-60 text-white font-display-sans font-semibold text-sm py-3 transition-colors cursor-pointer"
          >
            {submitting ? 'Generating Recovery Code...' : 'Send Recovery Code'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleConfirm} className="space-y-4">
          <div>
            <label htmlFor="reset-token" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
              Recovery Code
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="reset-token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none pl-10 pr-3 py-2.5 text-sm font-mono-data text-[#1A2333]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reset-new-pw" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
              New Password (min. 8 characters)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="reset-new-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none pl-10 pr-3 py-2.5 text-sm text-[#1A2333]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-[#0B1B33] hover:bg-[#1E40AF] disabled:opacity-60 text-white font-display-sans font-semibold text-sm py-3 transition-colors cursor-pointer"
          >
            {submitting ? 'Updating Password...' : 'Confirm Password Reset'}
          </button>
        </form>
      )}

      <div className="mt-6 pt-5 border-t border-[#E2DDD3] text-sm text-[#475569] flex items-center justify-between">
        <Link to="/login" className="font-display-sans font-semibold text-[#1E40AF] hover:underline">
          Back to Sign In
        </Link>
        {step === 'confirm' && (
          <button
            type="button"
            onClick={() => setStep('request')}
            className="text-xs text-[#475569] hover:text-[#0B1B33] cursor-pointer"
          >
            Request another code
          </button>
        )}
      </div>
    </AuthShell>
  );
}
