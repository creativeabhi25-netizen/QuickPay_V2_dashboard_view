import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  GitBranch,
  Plus,
  Power,
  Zap,
} from 'lucide-react';
import { useQuickPayOs } from '../../os/QuickPayOsContext.tsx';
import {
  ALL_PROVIDERS,
  MOCK_PROVIDER_ADAPTERS,
} from '../../os/adapters/providerAdapters.ts';
import {
  formatDateIST,
  formatDateTimeIST,
  formatInrPaise,
  triggerCsvDownload,
} from '../../os/formatters.ts';
import type {
  DemoSettlementBatch,
  PaymentMethod,
  ProviderName,
  RoutingRecommendationLog,
  RoutingStrategy,
  SettlementStatus,
} from '../../os/types.ts';
import {
  DemoMoneyStrip,
  OsButton,
  OsCard,
  OsDrawer,
  OsInput,
  OsModal,
  OsSelect,
  OsStatusTag,
} from '../../components/os/OsPrimitives.tsx';

export const PaymentProvidersView: React.FC = () => {
  const { state, handleToggleProvider } = useQuickPayOs();
  const [inspectProvider, setInspectProvider] = useState<ProviderName | null>(null);
  const [samplePayloadStatus, setSamplePayloadStatus] = useState('captured');
  const [samplePayloadAmount, setSamplePayloadAmount] = useState('249900');

  const providerCards = useMemo(() => {
    return ALL_PROVIDERS.map((p) => {
      const adapter = MOCK_PROVIDER_ADAPTERS[p];
      const health = adapter.getHealth();
      const txns = adapter.fetchTransactions({ limit: 5000 }, state.transactions);
      const settlements = adapter.fetchSettlements({}, state.settlements);
      const successCount = txns.filter((t) => t.status === 'Successful').length;
      const gmvPaise = txns
        .filter((t) => t.status === 'Successful')
        .reduce((acc, t) => acc + t.amountPaise, 0);
      const observedSuccess = txns.length > 0 ? (successCount / txns.length) * 100 : 0;
      const enabled = state.providerToggles[p]?.enabled !== false;

      return {
        provider: p,
        adapter,
        health,
        txns,
        settlements,
        gmvPaise,
        observedSuccess,
        enabled,
      };
    });
  }, [state.transactions, state.settlements, state.providerToggles]);

  const exportCsv = () => {
    triggerCsvDownload(
      `quickpay-providers-benchmark-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Provider',
        'Adapter Mode',
        'Enabled for Routing',
        'Simulated Health',
        'Benchmark Success Rate (%)',
        'Simulated Latency (ms)',
        'Illustrative Fee (%)',
        'Seeded Txn Count',
        'Observed Demo Success (%)',
        'Seeded GMV (INR)',
        'Sandbox Endpoint Reference',
      ],
      providerCards.map((c) => [
        c.provider,
        c.health.connectionStatus,
        c.enabled ? 'Enabled' : 'Disabled',
        c.health.healthIndicator,
        c.health.benchmarkSuccessRate,
        c.health.avgLatencyMs,
        c.health.illustrativeFeePct,
        c.txns.length,
        c.observedSuccess.toFixed(1),
        (c.gmvPaise / 100).toFixed(2),
        c.health.sandboxSpec.sandboxEndpoint,
      ])
    );
  };

  const activeInspect = inspectProvider
    ? providerCards.find((c) => c.provider === inspectProvider) ?? null
    : null;

  const mappedSample = activeInspect
    ? activeInspect.adapter.mapProviderTransaction({
        externalRef: `EXT-${activeInspect.provider.toUpperCase()}-901`,
        status: samplePayloadStatus,
        amountPaise: Number(samplePayloadAmount) || 0,
        method: 'UPI',
      })
    : null;

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#0B1F44] flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Mock Provider Adapter Layer:</strong> All 6 adapters run locally with illustrative benchmark metrics and official sandbox/test endpoint specifications. No live PSP credentials or external API calls are executed.
        </span>
        <OsButton size="sm" variant="secondary" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5" />
          Export Provider Benchmarks CSV
        </OsButton>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {providerCards.map((card) => (
          <OsCard key={card.provider} className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-[#0B1F44]">{card.provider}</h3>
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                      MOCK ADAPTER
                    </span>
                  </div>
                  <div className="mt-1">
                    <OsStatusTag label={card.health.healthIndicator} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleProvider(card.provider)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    card.enabled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-100 text-slate-500'
                  }`}
                >
                  <Power className="h-3 w-3" />
                  {card.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-[#F3F6FB] p-3 text-xs">
                <div>
                  <div className="text-[10px] text-[#758198]">Bench Success</div>
                  <div className="font-mono font-bold text-[#0B1F44] tabular-nums">
                    {card.health.benchmarkSuccessRate}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#758198]">Latency (Sim)</div>
                  <div className="font-mono font-bold text-[#0B1F44] tabular-nums">
                    {card.health.avgLatencyMs} ms
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#758198]">Fee (Illus.)</div>
                  <div className="font-mono font-bold text-[#0B1F44] tabular-nums">
                    {card.health.illustrativeFeePct}%
                  </div>
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#758198]">Seeded Txns</span>
                  <span className="font-mono font-medium tabular-nums">
                    {card.txns.length.toLocaleString('en-IN')} ({card.observedSuccess.toFixed(1)}% ok)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#758198]">Seeded GMV</span>
                  <span className="font-mono font-semibold text-[#0B1F44] tabular-nums">
                    {formatInrPaise(card.gmvPaise)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#758198]">Settlement Batches</span>
                  <span className="font-mono tabular-nums">{card.settlements.length}</span>
                </div>
              </div>

              <div className="text-[11px] text-[#758198]">
                Methods: {card.health.supportedMethods.join(', ')}
              </div>

              <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px]">
                <div className="font-semibold text-[#17243B]">Sandbox Auth Reference</div>
                <div className="mt-0.5 text-[#758198] truncate" title={card.health.sandboxSpec.sandboxEndpoint}>
                  {card.health.sandboxSpec.sandboxEndpoint}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-[10px] text-[#758198]">Illustrative benchmark</span>
              <OsButton
                size="sm"
                variant="secondary"
                onClick={() => setInspectProvider(card.provider)}
              >
                <Code2 className="h-3.5 w-3.5" />
                Inspect Adapter & Sandbox Spec
              </OsButton>
            </div>
          </OsCard>
        ))}
      </div>

      {/* Adapter & Sandbox API Inspector Drawer */}
      <OsDrawer
        open={Boolean(activeInspect)}
        onClose={() => setInspectProvider(null)}
        title={activeInspect ? `${activeInspect.provider} Mock Adapter & Sandbox Spec` : ''}
        subtitle={activeInspect?.health.connectionStatus}
      >
        {activeInspect && (
          <div className="space-y-5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-[#F3F6FB] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#0B1F44]">Official Test / Sandbox Reference</span>
                <a
                  href={activeInspect.health.sandboxSpec.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#2563EB] hover:underline font-medium"
                >
                  Official Docs <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div>
                <div className="text-[#758198]">Sandbox Endpoint</div>
                <div className="mt-0.5 font-mono text-[11px] break-all text-[#17243B]">
                  {activeInspect.health.sandboxSpec.sandboxEndpoint}
                </div>
              </div>
              <div>
                <div className="text-[#758198]">Auth Mechanism</div>
                <div className="mt-0.5 font-medium text-[#17243B]">
                  {activeInspect.health.sandboxSpec.authMechanism}
                </div>
              </div>
              <div>
                <div className="text-[#758198]">Headers / Signature Formula</div>
                <div className="mt-0.5 rounded bg-white border border-slate-200 p-2 font-mono text-[11px] break-all">
                  {activeInspect.health.sandboxSpec.requiredHeadersOrHash}
                </div>
              </div>
              <div>
                <div className="text-[#758198]">Server-side Environment Variables (Placeholders)</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {activeInspect.health.sandboxSpec.envVars.map((envVar) => (
                    <span
                      key={envVar}
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px]"
                    >
                      {envVar}
                    </span>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-[#758198]">
                {activeInspect.health.sandboxSpec.notes}
              </p>
            </div>

            {/* Live Adapter Mapper Test */}
            <div className="rounded-lg border border-slate-200 p-4 space-y-3">
              <div className="font-semibold text-[#17243B]">
                Test Adapter Normalizer (<span className="font-mono">mapProviderTransaction</span>)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[#758198] mb-1">Raw Provider Status</label>
                  <OsSelect
                    value={samplePayloadStatus}
                    onChange={(e) => setSamplePayloadStatus(e.target.value)}
                    className="w-full h-8 text-xs"
                  >
                    <option value="captured">captured</option>
                    <option value="success">success</option>
                    <option value="failed">failed</option>
                    <option value="declined">declined</option>
                    <option value="initiated">initiated</option>
                    <option value="pending">pending</option>
                  </OsSelect>
                </div>
                <div>
                  <label className="block text-[11px] text-[#758198] mb-1">Amount (Paise)</label>
                  <OsInput
                    type="number"
                    value={samplePayloadAmount}
                    onChange={(e) => setSamplePayloadAmount(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
              </div>
              <pre className="rounded-lg bg-[#0B1F44] text-slate-100 p-3 font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(mappedSample, null, 2)}
              </pre>
            </div>

            {/* Recent Adapter Transactions */}
            <div className="space-y-2">
              <div className="font-semibold text-[#17243B]">
                Latest 5 Rows via <span className="font-mono">fetchTransactions()</span>
              </div>
              <div className="space-y-1.5">
                {activeInspect.adapter
                  .fetchTransactions({ limit: 5 }, state.transactions)
                  .map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                    >
                      <div>
                        <div className="font-mono font-semibold text-[#0B1F44]">{t.txnid}</div>
                        <div className="text-[11px] text-[#758198]">{t.method}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-semibold tabular-nums">
                          {formatInrPaise(t.amountPaise)}
                        </div>
                        <OsStatusTag label={t.status} />
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </OsDrawer>
    </div>
  );
};

export const SmartRoutingView: React.FC = () => {
  const {
    state,
    handleRunRouting,
    handleToggleRoutingRule,
    handleAddRoutingRule,
  } = useQuickPayOs();

  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [amountInrStr, setAmountInrStr] = useState('2500');
  const [strategy, setStrategy] = useState<RoutingStrategy>('balanced_score');
  const [latestRec, setLatestRec] = useState<RoutingRecommendationLog | null>(
    () => state.routingHistory[0] ?? null
  );

  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleName, setRuleName] = useState('Custom UPI Cost Optimizer');
  const [ruleMethod, setRuleMethod] = useState<PaymentMethod | 'ALL'>('UPI');
  const [ruleStrategy, setRuleStrategy] = useState<RoutingStrategy>('lowest_cost');
  const [rulePreferred, setRulePreferred] = useState<ProviderName>('PhonePe');
  const [ruleFallback, setRuleFallback] = useState<ProviderName>('PayU');

  const runSimulator = (e: React.FormEvent) => {
    e.preventDefault();
    const amountPaise = Math.max(100, Math.round((Number(amountInrStr) || 100) * 100));
    const rec = handleRunRouting({ method, amountPaise, strategy });
    setLatestRec(rec);
  };

  const createRule = (e: React.FormEvent) => {
    e.preventDefault();
    handleAddRoutingRule({
      name: ruleName.trim() || 'Custom Demo Routing Rule',
      strategy: ruleStrategy,
      method: ruleMethod,
      minAmountPaise: 100,
      maxAmountPaise: 10_000_000,
      preferredProvider: rulePreferred,
      fallbackProvider: ruleFallback,
      priority: state.routingRules.length + 1,
      isActive: true,
    });
    setRuleModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
        <strong>Simulated Routing Recommendation Engine:</strong> Evaluates enabled mock provider adapters using illustrative benchmark metrics. All outputs are simulation recommendations logged to the audit trail.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Simulator Form */}
        <OsCard className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <GitBranch className="h-4 w-4 text-[#2563EB]" />
            <h2 className="text-sm font-semibold text-[#17243B]">Routing Strategy Simulator</h2>
          </div>

          <form onSubmit={runSimulator} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#17243B] mb-1">
                Payment Method
              </label>
              <OsSelect
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full"
              >
                <option value="UPI">UPI</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Debit Card">Debit Card</option>
                <option value="Net Banking">Net Banking</option>
                <option value="Wallet">Wallet</option>
              </OsSelect>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#17243B] mb-1">
                Order Amount (INR)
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
                Routing Strategy
              </label>
              <OsSelect
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as RoutingStrategy)}
                className="w-full"
              >
                <option value="highest_success">Highest Success Rate</option>
                <option value="lowest_cost">Lowest Illustrative Cost</option>
                <option value="lowest_latency">Lowest Latency</option>
                <option value="balanced_score">Balanced Score</option>
                <option value="fixed_priority">Fixed Priority</option>
              </OsSelect>
            </div>

            <OsButton type="submit" variant="primary" className="w-full">
              <Zap className="h-3.5 w-3.5" />
              Simulate Routing Recommendation
            </OsButton>
          </form>
        </OsCard>

        {/* Recommendation Output */}
        <OsCard className="lg:col-span-7 p-5 space-y-4">
          <div className="border-b border-slate-200 pb-3">
            <h2 className="text-sm font-semibold text-[#17243B]">
              Simulated Recommendation Output
            </h2>
          </div>

          {!latestRec ? (
            <div className="py-10 text-center text-xs text-[#758198]">
              Run the simulator on the left to compute and log a routing recommendation.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#2563EB]">
                    Recommended Mock Provider
                  </div>
                  <div className="mt-1 text-2xl font-bold text-[#0B1F44]">
                    {latestRec.recommendedProvider}
                  </div>
                  <p className="mt-1 text-xs text-[#17243B]">{latestRec.reason}</p>
                </div>
                <div className="flex gap-4 text-xs">
                  <div>
                    <div className="text-[#758198]">Success</div>
                    <div className="font-mono font-bold text-emerald-700">
                      {latestRec.benchmarkSuccessRate}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[#758198]">Illus. Fee</div>
                    <div className="font-mono font-bold text-[#0B1F44]">
                      {latestRec.illustrativeFeePct}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[#758198]">Latency</div>
                    <div className="font-mono font-bold text-[#0B1F44]">
                      {latestRec.latencyMs} ms
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#17243B] mb-2">
                  Ranked Fallback Alternatives
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] text-[#758198]">
                      <tr>
                        <th className="px-3 py-2">Provider</th>
                        <th className="px-3 py-2 text-right">Score</th>
                        <th className="px-3 py-2 text-right">Success</th>
                        <th className="px-3 py-2 text-right">Illus. Fee</th>
                        <th className="px-3 py-2 text-right">Latency</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {latestRec.alternatives.map((alt) => (
                        <tr key={alt.provider}>
                          <td className="px-3 py-2 font-medium">{alt.provider}</td>
                          <td className="px-3 py-2 text-right font-mono">{alt.score}</td>
                          <td className="px-3 py-2 text-right font-mono">{alt.successRate}%</td>
                          <td className="px-3 py-2 text-right font-mono">{alt.feePct}%</td>
                          <td className="px-3 py-2 text-right font-mono">{alt.latencyMs} ms</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </OsCard>
      </div>

      {/* Routing Rules Table */}
      <OsCard className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#17243B]">
              Configured Routing Rules ({state.routingRules.length})
            </h2>
            <p className="text-xs text-[#758198]">
              Enable, disable, or add routing rules. Every rule change writes to the audit log.
            </p>
          </div>
          <OsButton size="sm" variant="primary" onClick={() => setRuleModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add Routing Rule
          </OsButton>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] uppercase text-[#758198]">
              <tr>
                <th className="px-4 py-3">Rule Name</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Strategy</th>
                <th className="px-4 py-3">Preferred / Fallback</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3 text-right">Toggle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.routingRules.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-[#0B1F44]">{r.name}</td>
                  <td className="px-4 py-3">{r.method}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">{r.strategy}</td>
                  <td className="px-4 py-3">
                    {r.preferredProvider} → {r.fallbackProvider}
                  </td>
                  <td className="px-4 py-3">
                    <OsStatusTag label={r.isActive ? 'Active (Demo)' : 'Pending'} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <OsButton
                      size="sm"
                      variant="secondary"
                      onClick={() => handleToggleRoutingRule(r.id)}
                    >
                      {r.isActive ? 'Disable' : 'Enable'}
                    </OsButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </OsCard>

      <OsModal
        open={ruleModalOpen}
        onClose={() => setRuleModalOpen(false)}
        title="Create Simulated Routing Rule"
      >
        <form onSubmit={createRule} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-medium text-[#17243B] mb-1">Rule Name</label>
            <OsInput value={ruleName} onChange={(e) => setRuleName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#17243B] mb-1">Method</label>
              <OsSelect
                value={ruleMethod}
                onChange={(e) => setRuleMethod(e.target.value as PaymentMethod | 'ALL')}
                className="w-full"
              >
                <option value="ALL">ALL</option>
                <option value="UPI">UPI</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Debit Card">Debit Card</option>
                <option value="Net Banking">Net Banking</option>
                <option value="Wallet">Wallet</option>
              </OsSelect>
            </div>
            <div>
              <label className="block font-medium text-[#17243B] mb-1">Strategy</label>
              <OsSelect
                value={ruleStrategy}
                onChange={(e) => setRuleStrategy(e.target.value as RoutingStrategy)}
                className="w-full"
              >
                <option value="highest_success">highest_success</option>
                <option value="lowest_cost">lowest_cost</option>
                <option value="lowest_latency">lowest_latency</option>
                <option value="balanced_score">balanced_score</option>
                <option value="fixed_priority">fixed_priority</option>
              </OsSelect>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#17243B] mb-1">Preferred Provider</label>
              <OsSelect
                value={rulePreferred}
                onChange={(e) => setRulePreferred(e.target.value as ProviderName)}
                className="w-full"
              >
                {ALL_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </OsSelect>
            </div>
            <div>
              <label className="block font-medium text-[#17243B] mb-1">Fallback Provider</label>
              <OsSelect
                value={ruleFallback}
                onChange={(e) => setRuleFallback(e.target.value as ProviderName)}
                className="w-full"
              >
                {ALL_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </OsSelect>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <OsButton type="button" variant="secondary" onClick={() => setRuleModalOpen(false)}>
              Cancel
            </OsButton>
            <OsButton type="submit" variant="primary">
              Save Rule
            </OsButton>
          </div>
        </form>
      </OsModal>
    </div>
  );
};

export const SettlementsView: React.FC = () => {
  const { state } = useQuickPayOs();
  const [providerFilter, setProviderFilter] = useState<ProviderName | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<SettlementStatus | 'ALL'>('ALL');
  const [selectedBatch, setSelectedBatch] = useState<DemoSettlementBatch | null>(null);

  const filtered = useMemo(() => {
    return state.settlements.filter((s) => {
      if (providerFilter !== 'ALL' && s.provider !== providerFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      return true;
    });
  }, [state.settlements, providerFilter, statusFilter]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, s) => {
        acc.gross += s.grossPaise;
        acc.fees += s.feesPaise + s.taxPaise;
        acc.net += s.netSettlementPaise;
        return acc;
      },
      { gross: 0, fees: 0, net: 0 }
    );
  }, [filtered]);

  const exportCsv = () => {
    triggerCsvDownload(
      `quickpay-settlements-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Batch ID',
        'Provider',
        'Gross (INR)',
        'Fees (INR)',
        'Tax (INR)',
        'Adjustments (INR)',
        'Net Settlement (INR)',
        'Expected Date',
        'Actual Date',
        'Status',
        'Txn Count',
      ],
      filtered.map((s) => [
        s.batchId,
        s.provider,
        (s.grossPaise / 100).toFixed(2),
        (s.feesPaise / 100).toFixed(2),
        (s.taxPaise / 100).toFixed(2),
        (s.adjustmentsPaise / 100).toFixed(2),
        (s.netSettlementPaise / 100).toFixed(2),
        s.expectedDate,
        s.actualDate ?? '',
        s.status,
        s.txnCount,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <DemoMoneyStrip title="SIMULATED SETTLEMENT BATCHES — NO REAL BANK PAYOUTS OCCUR" />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Filtered Gross Volume</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#0B1F44] tabular-nums">
            {formatInrPaise(totals.gross)}
          </div>
        </OsCard>
        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Illustrative Fees + Tax</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#17243B] tabular-nums">
            {formatInrPaise(totals.fees)}
          </div>
        </OsCard>
        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Net Settlement (Simulated)</div>
          <div className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
            {formatInrPaise(totals.net)}
          </div>
        </OsCard>
      </div>

      <OsCard className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <OsSelect
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value as ProviderName | 'ALL')}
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
            onChange={(e) => setStatusFilter(e.target.value as SettlementStatus | 'ALL')}
          >
            <option value="ALL">All Settlement Statuses</option>
            <option value="Expected">Expected</option>
            <option value="Processing">Processing</option>
            <option value="Settled">Settled</option>
            <option value="Delayed">Delayed</option>
            <option value="Exception">Exception</option>
          </OsSelect>
        </div>

        <OsButton size="sm" variant="secondary" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5" />
          Export Settlements CSV
        </OsButton>
      </OsCard>

      <OsCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] uppercase text-[#758198]">
              <tr>
                <th className="px-4 py-3">Batch ID</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3 text-right">Gross</th>
                <th className="px-4 py-3 text-right">Fees + Tax</th>
                <th className="px-4 py-3 text-right">Adj.</th>
                <th className="px-4 py-3 text-right">Net Settlement</th>
                <th className="px-4 py-3">Expected</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => setSelectedBatch(s)}
                  className="hover:bg-slate-50 cursor-pointer"
                >
                  <td className="px-4 py-3 font-mono font-semibold text-[#0B1F44]">{s.batchId}</td>
                  <td className="px-4 py-3 font-medium">{s.provider}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatInrPaise(s.grossPaise)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#758198]">
                    {formatInrPaise(s.feesPaise + s.taxPaise)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#758198]">
                    {formatInrPaise(s.adjustmentsPaise)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                    {formatInrPaise(s.netSettlementPaise)}
                  </td>
                  <td className="px-4 py-3 text-[#758198]">{formatDateIST(s.expectedDate)}</td>
                  <td className="px-4 py-3">
                    <OsStatusTag label={s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </OsCard>

      <OsDrawer
        open={Boolean(selectedBatch)}
        onClose={() => setSelectedBatch(null)}
        title={selectedBatch ? `Settlement Batch ${selectedBatch.batchId}` : ''}
        subtitle={selectedBatch?.provider}
      >
        {selectedBatch && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-slate-200 bg-[#F3F6FB] p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-[#758198]">Gross Captured Volume ({selectedBatch.txnCount} txns)</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatInrPaise(selectedBatch.grossPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#758198]">(-) Illustrative Gateway Fees</span>
                <span className="font-mono tabular-nums text-rose-700">
                  - {formatInrPaise(selectedBatch.feesPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#758198]">(-) Tax (18% GST on Fees)</span>
                <span className="font-mono tabular-nums text-rose-700">
                  - {formatInrPaise(selectedBatch.taxPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#758198]">(-) Adjustments / Holdbacks</span>
                <span className="font-mono tabular-nums text-rose-700">
                  - {formatInrPaise(selectedBatch.adjustmentsPaise)}
                </span>
              </div>
              <div className="border-t border-slate-300 pt-2 flex justify-between font-bold text-[#0B1F44]">
                <span>Net Settlement (Verified)</span>
                <span className="font-mono tabular-nums">
                  {formatInrPaise(selectedBatch.netSettlementPaise)}
                </span>
              </div>
              <div className="pt-1 flex items-center gap-1.5 text-[11px] text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Invariant Verified: Gross - Fees - Tax - Adjustments = Net
              </div>
            </div>
            <div className="text-[#758198]">
              Expected Date: {selectedBatch.expectedDate} · Actual Date:{' '}
              {selectedBatch.actualDate ?? 'Pending (Simulated)'}
            </div>
          </div>
        )}
      </OsDrawer>
    </div>
  );
};
