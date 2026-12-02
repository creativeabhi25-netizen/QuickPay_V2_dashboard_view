import React, { useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Building2,
  ClipboardCheck,
  Code2,
  FileCheck2,
  GitBranch,
  HelpCircle,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  Scale,
  Shield,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { formatRoleLabel } from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  NewSandboxPaymentModal,
  OverviewView,
  TransactionsView,
} from './OverviewAndTransactions.tsx';
import { PerformanceView, ProvidersView, RoutingView } from './ProvidersAndRouting.tsx';
import {
  ReconciliationView,
  RefundsView,
  ReportsView,
  SettlementsView,
} from './FinanceAndOps.tsx';
import {
  DeveloperSettingsView,
  ProfileView,
  SupportView,
  TeamView,
  WebhooksView,
} from './DeveloperAndSettings.tsx';
import {
  MerchantDisputesView,
  MerchantOnboardingView,
} from './MerchantOnboardingAndDisputesView.tsx';
import { NotificationsCenterView } from '../admin/AdminExecutiveAndOpsView.tsx';

export type MerchantSection =
  | 'overview'
  | 'onboarding'
  | 'transactions'
  | 'providers'
  | 'performance'
  | 'routing'
  | 'refunds'
  | 'disputes'
  | 'settlements'
  | 'reconciliation'
  | 'reports'
  | 'webhooks'
  | 'developer'
  | 'team'
  | 'profile'
  | 'notifications'
  | 'support';

const NAV_ITEMS: Array<{ id: MerchantSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'onboarding', label: 'Onboarding & KYC', icon: ClipboardCheck },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'providers', label: 'Payment Providers', icon: Landmark },
  { id: 'performance', label: 'Payment Performance', icon: Activity },
  { id: 'routing', label: 'Routing & Rules', icon: GitBranch },
  { id: 'refunds', label: 'Refunds', icon: RotateCcw },
  { id: 'disputes', label: 'Disputes & Evidence', icon: Scale },
  { id: 'settlements', label: 'Settlements', icon: FileCheck2 },
  { id: 'reconciliation', label: 'Reconciliation', icon: FileCheck2 },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { id: 'webhooks', label: 'Webhooks', icon: Webhook },
  { id: 'developer', label: 'API & Developer Portal', icon: Code2 },
  { id: 'team', label: 'Team & Permissions', icon: Users },
  { id: 'profile', label: 'Business Profile', icon: Building2 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'support', label: 'Support', icon: HelpCircle },
];

export function ConsoleLayout({
  onNavigate,
  inspectedMerchantId,
  inspectedMerchantName,
}: {
  onNavigate: (path: string) => void;
  inspectedMerchantId?: string | null;
  inspectedMerchantName?: string | null;
}) {
  const { user, logout, hasPermission, isPlatformAdmin } = useAuth();
  const [section, setSection] = useState<MerchantSection>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showNewPayment, setShowNewPayment] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  if (!user) return null;

  const targetMerchantId = isPlatformAdmin
    ? inspectedMerchantId || user.merchantId || 'mer_verve_d2c'
    : user.merchantId;

  const merchantIdQuery = isPlatformAdmin && targetMerchantId
    ? `?merchantId=${encodeURIComponent(targetMerchantId)}`
    : '';

  const activeMerchantName = isPlatformAdmin
    ? inspectedMerchantName || targetMerchantId
    : user.merchantName || 'Merchant Workspace';

  const canWritePayments = hasPermission('payments:write');
  const canEditRouting = hasPermission('routing:write');
  const canRefund = hasPermission('refunds:write');
  const canRespondDisputes = hasPermission('disputes:write') || hasPermission('refunds:write');
  const canEditDev = hasPermission('developer:write');
  const canManageTeam = hasPermission('team:write');
  const canEditProfile = hasPermission('profile:write');

  const activeLabel = NAV_ITEMS.find((n) => n.id === section)?.label ?? 'Overview';

  const handleLogout = async () => {
    await logout();
    onNavigate('/');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0F2A1E] text-[#F9F8F4]">
      <div className="h-16 px-5 border-b border-[#F9F8F4]/10 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="font-display text-base font-bold tracking-tight text-[#F9F8F4] whitespace-nowrap"
        >
          QUICKPAY
        </button>
        <span className="font-mono text-[11px] text-[#C8F550]">SANDBOX</span>
      </div>

      <div className="px-5 py-4 border-b border-[#F9F8F4]/10 text-xs">
        <p className="font-medium text-[#F9F8F4] truncate">{activeMerchantName}</p>
        <p className="text-[#F9F8F4]/65 truncate mt-0.5">{formatRoleLabel(user.roleCode)}</p>
      </div>

      <nav aria-label="Merchant Console Navigation" className="flex-1 overflow-y-auto py-3 px-3 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left transition-colors ${
                active
                  ? 'bg-[#C8F550] text-[#0F2A1E]'
                  : 'text-[#F9F8F4]/80 hover:bg-[#163A2A] hover:text-[#F9F8F4]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#F9F8F4]/10 space-y-1.5">
        {user.isPlatformAdmin && (
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium bg-[#163A2A] text-[#C8F550] hover:bg-[#1F4E39] transition-colors"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Platform Admin Console</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#F9F8F4]/80 hover:bg-[#163A2A] transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F9F8F4] text-[#171B18]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-[#121513]/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
            className="absolute top-4 right-4 p-2 bg-[#FCFCF9] text-[#171B18]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-[#FCFCF9] border-b border-[#E4E1D6] px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 border border-[#E4E1D6] text-[#171B18]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <p className="text-xs text-[#5E6760] truncate">
              <span>{activeMerchantName}</span>
              <span className="mx-2">/</span>
              <strong className="text-[#171B18] font-medium">{activeLabel}</strong>
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-[#5E6760] font-mono">
              {user.email}
            </span>
            {canWritePayments && (
              <button
                type="button"
                onClick={() => setShowNewPayment(true)}
                className="px-3.5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Payment</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {section === 'overview' && (
            <OverviewView
              merchantIdQuery={merchantIdQuery}
              onOpenNewPayment={() => setShowNewPayment(true)}
              onGoToSection={(s) => setSection(s as MerchantSection)}
            />
          )}
          {section === 'onboarding' && (
            <MerchantOnboardingView
              merchantIdQuery={merchantIdQuery}
              canEditProfile={canEditProfile}
            />
          )}
          {section === 'transactions' && (
            <TransactionsView
              merchantIdQuery={merchantIdQuery}
              canWritePayments={canWritePayments}
              refreshTrigger={refreshTrigger}
              onOpenNewPayment={() => setShowNewPayment(true)}
            />
          )}
          {section === 'providers' && (
            <ProvidersView merchantIdQuery={merchantIdQuery} canEditRouting={canEditRouting} />
          )}
          {section === 'performance' && <PerformanceView merchantIdQuery={merchantIdQuery} />}
          {section === 'routing' && (
            <RoutingView merchantIdQuery={merchantIdQuery} canEditRouting={canEditRouting} />
          )}
          {section === 'refunds' && (
            <RefundsView merchantIdQuery={merchantIdQuery} canRefund={canRefund} />
          )}
          {section === 'disputes' && (
            <MerchantDisputesView
              merchantIdQuery={merchantIdQuery}
              canRespond={canRespondDisputes}
            />
          )}
          {section === 'settlements' && (
            <SettlementsView merchantIdQuery={merchantIdQuery} canRunBatch={canWritePayments} />
          )}
          {section === 'reconciliation' && (
            <ReconciliationView merchantIdQuery={merchantIdQuery} />
          )}
          {section === 'reports' && <ReportsView merchantIdQuery={merchantIdQuery} />}
          {section === 'webhooks' && (
            <WebhooksView merchantIdQuery={merchantIdQuery} canEditDev={canEditDev} />
          )}
          {section === 'developer' && (
            <DeveloperSettingsView merchantIdQuery={merchantIdQuery} canEditDev={canEditDev} />
          )}
          {section === 'team' && (
            <TeamView merchantIdQuery={merchantIdQuery} canManageTeam={canManageTeam} />
          )}
          {section === 'profile' && (
            <ProfileView merchantIdQuery={merchantIdQuery} canEditProfile={canEditProfile} />
          )}
          {section === 'notifications' && <NotificationsCenterView />}
          {section === 'support' && <SupportView merchantIdQuery={merchantIdQuery} />}
        </main>
      </div>

      <NewSandboxPaymentModal
        open={showNewPayment}
        onClose={() => setShowNewPayment(false)}
        merchantIdQuery={merchantIdQuery}
        onCreated={() => setRefreshTrigger((n) => n + 1)}
      />
    </div>
  );
}
