import React, { Component, useEffect, useState, type ErrorInfo } from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { formatInrPaise } from '../../os/formatters.ts';
import {
  MAX_CUMULATIVE_WALLET_PAISE,
  MAX_SINGLE_TOPUP_PAISE,
} from '../../os/storeEngine.ts';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export class OsErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('QuickPay OS ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <div className="flex items-center gap-2 text-rose-600 font-semibold text-sm">
              <AlertTriangle className="h-4 w-4" />
              Something went wrong in QuickPay
            </div>
            <p className="mt-2 text-xs text-[#758198] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 inline-flex items-center px-3.5 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-medium cursor-pointer"
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const OsCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div
    className={cn(
      'bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_0_rgba(11,31,68,0.04)]',
      className
    )}
  >
    {children}
  </div>
);

interface OsButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'navy' | 'teal' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}

export const OsButton: React.FC<OsButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}) => {
  const styles = {
    primary: 'bg-[#2563EB] text-white hover:bg-[#1D4ED8] border border-[#2563EB]',
    navy: 'bg-[#0B1F44] text-white hover:bg-[#132E61] border border-[#0B1F44]',
    teal: 'bg-[#12B8A6] text-white hover:bg-[#0D9488] border border-[#12B8A6]',
    secondary: 'bg-white text-[#17243B] hover:bg-slate-50 border border-slate-200',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 border border-rose-600',
    ghost: 'bg-transparent text-[#758198] hover:text-[#17243B] hover:bg-slate-100 border border-transparent',
  };
  const sizes = {
    sm: 'h-8 px-3 text-xs',
    md: 'h-9 px-4 text-sm',
  };
  return (
    <button
      {...rest}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        styles[variant],
        sizes[size],
        className
      )}
    >
      {children}
    </button>
  );
};

export const OsInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className,
  ...rest
}) => (
  <input
    {...rest}
    className={cn(
      'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-[#17243B] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none',
      className
    )}
  />
);

export const OsSelect: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className,
  children,
  ...rest
}) => (
  <select
    {...rest}
    className={cn(
      'h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-[#17243B] focus:border-[#2563EB] focus:outline-none cursor-pointer',
      className
    )}
  >
    {children}
  </select>
);

const TONE_MAP: Record<string, string> = {
  Successful: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Settled: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Won: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DEMO_CREDIT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DEMO_REFUND_CREDIT: 'bg-teal-50 text-teal-700 border-teal-200',
  'Active (Demo)': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Healthy (Simulated)': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Processing: 'bg-blue-50 text-[#2563EB] border-blue-200',
  Expected: 'bg-slate-50 text-slate-700 border-slate-200',
  Requested: 'bg-amber-50 text-amber-800 border-amber-200',
  'Under Review': 'bg-amber-50 text-amber-800 border-amber-200',
  'Under review': 'bg-amber-50 text-amber-800 border-amber-200',
  'Needs evidence': 'bg-amber-50 text-amber-800 border-amber-200',
  Submitted: 'bg-blue-50 text-[#2563EB] border-blue-200',
  Onboarding: 'bg-blue-50 text-[#2563EB] border-blue-200',
  Pilot: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Delayed: 'bg-amber-50 text-amber-800 border-amber-200',
  Failed: 'bg-rose-50 text-rose-700 border-rose-200',
  Lost: 'bg-rose-50 text-rose-700 border-rose-200',
  Exception: 'bg-rose-50 text-rose-700 border-rose-200',
  Open: 'bg-rose-50 text-rose-700 border-rose-200',
  Escalated: 'bg-rose-50 text-rose-700 border-rose-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  DEMO_DEBIT: 'bg-slate-100 text-[#17243B] border-slate-300',
  DEMO_RESET: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Degraded (Simulated)': 'bg-amber-50 text-amber-800 border-amber-200',
};

export const OsStatusTag: React.FC<{ label: string }> = ({ label }) => (
  <span
    className={cn(
      'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
      TONE_MAP[label] ?? 'bg-slate-100 text-slate-700 border-slate-200'
    )}
  >
    {label}
  </span>
);

export const DemoMoneyStrip: React.FC<{ title?: string }> = ({
  title = 'TEST MONEY / DEMO INR — FICTIONAL INTERNAL SANDBOX LEDGER',
}) => (
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900">
    <span className="font-semibold">{title}</span>
    <span className="text-[11px] text-amber-800">
      No real bank account, UPI intent, card charge, or regulated settlement occurs.
    </span>
  </div>
);

export const OsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, children }) => {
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fixed inset-0 bg-[#0B1F44]/45" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h2 className="text-base font-semibold text-[#17243B]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-[#758198] hover:bg-slate-100 hover:text-[#17243B] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="pt-4">{children}</div>
      </div>
    </div>
  );
};

export const OsDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, children }) => {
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
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fixed inset-0 bg-[#0B1F44]/40" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 flex h-full w-full max-w-[540px] flex-col border-l border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#17243B] truncate">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 font-mono text-xs text-[#758198] truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="ml-4 rounded-lg p-1.5 text-[#758198] hover:bg-slate-100 hover:text-[#17243B] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
};

export const AddTestMoneyModal: React.FC<{
  open: boolean;
  onClose: () => void;
  currentBalancePaise: number;
  onConfirmTopup: (input: {
    amountInr: number;
    description: string;
    referenceNote?: string;
    idempotencyKey: string;
  }) => { ok: boolean; error?: string };
}> = ({ open, onClose, currentBalancePaise, onConfirmTopup }) => {
  const [amountStr, setAmountStr] = useState('5000');
  const [description, setDescription] = useState('Sandbox QA test credit');
  const [referenceNote, setReferenceNote] = useState('');
  const [stepConfirm, setStepConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `topup_${Date.now()}`);

  useEffect(() => {
    if (open) {
      setStepConfirm(false);
      setError(null);
      setSubmitting(false);
      setIdempotencyKey(`topup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    }
  }, [open]);

  const parsedInr = Number(amountStr);
  const parsedPaise = Number.isFinite(parsedInr) ? Math.round(parsedInr * 100) : -1;

  const validateAndAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!Number.isFinite(parsedInr) || parsedInr <= 0 || parsedPaise <= 0) {
      setError('Enter a valid positive amount in INR.');
      return;
    }
    if (parsedPaise > MAX_SINGLE_TOPUP_PAISE) {
      setError('Maximum single top-up is ₹1,00,000.00.');
      return;
    }
    if (currentBalancePaise + parsedPaise > MAX_CUMULATIVE_WALLET_PAISE) {
      setError('This top-up would exceed the ₹10,00,000.00 cumulative demo wallet cap.');
      return;
    }
    setStepConfirm(true);
  };

  const confirmAndCredit = () => {
    if (submitting) return;
    setSubmitting(true);
    const res = onConfirmTopup({
      amountInr: parsedInr,
      description,
      referenceNote,
      idempotencyKey,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Top-up rejected.');
      setStepConfirm(false);
    } else {
      onClose();
    }
  };

  const PRESETS = [500, 1000, 5000, 10000, 25000, 50000];

  return (
    <OsModal open={open} onClose={onClose} title="Add Test Money (Demo INR)">
      {!stepConfirm ? (
        <form onSubmit={validateAndAdvance} className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Fictional wallet balance only. Max ₹1,00,000 per top-up · Max ₹10,00,000 cumulative.
          </div>

          <div>
            <label className="block text-xs font-medium text-[#17243B] mb-1.5">
              Quick Presets (INR)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAmountStr(String(amt))}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium cursor-pointer transition-colors',
                    Number(amountStr) === amt
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 bg-white text-[#17243B] hover:bg-slate-50'
                  )}
                >
                  ₹{amt.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#17243B] mb-1" htmlFor="demo-topup-amt">
              Custom Amount (INR)
            </label>
            <OsInput
              id="demo-topup-amt"
              type="number"
              step="any"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="font-mono tabular-nums"
              placeholder="Enter INR amount"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#17243B] mb-1" htmlFor="demo-topup-desc">
              Reason / Description
            </label>
            <OsInput
              id="demo-topup-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Sandbox payout test"
              maxLength={180}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#17243B] mb-1" htmlFor="demo-topup-ref">
              Optional Reference Note
            </label>
            <OsInput
              id="demo-topup-ref"
              value={referenceNote}
              onChange={(e) => setReferenceNote(e.target.value)}
              placeholder="Optional QA ticket or note"
              maxLength={60}
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <OsButton type="button" variant="secondary" onClick={onClose}>
              Cancel
            </OsButton>
            <OsButton type="submit" variant="primary">
              Review Top-up
            </OsButton>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-[#F3F6FB] p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#758198]">Current Demo Balance</span>
              <span className="font-mono font-medium tabular-nums">
                {formatInrPaise(currentBalancePaise)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#758198]">Credit Amount (Fictional INR)</span>
              <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                + {formatInrPaise(parsedPaise)}
              </span>
            </div>
            <div className="border-t border-slate-200 pt-2 flex justify-between font-semibold">
              <span>Balance After Credit</span>
              <span className="font-mono tabular-nums">
                {formatInrPaise(currentBalancePaise + parsedPaise)}
              </span>
            </div>
            <div className="pt-1 text-[11px] text-[#758198]">
              Description: {description || 'Manual Demo Top-up'}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <OsButton type="button" variant="secondary" onClick={() => setStepConfirm(false)}>
              Back
            </OsButton>
            <OsButton
              type="button"
              variant="primary"
              disabled={submitting}
              onClick={confirmAndCredit}
            >
              Confirm Add Test Money
            </OsButton>
          </div>
        </div>
      )}
    </OsModal>
  );
};

export const ToastNotificationBar: React.FC<{
  toast: { id: string; tone: 'success' | 'error' | 'info'; message: string } | null;
  onDismiss: () => void;
}> = ({ toast, onDismiss }) => {
  if (!toast) return null;
  return (
    <div
      role="status"
      className={cn(
        'fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg max-w-md',
        toast.tone === 'success'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
          : toast.tone === 'error'
            ? 'border-rose-200 bg-rose-50 text-rose-900'
            : 'border-blue-200 bg-blue-50 text-[#0B1F44]'
      )}
    >
      {toast.tone === 'success' ? (
        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
      ) : toast.tone === 'error' ? (
        <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
      ) : (
        <Info className="h-4 w-4 text-[#2563EB] shrink-0" />
      )}
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="rounded p-0.5 hover:bg-black/5 cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
