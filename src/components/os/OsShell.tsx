import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Calculator,
  Compass,
  CreditCard,
  FileBarChart2,
  FileCheck2,
  GitBranch,
  History,
  Landmark,
  Layers,
  LayoutDashboard,
  Menu,
  Plug,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { useQuickPayOs } from '../../os/QuickPayOsContext.tsx';
import { formatInrPaise } from '../../os/formatters.ts';
import {
  AddTestMoneyModal,
  OsButton,
  OsModal,
  ToastNotificationBar,
  cn,
} from './OsPrimitives.tsx';

export type OsNavId =
  | 'overview'
  | 'transactions'
  | 'analytics'
  | 'providers'
  | 'routing'
  | 'sandbox'
  | 'wallet'
  | 'settlements'
  | 'reconciliation'
  | 'refunds'
  | 'disputes'
  | 'commercials'
  | 'merchants'
  | 'reports'
  | 'integrations'
  | 'audit'
  | 'settings';

export const NAV_ITEMS: Array<{
  id: OsNavId;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', group: 'Core', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', group: 'Core', icon: CreditCard },
  { id: 'analytics', label: 'Payment Analytics', group: 'Core', icon: BarChart3 },
  { id: 'providers', label: 'Payment Providers', group: 'Orchestration', icon: Layers },
  { id: 'routing', label: 'Smart Routing', group: 'Orchestration', icon: GitBranch },
  { id: 'sandbox', label: 'Payment Sandbox', group: 'Sandbox & Wallet', icon: Activity },
  { id: 'wallet', label: 'Test Money Wallet', group: 'Sandbox & Wallet', icon: Wallet },
  { id: 'settlements', label: 'Settlements', group: 'Finance & Risk', icon: Landmark },
  { id: 'reconciliation', label: 'Reconciliation', group: 'Finance & Risk', icon: FileCheck2 },
  { id: 'refunds', label: 'Refunds', group: 'Finance & Risk', icon: RotateCcw },
  { id: 'disputes', label: 'Disputes', group: 'Finance & Risk', icon: ShieldAlert },
  { id: 'commercials', label: 'Commercials', group: 'Intelligence', icon: Calculator },
  { id: 'merchants', label: 'Merchant Intelligence', group: 'Intelligence', icon: Building2 },
  { id: 'reports', label: 'Reports', group: 'Intelligence', icon: FileBarChart2 },
  { id: 'integrations', label: 'Integrations', group: 'System', icon: Plug },
  { id: 'audit', label: 'Audit Log', group: 'System', icon: History },
  { id: 'settings', label: 'Settings', group: 'System', icon: Settings },
];

const GROUPS = ['Core', 'Orchestration', 'Sandbox & Wallet', 'Finance & Risk', 'Intelligence', 'System'];

export const OsShell: React.FC<{
  activeNav: OsNavId;
  onNavigate: (id: OsNavId) => void;
  children: React.ReactNode;
}> = ({ activeNav, onNavigate, children }) => {
  const {
    state,
    session,
    toast,
    dismissToast,
    handleAddTestMoney,
    signInWithGoogle,
    signOutUser,
  } = useQuickPayOs();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  const activeItem = NAV_ITEMS.find((n) => n.id === activeNav) ?? NAV_ITEMS[0];

  const renderSidebar = () => (
    <div className="flex h-full flex-col bg-[#0B1F44] text-slate-200 select-none">
      {/* Brand Lockup */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2563EB] text-white font-bold text-xs tracking-tight">
            QP
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-white truncate">
              QUICKPAY
            </div>
            <div className="text-[10px] text-teal-300 truncate">
              Intelligent Payments. Effortlessly.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden rounded p-1 text-slate-300 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Default Demo Workspace */}
      <div className="border-b border-white/10 px-3.5 py-3">
        <div className="rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-white truncate">
              {state.workspace.businessName}
            </span>
            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
              DEMO
            </span>
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-300 truncate">
            {state.workspace.merchantId} · {state.workspace.currency}
          </div>
        </div>
      </div>

      {/* 17 Navigation Sections */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Primary Sidebar">
        {GROUPS.map((group) => (
          <div key={group}>
            <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {group}
            </div>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = item.id === activeNav;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors cursor-pointer',
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Session / Auth Control */}
      <div className="border-t border-white/10 p-3 space-y-2 text-[11px]">
        <div className="text-slate-300 truncate">
          Session:{' '}
          <span className="font-semibold text-white">
            {session.mode === 'firebase_google' ? session.displayName : 'Local Demo Session'}
          </span>
        </div>
        {session.mode === 'firebase_google' ? (
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full rounded-lg border border-white/15 bg-white/[0.06] py-1.5 text-center font-medium text-slate-200 hover:bg-white/[0.12] cursor-pointer"
          >
            Sign Out ({session.email})
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="w-full rounded-lg border border-teal-400/30 bg-teal-500/15 py-1.5 text-center font-medium text-teal-200 hover:bg-teal-500/25 cursor-pointer"
          >
            Sign in with Google (Cloud Sync)
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F3F6FB] text-[#17243B]">
      {/* Fixed 240px Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] lg:block">
        {renderSidebar()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0B1F44]/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[250px] shadow-2xl">
            {renderSidebar()}
          </aside>
        </div>
      )}

      {/* Content Area */}
      <div className="lg:pl-[240px] flex min-h-screen flex-col">
        {/* Persistent Top-Level Demo Indicator */}
        <div className="bg-[#0B1F44] text-amber-300 border-b border-white/10 px-4 sm:px-6 py-1.5">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 text-[11px] font-semibold tracking-wide">
            <span>DEMO MODE — SIMULATED MONEY — NO REAL TRANSACTIONS</span>
            <span className="text-slate-300 font-normal">
              {state.workspace.businessName} ({state.workspace.merchantId}) · {state.workspace.timezone}
            </span>
          </div>
        </div>

        {/* Main Header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation drawer"
              className="lg:hidden rounded-lg border border-slate-200 p-1.5 text-[#17243B] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="text-base font-semibold tracking-tight text-[#17243B] truncate">
              {activeItem.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#758198] hover:text-[#17243B] cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5 text-[#12B8A6]" />
              Guided Tour
            </button>

            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F3F6FB] pl-3 pr-1.5 py-1">
              <div className="hidden sm:block text-[11px] text-[#758198]">
                Demo Wallet
              </div>
              <div className="font-mono text-xs font-semibold text-[#0B1F44] tabular-nums">
                {formatInrPaise(state.wallet.balancePaise)}
              </div>
              <OsButton
                size="sm"
                variant="primary"
                onClick={() => setTopupOpen(true)}
                className="h-7 px-2.5 text-[11px]"
              >
                <Plus className="h-3 w-3" />
                ADD TEST MONEY
              </OsButton>
            </div>
          </div>
        </header>

        {/* Viewport Container */}
        <main className="flex-1">
          <div className="mx-auto w-full max-w-[1360px] px-4 sm:px-6 py-6">
            {children}
          </div>
        </main>
      </div>

      <AddTestMoneyModal
        open={topupOpen}
        onClose={() => setTopupOpen(false)}
        currentBalancePaise={state.wallet.balancePaise}
        onConfirmTopup={handleAddTestMoney}
      />

      <OsModal
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        title="QUICKPAY Guided Demo Tour"
      >
        <div className="space-y-3 text-xs text-[#17243B]">
          <p className="text-[#758198]">
            Walk through every operational module in order using fictional INR funds:
          </p>
          <ol className="space-y-2 list-decimal pl-4">
            <li>
              <strong>Add Test Money</strong>: Click <span className="font-mono">+ ADD TEST MONEY</span> in the top bar or visit <em>Test Money Wallet</em> to credit fictional INR (up to ₹1,00,000 per top-up).
            </li>
            <li>
              <strong>Simulate Wallet or Provider Payment</strong>: Open <em>Payment Sandbox</em> to execute deterministic success, failure, pending, timeout, or duplicate-key tests.
            </li>
            <li>
              <strong>Refund & Reconcile</strong>: Visit <em>Refunds</em> to refund a wallet-funded payment back to the wallet, then open <em>Reconciliation</em> to review mismatches with audit logging.
            </li>
            <li>
              <strong>Explore 2,200+ Seeded Transactions</strong>: Inspect <em>Transactions</em>, <em>Smart Routing</em>, <em>Settlements</em>, <em>Disputes</em>, <em>Commercials</em>, and <em>Audit Log</em>.
            </li>
          </ol>
          <div className="flex justify-end gap-2 pt-2">
            <OsButton
              variant="secondary"
              size="sm"
              onClick={() => {
                setTourOpen(false);
                onNavigate('wallet');
              }}
            >
              Open Wallet
            </OsButton>
            <OsButton
              variant="primary"
              size="sm"
              onClick={() => {
                setTourOpen(false);
                onNavigate('sandbox');
              }}
            >
              Open Payment Sandbox
            </OsButton>
          </div>
        </div>
      </OsModal>

      <ToastNotificationBar toast={toast} onDismiss={dismissToast} />
    </div>
  );
};
