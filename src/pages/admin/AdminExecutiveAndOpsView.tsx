import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, SlidersHorizontal } from 'lucide-react';
import { ApiError, apiClient } from '../../lib/api.ts';
import { formatDateTime, formatMinorCurrency, formatProviderName } from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  NotificationRecord,
  OpsAlertRecord,
  OpsAlertRuleRecord,
} from '../../shared/types.ts';
import { PaymentTrendChart, ProviderShareBars } from '../../components/charts/PaymentCharts.tsx';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
  StatusText,
} from '../../components/ui/Primitives.tsx';

interface ExecutivePayload {
  isSandboxDemo: boolean;
  dateRange: { preset: string; startIso: string; endIso: string };
  kpis: {
    totalOnboardedMerchants: number;
    prospectiveMerchants: number;
    prospectPipelineGmvMinor: number;
    merchantsInOnboarding: number;
    activeMerchants: number;
    suspendedMerchants: number;
    totalGmvMinor: number;
    monthlyGmvMinor: number;
    dailyGmvMinor: number;
    successfulVolumeMinor: number;
    successRatePct: number;
    failedVolumeMinor: number;
    refundVolumeMinor: number;
    disputeVolumeMinor: number;
    settlementPendingMinor: number;
    settledVolumeMinor: number;
    revenueEarnedMinor: number;
    expectedCommissionsMinor: number;
    monthlyPlanningTargetMinor: number;
    targetAchievementPct: number;
  };
  trends: Array<{
    date: string;
    gmvMinor: number;
    txns: number;
    succeeded: number;
    successRatePct: number;
  }>;
  providerDistribution: Array<{
    providerCode: string;
    volumeMinor: number;
    count: number;
    succeeded: number;
    successRatePct: number;
  }>;
  merchantDistribution: Array<{
    merchantId: string;
    merchantName: string;
    volumeMinor: number;
    count: number;
  }>;
}

export function ExecutiveDashboardView({
  onInspectMerchant,
}: {
  onInspectMerchant: (merchantId: string, merchantName: string) => void;
}) {
  const { token, hasPermission } = useAuth();
  const [preset, setPreset] = useState('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<ExecutivePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canViewCommercials = hasPermission('commercials:read') || hasPermission('finance:read');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs =
        preset === 'custom' && customFrom && customTo
          ? `?range=custom&from=${encodeURIComponent(customFrom)}&to=${encodeURIComponent(customTo)}`
          : `?range=${encodeURIComponent(preset)}`;
      const res = await apiClient.get<ExecutivePayload>(`/api/admin/executive-dashboard${qs}`, token);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load executive dashboard.');
    } finally {
      setLoading(false);
    }
  }, [token, preset, customFrom, customTo]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading executive telemetry..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return null;

  const { kpis } = data;
  const targetProgressWidth = Math.min(100, Math.max(0.5, kpis.targetAchievementPct));

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[#5E6760]">
            Sandbox Telemetry · Internal Executive View
          </p>
          <h1 className="font-display text-2xl font-bold text-[#171B18] mt-1">
            Executive Business Dashboard
          </h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Simulated sandbox volumes shown alongside live internal workflow counts and planning targets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: '7d', label: 'Last 7D' },
            { id: '30d', label: 'Last 30D' },
            { id: 'this_month', label: 'This Month' },
            { id: 'prev_month', label: 'Prev Month' },
            { id: 'custom', label: 'Custom' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPreset(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                preset === opt.id
                  ? 'bg-[#0F2A1E] text-[#F9F8F4] border-[#0F2A1E]'
                  : 'bg-[#FCFCF9] text-[#3A423C] border-[#E4E1D6] hover:border-[#0F2A1E]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {preset === 'custom' && (
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs text-[#5E6760] mb-1">From Date</label>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#5E6760] mb-1">To Date</label>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <button
            type="button"
            onClick={load}
            className="px-4 py-1.5 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
          >
            Apply Range
          </button>
        </div>
      )}

      {/* ₹100 Cr Monthly Planning Target vs Actual Sandbox Demo Volume */}
      <div className="border border-[#0F2A1E]/25 bg-[#FCFCF9] p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#171B18]">
              Monthly GMV Planning Target (₹100 Cr / ₹1,00,00,00,000 Benchmark)
            </p>
            <p className="text-xs text-[#5E6760]">
              Planning Target Only — Actual Sandbox Volume vs Target is separated from unverified projections
            </p>
          </div>
          <p className="font-mono text-sm font-semibold tabular-nums text-[#0F2A1E]">
            {formatMinorCurrency(kpis.monthlyGmvMinor)} / {formatMinorCurrency(kpis.monthlyPlanningTargetMinor)} ({kpis.targetAchievementPct}%)
          </p>
        </div>
        <div className="h-2.5 w-full bg-[#F1EFE8]">
          <div
            className="h-full bg-[#0F2A1E]"
            style={{ width: `${targetProgressWidth}%` }}
          />
        </div>
      </div>

      {/* Merchant Funnel & Operations KPI Strip (19 KPIs organized cleanly) */}
      <div className="grid grid-cols-2 md:grid-cols-4 border border-[#E4E1D6] bg-[#FCFCF9]">
        {[
          { label: 'Total Onboarded Merchants', value: String(kpis.totalOnboardedMerchants), note: `${kpis.activeMerchants} active · ${kpis.suspendedMerchants} suspended` },
          { label: 'Merchants in Onboarding', value: String(kpis.merchantsInOnboarding), note: 'KYC & setup workflows' },
          { label: 'Prospective Merchants (CRM)', value: String(kpis.prospectiveMerchants), note: `Pipeline: ${formatMinorCurrency(kpis.prospectPipelineGmvMinor)}` },
          { label: 'Sandbox Success Rate', value: `${kpis.successRatePct}%`, note: `Daily GMV: ${formatMinorCurrency(kpis.dailyGmvMinor)}` },
          { label: 'Range Total GMV (Sandbox)', value: formatMinorCurrency(kpis.totalGmvMinor), note: `Captured: ${formatMinorCurrency(kpis.successfulVolumeMinor)}` },
          { label: 'Monthly GMV (Sandbox)', value: formatMinorCurrency(kpis.monthlyGmvMinor), note: `Failed: ${formatMinorCurrency(kpis.failedVolumeMinor)}` },
          { label: 'Refunds & Disputes Exposure', value: formatMinorCurrency(kpis.refundVolumeMinor), note: `Disputes Open: ${formatMinorCurrency(kpis.disputeVolumeMinor)}` },
          { label: 'Settlements (Settled / Pending)', value: formatMinorCurrency(kpis.settledVolumeMinor), note: `Pending: ${formatMinorCurrency(kpis.settlementPendingMinor)}` },
        ].map((card, i) => (
          <div
            key={card.label}
            className={`p-5 border-[#E4E1D6] ${i >= 4 ? 'border-t' : ''} ${i % 4 !== 3 ? 'md:border-r' : ''} ${i % 2 === 0 ? 'border-r md:border-r' : ''}`}
          >
            <p className="text-xs text-[#5E6760]">{card.label}</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-[#171B18] mt-1">
              {card.value}
            </p>
            <p className="text-[11px] text-[#5E6760] mt-1 font-mono truncate">{card.note}</p>
          </div>
        ))}
      </div>

      {canViewCommercials && (
        <div className="grid grid-cols-1 sm:grid-cols-2 border border-[#E4E1D6] bg-[#FCFCF9] divide-y sm:divide-y-0 sm:divide-x divide-[#E4E1D6]">
          <div className="p-5">
            <p className="text-xs text-[#5E6760]">QUICKPAY Margin Revenue Earned (Ledger)</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-[#0F2A1E] mt-1">
              {formatMinorCurrency(kpis.revenueEarnedMinor)}
            </p>
            <p className="text-xs text-[#5E6760] mt-1">
              Computed from approved merchant commercial plans on captured sandbox txns
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#5E6760]">Expected / Pending Commissions</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-[#171B18] mt-1">
              {formatMinorCurrency(kpis.expectedCommissionsMinor)}
            </p>
            <p className="text-xs text-[#5E6760] mt-1">
              Accruing prior to provider settlement reconciliation
            </p>
          </div>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 border border-[#E4E1D6] bg-[#FCFCF9] p-6">
          <h2 className="font-display text-base font-semibold text-[#171B18] mb-4">
            Daily Sandbox Volume & Success Trend
          </h2>
          <PaymentTrendChart
            data={data.trends.map((t) => ({
              date: t.date,
              volumeMinor: t.gmvMinor,
              count: t.txns,
              succeeded: t.succeeded,
            }))}
          />
        </div>

        <div className="lg:col-span-5 border border-[#E4E1D6] bg-[#FCFCF9] p-6">
          <h2 className="font-display text-base font-semibold text-[#171B18] mb-4">
            Volume & Conversion by Provider
          </h2>
          <ProviderShareBars
            providers={data.providerDistribution.map((p) => ({
              providerCode: p.providerCode,
              count: p.count,
              succeeded: p.succeeded,
              volumeMinor: p.volumeMinor,
              successRate: p.successRatePct,
            }))}
          />
        </div>
      </div>

      {/* Merchant Volume Table */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <div className="px-5 py-4 border-b border-[#E4E1D6] flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#171B18]">
            Merchant-wise Volume Share (Selected Window)
          </h2>
          <span className="text-xs text-[#5E6760]">Click Inspect to view merchant workspace</span>
        </div>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-5 font-medium">Merchant</th>
              <th className="py-3 px-5 font-medium text-right">Txns</th>
              <th className="py-3 px-5 font-medium text-right">Captured Volume</th>
              <th className="py-3 px-5 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {data.merchantDistribution.map((m) => (
              <tr key={m.merchantId}>
                <td className="py-3 px-5 text-xs font-medium text-[#171B18]">{m.merchantName}</td>
                <td className="py-3 px-5 font-mono text-xs text-right tabular-nums">{m.count}</td>
                <td className="py-3 px-5 font-mono text-xs text-right tabular-nums">
                  {formatMinorCurrency(m.volumeMinor)}
                </td>
                <td className="py-3 px-5 text-right">
                  <button
                    type="button"
                    onClick={() => onInspectMerchant(m.merchantId, m.merchantName)}
                    className="text-xs font-medium text-[#0F2A1E] underline underline-offset-4"
                  >
                    Inspect Console
                  </button>
                </td>
              </tr>
            ))}
            {data.merchantDistribution.length === 0 && (
              <tr>
                <td colSpan={4} className="py-6 px-5 text-center text-xs text-[#5E6760]">
                  No transactions recorded in this date window.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface CommandCenterPayload {
  today: {
    totalTxns: number;
    succeededTxns: number;
    failedTxns: number;
    pendingTxns: number;
    successRatePct: number;
    avgLatencyMs: number;
    downProviders: number;
    failedWebhooks: number;
    failedRefunds: number;
    openReconExceptions: number;
  };
  failureAnalytics: Array<{
    category: string;
    count: number;
    volume_minor: number;
  }>;
  alertRules: OpsAlertRuleRecord[];
  alerts: OpsAlertRecord[];
}

export function OpsCommandCenterView() {
  const { token, hasPermission } = useAuth();
  const canWriteOps = hasPermission('ops:write');

  const [data, setData] = useState<CommandCenterPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleThreshold, setRuleThreshold] = useState('');
  const [selectedAlert, setSelectedAlert] = useState<OpsAlertRecord | null>(null);
  const [rootCause, setRootCause] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<CommandCenterPayload>('/api/admin/ops/command-center', token);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load command center.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const updateAlertStatus = async (
    alert: OpsAlertRecord,
    status: 'acknowledged' | 'resolved'
  ) => {
    try {
      await apiClient.patch(
        `/api/admin/ops/alerts/${alert.id}`,
        {
          status,
          rootCause: rootCause || alert.rootCause,
          resolutionNotes: resolutionNotes || alert.resolutionNotes,
        },
        token
      );
      setSelectedAlert(null);
      setRootCause('');
      setResolutionNotes('');
      setFeedback(`Alert "${alert.title}" marked ${status}.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update alert.');
    }
  };

  const saveRuleThreshold = async (rule: OpsAlertRuleRecord) => {
    try {
      await apiClient.patch(
        `/api/admin/ops/alert-rules/${rule.id}`,
        { thresholdValue: Number(ruleThreshold) },
        token
      );
      setEditingRuleId(null);
      setFeedback(`Updated threshold for "${rule.name}".`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update rule threshold.');
    }
  };

  const toggleRule = async (rule: OpsAlertRuleRecord) => {
    try {
      await apiClient.patch(
        `/api/admin/ops/alert-rules/${rule.id}`,
        { isEnabled: !rule.isEnabled },
        token
      );
      setFeedback(`${rule.name} ${rule.isEnabled ? 'disabled' : 'enabled'}.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to toggle rule.');
    }
  };

  if (loading) return <LoadingState label="Loading Operations Command Center..." />;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">
          Operations Command Center & Alerts
        </h1>
        <p className="text-xs text-[#5E6760] mt-1">
          Sandbox payment health telemetry, failure taxonomy (11 standard categories), and incident resolution
        </p>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      {/* Today's Operational Pulse */}
      <div className="grid grid-cols-2 sm:grid-cols-5 border border-[#E4E1D6] bg-[#FCFCF9] divide-y sm:divide-y-0 sm:divide-x divide-[#E4E1D6]">
        <div className="p-4">
          <p className="text-xs text-[#5E6760]">Today's Txns</p>
          <p className="font-mono text-xl font-semibold tabular-nums mt-1">{data.today.totalTxns}</p>
          <p className="text-[11px] text-[#0F2A1E] font-mono">SR {data.today.successRatePct}%</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#5E6760]">Avg Latency</p>
          <p className="font-mono text-xl font-semibold tabular-nums mt-1">
            {data.today.avgLatencyMs} ms
          </p>
          <p className="text-[11px] text-[#5E6760]">Down adapters: {data.today.downProviders}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#5E6760]">Failed Webhooks</p>
          <p className="font-mono text-xl font-semibold tabular-nums mt-1">
            {data.today.failedWebhooks}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#5E6760]">Failed Refunds</p>
          <p className="font-mono text-xl font-semibold tabular-nums mt-1">
            {data.today.failedRefunds}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#5E6760]">Open Recon Exceptions</p>
          <p className="font-mono text-xl font-semibold tabular-nums mt-1">
            {data.today.openReconExceptions}
          </p>
        </div>
      </div>

      {/* Active Alerts & Incident Queue */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9]">
        <div className="px-5 py-4 border-b border-[#E4E1D6] flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#171B18]">
            Operational Alerts ({data.alerts.length})
          </h2>
          <span className="text-xs text-[#5E6760]">Auto-triggered by sandbox timeouts & rules</span>
        </div>
        <div className="divide-y divide-[#F1EFE8]">
          {data.alerts.map((a) => (
            <div key={a.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-xs font-semibold text-[#171B18]">{a.title}</span>
                  <StatusText status={a.priority} />
                  <StatusText status={a.status} />
                </div>
                <p className="text-xs text-[#3A423C]">
                  Observed: <span className="font-mono">{a.observedValue}</span>
                  {a.providerCode ? ` · Provider: ${formatProviderName(a.providerCode)}` : ''}
                  {' · '}Triggered {formatDateTime(a.triggeredAt)}
                </p>
                {a.rootCause && (
                  <p className="text-xs text-[#5E6760]">
                    Root cause: {a.rootCause} {a.resolutionNotes ? `· Resolution: ${a.resolutionNotes}` : ''}
                  </p>
                )}
              </div>

              {canWriteOps && a.status !== 'resolved' && (
                <div className="flex items-center gap-2 shrink-0">
                  {a.status === 'open' && (
                    <button
                      type="button"
                      onClick={() => updateAlertStatus(a, 'acknowledged')}
                      className="px-3 py-1.5 text-xs font-medium border border-[#E4E1D6] bg-[#F9F8F4] hover:border-[#0F2A1E]"
                    >
                      Acknowledge
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAlert(a);
                      setRootCause(a.rootCause || '');
                      setResolutionNotes(a.resolutionNotes || '');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
                  >
                    Resolve
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {selectedAlert && (
        <div className="border border-[#0F2A1E] bg-[#FCFCF9] p-6 space-y-4">
          <h3 className="font-display text-sm font-semibold text-[#171B18]">
            Resolve Alert: {selectedAlert.title}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3A423C] mb-1">Root Cause</label>
              <input
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                placeholder="e.g. Sandbox provider timeout simulation"
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3A423C] mb-1">
                Resolution Notes
              </label>
              <input
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="e.g. Routing fallback verified and latency normalized"
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setSelectedAlert(null)}
              className="px-3 py-1.5 text-xs border border-[#E4E1D6]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => updateAlertStatus(selectedAlert, 'resolved')}
              className="px-4 py-1.5 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
            >
              Confirm Resolution
            </button>
          </div>
        </div>
      )}

      {/* Failure Taxonomy & Alert Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#171B18]">
            Failure Analytics (Standard Taxonomy)
          </h2>
          {data.failureAnalytics.length === 0 ? (
            <p className="text-xs text-[#5E6760]">No failed sandbox transactions logged.</p>
          ) : (
            <div className="divide-y divide-[#F1EFE8] border border-[#E4E1D6]">
              {data.failureAnalytics.map((f) => (
                <div key={f.category} className="px-4 py-3 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#171B18]">{f.category}</span>
                  <span className="font-mono text-[#991B1B] tabular-nums">
                    {f.count} txns · {formatMinorCurrency(f.volume_minor)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#171B18]">
              Configurable Alert Thresholds
            </h2>
            <SlidersHorizontal className="w-4 h-4 text-[#5E6760]" />
          </div>
          <div className="divide-y divide-[#F1EFE8] border border-[#E4E1D6]">
            {data.alertRules.map((rule) => (
              <div key={rule.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-medium text-[#171B18]">{rule.name}</p>
                  <p className="font-mono text-[11px] text-[#5E6760]">
                    {rule.metricKey} {rule.comparison === 'lt' ? '<' : '>'} {rule.thresholdValue} ·{' '}
                    {rule.priority}
                  </p>
                </div>
                {canWriteOps && (
                  <div className="flex items-center gap-2">
                    {editingRuleId === rule.id ? (
                      <>
                        <input
                          type="number"
                          value={ruleThreshold}
                          onChange={(e) => setRuleThreshold(e.target.value)}
                          className="w-20 px-2 py-1 text-xs font-mono border border-[#E4E1D6]"
                        />
                        <button
                          type="button"
                          onClick={() => saveRuleThreshold(rule)}
                          className="px-2 py-1 bg-[#0F2A1E] text-[#F9F8F4]"
                        >
                          Save
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRuleId(rule.id);
                          setRuleThreshold(String(rule.thresholdValue));
                        }}
                        className="px-2 py-1 border border-[#E4E1D6]"
                      >
                        Threshold
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleRule(rule)}
                      className={`px-2 py-1 border ${
                        rule.isEnabled
                          ? 'bg-[#0F2A1E] text-[#F9F8F4] border-[#0F2A1E]'
                          : 'border-[#E4E1D6] text-[#5E6760]'
                      }`}
                    >
                      {rule.isEnabled ? 'On' : 'Off'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function NotificationsCenterView() {
  const { token } = useAuth();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ notifications: NotificationRecord[] }>(
        '/api/notifications',
        token
      );
      setItems(res.notifications);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: string) => {
    try {
      await apiClient.patch(`/api/notifications/${id}/read`, {}, token);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // silent retry
    }
  };

  if (loading) return <LoadingState label="Loading notifications..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">Notifications Center</h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Workflow events, document review alerts, and sandbox dispute updates
          </p>
        </div>
        <Bell className="w-5 h-5 text-[#5E6760]" />
      </div>

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] divide-y divide-[#F1EFE8]">
        {items.length === 0 ? (
          <p className="p-8 text-center text-xs text-[#5E6760]">No notifications recorded.</p>
        ) : (
          items.map((n) => (
            <div key={n.id} className="p-5 flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[11px] uppercase text-[#5E6760]">
                    {n.category}
                  </span>
                  <span className="text-sm font-semibold text-[#171B18]">{n.title}</span>
                  {!n.isRead && <StatusText status="active" />}
                </div>
                <p className="text-xs text-[#3A423C]">{n.body}</p>
                <p className="font-mono text-[11px] text-[#5E6760]">
                  {n.deliveryChannel} · {formatDateTime(n.createdAt)}
                </p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markRead(n.id)}
                  className="px-3 py-1.5 text-xs border border-[#E4E1D6] bg-[#F9F8F4] hover:border-[#0F2A1E] inline-flex items-center gap-1 shrink-0"
                >
                  <Check className="w-3 h-3" />
                  <span>Mark Read</span>
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
