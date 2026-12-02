import React, { useEffect } from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { AlertCircle, Inbox, X } from 'lucide-react';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const QpCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div
    className={cn(
      'bg-white border border-[#E5E7EB] rounded-[10px] shadow-[0_1px_2px_0_rgba(15,23,42,0.03)]',
      className
    )}
  >
    {children}
  </div>
);

interface QpButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export const QpButton: React.FC<QpButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}) => {
  const variants = {
    primary: 'bg-[#3B5BFF] text-white hover:bg-[#2F4CE6] border border-[#3B5BFF]',
    secondary: 'bg-white text-[#0F172A] hover:bg-[#F8FAFC] border border-[#E5E7EB]',
    ghost: 'bg-transparent text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] border border-transparent',
    danger: 'bg-[#D92D20] text-white hover:bg-[#B42318] border border-[#D92D20]',
  };
  const sizes = {
    sm: 'h-8 px-3 text-xs',
    md: 'h-9 px-4 text-sm',
  };
  return (
    <button
      {...rest}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-[8px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
        variants[variant],
        sizes[size],
        className
      )}
    >
      {children}
    </button>
  );
};

export const QpInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className,
  ...rest
}) => (
  <input
    {...rest}
    className={cn(
      'h-9 w-full rounded-[8px] border border-[#E5E7EB] bg-white px-3 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#3B5BFF] focus:outline-none',
      className
    )}
  />
);

export const QpSelect: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className,
  children,
  ...rest
}) => (
  <select
    {...rest}
    className={cn(
      'h-9 rounded-[8px] border border-[#E5E7EB] bg-white px-3 text-sm text-[#0F172A] focus:border-[#3B5BFF] focus:outline-none cursor-pointer',
      className
    )}
  >
    {children}
  </select>
);

const STATUS_STYLE_MAP: Record<string, string> = {
  success: 'bg-[#ECFDF3] text-[#12A150] border-[#ABEFC6]',
  processed: 'bg-[#ECFDF3] text-[#12A150] border-[#ABEFC6]',
  connected: 'bg-[#ECFDF3] text-[#12A150] border-[#ABEFC6]',
  pending: 'bg-[#FEF6E7] text-[#B45309] border-[#FDE68A]',
  processing: 'bg-[#FEF6E7] text-[#B45309] border-[#FDE68A]',
  queued: 'bg-[#FEF6E7] text-[#B45309] border-[#FDE68A]',
  simulated: 'bg-[#EEF2FF] text-[#3B5BFF] border-[#C7D2FE]',
  created: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
  refunded: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]',
  partially_refunded: 'bg-[#EEF2FF] text-[#3B5BFF] border-[#C7D2FE]',
  reversed: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]',
  coming_soon: 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]',
  failed: 'bg-[#FEF3F2] text-[#D92D20] border-[#FECDCA]',
  hash_mismatch: 'bg-[#FEF3F2] text-[#D92D20] border-[#FECDCA]',
};

export const QpStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const normalized = (status || 'created').toLowerCase();
  const styles =
    STATUS_STYLE_MAP[normalized] ?? 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-medium leading-4 whitespace-nowrap',
        styles
      )}
    >
      {normalized}
    </span>
  );
};

export const QpSkeletonRows: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 6,
  cols = 6,
}) => (
  <div className="divide-y divide-[#E5E7EB]">
    {Array.from({ length: rows }).map((_, rIdx) => (
      <div key={rIdx} className="grid gap-4 px-4 py-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }).map((__, cIdx) => (
          <div key={cIdx} className="h-4 rounded bg-[#E5E7EB]/70 animate-pulse" />
        ))}
      </div>
    ))}
  </div>
);

export const QpEmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-[#F6F7F9] text-[#475569]">
      <Inbox className="h-5 w-5" />
    </div>
    <h3 className="text-sm font-semibold text-[#0F172A]">{title}</h3>
    <p className="mt-1 max-w-sm text-xs text-[#475569]">{description}</p>
    {actionLabel && onAction && (
      <div className="mt-4">
        <QpButton variant="secondary" size="sm" onClick={onAction}>
          {actionLabel}
        </QpButton>
      </div>
    )}
  </div>
);

export const QpErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#FECDCA] bg-[#FEF3F2] text-[#D92D20]">
      <AlertCircle className="h-5 w-5" />
    </div>
    <h3 className="text-sm font-semibold text-[#0F172A]">Unable to load data</h3>
    <p className="mt-1 max-w-md text-xs text-[#475569]">{message}</p>
    {onRetry && (
      <div className="mt-4">
        <QpButton variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </QpButton>
      </div>
    )}
  </div>
);

export const QpDrawer: React.FC<{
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
      <div
        className="fixed inset-0 bg-[#0B1220]/40 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex h-full w-full max-w-[580px] flex-col border-l border-[#E5E7EB] bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-[#E5E7EB] px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#0F172A] truncate">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 font-mono text-xs text-[#475569] truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="ml-4 rounded-[8px] p-1.5 text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
};

export const QpModal: React.FC<{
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
      <div
        className="fixed inset-0 bg-[#0B1220]/45"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md rounded-[10px] border border-[#E5E7EB] bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
          <h2 className="text-base font-semibold text-[#0F172A]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-[8px] p-1 text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="pt-4">{children}</div>
      </div>
    </div>
  );
};
