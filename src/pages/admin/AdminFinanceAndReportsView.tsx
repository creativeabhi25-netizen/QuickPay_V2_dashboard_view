import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, FileUp, Plus } from 'lucide-react';
import { ApiError, apiClient, downloadWithAuth } from '../../lib/api.ts';
import { formatDateTime, formatMinorCurrency, formatProviderName, formatShortDate } from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  CommercialPlanRecord,
  DisputeRecord,
  DisputeStage,
  DocumentRecord,
  DocumentScope,
  MerchantSummary,
  ReconciliationExceptionRecord,
} from '../../shared/types.ts';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
  ModalPanel,
  StatusText,
} from '../../components/ui/Primitives.tsx';

const DISPUTE_STAGES: DisputeStage[] = [
  'dispute_received',
  'merchant_notified',
  'evidence_requested',
  'evidence_submitted',
  'under_provider_review',
  'won',
  'lost',
  'reversed',
  'closed',
];

const SAMPLE_RECON_CSV = `transaction_id,settled_amount_minor
txn_mer_verve_d2c_1,245525
txn_mer_verve_d2c_2,150000
UNKNOWN_PSP_REF_999,49900`;

export function AdminDisputesAndReconView() {
  const { token, hasPermission } = useAuth();
  const canWrite = hasPermission('finance:write');

  const [disputes, setDisputes] = useState<DisputeRecord[]>([]);
  const [metrics, setMetrics] = useState<{ totalDisputes: number; openExposureMinor: number; disputeRatioPct: number } | null>(null);
  const [exceptions, setExceptions] = useState<ReconciliationExceptionRecord[]>([]);
  const [batches, setBatches] = useState<Array<Record<string, unknown>>>([]);

  const [showNewDispute, setShowNewDispute] = useState(false);
  const [dispTxnId, setDispTxnId] = useState('');
  const [dispReason, setDispReason] = useState('');

  const [reconProvider, setReconProvider] = useState('razorpay');
  const [reconCsv, setReconCsv] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, rRes] = await Promise.all([
        apiClient.get<{ disputes: DisputeRecord[]; metrics: NonNullable<typeof metrics> }>('/api/admin/disputes', token),
        apiClient.get<{ exceptions: ReconciliationExceptionRecord[]; batches: Array<Record<string, unknown>> }>('/api/admin/reconciliation/exceptions', token),
      ]);
      setDisputes(dRes.disputes);
      setMetrics(dRes.metrics);
      setExceptions(rRes.exceptions);
      setBatches(rRes.batches);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load disputes & reconciliation.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const createDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/api/admin/disputes', { transactionId: dispTxnId, reason: dispReason }, token);
      setShowNewDispute(false);
      setDispTxnId('');
      setDispReason('');
      setFeedback('Opened dispute and notified merchant workspace.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create dispute.');
    }
  };

  const updateDisputeStage = async (id: string, stage: DisputeStage) => {
    try {
      await apiClient.patch(`/api/admin/disputes/${id}`, { stage }, token);
      setFeedback(`Updated dispute stage to ${stage.replace(/_/g, ' ')}.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update dispute.');
    }
  };

  const runReconImport = async () => {
    setError(null);
    try {
      const res = await apiClient.post<{ batchId: string; totalRows: number; matchedRows: number; exceptionRows: number }>(
        '/api/admin/reconciliation/import-csv',
        { providerCode: reconProvider, csvText: reconCsv },
        token
      );
      setReconCsv('');
      setFeedback(`Batch ${res.batchId}: ${res.matchedRows}/${res.totalRows} matched, ${res.exceptionRows} exceptions flagged.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reconciliation CSV import failed.');
    }
  };

  const resolveException = async (id: string, status: 'investigating' | 'resolved' | 'escalated') => {
    try {
      await apiClient.patch(
        `/api/admin/reconciliation/exceptions/${id}`,
        {
          investigationStatus: status,
          resolutionNotes: status === 'resolved' ? 'Verified and closed via Finance ops.' : 'Assigned for investigation.',
        },
        token
      );
      setFeedback(`Exception ${id} marked ${status}.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Exception update failed.');
    }
  };

  if (loading) return <LoadingState label="Loading Disputes & CSV Reconciliation..." />;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">
            Disputes, Chargebacks & CSV Reconciliation
          </h1>
          <p className="text-xs text-[#5E6760] mt-1">
            9-stage dispute resolution workflow & multi-provider settlement CSV mismatch detection
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowNewDispute(true)}
            className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Open Dispute</span>
          </button>
        )}
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      {metrics && (
        <div className="grid grid-cols-1 sm:grid-cols-3 border border-[#E4E1D6] bg-[#FCFCF9] divide-y sm:divide-y-0 sm:divide-x divide-[#E4E1D6]">
          <div className="p-5">
            <p className="text-xs text-[#5E6760]">Total Disputes</p>
            <p className="font-mono text-2xl font-semibold tabular-nums mt-1">{metrics.totalDisputes}</p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#5E6760]">Open Exposure (Sandbox)</p>
            <p className="font-mono text-2xl font-semibold tabular-nums mt-1">
              {formatMinorCurrency(metrics.openExposureMinor)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#5E6760]">Chargeback Ratio</p>
            <p className="font-mono text-2xl font-semibold tabular-nums mt-1">{metrics.disputeRatioPct}%</p>
          </div>
        </div>
      )}

      {/* Disputes Table */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <div className="px-5 py-4 border-b border-[#E4E1D6]">
          <h2 className="font-display text-base font-semibold text-[#171B18]">Disputes Queue</h2>
        </div>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-4 font-medium">Dispute / Txn</th>
              <th className="py-3 px-4 font-medium">Merchant</th>
              <th className="py-3 px-4 font-medium">Reason & Merchant Note</th>
              <th className="py-3 px-4 font-medium text-right">Amount</th>
              <th className="py-3 px-4 font-medium">Deadline</th>
              <th className="py-3 px-4 font-medium">Stage (9-Step)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {disputes.map((d) => (
              <tr key={d.id}>
                <td className="py-3 px-4 font-mono text-xs">
                  <p className="text-[#171B18]">{d.id}</p>
                  <p className="text-[11px] text-[#5E6760]">{d.transactionId}</p>
                </td>
                <td className="py-3 px-4 text-xs">{d.merchantName || d.merchantId}</td>
                <td className="py-3 px-4 text-xs">
                  <p className="font-medium text-[#171B18]">{d.reason}</p>
                  {d.merchantResponse && (
                    <p className="text-[11px] text-[#0F2A1E] mt-0.5">Merchant response: {d.merchantResponse}</p>
                  )}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">
                  {formatMinorCurrency(d.amountMinor, d.currency)}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-[#5E6760]">{d.responseDeadline}</td>
                <td className="py-3 px-4">
                  {canWrite ? (
                    <select
                      value={d.stage}
                      aria-label={`Stage for dispute ${d.id}`}
                      onChange={(e) => updateDisputeStage(d.id, e.target.value as DisputeStage)}
                      className="px-2 py-1 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
                    >
                      {DISPUTE_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <StatusText status={d.stage} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* CSV Reconciliation Importer */}
      {canWrite && (
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#171B18]">
                Provider Settlement CSV Reconciliation Engine
              </h2>
              <p className="text-xs text-[#5E6760]">
                Paste or upload settlement rows to match internal transactions and flag amount/missing exceptions
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReconCsv(SAMPLE_RECON_CSV)}
              className="px-3 py-1.5 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              Load Sample Provider CSV
            </button>
          </div>
          <div className="flex flex-wrap gap-3 items-center">
            <select
              value={reconProvider}
              onChange={(e) => setReconProvider(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              <option value="razorpay">Razorpay</option>
              <option value="payu">PayU</option>
              <option value="cashfree">Cashfree</option>
              <option value="paytm">Paytm</option>
              <option value="stripe">Stripe</option>
            </select>
            <button
              type="button"
              disabled={!reconCsv.trim()}
              onClick={runReconImport}
              className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] disabled:opacity-50"
            >
              Run Settlement Matching
            </button>
          </div>
          <textarea
            rows={4}
            value={reconCsv}
            onChange={(e) => setReconCsv(e.target.value)}
            placeholder="transaction_id,settled_amount_minor"
            className="w-full p-3 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
          />
          {batches.length > 0 && (
            <p className="font-mono text-[11px] text-[#5E6760]">
              Recent batches: {batches.slice(0, 3).map((b) => `${b.id} (${b.matched_rows}/${b.total_rows})`).join(' · ')}
            </p>
          )}
        </div>
      )}

      {/* Exceptions Table */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <div className="px-5 py-4 border-b border-[#E4E1D6]">
          <h2 className="font-display text-base font-semibold text-[#171B18]">
            Reconciliation Exceptions Queue ({exceptions.length})
          </h2>
        </div>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-4 font-medium">Exception / Provider</th>
              <th className="py-3 px-4 font-medium">Reason</th>
              <th className="py-3 px-4 font-medium text-right">Variance</th>
              <th className="py-3 px-4 font-medium">Status</th>
              {canWrite && <th className="py-3 px-4 font-medium text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {exceptions.map((e) => (
              <tr key={e.id}>
                <td className="py-3 px-4 text-xs">
                  <p className="font-mono font-medium">{e.exceptionType.replace(/_/g, ' ')}</p>
                  <p className="text-[11px] text-[#5E6760]">
                    {e.merchantName} · {formatProviderName(e.providerCode)}
                  </p>
                </td>
                <td className="py-3 px-4 text-xs text-[#3A423C]">{e.reason}</td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums text-[#991B1B]">
                  {formatMinorCurrency(e.differenceMinor)}
                </td>
                <td className="py-3 px-4">
                  <StatusText status={e.investigationStatus} />
                </td>
                {canWrite && (
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    {e.investigationStatus !== 'resolved' && (
                      <>
                        <button
                          type="button"
                          onClick={() => resolveException(e.id, 'investigating')}
                          className="text-xs underline underline-offset-4 text-[#854D0E]"
                        >
                          Investigate
                        </button>
                        <button
                          type="button"
                          onClick={() => resolveException(e.id, 'resolved')}
                          className="text-xs font-medium text-[#0F2A1E] underline underline-offset-4"
                        >
                          Resolve
                        </button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModalPanel open={showNewDispute} onClose={() => setShowNewDispute(false)} title="Open Sandbox Dispute">
        <form onSubmit={createDispute} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Transaction ID *</label>
            <input
              required
              value={dispTxnId}
              onChange={(e) => setDispTxnId(e.target.value)}
              placeholder="e.g. txn_mer_verve_d2c_1"
              className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Dispute Reason *</label>
            <input
              required
              minLength={5}
              value={dispReason}
              onChange={(e) => setDispReason(e.target.value)}
              placeholder="e.g. Customer claimed service not rendered"
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNewDispute(false)} className="px-4 py-2 text-xs border border-[#E4E1D6]">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]">
              Log Dispute
            </button>
          </div>
        </form>
      </ModalPanel>
    </div>
  );
}

export function AdminCommercialsView() {
  const { token, hasPermission } = useAuth();
  const canWrite = hasPermission('commercials:write');

  const [plans, setPlans] = useState<CommercialPlanRecord[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [merchants, setMerchants] = useState<MerchantSummary[]>([]);

  const [showCreate, setShowCreate] = useState(false);
  const [merchantId, setMerchantId] = useState('');
  const [providerCode, setProviderCode] = useState('razorpay');
  const [paymentMethod, setPaymentMethod] = useState<'all' | 'upi' | 'card' | 'netbanking' | 'wallet'>('all');
  const [providerCostBps, setProviderCostBps] = useState('175');
  const [merchantPriceBps, setMerchantPriceBps] = useState('181');
  const [tierRuleSummary, setTierRuleSummary] = useState('Planning bracket: 6 bps (0.06%) QUICKPAY orchestration markup');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, mRes] = await Promise.all([
        apiClient.get<{ plans: CommercialPlanRecord[]; revenueSummary: Record<string, number> }>('/api/admin/commercials', token),
        apiClient.get<{ merchants: MerchantSummary[] }>('/api/admin/merchants', token),
      ]);
      setPlans(cRes.plans);
      setSummary(cRes.revenueSummary);
      setMerchants(mRes.merchants);
      if (mRes.merchants.length > 0 && !merchantId) {
        setMerchantId(mRes.merchants[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load commercial rules.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const createPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiClient.post<{ quickpayMarkupBps: number; versionNumber: number }>(
        '/api/admin/commercials',
        {
          merchantId,
          providerCode,
          paymentMethod,
          providerCostBps: Number(providerCostBps),
          merchantPriceBps: Number(merchantPriceBps),
          tierRuleSummary,
          effectiveDate: new Date().toISOString().slice(0, 10),
        },
        token
      );
      setShowCreate(false);
      setFeedback(`Created plan v${res.versionNumber} with ${res.quickpayMarkupBps} bps (${(res.quickpayMarkupBps / 100).toFixed(2)}%) margin.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create commercial plan.');
    }
  };

  const approvePlan = async (id: string) => {
    try {
      await apiClient.patch(`/api/admin/commercials/${id}/approve`, {}, token);
      setFeedback('Commercial plan approved and activated for automated revenue computation.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Approval failed.');
    }
  };

  if (loading) return <LoadingState label="Loading Commercials & Revenue Ledger..." />;
  if (error && plans.length === 0) return <ErrorState message={error} onRetry={load} />;

  const previewMarkup = Math.max(0, Number(merchantPriceBps || 0) - Number(providerCostBps || 0));

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">
            Commercials, Margins (0.03%–0.10%) & Revenue Ledger
          </h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Internal confidential pricing engine · Never exposed to merchants or unauthorized platform roles
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Commercial Plan</span>
          </button>
        )}
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E4E1D6] bg-[#FCFCF9] divide-y lg:divide-y-0 lg:divide-x divide-[#E4E1D6]">
        <div className="p-5">
          <p className="text-xs text-[#5E6760]">Eligible Sandbox GMV</p>
          <p className="font-mono text-xl font-semibold tabular-nums mt-1">
            {formatMinorCurrency(summary.eligible_gmv_minor || 0)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#5E6760]">Provider Cost Basis</p>
          <p className="font-mono text-xl font-semibold tabular-nums mt-1">
            {formatMinorCurrency(summary.provider_cost_minor || 0)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#5E6760]">QUICKPAY Net Revenue</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-[#0F2A1E] mt-1">
            {formatMinorCurrency(summary.quickpay_revenue_minor || 0)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#5E6760]">Earned vs Pending Comm.</p>
          <p className="font-mono text-sm font-semibold tabular-nums mt-1.5">
            {formatMinorCurrency(summary.earned_commission_minor || 0)} /{' '}
            {formatMinorCurrency(summary.pending_commission_minor || 0)}
          </p>
        </div>
      </div>

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-4 font-medium">Merchant / Provider</th>
              <th className="py-3 px-4 font-medium">Method & Version</th>
              <th className="py-3 px-4 font-medium text-right">Provider Cost</th>
              <th className="py-3 px-4 font-medium text-right">Merchant Price</th>
              <th className="py-3 px-4 font-medium text-right">QUICKPAY Markup</th>
              <th className="py-3 px-4 font-medium">Approval Status</th>
              {canWrite && <th className="py-3 px-4 font-medium text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {plans.map((p) => (
              <tr key={p.id}>
                <td className="py-3 px-4 text-xs">
                  <p className="font-semibold text-[#171B18]">{p.merchantName}</p>
                  <p className="text-[11px] text-[#5E6760]">{formatProviderName(p.providerCode)}</p>
                </td>
                <td className="py-3 px-4 font-mono text-xs">
                  {p.paymentMethod.toUpperCase()} · v{p.versionNumber}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">{p.providerCostBps} bps</td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">{p.merchantPriceBps} bps</td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums font-semibold text-[#0F2A1E]">
                  {p.quickpayMarkupBps} bps ({(p.quickpayMarkupBps / 100).toFixed(2)}%)
                </td>
                <td className="py-3 px-4">
                  <StatusText status={p.approvalStatus} />
                </td>
                {canWrite && (
                  <td className="py-3 px-4 text-right">
                    {p.approvalStatus === 'pending_approval' && (
                      <button
                        type="button"
                        onClick={() => approvePlan(p.id)}
                        className="px-3 py-1 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        <span>Approve</span>
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModalPanel
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create Versioned Commercial Margin Plan"
        subtitle="Indicative planning markup bracket: 3 bps (0.03%) to 10 bps (0.10%)."
      >
        <form onSubmit={createPlan} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Merchant</label>
              <select
                value={merchantId}
                onChange={(e) => setMerchantId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Provider</label>
              <select
                value={providerCode}
                onChange={(e) => setProviderCode(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="razorpay">Razorpay</option>
                <option value="payu">PayU</option>
                <option value="cashfree">Cashfree</option>
                <option value="paytm">Paytm</option>
                <option value="stripe">Stripe</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="all">All Methods</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="netbanking">Netbanking</option>
                <option value="wallet">Wallet</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Provider Cost (bps)</label>
              <input
                type="number"
                required
                value={providerCostBps}
                onChange={(e) => setProviderCostBps(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Merchant Price (bps)</label>
              <input
                type="number"
                required
                value={merchantPriceBps}
                onChange={(e) => setMerchantPriceBps(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>
          <p className="font-mono text-xs text-[#0F2A1E] bg-[#F1EFE8] p-2.5">
            Computed QUICKPAY Margin: {previewMarkup} bps ({(previewMarkup / 100).toFixed(2)}%)
          </p>
          <div>
            <label className="block text-xs font-medium mb-1">Tier Rule Summary</label>
            <input
              value={tierRuleSummary}
              onChange={(e) => setTierRuleSummary(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-xs border border-[#E4E1D6]">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]">
              Create Version
            </button>
          </div>
        </form>
      </ModalPanel>
    </div>
  );
}

const REPORT_CATALOG = [
  { id: 'daily_transaction', label: 'Daily Transaction Report' },
  { id: 'monthly_transaction', label: 'Monthly Transaction Report' },
  { id: 'merchant_gmv', label: 'Merchant-wise GMV Report' },
  { id: 'provider_performance', label: 'Provider Performance Report' },
  { id: 'payment_method', label: 'Payment Method Breakdown Report' },
  { id: 'failure_analysis', label: 'Failure & Error Analysis Report' },
  { id: 'settlement', label: 'Settlement Register Report' },
  { id: 'refund', label: 'Refund Ledger Report' },
  { id: 'dispute', label: 'Dispute Lifecycle Report' },
  { id: 'chargeback', label: 'Chargeback Exposure Report' },
  { id: 'reconciliation', label: 'Reconciliation Match Report' },
  { id: 'revenue', label: 'QUICKPAY Revenue Ledger Report' },
  { id: 'commercial', label: 'Commercial Rules Report' },
  { id: 'merchant_onboarding', label: 'Merchant Onboarding Funnel Report' },
  { id: 'sales_performance', label: 'Sales Team Performance Report' },
];

export function AdminVaultAndReportsView() {
  const { token, hasPermission } = useAuth();
  const canUpload =
    hasPermission('onboarding:write') ||
    hasPermission('providers:write') ||
    hasPermission('finance:write');

  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [scopeFilter, setScopeFilter] = useState('all');

  const [reportType, setReportType] = useState('daily_transaction');
  const [reportPayload, setReportPayload] = useState<{
    dataOrigin: string;
    generatedAt: string;
    rows: Array<Record<string, unknown>>;
  } | null>(null);

  const [showUpload, setShowUpload] = useState(false);
  const [docScope, setDocScope] = useState<DocumentScope>('provider_agreement');
  const [docType, setDocType] = useState('Reseller Agreement Draft');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('application/pdf');
  const [contentBase64, setContentBase64] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = scopeFilter !== 'all' ? `?scope=${encodeURIComponent(scopeFilter)}` : '';
      const [dRes, rRes] = await Promise.all([
        apiClient.get<{ documents: DocumentRecord[] }>(`/api/admin/documents${qs}`, token),
        apiClient.get<NonNullable<typeof reportPayload>>(
          `/api/admin/reports/generate?type=${encodeURIComponent(reportType)}`,
          token
        ),
      ]);
      setDocs(dRes.documents);
      setReportPayload(rRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load Vault & Reports.');
    } finally {
      setLoading(false);
    }
  }, [token, scopeFilter, reportType]);

  useEffect(() => {
    load();
  }, [load]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setMimeType(file.type || 'application/octet-stream');
    const reader = new FileReader();
    reader.onload = () => setContentBase64(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const uploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.post(
        '/api/admin/documents',
        {
          scope: docScope,
          ownerType: docScope === 'provider_agreement' ? 'provider' : 'platform',
          ownerId: 'platform',
          docType,
          fileName: fileName || 'document.txt',
          mimeType,
          contentBase64: contentBase64 || btoa('QUICKPAY Sandbox Encrypted Vault Document'),
        },
        token
      );
      setShowUpload(false);
      setFileName('');
      setContentBase64('');
      setFeedback('Uploaded and encrypted document into central vault.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Document upload failed.');
    }
  };

  if (loading && !reportPayload) return <LoadingState label="Loading Document Vault & Report Generators..." />;

  const cols = reportPayload?.rows[0] ? Object.keys(reportPayload.rows[0]) : [];

  return (
    <div className="space-y-10">
      {/* 15 Report Generators */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#171B18]">
              Report Generators & Central Document Vault
            </h1>
            <p className="text-xs text-[#5E6760] mt-1">
              15 operational & financial reports with formula-safe CSV export + encrypted document storage
            </p>
          </div>
        </div>

        {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
        {feedback && (
          <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
        )}

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
                aria-label="Select platform report generator"
                className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                {REPORT_CATALOG.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              {reportPayload && (
                <span className="font-mono text-[11px] text-[#5E6760]">
                  Origin: {reportPayload.dataOrigin} · Generated {formatDateTime(reportPayload.generatedAt)}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                token &&
                downloadWithAuth(
                  `/api/admin/reports/generate?type=${encodeURIComponent(reportType)}&format=csv`,
                  `quickpay-${reportType}-report.csv`,
                  token
                )
              }
              className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Safe CSV</span>
            </button>
          </div>

          <div className="border border-[#E4E1D6] overflow-x-auto max-h-72 overflow-y-auto">
            {reportPayload && reportPayload.rows.length > 0 ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E4E1D6] bg-[#F9F8F4] text-[#5E6760]">
                    {cols.map((c) => (
                      <th key={c} className="py-2.5 px-3 font-mono font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1EFE8]">
                  {reportPayload.rows.slice(0, 25).map((row, idx) => (
                    <tr key={idx}>
                      {cols.map((c) => (
                        <td key={c} className="py-2 px-3 font-mono text-[#171B18] whitespace-nowrap">
                          {String(row[c] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-6 text-center text-xs text-[#5E6760]">No rows available for this report yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Central Document Vault */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[#171B18]">
            Central Encrypted Document Vault ({docs.length})
          </h2>
          <div className="flex items-center gap-2">
            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#FCFCF9]"
            >
              <option value="all">All Scopes</option>
              <option value="merchant_kyc">Merchant KYC</option>
              <option value="provider_agreement">Provider Agreements</option>
              <option value="commercial_annexure">Commercial Annexures</option>
              <option value="dispute_evidence">Dispute Evidence</option>
              <option value="internal_doc">Internal Docs</option>
            </select>
            {canUpload && (
              <button
                type="button"
                onClick={() => setShowUpload(true)}
                className="px-3.5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Upload to Vault</span>
              </button>
            )}
          </div>
        </div>

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
                <th className="py-3 px-4 font-medium">Document Type</th>
                <th className="py-3 px-4 font-medium">Scope / Owner</th>
                <th className="py-3 px-4 font-medium">File / SHA-256</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFE8]">
              {docs.map((d) => (
                <tr key={d.id}>
                  <td className="py-3 px-4 text-xs font-medium text-[#171B18]">
                    {d.docType} <span className="font-mono text-[#5E6760]">v{d.versionNumber}</span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#5E6760]">
                    {d.scope} · {d.ownerId}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-[#5E6760]">
                    {d.fileName} ({d.checksumSha256.slice(0, 12)}…)
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={d.status} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => token && downloadWithAuth(`/api/documents/${d.id}/download`, d.fileName, token)}
                      className="text-xs font-medium text-[#0F2A1E] underline underline-offset-4"
                    >
                      Decrypt & Download
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ModalPanel open={showUpload} onClose={() => setShowUpload(false)} title="Upload Encrypted Vault Document">
        <form onSubmit={uploadDoc} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Scope</label>
              <select
                value={docScope}
                onChange={(e) => setDocScope(e.target.value as DocumentScope)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="provider_agreement">Provider Agreement</option>
                <option value="commercial_annexure">Commercial Annexure</option>
                <option value="technical_doc">Technical Integration Doc</option>
                <option value="internal_doc">Internal Policy / Compliance</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Document Label *</label>
              <input
                required
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Select File (PDF, PNG, JPG, CSV, TXT · Max 5MB)</label>
            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.csv,.txt" onChange={handleFilePick} className="text-xs" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowUpload(false)} className="px-4 py-2 text-xs border border-[#E4E1D6]">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]">
              Encrypt & Store
            </button>
          </div>
        </form>
      </ModalPanel>
    </div>
  );
}
