import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0F2A1E] via-[#163A2A] to-[#171B18] text-[#F9F8F4] p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="w-10 h-10 border border-[#C8F550]/40 flex items-center justify-center mb-3">
          <span className="font-mono text-xs text-[#C8F550]">QP</span>
        </div>
        <p className="font-display text-sm font-medium text-center">{fallbackTitle}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

/**
 * Accessible status indicator combining explicit text with a crisp geometric marker
 * (zero pill capsules, zero hue-only state signaling).
 */
export function StatusText({ status }: { status: string }) {
  const norm = status.toLowerCase();
  let colorClass = 'text-[#3A423C]';
  let markColor = 'bg-[#7B857D]';
  let label = status.replace(/_/g, ' ');

  if (
    [
      'captured',
      'succeeded',
      'operational',
      'matched',
      'delivered',
      'verified',
      'settled',
      'active',
      'sandbox_active',
      'approved',
      'accepted',
      'won',
      'resolved',
      'production_ready',
      'enabled',
      'clean_simulated',
      'reversed',
      'closed',
    ].includes(norm)
  ) {
    colorClass = 'text-[#0F2A1E] font-medium';
    markColor = 'bg-[#16A34A]';
  } else if (
    [
      'degraded',
      'processing',
      'pending',
      'pending_review',
      'partially_refunded',
      'scheduled',
      'in_review',
      'submitted',
      'under_review',
      'changes_requested',
      'reupload_required',
      'investigating',
      'acknowledged',
      'sandbox_testing',
      'uat',
      'uat_passed',
      'sandbox_configured',
      'pending_approval',
      'evidence_requested',
      'evidence_submitted',
      'under_provider_review',
      'high',
      'strategic',
      'draft',
    ].includes(norm)
  ) {
    colorClass = 'text-[#854D0E] font-medium';
    markColor = 'bg-[#D97706]';
  } else if (
    [
      'failed',
      'down',
      'variance',
      'disputed',
      'suspended',
      'revoked',
      'disabled',
      'rejected',
      'lost',
      'expired',
      'escalated',
      'critical',
      'open',
      'not_integrated',
      'unsupported',
    ].includes(norm)
  ) {
    colorClass = 'text-[#991B1B] font-medium';
    markColor = 'bg-[#DC2626]';
  }

  label = label.charAt(0).toUpperCase() + label.slice(1);

  return (
    <span className={`inline-flex items-center gap-2 text-xs whitespace-nowrap ${colorClass}`}>
      <span className={`w-1.5 h-1.5 shrink-0 ${markColor}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function LoadingState({ label = 'Loading workspace data...' }: { label?: string }) {
  return (
    <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-10 flex flex-col items-center justify-center gap-3 text-[#5E6760]">
      <Loader2 className="w-5 h-5 animate-spin text-[#0F2A1E]" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="border border-[#FCA5A5] bg-[#FEF2F2] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-medium text-[#7F1D1D]">Unable to load requested data</p>
          <p className="text-xs text-[#991B1B] mt-1">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 text-xs font-medium bg-[#7F1D1D] text-white hover:bg-[#991B1B] transition-colors whitespace-nowrap shrink-0"
        >
          Retry Request
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-10 text-center flex flex-col items-center justify-center">
      <p className="font-display text-base font-semibold text-[#171B18]">{title}</p>
      <p className="text-sm text-[#5E6760] mt-1.5 max-w-md">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-4 py-2 text-xs font-medium bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function FeedbackBanner({
  type,
  message,
  onDismiss,
}: {
  type: 'success' | 'error' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const styles =
    type === 'success'
      ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#14532D]'
      : type === 'error'
      ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#7F1D1D]'
      : 'border-[#E4E1D6] bg-[#F1EFE8] text-[#171B18]';

  const Icon = type === 'success' ? CheckCircle2 : type === 'error' ? AlertCircle : Info;

  return (
    <div role="status" className={`border px-4 py-3 flex items-center justify-between gap-3 text-sm ${styles}`}>
      <div className="flex items-center gap-2.5">
        <Icon className="w-4 h-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="p-1 opacity-70 hover:opacity-100"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function ModalPanel({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#121513]/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="bg-[#FCFCF9] border border-[#E4E1D6] w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#E4E1D6]">
          <div>
            <h2 id="modal-title" className="font-display text-lg font-semibold text-[#171B18]">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-[#5E6760] mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-[#5E6760] hover:text-[#171B18] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}
