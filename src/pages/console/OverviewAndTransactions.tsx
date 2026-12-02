import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, RefreshCw, Search } from 'lucide-react';
import { ApiError, apiClient, downloadWithAuth } from '../../lib/api.ts';
import {
  formatDateTime,
  formatMethodLabel,
  formatMinorCurrency,
  formatProviderName,
} from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  PaymentAttemptRecord,
  PaymentMethod,
  RefundRecord,
  RoutingDecisionTrace,
  TransactionRecord,
} from '../../shared/types.ts';
import { PaymentTrendChart, ProviderShareBars, type TrendPoint } from '../../components/charts/PaymentCharts.tsx';
import {
  EmptyState,
  ErrorState,
  FeedbackBanner,
  LoadingState,
  ModalPanel,
  StatusText,
} from '../../components/ui/Primitives.tsx';

interface OverviewResponse {
  isSandboxDemo: boolean;
  metrics: {
    totalVolumeMinor: number;
    totalTransactions: number;
    successfulTransactions: number;
    failedTransactions: number;
    refundedTransactions: number;
    successRate: number;
    refundVolumeMinor: number;
    totalFeesMinor: number;
    settledVolumeMinor: number;
    pendingSettlementMinor: number;
  };
  providerPerformance: Array<{
    providerCode: string;
    count: number;
    succeeded: number;
    volumeMinor: number;
    feesMinor: number;
    successRate: number;
  }>;
  trends: TrendPoint[];
  recentTransactions: TransactionRecord[];
}

export function OverviewView({
  merchantIdQuery,
  onOpenNewPayment,
  onGoToSection,
}: {
  merchantIdQuery: string;
  onOpenNewPayment: () => void;
  onGoToSection: (section: string) => void;
}) {
  const { token } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<OverviewResponse>(
        `/api/merchant/overview${merchantIdQuery}`,
        token
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load overview.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading merchant payment overview..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return null;

  const m = data.metrics;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">Payment Overview</h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Sandbox Demo Data · Aggregated across active orchestration adapters
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={load}
            className="px-3.5 py-2 text-xs font-medium border border-[#E4E1D6] bg-[#FCFCF9] text-[#171B18] hover:border-[#0F2A1E] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewPayment}
            className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Simulate Payment</span>
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E4E1D6] bg-[#FCFCF9] divide-y lg:divide-y-0 lg:divide-x divide-[#E4E1D6]">
        <div className="p-5">
          <p className="text-xs text-[#5E6760]">Total Payment Volume</p>
          <p className="font-mono text-xl font-semibold text-[#171B18] tabular-nums mt-1.5">
            {formatMinorCurrency(m.totalVolumeMinor)}
          </p>
          <p className="text-xs text-[#5E6760] mt-1 tabular-nums">
            Fees: {formatMinorCurrency(m.totalFeesMinor)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#5E6760]">Transactions</p>
          <p className="font-mono text-xl font-semibold text-[#171B18] tabular-nums mt-1.5">
            {m.totalTransactions}
          </p>
          <p className="text-xs text-[#5E6760] mt-1 tabular-nums">
            <span className="text-[#0F2A1E]">{m.successfulTransactions} succeeded</span> ·{' '}
            <span className="text-[#991B1B]">{m.failedTransactions} failed</span>
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#5E6760]">Sandbox Success Rate</p>
          <p className="font-mono text-xl font-semibold text-[#0F2A1E] tabular-nums mt-1.5">
            {m.successRate}%
          </p>
          <p className="text-xs text-[#5E6760] mt-1 tabular-nums">
            Refunded: {formatMinorCurrency(m.refundVolumeMinor)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#5E6760]">Settlement Visibility</p>
          <p className="font-mono text-xl font-semibold text-[#171B18] tabular-nums mt-1.5">
            {formatMinorCurrency(m.settledVolumeMinor)}
          </p>
          <p className="text-xs text-[#5E6760] mt-1 tabular-nums">
            Pending: {formatMinorCurrency(m.pendingSettlementMinor)}
          </p>
        </div>
      </div>

      {/* Charts Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 border border-[#E4E1D6] bg-[#FCFCF9] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-[#171B18]">
              Payment Volume Trends
            </h2>
            <span className="text-xs text-[#5E6760]">Sandbox daily ledger</span>
          </div>
          <PaymentTrendChart data={data.trends} />
        </div>

        <div className="lg:col-span-5 border border-[#E4E1D6] bg-[#FCFCF9] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-base font-semibold text-[#171B18]">
                Provider Performance
              </h2>
              <button
                type="button"
                onClick={() => onGoToSection('providers')}
                className="text-xs text-[#0F2A1E] underline underline-offset-4"
              >
                Configure
              </button>
            </div>
            <ProviderShareBars providers={data.providerPerformance} />
          </div>
          <p className="text-xs text-[#5E6760] pt-5 mt-5 border-t border-[#F1EFE8]">
            Provider shares reflect deterministic routing rules across sandbox adapters.
          </p>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9]">
        <div className="px-6 py-4 border-b border-[#E4E1D6] flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#171B18]">
            Recent Sandbox Transactions
          </h2>
          <button
            type="button"
            onClick={() => onGoToSection('transactions')}
            className="text-xs font-medium text-[#0F2A1E] hover:underline underline-offset-4"
          >
            View all transactions
          </button>
        </div>

        {data.recentTransactions.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No transactions recorded yet"
              description="Execute a simulated sandbox payment to inspect routing traces, attempts, and settlement records."
              actionLabel="Simulate First Payment"
              onAction={onOpenNewPayment}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
                  <th className="py-3 px-5 font-medium">Transaction / Order</th>
                  <th className="py-3 px-5 font-medium">Provider</th>
                  <th className="py-3 px-5 font-medium">Method</th>
                  <th className="py-3 px-5 font-medium text-right">Amount</th>
                  <th className="py-3 px-5 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFE8]">
                {data.recentTransactions.map((t) => (
                  <tr key={t.id} className="hover:bg-[#F9F8F4]">
                    <td className="py-3 px-5">
                      <p className="font-mono text-xs text-[#171B18]">{t.orderRef}</p>
                      <p className="font-mono text-[11px] text-[#5E6760]">{t.id}</p>
                    </td>
                    <td className="py-3 px-5 text-xs font-medium text-[#171B18]">
                      {formatProviderName(t.providerCode)}
                    </td>
                    <td className="py-3 px-5 font-mono text-xs text-[#3A423C]">
                      {formatMethodLabel(t.paymentMethod)}
                    </td>
                    <td className="py-3 px-5 font-mono text-xs text-right tabular-nums text-[#171B18]">
                      {formatMinorCurrency(t.amountMinor, t.currency)}
                    </td>
                    <td className="py-3 px-5">
                      <StatusText status={t.status} />
                    </td>
                    <td className="py-3 px-5 font-mono text-xs text-[#5E6760] tabular-nums">
                      {formatDateTime(t.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function TransactionsView({
  merchantIdQuery,
  canWritePayments,
  refreshTrigger,
  onOpenNewPayment,
}: {
  merchantIdQuery: string;
  canWritePayments: boolean;
  refreshTrigger: number;
  onOpenNewPayment: () => void;
}) {
  const { token } = useAuth();
  const [txns, setTxns] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [providerFilter, setProviderFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');

  const [selectedDetail, setSelectedDetail] = useState<{
    transaction: TransactionRecord;
    routingTrace: RoutingDecisionTrace | null;
    attempts: PaymentAttemptRecord[];
    refunds: RefundRecord[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sep = merchantIdQuery ? '&' : '?';
      const qs = `${merchantIdQuery}${sep}status=${encodeURIComponent(
        statusFilter
      )}&provider=${encodeURIComponent(providerFilter)}&method=${encodeURIComponent(
        methodFilter
      )}&search=${encodeURIComponent(search)}`;
      const res = await apiClient.get<{ transactions: TransactionRecord[] }>(
        `/api/merchant/transactions${qs}`,
        token
      );
      setTxns(res.transactions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load transactions.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery, statusFilter, providerFilter, methodFilter, search, refreshTrigger]);

  useEffect(() => {
    load();
  }, [load]);

  const inspectTransaction = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await apiClient.get<{
        transaction: TransactionRecord;
        routingTrace: RoutingDecisionTrace | null;
        attempts: PaymentAttemptRecord[];
        refunds: RefundRecord[];
      }>(`/api/merchant/transactions/${id}${merchantIdQuery}`, token);
      setSelectedDetail(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to inspect transaction.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExportCsv = async () => {
    if (!token) return;
    const sep = merchantIdQuery ? '&' : '?';
    await downloadWithAuth(
      `/api/merchant/reports/export${merchantIdQuery}${sep}format=csv`,
      'quickpay-sandbox-transactions.csv',
      token
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">Transactions</h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Inspect sandbox payment intents, adapter attempts, and routing explanations
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 text-xs font-medium border border-[#E4E1D6] bg-[#FCFCF9] text-[#171B18] hover:border-[#0F2A1E] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          {canWritePayments && (
            <button
              type="button"
              onClick={onOpenNewPayment}
              className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Sandbox Payment</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-3.5 h-3.5 text-[#5E6760] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order ref, txn ID, customer ref..."
            aria-label="Search transactions"
            className="w-full pl-9 pr-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
        >
          <option value="all">All Statuses</option>
          <option value="captured">Captured</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
          <option value="partially_refunded">Partially Refunded</option>
        </select>
        <select
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          aria-label="Filter by provider"
          className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
        >
          <option value="all">All Providers</option>
          <option value="razorpay">Razorpay</option>
          <option value="payu">PayU</option>
          <option value="cashfree">Cashfree</option>
          <option value="stripe">Stripe</option>
        </select>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          aria-label="Filter by method"
          className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
        >
          <option value="all">All Methods</option>
          <option value="upi">UPI</option>
          <option value="card">Card</option>
          <option value="netbanking">Netbanking</option>
          <option value="wallet">Wallet</option>
        </select>
      </div>

      {loading ? (
        <LoadingState label="Querying merchant transactions..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : txns.length === 0 ? (
        <EmptyState
          title="No matching transactions"
          description="Try clearing filters or simulate a new sandbox payment."
          actionLabel={canWritePayments ? 'Create Sandbox Payment' : undefined}
          onAction={canWritePayments ? onOpenNewPayment : undefined}
        />
      ) : (
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
                <th className="py-3 px-4 font-medium">Order / Txn ID</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium">Method</th>
                <th className="py-3 px-4 font-medium text-right">Amount</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Routing Decision</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFE8]">
              {txns.map((t) => (
                <tr key={t.id} className="hover:bg-[#F9F8F4]">
                  <td className="py-3 px-4">
                    <p className="font-mono text-xs text-[#171B18]">{t.orderRef}</p>
                    <p className="font-mono text-[11px] text-[#5E6760]">{t.id}</p>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#3A423C]">{t.customerRef}</td>
                  <td className="py-3 px-4 text-xs font-medium text-[#171B18]">
                    {formatProviderName(t.providerCode)}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#3A423C]">
                    {formatMethodLabel(t.paymentMethod)}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-right tabular-nums text-[#171B18]">
                    {formatMinorCurrency(t.amountMinor, t.currency)}
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={t.status} />
                  </td>
                  <td className="py-3 px-4 text-xs text-[#5E6760] max-w-xs truncate">
                    {t.routingExplanation}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => inspectTransaction(t.id)}
                      className="text-xs font-medium text-[#0F2A1E] underline underline-offset-4 whitespace-nowrap"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalPanel
        open={Boolean(selectedDetail) || detailLoading}
        onClose={() => setSelectedDetail(null)}
        title={selectedDetail ? `Transaction ${selectedDetail.transaction.id}` : 'Loading Trace...'}
        subtitle={
          selectedDetail
            ? `${selectedDetail.transaction.orderRef} · ${formatMinorCurrency(
                selectedDetail.transaction.amountMinor,
                selectedDetail.transaction.currency
              )}`
            : undefined
        }
      >
        {detailLoading || !selectedDetail ? (
          <LoadingState label="Loading routing trace and attempts..." />
        ) : (
          <div className="space-y-6 text-xs">
            <div className="grid grid-cols-2 gap-4 border border-[#E4E1D6] bg-[#F9F8F4] p-4">
              <div>
                <p className="text-[#5E6760]">Status</p>
                <div className="mt-1">
                  <StatusText status={selectedDetail.transaction.status} />
                </div>
              </div>
              <div>
                <p className="text-[#5E6760]">Selected Adapter</p>
                <p className="font-medium text-[#171B18] mt-1">
                  {formatProviderName(selectedDetail.transaction.providerCode)} (
                  {selectedDetail.transaction.providerTxnId})
                </p>
              </div>
              <div>
                <p className="text-[#5E6760]">Estimated Fee</p>
                <p className="font-mono text-[#171B18] tabular-nums mt-1">
                  {formatMinorCurrency(
                    selectedDetail.transaction.feeMinor,
                    selectedDetail.transaction.currency
                  )}
                </p>
              </div>
              <div>
                <p className="text-[#5E6760]">Net Receivable</p>
                <p className="font-mono text-[#171B18] tabular-nums mt-1">
                  {formatMinorCurrency(
                    selectedDetail.transaction.netAmountMinor,
                    selectedDetail.transaction.currency
                  )}
                </p>
              </div>
            </div>

            <div>
              <p className="font-display font-semibold text-sm text-[#171B18] mb-2">
                Explainable Routing Decision
              </p>
              <p className="text-[#3A423C] leading-relaxed bg-[#F1EFE8] p-3">
                {selectedDetail.transaction.routingExplanation}
              </p>
              {selectedDetail.routingTrace?.candidates && (
                <div className="mt-3 border border-[#E4E1D6] divide-y divide-[#F1EFE8]">
                  {selectedDetail.routingTrace.candidates.map((c) => (
                    <div key={c.providerCode} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-[#171B18]">{c.displayLabel}</span>
                        <p className="text-[11px] text-[#5E6760]">{c.reason}</p>
                      </div>
                      <span className="font-mono text-[11px] text-[#3A423C] tabular-nums shrink-0">
                        {c.eligible ? `Eligible · ${c.feeBps} bps` : 'Excluded'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="font-display font-semibold text-sm text-[#171B18] mb-2">
                Payment Attempts ({selectedDetail.attempts.length})
              </p>
              <div className="border border-[#E4E1D6] divide-y divide-[#F1EFE8]">
                {selectedDetail.attempts.map((a) => (
                  <div key={a.id} className="p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-medium text-[#171B18]">
                        Attempt #{a.attemptNumber} · {formatProviderName(a.providerCode)}
                      </span>
                      <StatusText status={a.status} />
                    </div>
                    <p className="text-[#5E6760]">{a.routingDecision}</p>
                    <p className="font-mono text-[11px] text-[#5E6760]">
                      Ref: {a.providerRef} · Latency: {a.latencyMs}ms
                      {a.errorCode ? ` · Error: ${a.errorCode}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </ModalPanel>
    </div>
  );
}

export function NewSandboxPaymentModal({
  open,
  onClose,
  merchantIdQuery,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  merchantIdQuery: string;
  onCreated: () => void;
}) {
  const { token } = useAuth();
  const [amountMajor, setAmountMajor] = useState('2499');
  const [currency, setCurrency] = useState<'INR' | 'USD' | 'EUR' | 'GBP'>('INR');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [customerRef, setCustomerRef] = useState('cust_sandbox_01');
  const [orderRef, setOrderRef] = useState(`ORD-${Math.floor(1000 + Math.random() * 9000)}`);
  const [idempotencyKey, setIdempotencyKey] = useState(`idem_${Date.now()}`);
  const [simulateOutcome, setSimulateOutcome] = useState<'auto' | 'succeed' | 'fail' | 'timeout'>('auto');
  const [simulatePrimaryFail, setSimulatePrimaryFail] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResultMsg(null);
    setSubmitting(true);

    const amountMinor = Math.round(Number(amountMajor) * 100);
    if (!Number.isFinite(amountMinor) || amountMinor < 100) {
      setError('Enter an amount of at least 1.00.');
      setSubmitting(false);
      return;
    }

    try {
      const res = await apiClient.post<{
        idempotentReplay: boolean;
        status: string;
        transaction: TransactionRecord | null;
        routingTrace: RoutingDecisionTrace;
      }>(
        `/api/merchant/payments${merchantIdQuery}`,
        {
          idempotencyKey,
          amountMinor,
          currency,
          paymentMethod,
          customerRef,
          orderRef,
          simulateOutcome,
          simulatePrimaryFail,
        },
        token
      );
      const replayTag = res.idempotentReplay ? ' (Idempotent Replay)' : '';
      setResultMsg(
        `Status: ${res.status}${replayTag} · ${res.routingTrace.summary}`
      );
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Payment simulation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPanel
      open={open}
      onClose={onClose}
      title="Execute Sandbox Payment Lifecycle"
      subtitle="Creates an idempotent payment intent, runs deterministic routing, and records adapter attempts."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
        {resultMsg && <FeedbackBanner type="success" message={resultMsg} />}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="sp-amount" className="block text-xs font-medium text-[#3A423C] mb-1">
              Amount ({currency}) *
            </label>
            <input
              id="sp-amount"
              type="number"
              step="0.01"
              min="1"
              required
              value={amountMajor}
              onChange={(e) => setAmountMajor(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label htmlFor="sp-currency" className="block text-xs font-medium text-[#3A423C] mb-1">
              Currency
            </label>
            <select
              id="sp-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'INR' | 'USD' | 'EUR' | 'GBP')}
              className="w-full px-3 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              <option value="INR">INR</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="sp-method" className="block text-xs font-medium text-[#3A423C] mb-1">
              Payment Method
            </label>
            <select
              id="sp-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              className="w-full px-3 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              <option value="upi">UPI</option>
              <option value="card">Card (No PAN/CVV stored)</option>
              <option value="netbanking">Netbanking</option>
              <option value="wallet">Wallet</option>
            </select>
          </div>
          <div>
            <label htmlFor="sp-outcome" className="block text-xs font-medium text-[#3A423C] mb-1">
              Adapter Simulation Mode
            </label>
            <select
              id="sp-outcome"
              value={simulateOutcome}
              onChange={(e) =>
                setSimulateOutcome(e.target.value as 'auto' | 'succeed' | 'fail' | 'timeout')
              }
              className="w-full px-3 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              <option value="auto">Auto (Operational Succeeds)</option>
              <option value="succeed">Force Succeed</option>
              <option value="fail">Force Decline</option>
              <option value="timeout">Simulate Primary Timeout</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="sp-order" className="block text-xs font-medium text-[#3A423C] mb-1">
              Order Reference
            </label>
            <input
              id="sp-order"
              required
              value={orderRef}
              onChange={(e) => setOrderRef(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label htmlFor="sp-cust" className="block text-xs font-medium text-[#3A423C] mb-1">
              Customer Reference
            </label>
            <input
              id="sp-cust"
              required
              value={customerRef}
              onChange={(e) => setCustomerRef(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="sp-idem" className="block text-xs font-medium text-[#3A423C] mb-1">
            Idempotency Key (re-submit same key to test replay safety)
          </label>
          <div className="flex gap-2">
            <input
              id="sp-idem"
              required
              value={idempotencyKey}
              onChange={(e) => setIdempotencyKey(e.target.value)}
              className="flex-1 px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
            <button
              type="button"
              onClick={() => {
                setIdempotencyKey(`idem_${Date.now()}`);
                setOrderRef(`ORD-${Math.floor(1000 + Math.random() * 9000)}`);
              }}
              className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F1EFE8]"
            >
              New Key
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#3A423C]">
          <input
            type="checkbox"
            checked={simulatePrimaryFail}
            onChange={(e) => setSimulatePrimaryFail(e.target.checked)}
            className="accent-[#0F2A1E]"
          />
          <span>Simulate Attempt #1 failure to demonstrate automatic fallback provider</span>
        </label>

        <div className="pt-2 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium border border-[#E4E1D6]"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] disabled:opacity-60"
          >
            {submitting ? 'Executing...' : 'Execute Sandbox Payment'}
          </button>
        </div>
      </form>
    </ModalPanel>
  );
}
