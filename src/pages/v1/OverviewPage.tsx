import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, RefreshCw } from 'lucide-react';
import {
  formatCompactInrFromPaise,
  formatDateShort,
  formatDateTimeShort,
  formatInrFromPaise,
} from '../../lib/formatInr.ts';
import {
  QpButton,
  QpCard,
  QpEmptyState,
  QpErrorState,
  QpSkeletonRows,
  QpStatusBadge,
  cn,
} from '../../components/ui/QuickPayPrimitives.tsx';
import { TransactionDetailDrawer } from './TransactionDetailDrawer.tsx';

interface OverviewResponse {
  range: '7d' | '30d';
  kpis: {
    totalVolumePaise: number;
    successRate: number;
    transactionCount: number;
    netRevenuePaise: number;
    pendingSettlementPaise: number;
  };
  volumeSeries: Array<{
    date: string;
    volumeInr: number;
    successCount: number;
    failedCount: number;
  }>;
  methodMix: Array<{
    method: string;
    count: number;
    volumePaise: number;
    sharePct: number;
  }>;
  providers: Array<{
    code: string;
    displayName: string;
    status: string;
    isEnabled: boolean;
    simulatedOutage: boolean;
    priority: number;
    feeBps: number;
    avgLatencyMs: number;
    successRate: number;
    notes: string;
    credentialsConfigured: boolean;
  }>;
  recentTransactions: Array<{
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
  }>;
}

const DONUT_COLORS = ['#3B5BFF', '#12A150', '#E5A00D', '#64748B'];

export const OverviewPage: React.FC<{
  onViewAllPayments: () => void;
}> = ({ onViewAllPayments }) => {
  const [range, setRange] = useState<'7d' | '30d'>('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [selectedTxnId, setSelectedTxnId] = useState<string | null>(null);

  const loadOverview = useCallback(async (selectedRange: '7d' | '30d') => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/overview?range=${selectedRange}`);
      const json = (await res.json()) as OverviewResponse & { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Failed to load overview metrics.');
      } else {
        setData(json);
      }
    } catch {
      setError('Unable to reach QuickPay API server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview(range);
  }, [range, loadOverview]);

  return (
    <div className="space-y-6">
      {/* Header controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[#475569]">
            Live sandbox telemetry from local SQLite ledger · Indicative revenue modeling
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-[8px] border border-[#E5E7EB] bg-white p-0.5">
            {(['7d', '30d'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setRange(opt)}
                className={cn(
                  'rounded-[6px] px-3 py-1 text-xs font-medium cursor-pointer transition-colors',
                  range === opt
                    ? 'bg-[#3B5BFF] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                )}
              >
                {opt === '7d' ? '7 Days' : '30 Days'}
              </button>
            ))}
          </div>
          <QpButton
            variant="secondary"
            size="sm"
            onClick={() => loadOverview(range)}
            disabled={loading}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Refresh
          </QpButton>
        </div>
      </div>

      {error && (
        <QpCard>
          <QpErrorState message={error} onRetry={() => loadOverview(range)} />
        </QpCard>
      )}

      {/* 5 KPI Cards */}
      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <QpCard key={i} className="p-4">
              <div className="h-3 w-24 rounded bg-[#E5E7EB] animate-pulse" />
              <div className="mt-3 h-7 w-32 rounded bg-[#E5E7EB] animate-pulse" />
              <div className="mt-2 h-3 w-20 rounded bg-[#E5E7EB]/70 animate-pulse" />
            </QpCard>
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <QpCard className="p-4">
              <div className="text-xs font-medium text-[#475569]">Total Payment Volume</div>
              <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                {formatCompactInrFromPaise(data.kpis.totalVolumePaise)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                {formatInrFromPaise(data.kpis.totalVolumePaise)}
              </div>
            </QpCard>

            <QpCard className="p-4">
              <div className="text-xs font-medium text-[#475569]">Success Rate</div>
              <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#12A150] tabular-nums">
                {data.kpis.successRate.toFixed(1)}%
              </div>
              <div className="mt-1 text-[11px] text-[#64748B]">
                Captured vs terminal failures
              </div>
            </QpCard>

            <QpCard className="p-4">
              <div className="text-xs font-medium text-[#475569]">Transactions</div>
              <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                {data.kpis.transactionCount.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B]">
                Last {range === '7d' ? '7 days' : '30 days'}
              </div>
            </QpCard>

            <QpCard className="p-4">
              <div className="text-xs font-medium text-[#475569]">Net Revenue (0.08%)</div>
              <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                {formatInrFromPaise(data.kpis.netRevenuePaise)}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B]">
                Orchestration margin estimate
              </div>
            </QpCard>

            <QpCard className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#475569]">Pending Settlement</span>
                <span className="font-mono text-[10px] text-[#64748B]">Simulated</span>
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                {formatCompactInrFromPaise(data.kpis.pendingSettlementPaise)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                {formatInrFromPaise(data.kpis.pendingSettlementPaise)}
              </div>
            </QpCard>
          </div>

          {/* Volume Chart + Method Mix Donut */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <QpCard className="lg:col-span-8 p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Payment Volume Trend</h2>
                  <p className="text-xs text-[#475569]">
                    Daily captured INR volume over the selected {range === '7d' ? '7-day' : '30-day'} window
                  </p>
                </div>
                <span className="font-mono text-xs text-[#475569] tabular-nums">
                  {data.volumeSeries.length} days
                </span>
              </div>

              {data.volumeSeries.length === 0 ? (
                <QpEmptyState
                  title="No chart volume yet"
                  description="Captured sandbox transactions will appear here automatically."
                />
              ) : (
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={data.volumeSeries}
                      margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="qpVolumeFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3B5BFF" stopOpacity={0.18} />
                          <stop offset="95%" stopColor="#3B5BFF" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatDateShort}
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={{ stroke: '#E5E7EB' }}
                        tickLine={false}
                        minTickGap={22}
                      />
                      <YAxis
                        tickFormatter={(val: number) =>
                          val >= 100000
                            ? `₹${(val / 100000).toFixed(1)}L`
                            : `₹${(val / 1000).toFixed(0)}k`
                        }
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                        width={56}
                      />
                      <Tooltip
                        formatter={(value: unknown) => [
                          `₹${Number(value ?? 0).toLocaleString('en-IN')}`,
                          'Captured Volume',
                        ]}
                        labelFormatter={(label: unknown) => `Date: ${String(label)}`}
                        contentStyle={{
                          borderRadius: '8px',
                          borderColor: '#E5E7EB',
                          fontSize: '12px',
                          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="volumeInr"
                        stroke="#3B5BFF"
                        strokeWidth={2}
                        fill="url(#qpVolumeFill)"
                        activeDot={{ r: 4, fill: '#3B5BFF' }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </QpCard>

            <QpCard className="lg:col-span-4 p-5 flex flex-col justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">Payment Method Mix</h2>
                <p className="text-xs text-[#475569]">Share of captured volume by rail</p>
              </div>

              <div className="h-[190px] w-full my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.methodMix}
                      dataKey="volumePaise"
                      nameKey="method"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {data.methodMix.map((entry, idx) => (
                        <Cell
                          key={entry.method}
                          fill={DONUT_COLORS[idx % DONUT_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => [
                        formatInrFromPaise(Number(value ?? 0)),
                        'Volume',
                      ]}
                      contentStyle={{
                        borderRadius: '8px',
                        borderColor: '#E5E7EB',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2 border-t border-[#E5E7EB] pt-3">
                {data.methodMix.map((m, idx) => (
                  <div key={m.method} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-[2px]"
                        style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-[#0F172A]">{m.method}</span>
                      <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                        ({m.count})
                      </span>
                    </div>
                    <div className="font-mono text-[#0F172A] tabular-nums">
                      {m.sharePct.toFixed(1)}%
                    </div>
                  </div>
                ))}
              </div>
            </QpCard>
          </div>

          {/* Provider Health Cards */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A]">Provider Health</h2>
              <span className="text-xs text-[#475569]">
                Failover priority order & gateway status
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {data.providers.map((p) => (
                <QpCard
                  key={p.code}
                  className={cn('p-4', !p.isEnabled && 'bg-[#F8FAFC] opacity-80')}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-[#0F172A]">
                        {p.displayName}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                        Priority #{p.priority} · {(p.feeBps / 100).toFixed(2)}% MDR
                      </div>
                    </div>
                    <QpStatusBadge
                      status={p.simulatedOutage ? 'failed' : p.status}
                    />
                  </div>
                  <p className="mt-2.5 text-xs text-[#475569] line-clamp-2">{p.notes}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#E5E7EB] pt-3 text-xs">
                    <div>
                      <span className="text-[#64748B]">Success Rate</span>
                      <div className="font-mono font-semibold text-[#0F172A] tabular-nums">
                        {p.isEnabled ? `${p.successRate.toFixed(1)}%` : '—'}
                      </div>
                    </div>
                    <div>
                      <span className="text-[#64748B]">Avg Latency</span>
                      <div className="font-mono font-semibold text-[#0F172A] tabular-nums">
                        {p.isEnabled ? `${p.avgLatencyMs} ms` : '—'}
                      </div>
                    </div>
                  </div>
                </QpCard>
              ))}
            </div>
          </div>

          {/* Recent Transactions */}
          <QpCard>
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">Recent Transactions</h2>
                <p className="text-xs text-[#475569]">
                  Click any row to inspect timeline and raw provider payloads
                </p>
              </div>
              <QpButton variant="ghost" size="sm" onClick={onViewAllPayments}>
                View all payments
                <ArrowRight className="h-3.5 w-3.5" />
              </QpButton>
            </div>

            {data.recentTransactions.length === 0 ? (
              <QpEmptyState
                title="No transactions recorded"
                description="Run db:seed or initiate a sandbox payment to populate ledger rows."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-[#475569]">
                      <th className="px-4 py-2.5">Txn ID</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Method</th>
                      <th className="px-4 py-2.5">Provider</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] text-xs">
                    {data.recentTransactions.map((tx) => (
                      <tr
                        key={tx.id}
                        onClick={() => setSelectedTxnId(tx.txnid)}
                        className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 font-mono font-medium text-[#3B5BFF] whitespace-nowrap">
                          {tx.txnid}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#0F172A]">{tx.customerName}</div>
                          <div className="text-[11px] text-[#64748B] truncate max-w-[200px]">
                            {tx.productInfo}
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
            )}
          </QpCard>
        </>
      ) : (
        <QpCard>
          <QpSkeletonRows rows={6} cols={6} />
        </QpCard>
      )}

      <TransactionDetailDrawer
        txnid={selectedTxnId}
        onClose={() => setSelectedTxnId(null)}
      />
    </div>
  );
};
