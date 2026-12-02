import React, { useCallback, useEffect, useState } from 'react';
import { QuickPayOsProvider, useQuickPayOs } from './os/QuickPayOsContext.tsx';
import { OsErrorBoundary } from './components/os/OsPrimitives.tsx';
import { NAV_ITEMS, OsShell, type OsNavId } from './components/os/OsShell.tsx';
import {
  OverviewView,
  PaymentAnalyticsView,
} from './pages/os/OverviewAndAnalyticsView.tsx';
import {
  PaymentSandboxView,
  TestMoneyWalletView,
} from './pages/os/WalletAndSandboxView.tsx';
import {
  RefundsView,
  TransactionsView,
} from './pages/os/TransactionsAndRefundsView.tsx';
import {
  PaymentProvidersView,
  SettlementsView,
  SmartRoutingView,
} from './pages/os/ProvidersRoutingSettlementsView.tsx';
import {
  AuditLogView,
  CommercialsView,
  DisputesView,
  IntegrationsView,
  MerchantIntelView,
  ReconciliationView,
  ReportsView,
  SettingsView,
} from './pages/os/ReconDisputesCommercialsOpsView.tsx';

function navFromPathname(pathname: string): OsNavId {
  const clean = pathname.replace(/^\/+/, '').toLowerCase();
  if (!clean) return 'overview';
  const match = NAV_ITEMS.find((n) => n.id === clean);
  return match ? match.id : 'overview';
}

const QuickPayOsWorkspace: React.FC = () => {
  const { ready } = useQuickPayOs();
  const [activeNav, setActiveNav] = useState<OsNavId>(() =>
    navFromPathname(window.location.pathname)
  );
  const [preselectedRefundTxnId, setPreselectedRefundTxnId] = useState<string | null>(null);

  const navigate = useCallback((id: OsNavId) => {
    const nextPath = id === 'overview' ? '/' : `/${id}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setActiveNav(id);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPop = () => setActiveNav(navFromPathname(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center p-6">
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-5 text-center shadow-sm">
          <div className="text-sm font-semibold text-[#0B1F44]">
            Initializing QUICKPAY Merchant Operating System...
          </div>
          <div className="mt-1 text-xs text-[#758198]">
            Loading Acme Commerce demo workspace and 2,200 synthetic transactions
          </div>
        </div>
      </div>
    );
  }

  return (
    <OsShell activeNav={activeNav} onNavigate={navigate}>
      {activeNav === 'overview' && <OverviewView onNavigate={navigate} />}
      {activeNav === 'transactions' && (
        <TransactionsView
          onJumpToRefund={(txnId) => {
            setPreselectedRefundTxnId(txnId);
            navigate('refunds');
          }}
        />
      )}
      {activeNav === 'analytics' && <PaymentAnalyticsView />}
      {activeNav === 'providers' && <PaymentProvidersView />}
      {activeNav === 'routing' && <SmartRoutingView />}
      {activeNav === 'sandbox' && <PaymentSandboxView />}
      {activeNav === 'wallet' && <TestMoneyWalletView />}
      {activeNav === 'settlements' && <SettlementsView />}
      {activeNav === 'reconciliation' && <ReconciliationView />}
      {activeNav === 'refunds' && <RefundsView preselectedTxnId={preselectedRefundTxnId} />}
      {activeNav === 'disputes' && <DisputesView />}
      {activeNav === 'commercials' && <CommercialsView />}
      {activeNav === 'merchants' && <MerchantIntelView />}
      {activeNav === 'reports' && <ReportsView />}
      {activeNav === 'integrations' && <IntegrationsView />}
      {activeNav === 'audit' && <AuditLogView />}
      {activeNav === 'settings' && <SettingsView />}
    </OsShell>
  );
};

export default function App() {
  return (
    <OsErrorBoundary>
      <QuickPayOsProvider>
        <QuickPayOsWorkspace />
      </QuickPayOsProvider>
    </OsErrorBoundary>
  );
}
