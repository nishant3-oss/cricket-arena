import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

export interface BannerNotice {
  type: 'success' | 'error' | 'warning' | 'info';
  title?: string;
  message: string;
}

export function NotificationBanner({
  notice,
  onDismiss,
  dark = false,
}: {
  notice: BannerNotice | null;
  onDismiss?: () => void;
  dark?: boolean;
}) {
  if (!notice) return null;

  const styles = {
    success: dark
      ? 'bg-[#16A34A]/15 border-[#16A34A]/40 text-emerald-200'
      : 'bg-emerald-50 border-[#16A34A]/35 text-emerald-950',
    error: dark
      ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-red-200'
      : 'bg-red-50 border-[#EF4444]/35 text-red-950',
    warning: dark
      ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-amber-200'
      : 'bg-amber-50 border-[#F59E0B]/35 text-amber-950',
    info: dark
      ? 'bg-[#1E40AF]/20 border-[#3B82F6]/40 text-blue-100'
      : 'bg-blue-50 border-[#1E40AF]/30 text-[#0B1B33]',
  }[notice.type];

  const Icon = {
    success: CheckCircle2,
    error: AlertCircle,
    warning: AlertTriangle,
    info: Info,
  }[notice.type];

  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-2.5 sm:gap-3 border px-3 py-2 sm:px-4 sm:py-3 text-xs sm:text-sm rounded-lg ${styles}`}
    >
      <div className="flex items-start gap-2 sm:gap-2.5 min-w-0">
        <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          {notice.title && (
            <p className="font-display-sans font-semibold text-[11px] sm:text-xs uppercase tracking-wide mb-0.5">
              {notice.title}
            </p>
          )}
          <p className="leading-snug sm:leading-relaxed">{notice.message}</p>
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="p-1 opacity-70 hover:opacity-100 transition-opacity shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function EditorialCard({
  children,
  className = '',
  dark = false,
}: {
  children: React.ReactNode;
  className?: string;
  dark?: boolean;
}) {
  return (
    <div
      className={`border ${
        dark
          ? 'bg-[#101F36] border-[#1F3352] text-white'
          : 'bg-white border-[#E2DDD3] text-[#1A2333]'
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionHeading({
  kicker,
  title,
  description,
  dark = false,
  action,
}: {
  kicker?: string;
  title: string;
  description?: string;
  dark?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-current/10 pb-5">
      <div className="max-w-2xl">
        {kicker && (
          <p
            className={`font-display-sans text-xs font-semibold uppercase tracking-[0.14em] mb-1.5 ${
              dark ? 'text-[#D4AF37]' : 'text-[#1E40AF]'
            }`}
          >
            {kicker}
          </p>
        )}
        <h2
          className={`font-editorial text-xl sm:text-3xl font-bold tracking-tight text-balance ${
            dark ? 'text-white' : 'text-[#0B1B33]'
          }`}
        >
          {title}
        </h2>
        {description && (
          <p className={`mt-1.5 sm:mt-2 text-xs sm:text-base leading-relaxed ${dark ? 'text-slate-300' : 'text-[#475569]'}`}>
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function StatusText({
  label,
  tone,
}: {
  label: string;
  tone: 'success' | 'warning' | 'error' | 'info' | 'neutral';
}) {
  const colorMap = {
    success: 'text-[#16A34A]',
    warning: 'text-[#D97706]',
    error: 'text-[#EF4444]',
    info: 'text-[#3B82F6]',
    neutral: 'text-[#475569]',
  };

  return (
    <span className={`font-display-sans text-xs font-semibold uppercase tracking-wide ${colorMap[tone]}`}>
      {label}
    </span>
  );
}

export function LoadingStateBlock({ label = 'Loading records...', dark = false }: { label?: string; dark?: boolean }) {
  return (
    <div
      className={`border rounded-xl p-5 sm:p-8 text-center ${
        dark ? 'bg-[#101F36] border-[#1F3352] text-slate-300' : 'bg-white border-[#E2DDD3] text-[#475569]'
      }`}
    >
      <div className="inline-block w-6 h-6 border-2 border-[#D4AF37] border-t-transparent rounded-full animate-spin mb-2.5" />
      <p className="text-xs sm:text-sm font-display-sans">{label}</p>
    </div>
  );
}
