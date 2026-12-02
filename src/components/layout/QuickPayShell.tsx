import React, { useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Banknote,
  Code2,
  CreditCard,
  GitBranch,
  Landmark,
  LayoutDashboard,
  Link2,
  Lock,
  Menu,
  Plus,
  RotateCcw,
  Settings,
  Webhook,
  X,
} from 'lucide-react';
import { formatInrFromPaise } from '../../lib/formatInr.ts';
import { QpButton, QpInput, QpModal, cn } from '../ui/QuickPayPrimitives.tsx';

export type QuickPayRouteId =
  | 'overview'
  | 'payments'
  | 'checkout'
  | 'links'
  | 'refunds'
  | 'settlements'
  | 'payouts'
  | 'orchestration'
  | 'webhooks'
  | 'developers'
  | 'settings';

export interface MerchantSummary {
  id: string;
  name: string;
  businessName: string;
  supportEmail: string;
  gstin: string;
  settlementCycle: string;
  testBalancePaise: number;
  defaultProvider: string;
  mode: 'test';
  liveModeDisabledReason: string;
  payuConfigured: boolean;
}

interface NavGroup {
  label: string;
  items: Array<{
    id: QuickPayRouteId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    phaseBadge?: 'P2' | 'P3';
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Core Operations',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'payments', label: 'Payments', icon: CreditCard },
    ],
  },
  {
    label: 'PayU Sandbox Flows',
    items: [
      { id: 'checkout', label: 'Checkout Playground', icon: ArrowLeftRight, phaseBadge: 'P2' },
      { id: 'links', label: 'Payment Links', icon: Link2, phaseBadge: 'P2' },
      { id: 'refunds', label: 'Refunds', icon: RotateCcw, phaseBadge: 'P2' },
      { id: 'settlements', label: 'Settlements', icon: Landmark, phaseBadge: 'P2' },
    ],
  },
  {
    label: 'Platform & Dev',
    items: [
      { id: 'payouts', label: 'Payouts', icon: Banknote, phaseBadge: 'P3' },
      { id: 'orchestration', label: 'Orchestration', icon: GitBranch, phaseBadge: 'P3' },
      { id: 'webhooks', label: 'Webhooks', icon: Webhook, phaseBadge: 'P3' },
      { id: 'developers', label: 'Developers', icon: Code2, phaseBadge: 'P3' },
      { id: 'settings', label: 'Settings', icon: Settings, phaseBadge: 'P3' },
    ],
  },
];

const ROUTE_TITLES: Record<QuickPayRouteId, string> = {
  overview: 'Overview',
  payments: 'Payments',
  checkout: 'Checkout Playground',
  links: 'Payment Links',
  refunds: 'Refunds',
  settlements: 'Settlements',
  payouts: 'Payouts',
  orchestration: 'Orchestration / Providers',
  webhooks: 'Webhooks',
  developers: 'Developers',
  settings: 'Merchant Profile & Settings',
};

interface QuickPayShellProps {
  activeRoute: QuickPayRouteId;
  onNavigate: (route: QuickPayRouteId) => void;
  merchant: MerchantSummary | null;
  onTopupSuccess: (newBalancePaise: number) => void;
  children: React.ReactNode;
}

export const QuickPayShell: React.FC<QuickPayShellProps> = ({
  activeRoute,
  onNavigate,
  merchant,
  onTopupSuccess,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [liveNotice, setLiveNotice] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupAmount, setTopupAmount] = useState('50000');
  const [topupBusy, setTopupBusy] = useState(false);
  const [topupError, setTopupError] = useState<string | null>(null);

  const handleTopupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTopupError(null);
    const parsed = Number(topupAmount);
    if (!Number.isFinite(parsed) || parsed < 100 || parsed > 5000000) {
      setTopupError('Enter an amount between ₹100 and ₹50,00,000.');
      return;
    }
    setTopupBusy(true);
    try {
      const res = await fetch('/api/v1/balance/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountInr: parsed }),
      });
      const data = (await res.json()) as { testBalancePaise?: number; error?: string };
      if (!res.ok || typeof data.testBalancePaise !== 'number') {
        setTopupError(data.error ?? 'Failed to add test balance.');
      } else {
        onTopupSuccess(data.testBalancePaise);
        setTopupOpen(false);
      }
    } catch {
      setTopupError('Network error while adding test balance.');
    } finally {
      setTopupBusy(false);
    }
  };

  const renderSidebarNav = () => (
    <div className="flex h-full flex-col bg-[#0B1220] text-[#E2E8F0] select-none">
      {/* Brand header */}
      <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-white/10 px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[#3B5BFF] text-white font-semibold text-xs tracking-tight">
            QP
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight text-white truncate">
              QuickPay
            </div>
            <div className="text-[10px] text-[#94A3B8] truncate">
              Intelligent Payments. Effortlessly.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden rounded p-1 text-[#94A3B8] hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Merchant Identity Block */}
      <div className="border-b border-white/10 px-4 py-3">
        <div className="rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2">
          <div className="text-[11px] font-medium text-[#94A3B8]">Merchant Workspace</div>
          <div className="mt-0.5 truncate text-xs font-semibold text-white">
            {merchant?.name ?? 'Verve D2C Store'}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-[#94A3B8] truncate">
            {merchant?.gstin ?? '27AABCV1234M1Z5'}
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 cursor-pointer',
                      active
                        ? 'bg-[#3B5BFF] text-white'
                        : 'text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white'
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0 opacity-90" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.phaseBadge && (
                      <span
                        className={cn(
                          'ml-2 shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px]',
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-white/[0.06] text-[#94A3B8]'
                        )}
                      >
                        {item.phaseBadge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Gateway Connection Note */}
      <div className="border-t border-white/10 px-4 py-3 text-[11px] text-[#94A3B8]">
        <div className="flex items-center gap-2 text-[#CBD5E1]">
          <Activity className="h-3.5 w-3.5 text-[#F59E0B]" />
          <span>Orchestration Sandbox</span>
        </div>
        <div className="mt-1 font-mono text-[10px] text-[#64748B]">
          Target: ₹100 Cr monthly GMV
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#0F172A]">
      {/* Fixed 240px Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] lg:block border-r border-[#0B1220]">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0B1220]/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[240px] shadow-2xl">
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="lg:pl-[240px] flex min-h-screen flex-col">
        {/* 56px Top Bar */}
        <header className="sticky top-0 z-20 flex h-[56px] items-center justify-between gap-4 border-b border-[#E5E7EB] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-[8px] border border-[#E5E7EB] p-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[#0F172A] truncate">
              {ROUTE_TITLES[activeRoute]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Test Balance Chip + Add Action */}
            <div className="hidden sm:flex items-center rounded-[8px] border border-[#E5E7EB] bg-[#F8FAFC] pl-3 pr-1 py-1 gap-2">
              <span className="text-[11px] font-medium text-[#475569]">Test Balance</span>
              <span className="font-mono text-xs font-semibold text-[#0F172A] tabular-nums">
                {formatInrFromPaise(merchant?.testBalancePaise ?? 25000000)}
              </span>
              <button
                type="button"
                onClick={() => setTopupOpen(true)}
                className="inline-flex items-center gap-1 rounded-[6px] bg-white border border-[#E5E7EB] px-2 py-1 text-[11px] font-medium text-[#3B5BFF] hover:bg-[#EEF2FF] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3 w-3" />
                Add test balance
              </button>
            </div>

            {/* RazorpayX-style TEST / LIVE Segmented Control */}
            <div className="relative flex items-center rounded-[8px] border border-[#E5E7EB] bg-[#F6F7F9] p-0.5">
              <button
                type="button"
                onClick={() => setLiveNotice(false)}
                className="rounded-[6px] bg-[#FEF3C7] border border-[#F59E0B]/40 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[#92400E] cursor-pointer whitespace-nowrap"
              >
                TEST MODE
              </button>
              <button
                type="button"
                onClick={() => setLiveNotice((v) => !v)}
                aria-label="Live mode disabled in this build"
                className="inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[11px] font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                title="Disabled in this build"
              >
                <Lock className="h-3 w-3" />
                LIVE
              </button>

              {liveNotice && (
                <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-64 rounded-[10px] border border-[#E5E7EB] bg-white p-3 text-xs shadow-lg">
                  <div className="font-semibold text-[#0F172A]">Live mode is locked</div>
                  <p className="mt-1 text-[#475569]">
                    Disabled in this build. QuickPay operates strictly on PayU test endpoints and local simulation.
                  </p>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* RazorpayX-style Amber Test Banner */}
        <div className="border-b border-[#FDE68A] bg-[#FFFBEB] px-4 sm:px-6 py-2">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-[#92400E]">
              <span className="inline-block h-2 w-2 rounded-[2px] bg-[#F59E0B]" aria-hidden="true" />
              <span>Test mode: no real money is used</span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#B45309]">
              <span className="sm:hidden font-mono tabular-nums">
                Bal: {formatInrFromPaise(merchant?.testBalancePaise ?? 25000000)}
              </span>
              <button
                type="button"
                onClick={() => setTopupOpen(true)}
                className="sm:hidden font-medium underline cursor-pointer"
              >
                + Add test balance
              </button>
              <span className="hidden sm:inline">
                PayU credentials: {merchant?.payuConfigured ? 'Configured via env' : 'Mock fallback active (env unset)'}
              </span>
            </div>
          </div>
        </div>

        {/* Page Viewport (max-width 1280px) */}
        <main className="flex-1">
          <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 py-6">
            {children}
          </div>
        </main>
      </div>

      {/* Add Test Balance Modal */}
      <QpModal
        open={topupOpen}
        onClose={() => setTopupOpen(false)}
        title="Add simulated test balance"
      >
        <form onSubmit={handleTopupSubmit} className="space-y-4">
          <p className="text-xs text-[#475569]">
            Add virtual funds to your sandbox ledger to test RazorpayX-style payout queuing and balance deductions. No real bank funds move.
          </p>
          <div>
            <label className="block text-xs font-medium text-[#0F172A] mb-1.5" htmlFor="topup-inr">
              Amount (INR)
            </label>
            <QpInput
              id="topup-inr"
              type="number"
              min={100}
              max={5000000}
              step="100"
              value={topupAmount}
              onChange={(e) => setTopupAmount(e.target.value)}
              className="font-mono tabular-nums"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {[10000, 50000, 250000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTopupAmount(String(preset))}
                  className="rounded-[6px] border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs text-[#0F172A] hover:bg-[#EEF2FF] hover:border-[#3B5BFF]/40 cursor-pointer"
                >
                  +₹{preset.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          </div>
          {topupError && (
            <div className="rounded-[8px] border border-[#FECDCA] bg-[#FEF3F2] px-3 py-2 text-xs text-[#D92D20]">
              {topupError}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-2">
            <QpButton type="button" variant="secondary" onClick={() => setTopupOpen(false)}>
              Cancel
            </QpButton>
            <QpButton type="submit" variant="primary" disabled={topupBusy}>
              {topupBusy ? 'Adding...' : 'Add balance'}
            </QpButton>
          </div>
        </form>
      </QpModal>
    </div>
  );
};
