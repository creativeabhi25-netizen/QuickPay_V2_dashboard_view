import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, Search } from 'lucide-react';
import { formatDateTimeShort, formatInrFromPaise } from '../../lib/formatInr.ts';
import {
  QpButton,
  QpCard,
  QpEmptyState,
  QpErrorState,
  QpInput,
  QpSelect,
  QpSkeletonRows,
  QpStatusBadge,
} from '../../components/ui/QuickPayPrimitives.tsx';
import { TransactionDetailDrawer } from './TransactionDetailDrawer.tsx';

interface PaymentRow {
  id: string;
  txnid: string;
  mihpayid: string | null;
  amountPaise: number;
  currency: string;
  method: string;
  status: string;
  provider: string;
  productInfo: string;
  customerName: string;
  customerEmail: string;
  createdAt: string;
}

interface PaymentsResponse {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  payments: PaymentRow[];
  error?: string;
}

export const PaymentsPage: React.FC = () => {
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [method, setMethod] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PaymentsResponse | null>(null);
  const [selectedTxnId, setSelectedTxnId] = useState<string | null>(null);

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', '20');
      if (query) params.set('q', query);
      if (status !== 'all') params.set('status', status);
      if (method !== 'all') params.set('method', method);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (minAmount) params.set('minAmount', minAmount);
      if (maxAmount) params.set('maxAmount', maxAmount);

      const res = await fetch(`/api/v1/payments?${params.toString()}`);
      const json = (await res.json()) as PaymentsResponse;
      if (!res.ok) {
        setError(json.error ?? 'Failed to load payments ledger.');
      } else {
        setData(json);
      }
    } catch {
      setError('Network error while querying payments.');
    } finally {
      setLoading(false);
    }
  }, [page, query, status, method, from, to, minAmount, maxAmount]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setQuery(searchInput.trim());
  };

  const resetFilters = () => {
    setSearchInput('');
    setQuery('');
    setStatus('all');
    setMethod('all');
    setFrom('');
    setTo('');
    setMinAmount('');
    setMaxAmount('');
    setPage(1);
  };

  const hasFilters =
    Boolean(query || from || to || minAmount || maxAmount) ||
    status !== 'all' ||
    method !== 'all';

  return (
    <div className="space-y-4">
      {/* Filter Card */}
      <QpCard className="p-4">
        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
            <QpInput
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search txnid, mihpayid, or customer"
              className="pl-9 font-mono text-xs"
              aria-label="Search by txnid, mihpayid, or customer"
            />
          </div>

          <div className="md:col-span-2">
            <QpSelect
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-full text-xs"
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              <option value="success">success</option>
              <option value="failed">failed</option>
              <option value="pending">pending</option>
              <option value="created">created</option>
              <option value="refunded">refunded</option>
              <option value="partially_refunded">partially_refunded</option>
              <option value="hash_mismatch">hash_mismatch</option>
            </QpSelect>
          </div>

          <div className="md:col-span-2">
            <QpSelect
              value={method}
              onChange={(e) => {
                setMethod(e.target.value);
                setPage(1);
              }}
              className="w-full text-xs"
              aria-label="Filter by payment method"
            >
              <option value="all">All methods</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="netbanking">Netbanking</option>
              <option value="wallet">Wallet</option>
            </QpSelect>
          </div>

          <div className="md:col-span-2">
            <QpInput
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              className="text-xs font-mono"
              aria-label="From date"
              title="From date"
            />
          </div>

          <div className="md:col-span-2">
            <QpInput
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              className="text-xs font-mono"
              aria-label="To date"
              title="To date"
            />
          </div>

          <div className="md:col-span-2">
            <QpInput
              type="number"
              min={0}
              placeholder="Min ₹"
              value={minAmount}
              onChange={(e) => {
                setMinAmount(e.target.value);
                setPage(1);
              }}
              className="text-xs font-mono"
              aria-label="Minimum amount INR"
            />
          </div>

          <div className="md:col-span-2">
            <QpInput
              type="number"
              min={0}
              placeholder="Max ₹"
              value={maxAmount}
              onChange={(e) => {
                setMaxAmount(e.target.value);
                setPage(1);
              }}
              className="text-xs font-mono"
              aria-label="Maximum amount INR"
            />
          </div>

          <div className="md:col-span-8 flex flex-wrap items-center justify-end gap-2">
            {hasFilters && (
              <QpButton type="button" variant="ghost" size="sm" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset filters
              </QpButton>
            )}
            <QpButton type="submit" variant="primary" size="sm">
              Apply search
            </QpButton>
          </div>
        </form>
      </QpCard>

      {/* Payments Table Card */}
      <QpCard>
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-3">
          <div className="text-xs font-medium text-[#475569]">
            {data ? (
              <>
                Showing{' '}
                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                  {data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1}–
                  {Math.min(data.page * data.pageSize, data.total)}
                </span>{' '}
                of{' '}
                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                  {data.total}
                </span>{' '}
                transactions
              </>
            ) : (
              'Loading payments ledger...'
            )}
          </div>
          <span className="text-[11px] text-[#64748B]">
            Click any row for timeline & JSON payload
          </span>
        </div>

        {loading && !data ? (
          <QpSkeletonRows rows={8} cols={7} />
        ) : error ? (
          <QpErrorState message={error} onRetry={fetchPayments} />
        ) : data && data.payments.length === 0 ? (
          <QpEmptyState
            title="No payments match your filters"
            description="Adjust your search query, date range, or amount thresholds."
            actionLabel={hasFilters ? 'Clear all filters' : undefined}
            onAction={hasFilters ? resetFilters : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-[#475569]">
                    <th className="px-4 py-2.5">Txn ID</th>
                    <th className="px-4 py-2.5">Mihpay ID</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Method</th>
                    <th className="px-4 py-2.5">Provider</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] text-xs">
                  {data?.payments.map((tx) => (
                    <tr
                      key={tx.id}
                      tabIndex={0}
                      onClick={() => setSelectedTxnId(tx.txnid)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedTxnId(tx.txnid);
                        }
                      }}
                      className="hover:bg-[#F8FAFC] focus-visible:bg-[#EEF2FF] cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 font-mono font-medium text-[#3B5BFF] whitespace-nowrap">
                        {tx.txnid}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#475569] whitespace-nowrap">
                        {tx.mihpayid ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#0F172A]">{tx.customerName}</div>
                        <div className="font-mono text-[11px] text-[#64748B] truncate max-w-[200px]">
                          {tx.customerEmail}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono uppercase text-[#475569]">
                        {tx.method}
                      </td>
                      <td className="px-4 py-3 text-[#475569] whitespace-nowrap">
                        {tx.provider === 'payu_sandbox' ? 'PayU Sandbox' : 'Mock Provider'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                        {formatInrFromPaise(tx.amountPaise)}
                      </td>
                      <td className="px-4 py-3">
                        <QpStatusBadge status={tx.status} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[11px] text-[#64748B] tabular-nums whitespace-nowrap">
                        {formatDateTimeShort(tx.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data && data.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-[#E5E7EB] px-5 py-3 text-xs">
                <span className="font-mono text-[#475569] tabular-nums">
                  Page {data.page} of {data.totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <QpButton
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </QpButton>
                  <QpButton
                    variant="secondary"
                    size="sm"
                    disabled={page >= data.totalPages || loading}
                    onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </QpButton>
                </div>
              </div>
            )}
          </>
        )}
      </QpCard>

      <TransactionDetailDrawer
        txnid={selectedTxnId}
        onClose={() => setSelectedTxnId(null)}
      />
    </div>
  );
};
