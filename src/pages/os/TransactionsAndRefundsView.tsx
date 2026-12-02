import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, RotateCcw, Search } from 'lucide-react';
import { useQuickPayOs } from '../../os/QuickPayOsContext.tsx';
import { ALL_PROVIDERS } from '../../os/adapters/providerAdapters.ts';
import {
  formatDateTimeIST,
  formatInrPaise,
  triggerCsvDownload,
} from '../../os/formatters.ts';
import type {
  DemoTransaction,
  PaymentMethod,
  PaymentStatus,
  ProviderName,
} from '../../os/types.ts';
import {
  DemoMoneyStrip,
  OsButton,
  OsCard,
  OsDrawer,
  OsInput,
  OsSelect,
  OsStatusTag,
} from '../../components/os/OsPrimitives.tsx';

const PAGE_SIZE = 25;

export const TransactionsView: React.FC<{
  onJumpToRefund?: (transactionId: string) => void;
}> = ({ onJumpToRefund }) => {
  const { state } = useQuickPayOs();
  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState<ProviderName | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | 'ALL'>('ALL');
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | 'ALL'>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [selectedTxn, setSelectedTxn] = useState<DemoTransaction | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.transactions.filter((t) => {
      if (q) {
        const hit =
          t.txnid.toLowerCase().includes(q) ||
          t.orderId.toLowerCase().includes(q) ||
          t.customerName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (providerFilter !== 'ALL' && t.provider !== providerFilter) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (methodFilter !== 'ALL' && t.method !== methodFilter) return false;
      const day = t.createdAt.slice(0, 10);
      if (fromDate && day < fromDate) return false;
      if (toDate && day > toDate) return false;
      return true;
    });
  }, [state.transactions, search, providerFilter, statusFilter, methodFilter, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const exportCsv = () => {
    triggerCsvDownload(
      `quickpay-transactions-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Transaction ID',
        'Order ID',
        'Customer',
        'Provider',
        'Method',
        'Amount (INR)',
        'Status',
        'Settlement Status',
        'Funding Mode',
        'Refunded (INR)',
        'Created At (IST)',
      ],
      filtered.map((t) => [
        t.txnid,
        t.orderId,
        t.customerName,
        t.provider,
        t.method,
        (t.amountPaise / 100).toFixed(2),
        t.status,
        t.settlementStatus,
        t.fundingMode,
        (t.refundedPaise / 100).toFixed(2),
        formatDateTimeIST(t.createdAt),
      ])
    );
  };

  return (
    <div className="space-y-5">
      <DemoMoneyStrip />

      {/* Search & Filters */}
      <OsCard className="p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search className="h-3.5 w-3.5 text-[#758198] absolute left-3 top-1/2 -translate-y-1/2" />
            <OsInput
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Txn ID, Order ID, or Customer..."
              className="pl-8"
              aria-label="Search transactions"
            />
          </div>

          <OsSelect
            value={providerFilter}
            onChange={(e) => {
              setProviderFilter(e.target.value as ProviderName | 'ALL');
              setPage(1);
            }}
            aria-label="Filter by provider"
          >
            <option value="ALL">All Providers</option>
            {ALL_PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </OsSelect>

          <OsSelect
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as PaymentStatus | 'ALL');
              setPage(1);
            }}
            aria-label="Filter by status"
          >
            <option value="ALL">All Statuses</option>
            <option value="Successful">Successful</option>
            <option value="Failed">Failed</option>
            <option value="Pending">Pending</option>
            <option value="Processing">Processing</option>
          </OsSelect>

          <OsSelect
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value as PaymentMethod | 'ALL');
              setPage(1);
            }}
            aria-label="Filter by method"
          >
            <option value="ALL">All Methods</option>
            <option value="UPI">UPI</option>
            <option value="Credit Card">Credit Card</option>
            <option value="Debit Card">Debit Card</option>
            <option value="Net Banking">Net Banking</option>
            <option value="Wallet">Wallet</option>
          </OsSelect>

          <OsButton variant="secondary" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export CSV ({filtered.length.toLocaleString('en-IN')})
          </OsButton>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#758198]">
          <div className="flex flex-wrap items-center gap-2">
            <span>Date Range:</span>
            <OsInput
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="w-auto h-8 text-xs"
              aria-label="From date"
            />
            <span>to</span>
            <OsInput
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-auto h-8 text-xs"
              aria-label="To date"
            />
            {(search || providerFilter !== 'ALL' || statusFilter !== 'ALL' || methodFilter !== 'ALL' || fromDate || toDate) && (
              <OsButton
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSearch('');
                  setProviderFilter('ALL');
                  setStatusFilter('ALL');
                  setMethodFilter('ALL');
                  setFromDate('');
                  setToDate('');
                  setPage(1);
                }}
              >
                Clear Filters
              </OsButton>
            )}
          </div>
          <div className="font-mono tabular-nums">
            Showing {filtered.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filtered.length)} of{' '}
            {filtered.length.toLocaleString('en-IN')} simulated transactions
          </div>
        </div>
      </OsCard>

      {/* Transactions Table */}
      <OsCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] font-semibold uppercase tracking-wide text-[#758198]">
              <tr>
                <th className="px-4 py-3">Txn ID / Order ID</th>
                <th className="px-4 py-3">Date (IST)</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Settlement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#758198]">
                    No simulated transactions match the current filters.
                  </td>
                </tr>
              ) : (
                pageRows.map((txn) => (
                  <tr
                    key={txn.id}
                    onClick={() => setSelectedTxn(txn)}
                    className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-[#0B1F44]">{txn.txnid}</div>
                      <div className="font-mono text-[11px] text-[#758198]">{txn.orderId}</div>
                    </td>
                    <td className="px-4 py-3 text-[#758198] whitespace-nowrap">
                      {formatDateTimeIST(txn.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-[#17243B]">
                      <div>{txn.customerName}</div>
                      {txn.fundingMode === 'wallet' && (
                        <span className="text-[10px] font-medium text-[#12B8A6]">
                          Wallet-Funded (Demo)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#17243B]">{txn.provider}</td>
                    <td className="px-4 py-3 text-[#758198]">{txn.method}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#0B1F44] tabular-nums">
                      {formatInrPaise(txn.amountPaise)}
                    </td>
                    <td className="px-4 py-3">
                      <OsStatusTag label={txn.status} />
                    </td>
                    <td className="px-4 py-3">
                      <OsStatusTag label={txn.settlementStatus} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs">
          <div className="text-[#758198]">
            Page {safePage} of {totalPages}
          </div>
          <div className="flex items-center gap-2">
            <OsButton
              size="sm"
              variant="secondary"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </OsButton>
            <OsButton
              size="sm"
              variant="secondary"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </OsButton>
          </div>
        </div>
      </OsCard>

      {/* Transaction Detail Drawer */}
      <OsDrawer
        open={Boolean(selectedTxn)}
        onClose={() => setSelectedTxn(null)}
        title={selectedTxn ? `Transaction ${selectedTxn.txnid}` : ''}
        subtitle={selectedTxn?.orderId}
      >
        {selectedTxn && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              Simulated Demo Record — zero live bank or gateway processing occurred.
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-[#F3F6FB] p-4">
              <div>
                <div className="text-[#758198]">Amount (INR)</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-[#0B1F44] tabular-nums">
                  {formatInrPaise(selectedTxn.amountPaise)}
                </div>
              </div>
              <div>
                <div className="text-[#758198]">Status</div>
                <div className="mt-1">
                  <OsStatusTag label={selectedTxn.status} />
                </div>
              </div>
              <div>
                <div className="text-[#758198]">Provider</div>
                <div className="mt-0.5 font-semibold">{selectedTxn.provider} (Mock)</div>
              </div>
              <div>
                <div className="text-[#758198]">Payment Method</div>
                <div className="mt-0.5 font-semibold">{selectedTxn.method}</div>
              </div>
              <div>
                <div className="text-[#758198]">Funding Mode</div>
                <div className="mt-0.5 font-mono">{selectedTxn.fundingMode}</div>
              </div>
              <div>
                <div className="text-[#758198]">Refunded So Far</div>
                <div className="mt-0.5 font-mono tabular-nums">
                  {formatInrPaise(selectedTxn.refundedPaise)}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[#758198]">Created At (IST)</div>
                <div className="mt-0.5 font-mono">{formatDateTimeIST(selectedTxn.createdAt)}</div>
              </div>
              <div className="col-span-2">
                <div className="text-[#758198]">Idempotency Key</div>
                <div className="mt-0.5 font-mono break-all text-[#17243B]">
                  {selectedTxn.idempotencyKey}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[#758198]">Description</div>
                <div className="mt-0.5 text-[#17243B]">{selectedTxn.description}</div>
              </div>
              {selectedTxn.failureReason && (
                <div className="col-span-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
                  Failure Reason: {selectedTxn.failureReason}
                </div>
              )}
            </div>

            {selectedTxn.status === 'Successful' &&
              selectedTxn.amountPaise > selectedTxn.refundedPaise &&
              onJumpToRefund && (
                <OsButton
                  variant="primary"
                  onClick={() => {
                    const id = selectedTxn.id;
                    setSelectedTxn(null);
                    onJumpToRefund(id);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Simulate Refund for This Transaction
                </OsButton>
              )}
          </div>
        )}
      </OsDrawer>
    </div>
  );
};

export const RefundsView: React.FC<{
  preselectedTxnId?: string | null;
}> = ({ preselectedTxnId }) => {
  const { state, handleSimulateRefund } = useQuickPayOs();

  const refundableTxns = useMemo(
    () =>
      state.transactions
        .filter((t) => t.status === 'Successful' && t.amountPaise > t.refundedPaise)
        .slice(0, 120),
    [state.transactions]
  );

  const [selectedTxnId, setSelectedTxnId] = useState<string>(() => {
    if (preselectedTxnId) return preselectedTxnId;
    const walletFirst = refundableTxns.find((t) => t.fundingMode === 'wallet');
    return walletFirst?.id ?? refundableTxns[0]?.id ?? '';
  });

  const activeTxn =
    refundableTxns.find((t) => t.id === selectedTxnId) ??
    refundableTxns[0] ??
    null;

  const remainingInr = activeTxn
    ? ((activeTxn.amountPaise - activeTxn.refundedPaise) / 100).toFixed(2)
    : '0.00';

  const [amountInrStr, setAmountInrStr] = useState(remainingInr);
  const [reason, setReason] = useState('Customer requested simulated demo refund');
  const [forceStatus, setForceStatus] = useState<'Successful' | 'Processing' | 'Requested' | 'Failed'>('Successful');
  const [formError, setFormError] = useState<string | null>(null);
  const [onlyWalletTxns, setOnlyWalletTxns] = useState(false);

  const displayedCandidates = useMemo(
    () =>
      onlyWalletTxns
        ? refundableTxns.filter((t) => t.fundingMode === 'wallet')
        : refundableTxns,
    [refundableTxns, onlyWalletTxns]
  );

  const onSelectTxn = (id: string) => {
    setSelectedTxnId(id);
    const found = refundableTxns.find((t) => t.id === id);
    if (found) {
      setAmountInrStr(((found.amountPaise - found.refundedPaise) / 100).toFixed(2));
    }
    setFormError(null);
  };

  const submitRefund = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!activeTxn) {
      setFormError('Select a refundable successful transaction.');
      return;
    }
    const amt = Number(amountInrStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Enter a valid positive refund amount.');
      return;
    }
    const res = handleSimulateRefund({
      transactionId: activeTxn.id,
      amountInr: amt,
      reason,
      forceStatus,
    });
    if (!res.ok) {
      setFormError(res.error ?? 'Refund rejected.');
      return;
    }
    if (res.refund) {
      const updatedRemaining = Math.max(
        0,
        activeTxn.amountPaise - activeTxn.refundedPaise - Math.round(amt * 100)
      );
      setAmountInrStr((updatedRemaining / 100).toFixed(2));
    }
  };

  const exportCsv = () => {
    triggerCsvDownload(
      `quickpay-refunds-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Refund Ref',
        'Txn ID',
        'Provider',
        'Funding Mode',
        'Amount (INR)',
        'Status',
        'Reason',
        'Created At (IST)',
      ],
      state.refunds.map((r) => [
        r.refundRef,
        r.txnid,
        r.provider,
        r.fundingMode,
        (r.amountPaise / 100).toFixed(2),
        r.status,
        r.reason,
        formatDateTimeIST(r.createdAt),
      ])
    );
  };

  return (
    <div className="space-y-6">
      <DemoMoneyStrip />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Simulate Refund Form */}
        <OsCard className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#17243B]">
                Issue Simulated Full / Partial Refund
              </h2>
              <p className="text-xs text-[#758198]">
                Wallet-funded refunds credit DEMO_REFUND_CREDIT back to the demo wallet.
              </p>
            </div>
            <label className="flex items-center gap-1.5 text-xs text-[#17243B] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyWalletTxns}
                onChange={(e) => setOnlyWalletTxns(e.target.checked)}
                className="rounded border-slate-300"
              />
              Wallet-funded only
            </label>
          </div>

          <form onSubmit={submitRefund} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#17243B] mb-1">
                Target Successful Transaction
              </label>
              <OsSelect
                value={activeTxn?.id ?? ''}
                onChange={(e) => onSelectTxn(e.target.value)}
                className="w-full"
              >
                {displayedCandidates.length === 0 ? (
                  <option value="">No refundable transactions found</option>
                ) : (
                  displayedCandidates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.txnid} · {t.provider} · {formatInrPaise(t.amountPaise - t.refundedPaise)} left
                      {t.fundingMode === 'wallet' ? ' [Wallet]' : ''}
                    </option>
                  ))
                )}
              </OsSelect>
            </div>

            {activeTxn && (
              <div className="rounded-lg border border-slate-200 bg-[#F3F6FB] p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#758198]">Original Amount</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatInrPaise(activeTxn.amountPaise)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#758198]">Already Refunded</span>
                  <span className="font-mono tabular-nums">
                    {formatInrPaise(activeTxn.refundedPaise)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-[#0B1F44]">
                  <span>Remaining Refundable</span>
                  <span className="font-mono tabular-nums">
                    {formatInrPaise(activeTxn.amountPaise - activeTxn.refundedPaise)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#758198]">Funding Mode</span>
                  <span className="font-mono">{activeTxn.fundingMode}</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#17243B] mb-1">
                  Refund Amount (INR)
                </label>
                <OsInput
                  type="number"
                  step="any"
                  value={amountInrStr}
                  onChange={(e) => setAmountInrStr(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17243B] mb-1">
                  Simulated Outcome
                </label>
                <OsSelect
                  value={forceStatus}
                  onChange={(e) =>
                    setForceStatus(
                      e.target.value as 'Successful' | 'Processing' | 'Requested' | 'Failed'
                    )
                  }
                  className="w-full"
                >
                  <option value="Successful">Successful</option>
                  <option value="Processing">Processing</option>
                  <option value="Requested">Requested</option>
                  <option value="Failed">Failed</option>
                </OsSelect>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#17243B] mb-1">
                Refund Reason
              </label>
              <OsInput
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={160}
              />
            </div>

            {formError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {formError}
              </div>
            )}

            <OsButton
              type="submit"
              variant="primary"
              className="w-full"
              disabled={!activeTxn}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Process Simulated Refund
            </OsButton>
          </form>
        </OsCard>

        {/* Refund History Table */}
        <OsCard className="lg:col-span-7 overflow-hidden flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-[#17243B]">
                Simulated Refund History ({state.refunds.length})
              </h2>
              <p className="text-xs text-[#758198]">
                Tracks Requested, Processing, Successful, and Failed simulated refunds.
              </p>
            </div>
            <OsButton size="sm" variant="secondary" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" />
              CSV
            </OsButton>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] font-semibold uppercase tracking-wide text-[#758198]">
                <tr>
                  <th className="px-4 py-3">Refund Ref / Txn</th>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.refunds.map((ref) => (
                  <tr key={ref.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-[#0B1F44]">{ref.refundRef}</div>
                      <div className="font-mono text-[11px] text-[#758198]">{ref.txnid}</div>
                    </td>
                    <td className="px-4 py-3 font-medium">{ref.provider}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">{ref.fundingMode}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {formatInrPaise(ref.amountPaise)}
                    </td>
                    <td className="px-4 py-3">
                      <OsStatusTag label={ref.status} />
                    </td>
                    <td className="px-4 py-3 text-[#758198] whitespace-nowrap">
                      {formatDateTimeIST(ref.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </OsCard>
      </div>
    </div>
  );
};
