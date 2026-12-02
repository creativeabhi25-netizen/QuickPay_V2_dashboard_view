import React, { useCallback, useEffect, useState } from 'react';
import { Download, Play, Plus } from 'lucide-react';
import { ApiError, apiClient, downloadWithAuth } from '../../lib/api.ts';
import {
  formatDateTime,
  formatMinorCurrency,
  formatProviderName,
  formatShortDate,
} from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  ReconciliationRecord,
  RefundRecord,
  SettlementRecord,
  TransactionRecord,
} from '../../shared/types.ts';
import {
  EmptyState,
  ErrorState,
  FeedbackBanner,
  LoadingState,
  ModalPanel,
  StatusText,
} from '../../components/ui/Primitives.tsx';

export function RefundsView({
  merchantIdQuery,
  canRefund,
}: {
  merchantIdQuery: string;
  canRefund: boolean;
}) {
  const { token } = useAuth();
  const [refunds, setRefunds] = useState<Array<RefundRecord & { orderRef?: string; txnAmountMinor?: number }>>([]);
  const [eligibleTxns, setEligibleTxns] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showNew, setShowNew] = useState(false);
  const [txnId, setTxnId] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [reason, setReason] = useState('Customer requested cancellation');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [refRes, txnRes] = await Promise.all([
        apiClient.get<{ refunds: Array<RefundRecord & { orderRef?: string; txnAmountMinor?: number }> }>(
          `/api/merchant/refunds${merchantIdQuery}`,
          token
        ),
        apiClient.get<{ transactions: TransactionRecord[] }>(
          `/api/merchant/transactions${merchantIdQuery}${merchantIdQuery ? '&' : '?'}status=captured`,
          token
        ),
      ]);
      setRefunds(refRes.refunds);
      setEligibleTxns(txnRes.transactions);
      if (txnRes.transactions.length > 0 && !txnId) {
        setTxnId(txnRes.transactions[0].id);
        setAmountMajor((txnRes.transactions[0].amountMinor / 100).toFixed(2));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load refunds.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiClient.post<{ id: string; status: string }>(
        `/api/merchant/refunds${merchantIdQuery}`,
        {
          transactionId: txnId,
          amountMinor: Math.round(Number(amountMajor) * 100),
          reason,
        },
        token
      );
      setShowNew(false);
      setFeedback(`Refund ${res.id} processed (${res.status}).`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Refund failed.');
    }
  };

  if (loading) return <LoadingState label="Loading sandbox refunds..." />;
  if (error && refunds.length === 0) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">Refunds</h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Initiate full or partial sandbox refunds against captured transactions
          </p>
        </div>
        {canRefund && eligibleTxns.length > 0 && (
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Initiate Sandbox Refund</span>
          </button>
        )}
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      {refunds.length === 0 ? (
        <EmptyState
          title="No refunds initiated"
          description="Refunds processed via sandbox adapters will appear here with provider refund references."
          actionLabel={canRefund && eligibleTxns.length > 0 ? 'Initiate Sandbox Refund' : undefined}
          onAction={() => setShowNew(true)}
        />
      ) : (
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
                <th className="py-3 px-4 font-medium">Refund ID</th>
                <th className="py-3 px-4 font-medium">Transaction / Order</th>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium text-right">Amount</th>
                <th className="py-3 px-4 font-medium">Reason</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFE8]">
              {refunds.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-4 font-mono text-xs text-[#171B18]">{r.id}</td>
                  <td className="py-3 px-4">
                    <p className="font-mono text-xs text-[#171B18]">{r.orderRef ?? r.transactionId}</p>
                    <p className="font-mono text-[11px] text-[#5E6760]">{r.transactionId}</p>
                  </td>
                  <td className="py-3 px-4 text-xs">{formatProviderName(r.providerCode)}</td>
                  <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">
                    {formatMinorCurrency(r.amountMinor, r.currency)}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#3A423C]">{r.reason}</td>
                  <td className="py-3 px-4">
                    <StatusText status={r.status} />
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#5E6760] tabular-nums">
                    {formatDateTime(r.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalPanel
        open={showNew}
        onClose={() => setShowNew(false)}
        title="Initiate Sandbox Refund"
        subtitle="Executes refund simulation via the original payment provider adapter."
      >
        <form onSubmit={handleCreateRefund} className="space-y-4">
          <div>
            <label htmlFor="rf-txn" className="block text-xs font-medium text-[#3A423C] mb-1">
              Captured Transaction
            </label>
            <select
              id="rf-txn"
              value={txnId}
              onChange={(e) => {
                setTxnId(e.target.value);
                const found = eligibleTxns.find((t) => t.id === e.target.value);
                if (found) setAmountMajor((found.amountMinor / 100).toFixed(2));
              }}
              className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              {eligibleTxns.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.orderRef} · {formatProviderName(t.providerCode)} ·{' '}
                  {formatMinorCurrency(t.amountMinor, t.currency)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rf-amt" className="block text-xs font-medium text-[#3A423C] mb-1">
              Refund Amount (Major)
            </label>
            <input
              id="rf-amt"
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
            <label htmlFor="rf-reason" className="block text-xs font-medium text-[#3A423C] mb-1">
              Reason
            </label>
            <input
              id="rf-reason"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div className="pt-2 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="px-4 py-2 text-xs border border-[#E4E1D6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
            >
              Submit Refund
            </button>
          </div>
        </form>
      </ModalPanel>
    </div>
  );
}

export function SettlementsView({
  merchantIdQuery,
  canRunBatch,
}: {
  merchantIdQuery: string;
  canRunBatch: boolean;
}) {
  const { token } = useAuth();
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ settlements: SettlementRecord[] }>(
        `/api/merchant/settlements${merchantIdQuery}`,
        token
      );
      setSettlements(res.settlements);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load settlements.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const runBatch = async () => {
    setFeedback(null);
    try {
      const res = await apiClient.post<{ message: string }>(
        `/api/merchant/settlements/run${merchantIdQuery}`,
        {},
        token
      );
      setFeedback(res.message);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to simulate settlement batch.');
    }
  };

  if (loading) return <LoadingState label="Loading sandbox settlements..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">Settlements</h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Sandbox Settlement Visibility · Gross volume, fee deductions, net payout, and UTR
            references
          </p>
        </div>
        {canRunBatch && (
          <button
            type="button"
            onClick={runBatch}
            className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] inline-flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Simulate Settlement Batch</span>
          </button>
        )}
      </div>

      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-4 font-medium">Settlement Ref</th>
              <th className="py-3 px-4 font-medium">Provider</th>
              <th className="py-3 px-4 font-medium text-right">Txns</th>
              <th className="py-3 px-4 font-medium text-right">Gross</th>
              <th className="py-3 px-4 font-medium text-right">Fees</th>
              <th className="py-3 px-4 font-medium text-right">Net Settled</th>
              <th className="py-3 px-4 font-medium">UTR Ref</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {settlements.map((s) => (
              <tr key={s.id}>
                <td className="py-3 px-4 font-mono text-xs text-[#171B18]">{s.settlementRef}</td>
                <td className="py-3 px-4 text-xs">{formatProviderName(s.providerCode)}</td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">{s.txnCount}</td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">
                  {formatMinorCurrency(s.grossAmountMinor, s.currency)}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums text-[#5E6760]">
                  {formatMinorCurrency(s.feeMinor, s.currency)}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums font-medium text-[#0F2A1E]">
                  {formatMinorCurrency(s.netAmountMinor, s.currency)}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-[#3A423C]">{s.utrRef}</td>
                <td className="py-3 px-4">
                  <StatusText status={s.status} />
                </td>
                <td className="py-3 px-4 font-mono text-xs text-[#5E6760] tabular-nums">
                  {formatShortDate(s.settlementDate)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ReconciliationView({ merchantIdQuery }: { merchantIdQuery: string }) {
  const { token } = useAuth();
  const [records, setRecords] = useState<
    Array<ReconciliationRecord & { orderRef?: string; settlementRef?: string | null }>
  >([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{
        records: Array<ReconciliationRecord & { orderRef?: string; settlementRef?: string | null }>;
      }>(`/api/merchant/reconciliation${merchantIdQuery}`, token);
      setRecords(res.records);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load reconciliation records.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading reconciliation ledger..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const visible =
    filter === 'all' ? records : records.filter((r) => r.matchStatus === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">Reconciliation</h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Transaction-to-settlement matching and fee variance inspection (Sandbox Demo)
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F1EFE8] border border-[#E4E1D6]">
          {['all', 'matched', 'pending', 'variance'].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                filter === f ? 'bg-[#FCFCF9] text-[#0F2A1E]' : 'text-[#5E6760] hover:text-[#171B18]'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-4 font-medium">Order / Txn</th>
              <th className="py-3 px-4 font-medium">Provider</th>
              <th className="py-3 px-4 font-medium">Settlement Ref</th>
              <th className="py-3 px-4 font-medium text-right">Expected Net</th>
              <th className="py-3 px-4 font-medium text-right">Settled</th>
              <th className="py-3 px-4 font-medium text-right">Variance</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {visible.map((r) => (
              <tr key={r.id}>
                <td className="py-3 px-4 font-mono text-xs">{r.orderRef ?? r.transactionId}</td>
                <td className="py-3 px-4 text-xs">{formatProviderName(r.providerCode)}</td>
                <td className="py-3 px-4 font-mono text-xs text-[#5E6760]">
                  {r.settlementRef ?? 'Unbatched'}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">
                  {formatMinorCurrency(r.expectedAmountMinor)}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">
                  {formatMinorCurrency(r.settledAmountMinor)}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">
                  {formatMinorCurrency(r.varianceMinor)}
                </td>
                <td className="py-3 px-4">
                  <StatusText status={r.matchStatus} />
                </td>
                <td className="py-3 px-4 text-xs text-[#5E6760]">{r.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ReportsView({ merchantIdQuery }: { merchantIdQuery: string }) {
  const { token } = useAuth();
  const [downloading, setDownloading] = useState(false);

  const exportFile = async (format: 'csv' | 'json') => {
    if (!token) return;
    setDownloading(true);
    try {
      const sep = merchantIdQuery ? '&' : '?';
      await downloadWithAuth(
        `/api/merchant/reports/export${merchantIdQuery}${sep}format=${format}`,
        `quickpay-sandbox-ledger.${format}`,
        token
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">Reports & Analytics</h1>
        <p className="text-xs text-[#5E6760] mt-1">
          Export sandbox transaction ledgers with formula-injection protection and deterministic
          audit metadata
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 flex flex-col justify-between">
          <div>
            <p className="font-mono text-xs text-[#5E6760]">CSV Ledger Export</p>
            <h2 className="font-display text-lg font-semibold text-[#171B18] mt-1">
              Merchant Transactions & Fee Breakdown
            </h2>
            <p className="text-sm text-[#3A423C] mt-2">
              Exports order references, selected adapter, gross amount, estimated bps fee, net
              receivable, and provider transaction IDs for spreadsheet reconciliation.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading}
            onClick={() => exportFile('csv')}
            className="mt-6 px-4 py-2.5 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] inline-flex items-center justify-center gap-2 w-fit"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download CSV Report</span>
          </button>
        </div>

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 flex flex-col justify-between">
          <div>
            <p className="font-mono text-xs text-[#5E6760]">JSON Structured Export</p>
            <h2 className="font-display text-lg font-semibold text-[#171B18] mt-1">
              Programmatic Audit & Routing Feed
            </h2>
            <p className="text-sm text-[#3A423C] mt-2">
              Structured JSON snapshot containing transaction records and deterministic routing
              explanations for engineering and compliance review.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading}
            onClick={() => exportFile('json')}
            className="mt-6 px-4 py-2.5 text-xs font-semibold border border-[#0F2A1E] text-[#0F2A1E] hover:bg-[#0F2A1E] hover:text-[#F9F8F4] transition-colors inline-flex items-center justify-center gap-2 w-fit"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download JSON Feed</span>
          </button>
        </div>
      </div>
    </div>
  );
}
