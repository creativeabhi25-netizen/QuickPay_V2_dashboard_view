import React, { useCallback, useEffect, useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import { ApiError, apiClient } from '../../lib/api.ts';
import { formatMethodLabel, formatMinorCurrency, formatProviderName } from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  PaymentMethod,
  PaymentProviderDefinition,
  ProviderCode,
  ProviderConfiguration,
  ProviderHealthStatus,
  RoutingDecisionTrace,
  RoutingPreferenceMode,
  RoutingRule,
} from '../../shared/types.ts';
import { ProviderShareBars } from '../../components/charts/PaymentCharts.tsx';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
  ModalPanel,
  StatusText,
} from '../../components/ui/Primitives.tsx';
import { MerchantProviderConnectionsTable } from './MerchantOnboardingAndDisputesView.tsx';

export function ProvidersView({
  merchantIdQuery,
  canEditRouting,
}: {
  merchantIdQuery: string;
  canEditRouting: boolean;
}) {
  const { token } = useAuth();
  const [definitions, setDefinitions] = useState<PaymentProviderDefinition[]>([]);
  const [configs, setConfigs] = useState<ProviderConfiguration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{
        definitions: PaymentProviderDefinition[];
        configurations: ProviderConfiguration[];
      }>(`/api/merchant/providers${merchantIdQuery}`, token);
      setDefinitions(res.definitions);
      setConfigs(res.configurations);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load providers.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const updateProvider = async (
    code: ProviderCode,
    patch: Partial<{
      isEnabled: boolean;
      priorityRank: number;
      healthStatus: ProviderHealthStatus;
      feeBps: number;
    }>
  ) => {
    setFeedback(null);
    try {
      const res = await apiClient.patch<{ configurations: ProviderConfiguration[] }>(
        `/api/merchant/providers/${code}${merchantIdQuery}`,
        patch,
        token
      );
      setConfigs(res.configurations);
      setFeedback(`Updated ${formatProviderName(code)} sandbox adapter configuration.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update provider.');
    }
  };

  if (loading) return <LoadingState label="Loading provider adapters..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">Payment Providers</h1>
        <p className="text-xs text-[#5E6760] mt-1">
          Sandbox Adapter Demonstrations Only · Configure adapter priority, simulated health, and
          fee assumptions
        </p>
      </div>

      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {configs.map((cfg) => {
          const def = definitions.find((d) => d.code === cfg.providerCode);
          return (
            <div key={cfg.id} className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-xs text-[#5E6760]">
                    Rank #{cfg.priorityRank} · Sandbox Demo Adapter
                  </p>
                  <h2 className="font-display text-lg font-semibold text-[#171B18] mt-0.5">
                    {def?.displayName ?? formatProviderName(cfg.providerCode)}
                  </h2>
                  <p className="text-xs text-[#5E6760] mt-1">{def?.description}</p>
                </div>
                <StatusText status={cfg.isEnabled ? cfg.healthStatus : 'disabled'} />
              </div>

              <div className="grid grid-cols-3 gap-3 border-y border-[#F1EFE8] py-3 text-xs">
                <div>
                  <p className="text-[#5E6760]">Methods</p>
                  <p className="font-mono text-[#171B18] mt-0.5">
                    {(def?.supportedMethods ?? []).map(formatMethodLabel).join(', ')}
                  </p>
                </div>
                <div>
                  <p className="text-[#5E6760]">Fee Rate</p>
                  <p className="font-mono text-[#171B18] tabular-nums mt-0.5">{cfg.feeBps} bps</p>
                </div>
                <div>
                  <p className="text-[#5E6760]">Sim. Success</p>
                  <p className="font-mono text-[#171B18] tabular-nums mt-0.5">
                    {cfg.simulatedSuccessRate}%
                  </p>
                </div>
              </div>

              {canEditRouting && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => updateProvider(cfg.providerCode, { isEnabled: !cfg.isEnabled })}
                    className={`px-3 py-2 text-xs font-semibold border transition-colors ${
                      cfg.isEnabled
                        ? 'border-[#0F2A1E] bg-[#0F2A1E] text-[#F9F8F4]'
                        : 'border-[#E4E1D6] bg-[#F9F8F4] text-[#171B18]'
                    }`}
                  >
                    {cfg.isEnabled ? 'Enabled' : 'Disabled'}
                  </button>

                  <select
                    value={cfg.healthStatus}
                    aria-label={`${cfg.displayLabel} health status`}
                    onChange={(e) =>
                      updateProvider(cfg.providerCode, {
                        healthStatus: e.target.value as ProviderHealthStatus,
                      })
                    }
                    className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
                  >
                    <option value="operational">Operational</option>
                    <option value="degraded">Degraded</option>
                    <option value="down">Simulated Down</option>
                  </select>

                  <select
                    value={cfg.priorityRank}
                    aria-label={`${cfg.displayLabel} priority rank`}
                    onChange={(e) =>
                      updateProvider(cfg.providerCode, { priorityRank: Number(e.target.value) })
                    }
                    className="px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
                  >
                    {[1, 2, 3, 4, 5, 6].map((r) => (
                      <option key={r} value={r}>
                        Priority #{r}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <MerchantProviderConnectionsTable merchantIdQuery={merchantIdQuery} />
    </div>
  );
}

export function PerformanceView({ merchantIdQuery }: { merchantIdQuery: string }) {
  const { token } = useAuth();
  const [data, setData] = useState<{
    providerPerformance: Array<{
      providerCode: string;
      count: number;
      succeeded: number;
      volumeMinor: number;
      feesMinor: number;
      successRate: number;
    }>;
    methodBreakdown: Array<{ method: string; count: number; volumeMinor: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{
        providerPerformance: Array<{
          providerCode: string;
          count: number;
          succeeded: number;
          volumeMinor: number;
          feesMinor: number;
          successRate: number;
        }>;
        methodBreakdown: Array<{ method: string; count: number; volumeMinor: number }>;
      }>(`/api/merchant/overview${merchantIdQuery}`, token);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load performance metrics.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Computing provider performance..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">Payment Performance</h1>
        <p className="text-xs text-[#5E6760] mt-1">
          Sandbox Demo Telemetry · Conversion, fee cost, and instrument mix across adapters
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6">
          <h2 className="font-display text-base font-semibold text-[#171B18] mb-5">
            Volume & Success Rate by Provider
          </h2>
          <ProviderShareBars providers={data.providerPerformance} />
        </div>

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6">
          <h2 className="font-display text-base font-semibold text-[#171B18] mb-4">
            Instrument Breakdown
          </h2>
          <div className="border border-[#E4E1D6] divide-y divide-[#F1EFE8]">
            {data.methodBreakdown.map((m) => (
              <div key={m.method} className="px-4 py-3 flex items-center justify-between text-xs">
                <span className="font-medium text-[#171B18]">{formatMethodLabel(m.method)}</span>
                <span className="font-mono text-[#3A423C] tabular-nums">
                  {m.count} txns · {formatMinorCurrency(m.volumeMinor)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-5 font-medium">Provider Adapter</th>
              <th className="py-3 px-5 font-medium text-right">Attempts</th>
              <th className="py-3 px-5 font-medium text-right">Captured</th>
              <th className="py-3 px-5 font-medium text-right">Success Rate</th>
              <th className="py-3 px-5 font-medium text-right">Captured Volume</th>
              <th className="py-3 px-5 font-medium text-right">Est. Fees</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {data.providerPerformance.map((p) => (
              <tr key={p.providerCode}>
                <td className="py-3 px-5 font-medium text-[#171B18]">
                  {formatProviderName(p.providerCode)}
                </td>
                <td className="py-3 px-5 font-mono text-right tabular-nums">{p.count}</td>
                <td className="py-3 px-5 font-mono text-right tabular-nums">{p.succeeded}</td>
                <td className="py-3 px-5 font-mono text-right tabular-nums text-[#0F2A1E]">
                  {p.successRate}%
                </td>
                <td className="py-3 px-5 font-mono text-right tabular-nums">
                  {formatMinorCurrency(p.volumeMinor)}
                </td>
                <td className="py-3 px-5 font-mono text-right tabular-nums text-[#5E6760]">
                  {formatMinorCurrency(p.feesMinor)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RoutingView({
  merchantIdQuery,
  canEditRouting,
}: {
  merchantIdQuery: string;
  canEditRouting: boolean;
}) {
  const { token } = useAuth();
  const [rules, setRules] = useState<RoutingRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Rule creation modal
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [priorityOrder, setPriorityOrder] = useState(1);
  const [methods, setMethods] = useState<PaymentMethod[]>(['upi']);
  const [minMajor, setMinMajor] = useState('1');
  const [maxMajor, setMaxMajor] = useState('100000');
  const [target, setTarget] = useState<ProviderCode>('cashfree');
  const [fallback, setFallback] = useState<ProviderCode | ''>('razorpay');
  const [prefMode, setPrefMode] = useState<RoutingPreferenceMode>('cost');

  // Dry-run simulator
  const [simMethod, setSimMethod] = useState<PaymentMethod>('upi');
  const [simAmountMajor, setSimAmountMajor] = useState('2500');
  const [simCurrency, setSimCurrency] = useState('INR');
  const [simTrace, setSimTrace] = useState<RoutingDecisionTrace | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ rules: RoutingRule[] }>(
        `/api/merchant/routing-rules${merchantIdQuery}`,
        token
      );
      setRules(res.rules);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load routing rules.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleRule = async (rule: RoutingRule) => {
    try {
      const res = await apiClient.patch<{ rules: RoutingRule[] }>(
        `/api/merchant/routing-rules/${rule.id}${merchantIdQuery}`,
        { isActive: !rule.isActive },
        token
      );
      setRules(res.rules);
      setFeedback(`Rule "${rule.name}" ${!rule.isActive ? 'activated' : 'paused'}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update rule.');
    }
  };

  const deleteRule = async (rule: RoutingRule) => {
    try {
      const res = await apiClient.del<{ rules: RoutingRule[] }>(
        `/api/merchant/routing-rules/${rule.id}${merchantIdQuery}`,
        token
      );
      setRules(res.rules);
      setFeedback(`Deleted rule "${rule.name}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete rule.');
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiClient.post<{ rules: RoutingRule[] }>(
        `/api/merchant/routing-rules${merchantIdQuery}`,
        {
          name,
          priorityOrder: Number(priorityOrder),
          isActive: true,
          paymentMethods: methods,
          minAmountMinor: Math.round(Number(minMajor) * 100),
          maxAmountMinor: Math.round(Number(maxMajor) * 100),
          targetProviderCode: target,
          fallbackProviderCode: fallback || null,
          preferenceMode: prefMode,
        },
        token
      );
      setRules(res.rules);
      setShowAdd(false);
      setName('');
      setFeedback('Created deterministic routing rule.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create rule.');
    }
  };

  const runDrySimulation = async () => {
    setError(null);
    try {
      const res = await apiClient.post<{ trace: RoutingDecisionTrace }>(
        `/api/merchant/routing-rules/simulate${merchantIdQuery}`,
        {
          paymentMethod: simMethod,
          amountMinor: Math.max(100, Math.round(Number(simAmountMajor) * 100)),
          currency: simCurrency,
        },
        token
      );
      setSimTrace(res.trace);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Routing simulation failed.');
    }
  };

  const toggleMethodChoice = (m: PaymentMethod) => {
    setMethods((prev) =>
      prev.includes(m) ? (prev.length > 1 ? prev.filter((x) => x !== m) : prev) : [...prev, m]
    );
  };

  if (loading) return <LoadingState label="Loading deterministic routing engine..." />;
  if (error && rules.length === 0) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">
            Routing & Deterministic Rules
          </h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Rules evaluate in ascending priority order · Every decision records a full explainable
            candidate trace
          </p>
        </div>
        {canEditRouting && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Routing Rule</span>
          </button>
        )}
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      {/* Rules Table */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9] divide-y divide-[#E4E1D6]">
        {rules.map((r) => (
          <div
            key={r.id}
            className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-[#5E6760]">#{r.priorityOrder}</span>
                <h2 className="font-display text-base font-semibold text-[#171B18]">{r.name}</h2>
                <StatusText status={r.isActive ? 'active' : 'disabled'} />
              </div>
              <p className="text-xs text-[#3A423C]">
                Methods:{' '}
                <span className="font-mono">
                  {r.paymentMethods.map(formatMethodLabel).join(', ')}
                </span>{' '}
                · Range:{' '}
                <span className="font-mono tabular-nums">
                  {formatMinorCurrency(r.minAmountMinor)} – {formatMinorCurrency(r.maxAmountMinor)}
                </span>{' '}
                · Mode: <span className="font-mono">{r.preferenceMode}</span>
              </p>
              <p className="text-xs text-[#5E6760]">
                Target: <strong className="text-[#171B18]">{formatProviderName(r.targetProviderCode)}</strong>
                {r.fallbackProviderCode
                  ? ` -> Fallback: ${formatProviderName(r.fallbackProviderCode)}`
                  : ''}
              </p>
            </div>

            {canEditRouting && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleRule(r)}
                  className="px-3 py-1.5 text-xs font-medium border border-[#E4E1D6] bg-[#F9F8F4] hover:border-[#0F2A1E]"
                >
                  {r.isActive ? 'Pause' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => deleteRule(r)}
                  aria-label={`Delete rule ${r.name}`}
                  className="p-2 text-[#991B1B] border border-[#E4E1D6] hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Explainable Dry-Run Simulator */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold text-[#171B18]">
            Simulate Routing Decision (Dry Run)
          </h2>
          <p className="text-xs text-[#5E6760] mt-0.5">
            Test how active rules and provider health settings resolve a payment request without
            creating a transaction.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label htmlFor="sim-method" className="block text-xs font-medium text-[#3A423C] mb-1">
              Payment Method
            </label>
            <select
              id="sim-method"
              value={simMethod}
              onChange={(e) => setSimMethod(e.target.value as PaymentMethod)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="netbanking">Netbanking</option>
              <option value="wallet">Wallet</option>
            </select>
          </div>
          <div>
            <label htmlFor="sim-amt" className="block text-xs font-medium text-[#3A423C] mb-1">
              Amount
            </label>
            <input
              id="sim-amt"
              type="number"
              min="1"
              value={simAmountMajor}
              onChange={(e) => setSimAmountMajor(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label htmlFor="sim-cur" className="block text-xs font-medium text-[#3A423C] mb-1">
              Currency
            </label>
            <select
              id="sim-cur"
              value={simCurrency}
              onChange={(e) => setSimCurrency(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              <option value="INR">INR</option>
              <option value="USD">USD</option>
            </select>
          </div>
          <button
            type="button"
            onClick={runDrySimulation}
            className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] inline-flex items-center justify-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Evaluate Route</span>
          </button>
        </div>

        {simTrace && (
          <div className="border border-[#E4E1D6] bg-[#F9F8F4] p-4 space-y-3 text-xs">
            <p className="font-medium text-[#0F2A1E]">{simTrace.summary}</p>
            <div className="divide-y divide-[#E4E1D6] border-t border-[#E4E1D6]">
              {simTrace.candidates.map((c) => (
                <div key={c.providerCode} className="py-2 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-medium text-[#171B18]">{c.displayLabel}</span>
                    <span className="text-[#5E6760] ml-2">— {c.reason}</span>
                  </div>
                  <span className="font-mono text-[#3A423C] tabular-nums shrink-0">
                    Rank #{c.priorityRank} · {c.feeBps} bps
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ModalPanel
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Create Deterministic Routing Rule"
      >
        <form onSubmit={handleCreateRule} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2">
              <label htmlFor="rr-name" className="block text-xs font-medium text-[#3A423C] mb-1">
                Rule Name *
              </label>
              <input
                id="rr-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. High-Ticket UPI Primary"
                className="w-full px-3 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label htmlFor="rr-prio" className="block text-xs font-medium text-[#3A423C] mb-1">
                Priority Order
              </label>
              <input
                id="rr-prio"
                type="number"
                min="1"
                value={priorityOrder}
                onChange={(e) => setPriorityOrder(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-[#3A423C] mb-1.5">Eligible Methods</p>
            <div className="flex flex-wrap gap-2">
              {(['upi', 'card', 'netbanking', 'wallet'] as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMethodChoice(m)}
                  className={`px-3 py-1.5 text-xs font-mono border ${
                    methods.includes(m)
                      ? 'bg-[#0F2A1E] text-[#F9F8F4] border-[#0F2A1E]'
                      : 'bg-[#F9F8F4] text-[#3A423C] border-[#E4E1D6]'
                  }`}
                >
                  {formatMethodLabel(m)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="rr-min" className="block text-xs font-medium text-[#3A423C] mb-1">
                Min Amount (Major)
              </label>
              <input
                id="rr-min"
                type="number"
                min="0"
                value={minMajor}
                onChange={(e) => setMinMajor(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label htmlFor="rr-max" className="block text-xs font-medium text-[#3A423C] mb-1">
                Max Amount (Major)
              </label>
              <input
                id="rr-max"
                type="number"
                min="1"
                value={maxMajor}
                onChange={(e) => setMaxMajor(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="rr-target" className="block text-xs font-medium text-[#3A423C] mb-1">
                Target Provider
              </label>
              <select
                id="rr-target"
                value={target}
                onChange={(e) => setTarget(e.target.value as ProviderCode)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="razorpay">Razorpay</option>
                <option value="payu">PayU</option>
                <option value="cashfree">Cashfree</option>
                <option value="paytm">Paytm</option>
                <option value="stripe">Stripe</option>
              </select>
            </div>
            <div>
              <label htmlFor="rr-fb" className="block text-xs font-medium text-[#3A423C] mb-1">
                Fallback Provider
              </label>
              <select
                id="rr-fb"
                value={fallback}
                onChange={(e) => setFallback(e.target.value as ProviderCode | '')}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="">None</option>
                <option value="razorpay">Razorpay</option>
                <option value="payu">PayU</option>
                <option value="cashfree">Cashfree</option>
                <option value="paytm">Paytm</option>
                <option value="stripe">Stripe</option>
              </select>
            </div>
            <div>
              <label htmlFor="rr-mode" className="block text-xs font-medium text-[#3A423C] mb-1">
                Preference Mode
              </label>
              <select
                id="rr-mode"
                value={prefMode}
                onChange={(e) => setPrefMode(e.target.value as RoutingPreferenceMode)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="priority">Priority Rank</option>
                <option value="cost">Lowest Fee (Cost)</option>
                <option value="performance">Highest Reliability</option>
              </select>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 text-xs border border-[#E4E1D6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
            >
              Save Rule
            </button>
          </div>
        </form>
      </ModalPanel>
    </div>
  );
}
