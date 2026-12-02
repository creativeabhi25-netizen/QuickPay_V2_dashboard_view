import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useQuickPayOs } from '../../os/QuickPayOsContext.tsx';
import { formatInrCompactPaise, formatInrPaise } from '../../os/formatters.ts';
import {
  DemoMoneyStrip,
  OsCard,
  OsInput,
} from '../../components/os/OsPrimitives.tsx';
import type { OsNavId } from '../../components/os/OsShell.tsx';

type DateRangeKey = 'today' | '7d' | '30d' | '90d' | 'custom';

const CHART_COLORS = ['#2563EB', '#12B8A6', '#0B1F44', '#F59E0B', '#6366F1', '#64748B'];

export const OverviewView: React.FC<{
  onNavigate: (id: OsNavId) => void;
}> = ({ onNavigate }) => {
  const { state } = useQuickPayOs();
  const [range, setRange] = useState<DateRangeKey>('30d');
  const [customFrom, setCustomFrom] = useState('2026-10-01');
  const [customTo, setCustomTo] = useState('2026-12-02');

  const anchorMs = useMemo(() => {
    if (state.transactions.length === 0) return Date.now();
    return Math.max(...state.transactions.map((t) => new Date(t.createdAt).getTime()));
  }, [state.transactions]);

  const filteredTxns = useMemo(() => {
    if (range === 'custom') {
      const start = customFrom ? new Date(`${customFrom}T00:00:00.000Z`).getTime() : 0;
      const end = customTo ? new Date(`${customTo}T23:59:59.999Z`).getTime() : Number.MAX_SAFE_INTEGER;
      return state.transactions.filter((t) => {
        const ms = new Date(t.createdAt).getTime();
        return ms >= start && ms <= end;
      });
    }
    const days = range === 'today' ? 1 : range === '7d' ? 7 : range === '30d' ? 30 : 90;
    const cutoff = anchorMs - days * 86400000;
    return state.transactions.filter((t) => new Date(t.createdAt).getTime() >= cutoff);
  }, [state.transactions, range, customFrom, customTo, anchorMs]);

  const kpis = useMemo(() => {
    let gmvPaise = 0;
    let successCount = 0;
    let failedCount = 0;
    let pendingCount = 0;

    for (const t of filteredTxns) {
      if (t.status === 'Successful') {
        gmvPaise += t.amountPaise;
        successCount += 1;
      } else if (t.status === 'Failed') {
        failedCount += 1;
      } else {
        pendingCount += 1;
      }
    }

    const total = filteredTxns.length;
    const successRate = total > 0 ? (successCount / total) * 100 : 0;

    const settledPaise = state.settlements
      .filter((s) => s.status === 'Settled')
      .reduce((acc, s) => acc + s.netSettlementPaise, 0);

    const outstandingPaise = state.settlements
      .filter((s) => s.status !== 'Settled')
      .reduce((acc, s) => acc + s.netSettlementPaise, 0);

    const openRecon = state.reconciliations.filter((r) => r.reviewStatus !== 'Resolved').length;
    const refundsPaise = state.refunds
      .filter((r) => r.status === 'Successful')
      .reduce((acc, r) => acc + r.amountPaise, 0);

    return {
      gmvPaise,
      successCount,
      failedCount,
      pendingCount,
      successRate,
      walletBalancePaise: state.wallet.balancePaise,
      settledPaise,
      outstandingPaise,
      openRecon,
      refundsPaise,
    };
  }, [filteredTxns, state.settlements, state.reconciliations, state.refunds, state.wallet.balancePaise]);

  const dailySeries = useMemo(() => {
    const map = new Map<
      string,
      { date: string; gmvInr: number; totalCount: number; successCount: number; failedCount: number }
    >();
    for (const t of filteredTxns) {
      const day = t.createdAt.slice(0, 10);
      const cur = map.get(day) ?? {
        date: day,
        gmvInr: 0,
        totalCount: 0,
        successCount: 0,
        failedCount: 0,
      };
      cur.totalCount += 1;
      if (t.status === 'Successful') {
        cur.gmvInr += Math.round(t.amountPaise / 100);
        cur.successCount += 1;
      } else if (t.status === 'Failed') {
        cur.failedCount += 1;
      }
      map.set(day, cur);
    }
    return Array.from(map.values()).sort((a, b) => (a.date > b.date ? 1 : -1));
  }, [filteredTxns]);

  const providerDist = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of filteredTxns) {
      map.set(t.provider, (map.get(t.provider) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([provider, count]) => ({ provider, count }));
  }, [filteredTxns]);

  const methodDist = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of filteredTxns) {
      map.set(t.method, (map.get(t.method) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([method, count]) => ({ method, count }));
  }, [filteredTxns]);

  const settlementSeries = useMemo(
    () =>
      [...state.settlements]
        .sort((a, b) => (a.expectedDate > b.expectedDate ? 1 : -1))
        .map((s) => ({
          date: s.expectedDate,
          netInr: Math.round(s.netSettlementPaise / 100),
          grossInr: Math.round(s.grossPaise / 100),
        })),
    [state.settlements]
  );

  return (
    <div className="space-y-6">
      <DemoMoneyStrip />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1">
          {(
            [
              ['today', 'Today'],
              ['7d', 'Last 7 days'],
              ['30d', 'Last 30 days'],
              ['90d', 'Last 90 days'],
              ['custom', 'Custom range'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                range === key
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#758198] hover:text-[#17243B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {range === 'custom' && (
          <div className="flex items-center gap-2">
            <OsInput
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="w-36 font-mono text-xs"
            />
            <span className="text-xs text-[#758198]">to</span>
            <OsInput
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="w-36 font-mono text-xs"
            />
          </div>
        )}

        <div className="text-xs text-[#758198]">
          Computed from <span className="font-mono font-semibold text-[#17243B]">{filteredTxns.length.toLocaleString('en-IN')}</span> synthetic transactions
        </div>
      </div>

      {/* 10 Dynamic KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Total Demo GMV</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-[#0B1F44] tabular-nums">
            {formatInrCompactPaise(kpis.gmvPaise)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#758198] tabular-nums">
            {formatInrPaise(kpis.gmvPaise)}
          </div>
        </OsCard>

        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Successful Transactions</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-emerald-700 tabular-nums">
            {kpis.successCount.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-[11px] text-[#758198]">Synthetic captured</div>
        </OsCard>

        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Failed Transactions</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-rose-600 tabular-nums">
            {kpis.failedCount.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-[11px] text-[#758198]">Synthetic declines</div>
        </OsCard>

        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Pending Transactions</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-amber-600 tabular-nums">
            {kpis.pendingCount.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-[11px] text-[#758198]">Pending & Processing</div>
        </OsCard>

        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Payment Success Rate</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-[#2563EB] tabular-nums">
            {kpis.successRate.toFixed(1)}%
          </div>
          <div className="mt-1 text-[11px] text-[#758198]">Derived from filtered window</div>
        </OsCard>

        <OsCard className="p-4">
          <button
            type="button"
            onClick={() => onNavigate('wallet')}
            className="w-full text-left cursor-pointer"
          >
            <div className="text-xs font-medium text-[#758198]">Total Demo Wallet Balance</div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#0B1F44] tabular-nums">
              {formatInrPaise(kpis.walletBalancePaise)}
            </div>
            <div className="mt-1 text-[11px] text-[#2563EB] font-medium">
              Open wallet ledger →
            </div>
          </button>
        </OsCard>

        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Settlements Received</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-emerald-700 tabular-nums">
            {formatInrCompactPaise(kpis.settledPaise)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#758198] tabular-nums">
            {formatInrPaise(kpis.settledPaise)} (Sim)
          </div>
        </OsCard>

        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Outstanding Settlement</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-[#17243B] tabular-nums">
            {formatInrCompactPaise(kpis.outstandingPaise)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#758198] tabular-nums">
            {formatInrPaise(kpis.outstandingPaise)} (Sim)
          </div>
        </OsCard>

        <OsCard className="p-4">
          <button
            type="button"
            onClick={() => onNavigate('reconciliation')}
            className="w-full text-left cursor-pointer"
          >
            <div className="text-xs font-medium text-[#758198]">Reconciliation Exceptions</div>
            <div className="mt-1.5 font-mono text-xl font-bold text-rose-600 tabular-nums">
              {kpis.openRecon}
            </div>
            <div className="mt-1 text-[11px] text-[#2563EB] font-medium">
              Review exceptions →
            </div>
          </button>
        </OsCard>

        <OsCard className="p-4">
          <button
            type="button"
            onClick={() => onNavigate('refunds')}
            className="w-full text-left cursor-pointer"
          >
            <div className="text-xs font-medium text-[#758198]">Simulated Refunds</div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#12B8A6] tabular-nums">
              {formatInrPaise(kpis.refundsPaise)}
            </div>
            <div className="mt-1 text-[11px] text-[#758198]">
              {state.refunds.length} refund records
            </div>
          </button>
        </OsCard>
      </div>

      {/* Charts Grid (All 6 Requested Charts) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Daily GMV Trend */}
        <OsCard className="p-5">
          <h2 className="text-sm font-semibold text-[#17243B]">Daily GMV Trend (Demo INR)</h2>
          <p className="text-xs text-[#758198] mb-3">Successful simulated volume over date range</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries}>
                <defs>
                  <linearGradient id="gmvArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#758198' }} minTickGap={24} />
                <YAxis
                  tick={{ fontSize: 10, fill: '#758198' }}
                  tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`}
                  width={54}
                />
                <Tooltip
                  formatter={(v: unknown) => [`₹${Number(v ?? 0).toLocaleString('en-IN')}`, 'Demo GMV']}
                />
                <Area type="monotone" dataKey="gmvInr" stroke="#2563EB" strokeWidth={2} fill="url(#gmvArea)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </OsCard>

        {/* 2. Transaction Volume */}
        <OsCard className="p-5">
          <h2 className="text-sm font-semibold text-[#17243B]">Transaction Volume</h2>
          <p className="text-xs text-[#758198] mb-3">Daily total synthetic payment attempts</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#758198' }} minTickGap={24} />
                <YAxis tick={{ fontSize: 10, fill: '#758198' }} width={40} />
                <Tooltip />
                <Bar dataKey="totalCount" name="Transactions" fill="#0B1F44" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </OsCard>

        {/* 3. Payment Success vs Failure */}
        <OsCard className="p-5">
          <h2 className="text-sm font-semibold text-[#17243B]">Payment Success vs Failure</h2>
          <p className="text-xs text-[#758198] mb-3">Daily synthetic successful vs failed outcomes</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#758198' }} minTickGap={24} />
                <YAxis tick={{ fontSize: 10, fill: '#758198' }} width={40} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="successCount" name="Successful" stackId="s" fill="#12B8A6" />
                <Bar dataKey="failedCount" name="Failed" stackId="s" fill="#E11D48" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </OsCard>

        {/* 4. Provider-wise Distribution */}
        <OsCard className="p-5">
          <h2 className="text-sm font-semibold text-[#17243B]">Provider-wise Distribution</h2>
          <p className="text-xs text-[#758198] mb-3">Transactions across 6 mock provider adapters</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={providerDist}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="provider" tick={{ fontSize: 11, fill: '#17243B' }} />
                <YAxis tick={{ fontSize: 10, fill: '#758198' }} width={44} />
                <Tooltip />
                <Bar dataKey="count" name="Transactions" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </OsCard>

        {/* 5. Payment Method Distribution */}
        <OsCard className="p-5">
          <h2 className="text-sm font-semibold text-[#17243B]">Payment Method Distribution</h2>
          <p className="text-xs text-[#758198] mb-3">Share across UPI, Cards, Net Banking, and Wallet</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={methodDist}
                  dataKey="count"
                  nameKey="method"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={2}
                >
                  {methodDist.map((m, idx) => (
                    <Cell key={m.method} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </OsCard>

        {/* 6. Settlement Trend */}
        <OsCard className="p-5">
          <h2 className="text-sm font-semibold text-[#17243B]">Settlement Trend (Simulated)</h2>
          <p className="text-xs text-[#758198] mb-3">Batch Gross vs Net Settlement INR</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={settlementSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#758198' }} minTickGap={16} />
                <YAxis
                  tick={{ fontSize: 10, fill: '#758198' }}
                  tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`}
                  width={54}
                />
                <Tooltip formatter={(v: unknown) => `₹${Number(v ?? 0).toLocaleString('en-IN')}`} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="grossInr" name="Gross (Sim)" stroke="#0B1F44" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="netInr" name="Net Settlement (Sim)" stroke="#12B8A6" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </OsCard>
      </div>
    </div>
  );
};

export const PaymentAnalyticsView: React.FC = () => {
  const { state } = useQuickPayOs();

  const statsByMethod = useMemo(() => {
    const groups = new Map<string, { method: string; total: number; success: number; gmvPaise: number }>();
    for (const t of state.transactions) {
      const cur = groups.get(t.method) ?? { method: t.method, total: 0, success: 0, gmvPaise: 0 };
      cur.total += 1;
      if (t.status === 'Successful') {
        cur.success += 1;
        cur.gmvPaise += t.amountPaise;
      }
      groups.set(t.method, cur);
    }
    return Array.from(groups.values());
  }, [state.transactions]);

  const failureReasons = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of state.transactions) {
      if (t.status === 'Failed') {
        const reason = t.failureReason || 'Simulated generic decline';
        map.set(reason, (map.get(reason) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);
  }, [state.transactions]);

  return (
    <div className="space-y-6">
      <DemoMoneyStrip title="PAYMENT ANALYTICS — DERIVED FROM 2,200+ SYNTHETIC TRANSACTIONS" />

      <OsCard className="p-5">
        <h2 className="text-sm font-semibold text-[#17243B] mb-4">
          Conversion & Average Ticket Size by Payment Method
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] uppercase tracking-wider text-[#758198]">
                <th className="px-4 py-2.5">Payment Method</th>
                <th className="px-4 py-2.5 text-right">Total Txns</th>
                <th className="px-4 py-2.5 text-right">Successful</th>
                <th className="px-4 py-2.5 text-right">Success Rate</th>
                <th className="px-4 py-2.5 text-right">Demo GMV</th>
                <th className="px-4 py-2.5 text-right">Avg Ticket</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {statsByMethod.map((row) => {
                const sr = row.total > 0 ? (row.success / row.total) * 100 : 0;
                const avg = row.success > 0 ? Math.round(row.gmvPaise / row.success) : 0;
                return (
                  <tr key={row.method} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-[#17243B]">{row.method}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{row.total}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{row.success}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#2563EB] tabular-nums">
                      {sr.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatInrPaise(row.gmvPaise)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatInrPaise(avg)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </OsCard>

      <OsCard className="p-5">
        <h2 className="text-sm font-semibold text-[#17243B] mb-3">
          Simulated Failure Reason Breakdown
        </h2>
        <div className="space-y-2.5">
          {failureReasons.map((f) => (
            <div key={f.reason} className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5 text-xs">
              <span className="text-[#17243B] font-medium">{f.reason}</span>
              <span className="font-mono font-semibold text-rose-600 tabular-nums">
                {f.count} failures
              </span>
            </div>
          ))}
        </div>
      </OsCard>
    </div>
  );
};
