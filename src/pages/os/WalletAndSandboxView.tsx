import React, { useMemo, useState } from 'react';
import { Download, Plus, RefreshCcw, ShieldCheck } from 'lucide-react';
import { useQuickPayOs } from '../../os/QuickPayOsContext.tsx';
import { ALL_PROVIDERS } from '../../os/adapters/providerAdapters.ts';
import {
  formatDateTimeIST,
  formatInrPaise,
  triggerCsvDownload,
} from '../../os/formatters.ts';
import type {
  DemoTransaction,
  FundingMode,
  PaymentMethod,
  ProviderName,
  RoutingStrategy,
  TestScenarioMode,
} from '../../os/types.ts';
import {
  AddTestMoneyModal,
  DemoMoneyStrip,
  OsButton,
  OsCard,
  OsInput,
  OsModal,
  OsSelect,
  OsStatusTag,
} from '../../components/os/OsPrimitives.tsx';

export const TestMoneyWalletView: React.FC = () => {
  const { state, handleAddTestMoney, handleResetWalletOnly } = useQuickPayOs();
  const [topupOpen, setTopupOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'credits' | 'debits' | 'refunds'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const filteredLedger = useMemo(() => {
    return state.walletLedger.filter((entry) => {
      if (typeFilter === 'credits' && entry.entryType !== 'DEMO_CREDIT') return false;
      if (typeFilter === 'debits' && entry.entryType !== 'DEMO_DEBIT') return false;
      if (typeFilter === 'refunds' && entry.entryType !== 'DEMO_REFUND_CREDIT') return false;
      const d = entry.createdAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }, [state.walletLedger, typeFilter, fromDate, toDate]);

  const exportCsv = () => {
    triggerCsvDownload(
      `quickpay-wallet-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Ledger Ref',
        'Date & Time (IST)',
        'Type',
        'Description',
        'Amount (INR)',
        'Balance After (INR)',
        'Related Payment Ref',
        'Status',
      ],
      filteredLedger.map((e) => [
        e.ledgerRef,
        formatDateTimeIST(e.createdAt),
        e.entryType,
        e.description,
        (e.amountPaise / 100).toFixed(2),
        (e.balanceAfterPaise / 100).toFixed(2),
        e.relatedPaymentRef,
        e.status,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <DemoMoneyStrip />

      {/* Wallet Actions Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#17243B]">
            Fictional INR Test-Money Wallet Overview
          </h2>
          <p className="text-xs text-[#758198]">
            Not a real bank account, PPI, or redeemable stored-value product. Stored in integer paise.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OsButton variant="secondary" size="sm" onClick={() => setResetConfirmOpen(true)}>
            <RefreshCcw className="h-3.5 w-3.5" />
            Reset Wallet
          </OsButton>
          <OsButton variant="primary" size="sm" onClick={() => setTopupOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            + ADD TEST MONEY
          </OsButton>
        </div>
      </div>

      {/* Wallet Overview Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Current Demo Balance</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#0B1F44] tabular-nums">
            {formatInrPaise(state.wallet.balancePaise)}
          </div>
          <div className="mt-1 text-[11px] text-[#758198]">
            Merchant Test Ledger: {formatInrPaise(state.wallet.merchantTestLedgerPaise)}
          </div>
        </OsCard>

        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Total Demo Credits</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-emerald-700 tabular-nums">
            {formatInrPaise(state.wallet.totalCreditsPaise)}
          </div>
          <div className="mt-1 text-[11px] text-[#758198]">Seed + manual top-ups</div>
        </OsCard>

        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Total Demo Debits</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-[#17243B] tabular-nums">
            {formatInrPaise(state.wallet.totalDebitsPaise)}
          </div>
          <div className="mt-1 text-[11px] text-[#758198]">Wallet-funded payments</div>
        </OsCard>

        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Simulated Refunds Credited</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-[#12B8A6] tabular-nums">
            {formatInrPaise(state.wallet.totalRefundsPaise)}
          </div>
          <div className="mt-1 text-[11px] text-[#758198]">
            {state.wallet.txCount} wallet ledger txns · Updated {formatDateTimeIST(state.wallet.updatedAt)}
          </div>
        </OsCard>
      </div>

      {/* Wallet Ledger Table */}
      <OsCard>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All'],
                ['credits', 'Credits'],
                ['debits', 'Debits'],
                ['refunds', 'Refunds'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTypeFilter(k)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  typeFilter === k
                    ? 'bg-[#0B1F44] text-white'
                    : 'bg-slate-100 text-[#758198] hover:text-[#17243B]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <OsInput
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-36 h-8 text-xs font-mono"
            />
            <OsInput
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-36 h-8 text-xs font-mono"
            />
            <OsButton variant="secondary" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </OsButton>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] uppercase tracking-wider text-[#758198]">
                <th className="px-4 py-2.5">Ledger Ref</th>
                <th className="px-4 py-2.5">Date & Time (IST)</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-right">Balance After</th>
                <th className="px-4 py-2.5">Payment Ref</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredLedger.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-medium text-[#2563EB] whitespace-nowrap">
                    {e.ledgerRef}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#758198] whitespace-nowrap">
                    {formatDateTimeIST(e.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <OsStatusTag label={e.entryType} />
                  </td>
                  <td className="px-4 py-3 text-[#17243B]">{e.description}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {e.entryType === 'DEMO_DEBIT' ? '-' : '+'}
                    {formatInrPaise(e.amountPaise)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[#0B1F44] tabular-nums whitespace-nowrap">
                    {formatInrPaise(e.balanceAfterPaise)}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#758198] whitespace-nowrap">
                    {e.relatedPaymentRef}
                  </td>
                  <td className="px-4 py-3">
                    <OsStatusTag label={e.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </OsCard>

      <AddTestMoneyModal
        open={topupOpen}
        onClose={() => setTopupOpen(false)}
        currentBalancePaise={state.wallet.balancePaise}
        onConfirmTopup={handleAddTestMoney}
      />

      <OsModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Confirm Reset Demo Wallet"
      >
        <div className="space-y-4 text-xs text-[#17243B]">
          <p className="text-[#758198]">
            This restores your fictional demo wallet balance and ledger to the configured{' '}
            <strong className="text-[#17243B]">₹10,000.00</strong> seed state and logs an audit event. Unrelated transaction history, settlements, and reconciliations remain untouched. No real financial account is affected.
          </p>
          <div className="flex justify-end gap-2">
            <OsButton variant="secondary" onClick={() => setResetConfirmOpen(false)}>
              Cancel
            </OsButton>
            <OsButton
              variant="danger"
              onClick={() => {
                handleResetWalletOnly();
                setResetConfirmOpen(false);
              }}
            >
              Confirm Wallet Reset
            </OsButton>
          </div>
        </div>
      </OsModal>
    </div>
  );
};

export const PaymentSandboxView: React.FC = () => {
  const { state, handleSimulatePayment } = useQuickPayOs();
  const [orderId, setOrderId] = useState(() => `ORD-ACME-${Math.floor(10000 + Math.random() * 89999)}`);
  const [customerName, setCustomerName] = useState('Aarav Mehta (Demo)');
  const [amountInr, setAmountInr] = useState('1000');
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [preferredProvider, setPreferredProvider] = useState<string>('AUTO');
  const [routingStrategy, setRoutingStrategy] = useState<RoutingStrategy>('balanced_score');
  const [fundingMode, setFundingMode] = useState<FundingMode>('wallet');
  const [scenario, setScenario] = useState<TestScenarioMode>('auto');
  const [description, setDescription] = useState('Acme Commerce Sandbox Checkout');
  const [idempotencyKey, setIdempotencyKey] = useState(() => `idem_${Date.now()}`);
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    duplicate?: boolean;
    error?: string;
    txn?: DemoTransaction;
  } | null>(null);

  const runSimulation = (reuseKey = false) => {
    const activeKey = reuseKey ? idempotencyKey : `idem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (!reuseKey) {
      setIdempotencyKey(activeKey);
    }
    const res = handleSimulatePayment({
      orderId,
      customerName,
      amountInr: Number(amountInr),
      method,
      preferredProvider: preferredProvider === 'AUTO' ? undefined : (preferredProvider as ProviderName),
      routingStrategy,
      fundingMode,
      scenario: reuseKey ? 'auto' : scenario,
      description,
      idempotencyKey: reuseKey ? idempotencyKey : activeKey,
    });
    setLastResult({
      ok: res.ok,
      duplicate: res.duplicate,
      error: res.error,
      txn: res.transaction,
    });
    if (res.ok && !reuseKey) {
      setOrderId(`ORD-ACME-${Math.floor(10000 + Math.random() * 89999)}`);
    }
  };

  return (
    <div className="space-y-6">
      <DemoMoneyStrip title="PAYMENT SANDBOX — ALL PROVIDERS ARE MOCK PROVIDER / SIMULATED" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Card */}
        <OsCard className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4 mb-5">
            <div>
              <h2 className="text-sm font-semibold text-[#17243B]">Simulate Payment Transaction</h2>
              <p className="text-xs text-[#758198]">
                Test wallet-funded or synthetic provider-mode checkouts without calling real PSP APIs
              </p>
            </div>
            <OsStatusTag label="Active (Demo)" />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSimulation(false);
            }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs"
          >
            <div>
              <label className="block font-medium text-[#17243B] mb-1">Order ID</label>
              <OsInput
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="font-mono"
                required
              />
            </div>

            <div>
              <label className="block font-medium text-[#17243B] mb-1">Customer Display Name (Fictional)</label>
              <OsInput
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="block font-medium text-[#17243B] mb-1">Amount (Demo INR)</label>
              <OsInput
                type="number"
                step="any"
                min="1"
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
                className="font-mono tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block font-medium text-[#17243B] mb-1">Payment Method</label>
              <OsSelect
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full"
              >
                {(['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet'] as PaymentMethod[]).map(
                  (m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  )
                )}
              </OsSelect>
            </div>

            <div>
              <label className="block font-medium text-[#17243B] mb-1">Preferred Provider (Simulated)</label>
              <OsSelect
                value={preferredProvider}
                onChange={(e) => setPreferredProvider(e.target.value)}
                className="w-full"
              >
                <option value="AUTO">Auto-select via Smart Routing</option>
                {ALL_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p} (MOCK PROVIDER / SIMULATED)
                  </option>
                ))}
              </OsSelect>
            </div>

            <div>
              <label className="block font-medium text-[#17243B] mb-1">Routing Strategy</label>
              <OsSelect
                value={routingStrategy}
                onChange={(e) => setRoutingStrategy(e.target.value as RoutingStrategy)}
                className="w-full"
              >
                <option value="balanced_score">Balanced Score</option>
                <option value="highest_success">Highest Success Benchmark</option>
                <option value="lowest_cost">Lowest Illustrative Cost</option>
                <option value="lowest_latency">Lowest Latency</option>
                <option value="fixed_priority">Fixed Provider Priority</option>
              </OsSelect>
            </div>

            <div>
              <label className="block font-medium text-[#17243B] mb-1">Funding Mode</label>
              <OsSelect
                value={fundingMode}
                onChange={(e) => setFundingMode(e.target.value as FundingMode)}
                className="w-full"
              >
                <option value="wallet">Wallet-funded test payment (debits demo wallet)</option>
                <option value="provider_sim">Provider simulation only (no wallet debit)</option>
              </OsSelect>
            </div>

            <div>
              <label className="block font-medium text-[#17243B] mb-1">Test Scenario Outcome</label>
              <OsSelect
                value={scenario}
                onChange={(e) => setScenario(e.target.value as TestScenarioMode)}
                className="w-full"
              >
                <option value="auto">Successful payment</option>
                <option value="failed">Failed payment</option>
                <option value="pending">Pending payment</option>
                <option value="insufficient_balance">Insufficient balance</option>
                <option value="provider_timeout">Provider timeout</option>
                <option value="provider_unavailable">Provider unavailable</option>
              </OsSelect>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-[#17243B] mb-1">Description</label>
              <OsInput value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-[#17243B] mb-1">
                Idempotency Key (prevents duplicate debits)
              </label>
              <div className="flex gap-2">
                <OsInput
                  value={idempotencyKey}
                  onChange={(e) => setIdempotencyKey(e.target.value)}
                  className="font-mono text-xs"
                />
                <OsButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => runSimulation(true)}
                >
                  Replay Same Key
                </OsButton>
              </div>
            </div>

            <div className="sm:col-span-2 flex items-center justify-between border-t border-slate-200 pt-4">
              <div className="text-[#758198]">
                Wallet Available:{' '}
                <span className="font-mono font-semibold text-[#0B1F44]">
                  {formatInrPaise(state.wallet.balancePaise)}
                </span>
              </div>
              <OsButton type="submit" variant="primary">
                Execute Simulated Payment
              </OsButton>
            </div>
          </form>
        </OsCard>

        {/* Detailed Simulation Result Panel */}
        <OsCard className="lg:col-span-5 p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <ShieldCheck className="h-4 w-4 text-[#12B8A6]" />
            <h2 className="text-sm font-semibold text-[#17243B]">Simulation Result Inspector</h2>
          </div>

          {!lastResult ? (
            <div className="py-10 text-center text-xs text-[#758198]">
              Submit a simulated payment on the left to inspect routing choice, wallet debit/credit balance movement, and idempotency status.
            </div>
          ) : !lastResult.ok ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 space-y-1">
              <div className="font-semibold">Payment Rejected</div>
              <p>{lastResult.error}</p>
            </div>
          ) : lastResult.txn ? (
            <div className="space-y-3 text-xs">
              {lastResult.duplicate && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[#0B1F44] font-medium">
                  Idempotent Replay: Duplicate key detected — returned prior result without a second wallet debit.
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-[#2563EB]">{lastResult.txn.txnid}</span>
                <OsStatusTag label={lastResult.txn.status} />
              </div>
              <div className="rounded-lg border border-slate-200 bg-[#F3F6FB] p-3.5 space-y-2">
                <div className="flex justify-between">
                  <span className="text-[#758198]">Amount</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatInrPaise(lastResult.txn.amountPaise)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#758198]">Mock Provider</span>
                  <span className="font-medium">{lastResult.txn.provider} (SIMULATED)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#758198]">Funding Mode</span>
                  <span className="font-mono">
                    {lastResult.txn.fundingMode === 'wallet'
                      ? 'Wallet Debit -> Merchant Test Ledger'
                      : 'Synthetic Provider Only'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#758198]">Idempotency Key</span>
                  <span className="font-mono text-[11px]">{lastResult.txn.idempotencyKey}</span>
                </div>
                {lastResult.txn.failureReason && (
                  <div className="border-t border-slate-200 pt-2 text-rose-700">
                    {lastResult.txn.failureReason}
                  </div>
                )}
              </div>
              <div className="rounded-lg border border-slate-200 p-3 flex justify-between items-center">
                <span className="text-[#758198]">Current Demo Wallet</span>
                <span className="font-mono font-bold text-[#0B1F44] tabular-nums">
                  {formatInrPaise(state.wallet.balancePaise)}
                </span>
              </div>
            </div>
          ) : null}
        </OsCard>
      </div>
    </div>
  );
};
