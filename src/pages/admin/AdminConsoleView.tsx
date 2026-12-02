import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Bell,
  Briefcase,
  Building2,
  ClipboardCheck,
  ClipboardList,
  DollarSign,
  FolderLock,
  Inbox,
  Landmark,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Plus,
  Scale,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiClient } from '../../lib/api.ts';
import {
  formatDateTime,
  formatMinorCurrency,
  formatProviderName,
  formatRoleLabel,
} from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  AuditLogRecord,
  MerchantSummary,
  OnboardingStatus,
  TransactionRecord,
} from '../../shared/types.ts';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
  ModalPanel,
  StatusText,
} from '../../components/ui/Primitives.tsx';
import {
  ExecutiveDashboardView,
  NotificationsCenterView,
  OpsCommandCenterView,
} from './AdminExecutiveAndOpsView.tsx';
import { AdminCrmView, AdminOnboardingKycView } from './AdminCrmAndOnboardingView.tsx';
import { AdminMappingsView, AdminProvidersView } from './AdminProvidersAndMappingsView.tsx';
import {
  AdminCommercialsView,
  AdminDisputesAndReconView,
  AdminVaultAndReportsView,
} from './AdminFinanceAndReportsView.tsx';

type AdminTab =
  | 'executive'
  | 'ops_center'
  | 'crm'
  | 'onboarding'
  | 'merchants'
  | 'providers'
  | 'mappings'
  | 'transactions'
  | 'disputes_recon'
  | 'commercials'
  | 'vault_reports'
  | 'users'
  | 'audit'
  | 'notifications'
  | 'leads';

interface NavGroup {
  heading: string;
  items: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }>;
}

export function AdminConsoleView({
  onNavigate,
  onInspectMerchant,
}: {
  onNavigate: (path: string) => void;
  onInspectMerchant: (merchantId: string, merchantName: string) => void;
}) {
  const { user, token, logout, hasPermission } = useAuth();
  const [tab, setTab] = useState<AdminTab>('executive');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [merchants, setMerchants] = useState<MerchantSummary[]>([]);
  const [txns, setTxns] = useState<TransactionRecord[]>([]);
  const [users, setUsers] = useState<
    Array<{
      id: string;
      email: string;
      fullName: string;
      status: string;
      isPlatformAdmin: boolean;
      roleCode: string;
      merchantName: string | null;
      createdAt: string;
    }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [leads, setLeads] = useState<{
    requests: Array<Record<string, string>>;
    inquiries: Array<Record<string, string>>;
  }>({ requests: [], inquiries: [] });

  const [tabLoading, setTabLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showOnboard, setShowOnboard] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [merchantName, setMerchantName] = useState('');
  const [businessType, setBusinessType] = useState('D2C Brand & E-Commerce');
  const [supportEmail, setSupportEmail] = useState('');

  const loadCoreData = useCallback(async () => {
    if (!token || !user?.isPlatformAdmin) return;
    setError(null);
    if (['merchants', 'transactions', 'users', 'audit', 'leads'].includes(tab)) {
      setTabLoading(true);
    }
    try {
      const merRes = await apiClient.get<{ merchants: MerchantSummary[] }>('/api/admin/merchants', token);
      setMerchants(merRes.merchants);

      if (tab === 'transactions') {
        const tx = await apiClient.get<{ transactions: TransactionRecord[] }>('/api/admin/transactions', token);
        setTxns(tx.transactions);
      } else if (tab === 'users') {
        const us = await apiClient.get<{ users: typeof users }>('/api/admin/users', token);
        setUsers(us.users);
      } else if (tab === 'audit') {
        const aud = await apiClient.get<{ logs: AuditLogRecord[] }>('/api/admin/audit-logs', token);
        setAuditLogs(aud.logs);
      } else if (tab === 'leads') {
        const ld = await apiClient.get<typeof leads>('/api/admin/early-access', token);
        setLeads(ld);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load requested section.');
    } finally {
      setTabLoading(false);
    }
  }, [token, user?.isPlatformAdmin, tab]);

  useEffect(() => {
    loadCoreData();
  }, [loadCoreData]);

  if (!user || !user.isPlatformAdmin) {
    return (
      <div className="max-w-lg mx-auto p-10">
        <ErrorState
          message="Platform Team credentials are required to access the Internal Business Console."
          onRetry={() => onNavigate('/login')}
        />
      </div>
    );
  }

  const canWriteOnboarding = hasPermission('onboarding:write');
  const canManageUsers = hasPermission('users:write') || user.roleCode === 'super_admin';

  const navGroups: NavGroup[] = [
    {
      heading: 'Executive & Ops',
      items: [
        { id: 'executive', label: 'Executive Dashboard', icon: LayoutDashboard, visible: true },
        { id: 'ops_center', label: 'Ops Command Center', icon: Activity, visible: hasPermission('ops:read') },
        { id: 'notifications', label: 'Notifications', icon: Bell, visible: true },
      ],
    },
    {
      heading: 'Merchants & Pipeline',
      items: [
        { id: 'crm', label: 'Acquisition CRM (19)', icon: Briefcase, visible: hasPermission('crm:read') },
        { id: 'onboarding', label: 'Onboarding & KYC', icon: ClipboardCheck, visible: hasPermission('onboarding:read') },
        { id: 'merchants', label: 'Merchant Tenants', icon: Building2, visible: true },
        { id: 'leads', label: 'Web Inquiries', icon: Inbox, visible: hasPermission('crm:read') || hasPermission('ops:read') },
      ],
    },
    {
      heading: 'Providers & Routing',
      items: [
        { id: 'providers', label: 'Providers & Vault (17)', icon: Landmark, visible: hasPermission('providers:read') },
        { id: 'mappings', label: 'Merchant Mappings', icon: Link2, visible: hasPermission('providers:read') },
      ],
    },
    {
      heading: 'Finance & Governance',
      items: [
        { id: 'transactions', label: 'All Sandbox Txns', icon: ArrowLeftRight, visible: hasPermission('ops:read') || hasPermission('finance:read') || hasPermission('audit:read') },
        { id: 'disputes_recon', label: 'Disputes & Recon CSV', icon: Scale, visible: hasPermission('finance:read') },
        { id: 'commercials', label: 'Commercials & Revenue', icon: DollarSign, visible: hasPermission('commercials:read') },
        { id: 'vault_reports', label: 'Vault & 15 Reports', icon: FolderLock, visible: hasPermission('finance:read') || hasPermission('ops:read') || hasPermission('audit:read') || hasPermission('crm:read') },
      ],
    },
    {
      heading: 'Security & Roles',
      items: [
        { id: 'users', label: 'Users & RBAC', icon: Users, visible: hasPermission('users:read') || hasPermission('audit:read') },
        { id: 'audit', label: 'Audit Logs', icon: ClipboardList, visible: hasPermission('audit:read') },
      ],
    },
  ];

  const updateMerchantStatus = async (id: string, onboardingStatus: OnboardingStatus) => {
    try {
      await apiClient.patch(`/api/admin/merchants/${id}`, { onboardingStatus }, token);
      setFeedback(`Updated merchant status to ${onboardingStatus}.`);
      loadCoreData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update merchant.');
    }
  };

  const toggleUserStatus = async (id: string, status: 'active' | 'disabled') => {
    try {
      await apiClient.patch(`/api/admin/users/${id}`, { status }, token);
      setFeedback(`Updated user account status to ${status}.`);
      loadCoreData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update user.');
    }
  };

  const onboardMerchant = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post(
        '/api/admin/merchants',
        { organisationName: orgName, merchantName, businessType, supportEmail },
        token
      );
      setShowOnboard(false);
      setOrgName('');
      setMerchantName('');
      setSupportEmail('');
      setFeedback('Onboarded new merchant sandbox tenant.');
      loadCoreData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Onboarding failed.');
    }
  };

  const firstMerchant = merchants[0];

  const sidebarBody = (
    <div className="flex flex-col h-full bg-[#121513] text-[#F9F8F4]">
      <div className="h-16 px-5 border-b border-[#F9F8F4]/10 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="font-display text-base font-bold tracking-tight"
        >
          QUICKPAY
        </button>
        <span className="font-mono text-[11px] text-[#C8F550]">BUSINESS</span>
      </div>

      <div className="px-5 py-3.5 border-b border-[#F9F8F4]/10 text-xs shrink-0">
        <p className="font-medium truncate">{user.fullName}</p>
        <p className="text-[#F9F8F4]/60 mt-0.5 truncate">{formatRoleLabel(user.roleCode)}</p>
      </div>

      <nav aria-label="Internal Business Console Navigation" className="flex-1 overflow-y-auto py-3 px-3 space-y-4">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((i) => i.visible);
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.heading} className="space-y-0.5">
              <p className="px-3 pb-1 font-mono text-[10px] uppercase tracking-wider text-[#F9F8F4]/45">
                {group.heading}
              </p>
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left transition-colors ${
                      active
                        ? 'bg-[#C8F550] text-[#0F2A1E]'
                        : 'text-[#F9F8F4]/80 hover:bg-[#1E2420]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#F9F8F4]/10 space-y-1.5 shrink-0">
        <button
          type="button"
          onClick={() =>
            onInspectMerchant(
              firstMerchant?.id || 'mer_verve_d2c',
              firstMerchant?.name || 'Verve Retail D2C (Demo)'
            )
          }
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium bg-[#0F2A1E] text-[#C8F550]"
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Inspect Merchant Portal</span>
        </button>
        <button
          type="button"
          onClick={async () => {
            await logout();
            onNavigate('/');
          }}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#F9F8F4]/80 hover:bg-[#1E2420]"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F9F8F4] text-[#171B18]">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{sidebarBody}</div>
          <div className="flex-1 bg-[#121513]/50" onClick={() => setMobileOpen(false)} aria-hidden="true" />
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
            <span className="font-display text-sm font-semibold text-[#171B18] truncate">
              QUICKPAY Internal Business Console
            </span>
          </div>

          {canWriteOnboarding && (
            <button
              type="button"
              onClick={() => setShowOnboard(true)}
              className="px-3.5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Provision Merchant</span>
            </button>
          )}
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-[1320px] w-full mx-auto space-y-6">
          {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
          {feedback && (
            <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
          )}

          {tab === 'executive' && <ExecutiveDashboardView onInspectMerchant={onInspectMerchant} />}
          {tab === 'ops_center' && <OpsCommandCenterView />}
          {tab === 'notifications' && <NotificationsCenterView />}
          {tab === 'crm' && <AdminCrmView />}
          {tab === 'onboarding' && <AdminOnboardingKycView />}
          {tab === 'providers' && <AdminProvidersView />}
          {tab === 'mappings' && <AdminMappingsView />}
          {tab === 'disputes_recon' && <AdminDisputesAndReconView />}
          {tab === 'commercials' && <AdminCommercialsView />}
          {tab === 'vault_reports' && <AdminVaultAndReportsView />}

          {tab === 'merchants' && (
            tabLoading ? (
              <LoadingState label="Loading merchant tenants..." />
            ) : (
              <div className="space-y-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#171B18]">Merchant Tenants</h1>
                  <p className="text-xs text-[#5E6760] mt-1">
                    Isolated sandbox merchant accounts and onboarding states
                  </p>
                </div>
                <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
                        <th className="py-3 px-4 font-medium">Merchant / Code</th>
                        <th className="py-3 px-4 font-medium">Segment</th>
                        <th className="py-3 px-4 font-medium text-right">Sandbox Volume</th>
                        <th className="py-3 px-4 font-medium">Status</th>
                        <th className="py-3 px-4 font-medium text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1EFE8]">
                      {merchants.map((m) => (
                        <tr key={m.id}>
                          <td className="py-3 px-4">
                            <p className="font-medium text-xs text-[#171B18]">{m.name}</p>
                            <p className="font-mono text-[11px] text-[#5E6760]">{m.merchantCode}</p>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#3A423C]">{m.businessType}</td>
                          <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">
                            {formatMinorCurrency(m.totalVolumeMinor ?? 0, m.settlementCurrency)} ({m.txnCount ?? 0} txns)
                          </td>
                          <td className="py-3 px-4">
                            <StatusText status={m.onboardingStatus} />
                          </td>
                          <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onInspectMerchant(m.id, m.name)}
                              className="text-xs font-medium text-[#0F2A1E] underline underline-offset-4"
                            >
                              Inspect Console
                            </button>
                            {canWriteOnboarding && (
                              <select
                                value={m.onboardingStatus}
                                aria-label={`Change status for ${m.name}`}
                                onChange={(e) => updateMerchantStatus(m.id, e.target.value as OnboardingStatus)}
                                className="px-2 py-1 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
                              >
                                <option value="sandbox_active">Sandbox Active</option>
                                <option value="pending_review">Pending Review</option>
                                <option value="suspended">Suspended</option>
                              </select>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}

          {tab === 'transactions' && (
            tabLoading ? (
              <LoadingState label="Loading cross-merchant sandbox transactions..." />
            ) : (
              <div className="space-y-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#171B18]">
                    All Sandbox Transactions
                  </h1>
                  <p className="text-xs text-[#5E6760] mt-1">
                    Cross-tenant simulated transaction stream with provider & failure classification
                  </p>
                </div>
                <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
                        <th className="py-3 px-4 font-medium">Merchant</th>
                        <th className="py-3 px-4 font-medium">Order Ref</th>
                        <th className="py-3 px-4 font-medium">Provider</th>
                        <th className="py-3 px-4 font-medium text-right">Amount</th>
                        <th className="py-3 px-4 font-medium">Status</th>
                        <th className="py-3 px-4 font-medium">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1EFE8]">
                      {txns.map((t) => (
                        <tr key={t.id}>
                          <td className="py-3 px-4 text-xs font-medium">{t.merchantName}</td>
                          <td className="py-3 px-4 font-mono text-xs">{t.orderRef}</td>
                          <td className="py-3 px-4 text-xs">{formatProviderName(t.providerCode)}</td>
                          <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">
                            {formatMinorCurrency(t.amountMinor, t.currency)}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText status={t.status} />
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[#5E6760] tabular-nums">
                            {formatDateTime(t.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}

          {tab === 'users' && (
            tabLoading ? (
              <LoadingState label="Loading platform & merchant users..." />
            ) : (
              <div className="space-y-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#171B18]">Users & Roles (19 RBAC Roles)</h1>
                </div>
                <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
                        <th className="py-3 px-4 font-medium">User</th>
                        <th className="py-3 px-4 font-medium">Email</th>
                        <th className="py-3 px-4 font-medium">Role</th>
                        <th className="py-3 px-4 font-medium">Tenant</th>
                        <th className="py-3 px-4 font-medium">Status</th>
                        {canManageUsers && <th className="py-3 px-4 font-medium text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1EFE8]">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-3 px-4 text-xs font-medium">{u.fullName}</td>
                          <td className="py-3 px-4 font-mono text-xs">{u.email}</td>
                          <td className="py-3 px-4 text-xs">{formatRoleLabel(u.roleCode)}</td>
                          <td className="py-3 px-4 text-xs text-[#5E6760]">{u.merchantName ?? 'Platform'}</td>
                          <td className="py-3 px-4"><StatusText status={u.status} /></td>
                          {canManageUsers && (
                            <td className="py-3 px-4 text-right">
                              {u.id !== user.id && (
                                <button
                                  type="button"
                                  onClick={() => toggleUserStatus(u.id, u.status === 'disabled' ? 'active' : 'disabled')}
                                  className="text-xs underline underline-offset-4 text-[#0F2A1E]"
                                >
                                  {u.status === 'disabled' ? 'Enable' : 'Disable'}
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}

          {tab === 'audit' && (
            tabLoading ? (
              <LoadingState label="Loading immutable audit logs..." />
            ) : (
              <div className="space-y-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#171B18]">Platform Audit Logs</h1>
                </div>
                <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
                        <th className="py-3 px-4 font-medium">Timestamp</th>
                        <th className="py-3 px-4 font-medium">Actor</th>
                        <th className="py-3 px-4 font-medium">Action</th>
                        <th className="py-3 px-4 font-medium">Entity</th>
                        <th className="py-3 px-4 font-medium">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1EFE8]">
                      {auditLogs.map((l) => (
                        <tr key={l.id}>
                          <td className="py-3 px-4 font-mono text-xs text-[#5E6760] tabular-nums">{formatDateTime(l.createdAt)}</td>
                          <td className="py-3 px-4 text-xs">
                            <span className="font-mono">{l.actorEmail}</span>{' '}
                            <span className="text-[#5E6760]">({l.actorRole})</span>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[#0F2A1E]">{l.action}</td>
                          <td className="py-3 px-4 font-mono text-xs">{l.entityType}:{l.entityId}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-[#5E6760] max-w-xs truncate">{l.detailsJson}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}

          {tab === 'leads' && (
            tabLoading ? (
              <LoadingState label="Loading website inquiries..." />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-5 space-y-3">
                  <h2 className="font-display text-base font-semibold">Early Access Requests ({leads.requests.length})</h2>
                  <div className="divide-y divide-[#F1EFE8]">
                    {leads.requests.map((r) => (
                      <div key={r.id} className="py-3 text-xs space-y-1">
                        <p className="font-semibold text-[#171B18]">{r.company_name} · {r.business_segment}</p>
                        <p className="text-[#3A423C]">{r.contact_name} ({r.work_email}) · {r.monthly_volume_band}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-5 space-y-3">
                  <h2 className="font-display text-base font-semibold">Contact Inquiries ({leads.inquiries.length})</h2>
                  <div className="divide-y divide-[#F1EFE8]">
                    {leads.inquiries.map((q) => (
                      <div key={q.id} className="py-3 text-xs space-y-1">
                        <p className="font-semibold text-[#171B18]">{q.company_name} · {q.topic}</p>
                        <p className="text-[#3A423C]">{q.full_name} ({q.work_email})</p>
                        <p className="text-[#5E6760]">{q.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )
          )}
        </main>
      </div>

      <ModalPanel open={showOnboard} onClose={() => setShowOnboard(false)} title="Provision New Merchant Sandbox">
        <form onSubmit={onboardMerchant} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#3A423C] mb-1">Organisation Name *</label>
            <input required value={orgName} onChange={(e) => setOrgName(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4]" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3A423C] mb-1">Merchant Workspace Name *</label>
            <input required value={merchantName} onChange={(e) => setMerchantName(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4]" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3A423C] mb-1">Business Segment</label>
            <input required value={businessType} onChange={(e) => setBusinessType(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4]" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3A423C] mb-1">Support Email *</label>
            <input type="email" required value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4]" />
          </div>
          <div className="pt-2 flex justify-end gap-3">
            <button type="button" onClick={() => setShowOnboard(false)} className="px-4 py-2 text-xs border border-[#E4E1D6]">Cancel</button>
            <button type="submit" className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]">Provision Merchant</button>
          </div>
        </form>
      </ModalPanel>
    </div>
  );
}
