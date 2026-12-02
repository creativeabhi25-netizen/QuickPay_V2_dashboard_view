import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  FileCheck2,
  History,
  LogOut,
  Play,
  RefreshCcw,
  ShieldAlert,
} from 'lucide-react';
import { useQuickPayOs } from '../../os/QuickPayOsContext.tsx';
import { ALL_PROVIDERS, MOCK_PROVIDER_ADAPTERS } from '../../os/adapters/providerAdapters.ts';
import {
  formatDateTimeIST,
  formatInrPaise,
  triggerCsvDownload,
} from '../../os/formatters.ts';
import type {
  DemoDispute,
  DisputeStatus,
  MerchantSegment,
  ReconciliationException,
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

export const ReconciliationView: React.FC = () => {
  const { state, handleRunReconciliation, handleReviewReconciliation } = useQuickPayOs();
  const [timeWindowMinutes, setTimeWindowMinutes] = useState('30');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [selectedEx, setSelectedEx] = useState<ReconciliationException | null>(null);
  const [reviewStatus, setReviewStatus] =
    useState<ReconciliationException['reviewStatus']>('Under Review');
  const [reviewerNote, setReviewerNote] = useState('');

  const filtered = useMemo(() => {
    return state.reconciliations.filter((r) =>
      typeFilter === 'ALL' ? true : r.exceptionType === typeFilter
    );
  }, [state.reconciliations, typeFilter]);

  const openDrawer = (ex: ReconciliationException) => {
    setSelectedEx(ex);
    setReviewStatus(ex.reviewStatus === 'Open' ? 'Under Review' : ex.reviewStatus);
    setReviewerNote(ex.reviewerNote || '');
  };

  const submitReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEx) return;
    handleReviewReconciliation({
      exceptionId: selectedEx.id,
      reviewStatus,
      reviewerNote,
    });
    setSelectedEx(null);
  };

  const exportCsv = () => {
    triggerCsvDownload(
      `quickpay-reconciliation-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Exception Ref',
        'Txn ID',
        'Order ID',
        'Provider',
        'Exception Type',
        'Expected (INR)',
        'Observed (INR)',
        'Difference (INR)',
        'Review Status',
        'Reviewer Note',
      ],
      filtered.map((r) => [
        r.exceptionRef,
        r.txnid,
        r.orderId,
        r.provider,
        r.exceptionType,
        (r.expectedPaise / 100).toFixed(2),
        (r.observedPaise / 100).toFixed(2),
        (r.differencePaise / 100).toFixed(2),
        r.reviewStatus,
        r.reviewerNote,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#0B1F44]">
        <strong>Human-in-the-Loop Policy:</strong> QUICKPAY never auto-resolves ambiguous financial mismatches. Flagged discrepancies require manual reviewer status updates and notes recorded in the audit log.
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Matched Records</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {state.reconSummary.matchedCount.toLocaleString('en-IN')}
          </div>
        </OsCard>
        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Open / Unresolved Exceptions</div>
          <div className="mt-1 font-mono text-2xl font-bold text-rose-700 tabular-nums">
            {state.reconSummary.unmatchedCount}
          </div>
        </OsCard>
        <OsCard className="p-4">
          <div className="text-xs font-medium text-[#758198]">Configured Time Window</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0B1F44]">
            ±{state.reconSummary.timeWindowMinutes} min
          </div>
        </OsCard>
        <OsCard className="p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center gap-2">
            <OsInput
              type="number"
              min={5}
              max={1440}
              value={timeWindowMinutes}
              onChange={(e) => setTimeWindowMinutes(e.target.value)}
              className="h-8 font-mono text-xs"
              aria-label="Reconciliation window minutes"
            />
            <OsButton
              size="sm"
              variant="primary"
              onClick={() => handleRunReconciliation(Math.max(5, Number(timeWindowMinutes) || 30))}
            >
              <Play className="h-3 w-3" />
              Run Recon
            </OsButton>
          </div>
          <div className="text-[11px] text-[#758198]">
            Last run: {state.reconSummary.lastRunAt ? formatDateTimeIST(state.reconSummary.lastRunAt) : '—'}
          </div>
        </OsCard>
      </div>

      <OsCard className="p-4 flex flex-wrap items-center justify-between gap-3">
        <OsSelect value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="ALL">All 5 Exception Types</option>
          <option value="Amount mismatch">Amount mismatch</option>
          <option value="Missing provider record">Missing provider record</option>
          <option value="Duplicate record">Duplicate record</option>
          <option value="Settlement mismatch">Settlement mismatch</option>
          <option value="Timing mismatch">Timing mismatch</option>
        </OsSelect>

        <OsButton size="sm" variant="secondary" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5" />
          Export Reconciliation CSV
        </OsButton>
      </OsCard>

      <OsCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] uppercase text-[#758198]">
              <tr>
                <th className="px-4 py-3">Exception Ref / Txn</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Expected</th>
                <th className="px-4 py-3 text-right">Observed</th>
                <th className="px-4 py-3 text-right">Difference</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-mono font-semibold text-[#0B1F44]">{r.exceptionRef}</div>
                    <div className="font-mono text-[11px] text-[#758198]">{r.txnid}</div>
                  </td>
                  <td className="px-4 py-3 font-medium">{r.provider}</td>
                  <td className="px-4 py-3 text-[#17243B]">{r.exceptionType}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatInrPaise(r.expectedPaise)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatInrPaise(r.observedPaise)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-rose-700 tabular-nums">
                    {formatInrPaise(r.differencePaise)}
                  </td>
                  <td className="px-4 py-3">
                    <OsStatusTag label={r.reviewStatus} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <OsButton size="sm" variant="secondary" onClick={() => openDrawer(r)}>
                      Review
                    </OsButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </OsCard>

      <OsDrawer
        open={Boolean(selectedEx)}
        onClose={() => setSelectedEx(null)}
        title={selectedEx ? `Review Exception ${selectedEx.exceptionRef}` : ''}
        subtitle={selectedEx?.txnid}
      >
        {selectedEx && (
          <div className="space-y-5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-[#F3F6FB] p-4 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#758198]">Exception Category</span>
                <span className="font-semibold">{selectedEx.exceptionType}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#758198]">Expected vs Observed</span>
                <span className="font-mono">
                  {formatInrPaise(selectedEx.expectedPaise)} vs{' '}
                  {formatInrPaise(selectedEx.observedPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#758198]">Difference</span>
                <span className="font-mono font-bold text-rose-700">
                  {formatInrPaise(selectedEx.differencePaise)}
                </span>
              </div>
            </div>

            <form onSubmit={submitReview} className="space-y-3">
              <div>
                <label className="block font-medium text-[#17243B] mb-1">Review Decision</label>
                <OsSelect
                  value={reviewStatus}
                  onChange={(e) =>
                    setReviewStatus(e.target.value as ReconciliationException['reviewStatus'])
                  }
                  className="w-full"
                >
                  <option value="Open">Open</option>
                  <option value="Under Review">Under Review</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Escalated">Escalated</option>
                </OsSelect>
              </div>
              <div>
                <label className="block font-medium text-[#17243B] mb-1">Reviewer Note</label>
                <OsInput
                  value={reviewerNote}
                  onChange={(e) => setReviewerNote(e.target.value)}
                  placeholder="Document reconciliation verification note..."
                />
              </div>
              <OsButton type="submit" variant="primary" className="w-full">
                <FileCheck2 className="h-3.5 w-3.5" />
                Save Manual Review & Log Audit Event
              </OsButton>
            </form>

            <div>
              <div className="font-semibold text-[#17243B] mb-2">Resolution History</div>
              {selectedEx.resolutionHistory.length === 0 ? (
                <div className="text-[#758198]">No manual review actions recorded yet.</div>
              ) : (
                <div className="space-y-2">
                  {selectedEx.resolutionHistory.map((h, i) => (
                    <div key={i} className="rounded-lg border border-slate-200 p-2.5">
                      <div className="flex justify-between font-medium">
                        <span>{h.status}</span>
                        <span className="text-[11px] text-[#758198]">
                          {formatDateTimeIST(h.timestamp)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[#758198]">{h.note}</div>
                      <div className="mt-0.5 text-[10px] text-slate-500">Actor: {h.actor}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </OsDrawer>
    </div>
  );
};

export const DisputesView: React.FC = () => {
  const { state, handleUpdateDispute } = useQuickPayOs();
  const [selected, setSelected] = useState<DemoDispute | null>(null);
  const [status, setStatus] = useState<DisputeStatus>('Under review');
  const [evidenceStatus, setEvidenceStatus] =
    useState<DemoDispute['evidenceStatus']>('Uploaded (Demo)');
  const [notes, setNotes] = useState('');

  const openDispute = (d: DemoDispute) => {
    setSelected(d);
    setStatus(d.status);
    setEvidenceStatus(d.evidenceStatus);
    setNotes(d.notes);
  };

  const saveDispute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    handleUpdateDispute({
      disputeId: selected.id,
      status,
      evidenceStatus,
      notes,
    });
    setSelected(null);
  };

  const exportCsv = () => {
    triggerCsvDownload(
      `quickpay-disputes-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Dispute Ref',
        'Txn ID',
        'Provider',
        'Amount (INR)',
        'Reason',
        'Evidence Status',
        'Status',
        'Response Deadline',
      ],
      state.disputes.map((d) => [
        d.disputeRef,
        d.txnid,
        d.provider,
        (d.amountPaise / 100).toFixed(2),
        d.reason,
        d.evidenceStatus,
        d.status,
        d.responseDeadline,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <DemoMoneyStrip title="SIMULATED DISPUTES & CHARGEBACK WORKFLOW — DEMO RECORDS ONLY" />

      <div className="flex justify-end">
        <OsButton size="sm" variant="secondary" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5" />
          Export Disputes CSV
        </OsButton>
      </div>

      <OsCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] uppercase text-[#758198]">
              <tr>
                <th className="px-4 py-3">Dispute Ref / Txn</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Deadline</th>
                <th className="px-4 py-3">Evidence</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.disputes.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-mono font-semibold text-[#0B1F44]">{d.disputeRef}</div>
                    <div className="font-mono text-[11px] text-[#758198]">{d.txnid}</div>
                  </td>
                  <td className="px-4 py-3 font-medium">{d.provider}</td>
                  <td className="px-4 py-3 text-[#17243B]">{d.reason}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                    {formatInrPaise(d.amountPaise)}
                  </td>
                  <td className="px-4 py-3 text-[#758198]">{d.responseDeadline}</td>
                  <td className="px-4 py-3">{d.evidenceStatus}</td>
                  <td className="px-4 py-3">
                    <OsStatusTag label={d.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <OsButton size="sm" variant="secondary" onClick={() => openDispute(d)}>
                      Manage
                    </OsButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </OsCard>

      <OsDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Dispute ${selected.disputeRef}` : ''}
        subtitle={selected?.txnid}
      >
        {selected && (
          <form onSubmit={saveDispute} className="space-y-4 text-xs">
            <div className="rounded-lg border border-slate-200 bg-[#F3F6FB] p-3 space-y-1">
              <div className="font-semibold text-[#0B1F44]">{selected.reason}</div>
              <div className="text-[#758198]">
                Disputed Amount: {formatInrPaise(selected.amountPaise)} · Deadline:{' '}
                {selected.responseDeadline}
              </div>
            </div>
            <div>
              <label className="block font-medium text-[#17243B] mb-1">Dispute Status</label>
              <OsSelect
                value={status}
                onChange={(e) => setStatus(e.target.value as DisputeStatus)}
                className="w-full"
              >
                <option value="Needs evidence">Needs evidence</option>
                <option value="Under review">Under review</option>
                <option value="Submitted">Submitted</option>
                <option value="Won">Won</option>
                <option value="Lost">Lost</option>
              </OsSelect>
            </div>
            <div>
              <label className="block font-medium text-[#17243B] mb-1">Evidence Upload State</label>
              <OsSelect
                value={evidenceStatus}
                onChange={(e) =>
                  setEvidenceStatus(e.target.value as DemoDispute['evidenceStatus'])
                }
                className="w-full"
              >
                <option value="Pending upload">Pending upload</option>
                <option value="Uploaded (Demo)">Uploaded (Demo)</option>
                <option value="Accepted">Accepted</option>
                <option value="Not required">Not required</option>
              </OsSelect>
            </div>
            <div>
              <label className="block font-medium text-[#17243B] mb-1">Analyst Notes</label>
              <OsInput value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <OsButton type="submit" variant="primary" className="w-full">
              <ShieldAlert className="h-3.5 w-3.5" />
              Update Simulated Dispute
            </OsButton>
          </form>
        )}
      </OsDrawer>
    </div>
  );
};

export const CommercialsView: React.FC = () => {
  const [monthlyGmvInr, setMonthlyGmvInr] = useState('100000000'); // ₹10 Cr illustrative
  const [commissionPct, setCommissionPct] = useState('0.05');
  const [merchantCount, setMerchantCount] = useState('25');
  const [saasFeeInr, setSaasFeeInr] = useState('15000');
  const [implFeeInr, setImplFeeInr] = useState('25000');
  const [otherRevInr, setOtherRevInr] = useState('45000');

  const calc = useMemo(() => {
    const gmv = Math.max(0, Number(monthlyGmvInr) || 0);
    const pct = Math.max(0, Number(commissionPct) || 0);
    const count = Math.max(1, Number(merchantCount) || 1);
    const saas = Math.max(0, Number(saasFeeInr) || 0);
    const impl = Math.max(0, Number(implFeeInr) || 0);
    const other = Math.max(0, Number(otherRevInr) || 0);

    const referralRev = gmv * (pct / 100);
    const saasRev = count * saas;
    const implRev = count * impl;
    const totalRev = referralRev + saasRev + implRev + other;
    const arpa = totalRev / count;

    return { gmv, pct, count, saas, impl, other, referralRev, saasRev, implRev, totalRev, arpa };
  }, [monthlyGmvInr, commissionPct, merchantCount, saasFeeInr, implFeeInr, otherRevInr]);

  const exportCsv = () => {
    triggerCsvDownload(
      `quickpay-commercial-assumptions-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Metric', 'Value (INR / %)', 'Formula Note'],
      [
        ['Monthly Merchant GMV (Planning Input)', calc.gmv.toFixed(2), 'User assumption'],
        ['Illustrative Commission Rate (%)', calc.pct.toFixed(4), 'Planning benchmark'],
        ['Active Merchant Count', calc.count, 'User assumption'],
        ['Estimated Referral Commission Revenue', calc.referralRev.toFixed(2), 'GMV * (Commission% / 100)'],
        ['Monthly SaaS Revenue', calc.saasRev.toFixed(2), 'Merchant Count * SaaS Fee'],
        ['Implementation Fee Revenue', calc.implRev.toFixed(2), 'Merchant Count * Implementation Fee'],
        ['Other Services Revenue', calc.other.toFixed(2), 'Direct input'],
        ['Total Illustrative Gross Revenue', calc.totalRev.toFixed(2), 'Referral + SaaS + Impl + Other'],
        ['Average Revenue Per Account (ARPA)', calc.arpa.toFixed(2), 'Total Revenue / Merchant Count'],
      ]
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
        <strong>Illustrative Planning Assumptions Only:</strong> Commission rates (0.03%, 0.05%, 0.10%) and fee inputs are internal planning scenarios, not guaranteed PSP partner margins or live commercial contracts.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <OsCard className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-sm font-semibold text-[#17243B]">Commercial Calculator Inputs</h2>
            <OsButton size="sm" variant="secondary" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" />
              CSV
            </OsButton>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-[#17243B] mb-1">
                Monthly Processed GMV (INR)
              </label>
              <OsInput
                type="number"
                value={monthlyGmvInr}
                onChange={(e) => setMonthlyGmvInr(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block font-medium text-[#17243B] mb-1">
                Planning Commission Rate (%)
              </label>
              <div className="flex gap-2 mb-1.5">
                {['0.03', '0.05', '0.10'].map((preset) => (
                  <OsButton
                    key={preset}
                    size="sm"
                    variant={commissionPct === preset ? 'primary' : 'secondary'}
                    onClick={() => setCommissionPct(preset)}
                  >
                    {preset}%
                  </OsButton>
                ))}
              </div>
              <OsInput
                type="number"
                step="0.01"
                value={commissionPct}
                onChange={(e) => setCommissionPct(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#17243B] mb-1">Merchant Count</label>
                <OsInput
                  type="number"
                  value={merchantCount}
                  onChange={(e) => setMerchantCount(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17243B] mb-1">SaaS Fee / Merchant (INR)</label>
                <OsInput
                  type="number"
                  value={saasFeeInr}
                  onChange={(e) => setSaasFeeInr(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#17243B] mb-1">Impl. Fee / Merchant (INR)</label>
                <OsInput
                  type="number"
                  value={implFeeInr}
                  onChange={(e) => setImplFeeInr(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17243B] mb-1">Other Services Rev (INR)</label>
                <OsInput
                  type="number"
                  value={otherRevInr}
                  onChange={(e) => setOtherRevInr(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>
          </div>
        </OsCard>

        <OsCard className="lg:col-span-7 p-5 space-y-5">
          <div className="border-b border-slate-200 pb-3">
            <h2 className="text-sm font-semibold text-[#17243B]">
              Projected Revenue Output (Illustrative)
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 bg-[#F3F6FB] p-4">
              <div className="text-xs text-[#758198]">Estimated Referral Commission</div>
              <div className="mt-1 font-mono text-xl font-bold text-[#0B1F44] tabular-nums">
                {formatInrPaise(Math.round(calc.referralRev * 100))}
              </div>
              <div className="mt-1 text-[11px] text-[#758198]">
                Formula: GMV × {calc.pct}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-[#F3F6FB] p-4">
              <div className="text-xs text-[#758198]">Monthly SaaS Subscription Revenue</div>
              <div className="mt-1 font-mono text-xl font-bold text-[#0B1F44] tabular-nums">
                {formatInrPaise(Math.round(calc.saasRev * 100))}
              </div>
              <div className="mt-1 text-[11px] text-[#758198]">
                Formula: {calc.count} merchants × ₹{calc.saas.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
              <div className="text-xs text-[#2563EB] font-medium">Total Gross Revenue (Scenario)</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#0B1F44] tabular-nums">
                {formatInrPaise(Math.round(calc.totalRev * 100))}
              </div>
              <div className="mt-1 text-[11px] text-[#758198]">
                Includes Implementation + Other Services
              </div>
            </div>
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
              <div className="text-xs text-teal-800 font-medium">Average Revenue Per Account (ARPA)</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#0B1F44] tabular-nums">
                {formatInrPaise(Math.round(calc.arpa * 100))}
              </div>
              <div className="mt-1 text-[11px] text-[#758198]">
                Total Gross Revenue ÷ {calc.count} accounts
              </div>
            </div>
          </div>
        </OsCard>
      </div>
    </div>
  );
};

export const MerchantIntelView: React.FC = () => {
  const { state } = useQuickPayOs();
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<MerchantSegment | 'ALL'>('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.merchants.filter((m) => {
      if (segment !== 'ALL' && m.segment !== segment) return false;
      if (q && !m.merchantName.toLowerCase().includes(q) && !m.accountOwner.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [state.merchants, search, segment]);

  const exportCsv = () => {
    triggerCsvDownload(
      `quickpay-merchant-intelligence-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Merchant Name',
        'Segment',
        'Monthly GMV (INR)',
        'Primary Provider',
        'Provider Count',
        'Status',
        'Estimated Commission (INR)',
        'Recon Exceptions',
        'Account Owner',
      ],
      filtered.map((m) => [
        m.merchantName,
        m.segment,
        (m.monthlyGmvPaise / 100).toFixed(2),
        m.currentProvider,
        m.providerCount,
        m.status,
        (m.estimatedCommissionPaise / 100).toFixed(2),
        m.reconExceptionsCount,
        m.accountOwner,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <OsCard className="p-4">
          <div className="text-xs text-[#758198]">Fictional Merchant Portfolio</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0B1F44]">
            {state.merchants.length}
          </div>
        </OsCard>
        <OsCard className="p-4">
          <div className="text-xs text-[#758198]">Active Activation Rate (Demo)</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-700">
            {(
              (state.merchants.filter((m) => m.status === 'Active (Demo)').length /
                Math.max(1, state.merchants.length)) *
              100
            ).toFixed(0)}
            %
          </div>
        </OsCard>
        <OsCard className="p-4">
          <div className="text-xs text-[#758198]">Total Illustrative Monthly GMV</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#0B1F44] tabular-nums">
            {formatInrPaise(state.merchants.reduce((acc, m) => acc + m.monthlyGmvPaise, 0))}
          </div>
        </OsCard>
        <OsCard className="p-4">
          <div className="text-xs text-[#758198]">90-Day Simulated Retention</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#12B8A6]">94.0%</div>
        </OsCard>
      </div>

      <OsCard className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <OsInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search fictional merchant or owner..."
            className="w-64"
          />
          <OsSelect
            value={segment}
            onChange={(e) => setSegment(e.target.value as MerchantSegment | 'ALL')}
          >
            <option value="ALL">All 6 Segments</option>
            <option value="D2C">D2C</option>
            <option value="E-commerce">E-commerce</option>
            <option value="Startups">Startups</option>
            <option value="NBFCs">NBFCs</option>
            <option value="Retail">Retail</option>
            <option value="Enterprise">Enterprise</option>
          </OsSelect>
        </div>

        <OsButton size="sm" variant="secondary" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5" />
          Export Merchants CSV
        </OsButton>
      </OsCard>

      <OsCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] uppercase text-[#758198]">
              <tr>
                <th className="px-4 py-3">Merchant</th>
                <th className="px-4 py-3">Segment</th>
                <th className="px-4 py-3 text-right">Monthly GMV</th>
                <th className="px-4 py-3">Primary PSP</th>
                <th className="px-4 py-3 text-right">Est. Comm (0.05%)</th>
                <th className="px-4 py-3 text-right">Recon Exceptions</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Owner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-medium text-[#0B1F44]">{m.merchantName}</td>
                  <td className="px-4 py-3">{m.segment}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatInrPaise(m.monthlyGmvPaise)}
                  </td>
                  <td className="px-4 py-3">
                    {m.currentProvider} ({m.providerCount} total)
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                    {formatInrPaise(m.estimatedCommissionPaise)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {m.reconExceptionsCount}
                  </td>
                  <td className="px-4 py-3">
                    <OsStatusTag label={m.status} />
                  </td>
                  <td className="px-4 py-3 text-[#758198]">{m.accountOwner}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </OsCard>
    </div>
  );
};

export const ReportsView: React.FC = () => {
  const { state, notify } = useQuickPayOs();

  const reports = [
    {
      title: '1. Transactions Report',
      count: `${state.transactions.length.toLocaleString('en-IN')} rows`,
      desc: 'All synthetic & sandbox transactions including wallet-funded payments.',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-transactions.csv',
          ['Txn ID', 'Order ID', 'Provider', 'Method', 'Amount (INR)', 'Status', 'Funding Mode', 'Created At (IST)'],
          state.transactions.map((t) => [
            t.txnid,
            t.orderId,
            t.provider,
            t.method,
            (t.amountPaise / 100).toFixed(2),
            t.status,
            t.fundingMode,
            formatDateTimeIST(t.createdAt),
          ])
        ),
    },
    {
      title: '2. Test Money Wallet Ledger',
      count: `${state.walletLedger.length} entries`,
      desc: 'Credits, simulated payment debits, refund credits, and wallet resets.',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-wallet-ledger.csv',
          ['Ledger Ref', 'Type', 'Amount (INR)', 'Balance After (INR)', 'Description', 'Created At (IST)'],
          state.walletLedger.map((w) => [
            w.ledgerRef,
            w.entryType,
            (w.amountPaise / 100).toFixed(2),
            (w.balanceAfterPaise / 100).toFixed(2),
            w.description,
            formatDateTimeIST(w.createdAt),
          ])
        ),
    },
    {
      title: '3. Sandbox Payments Report',
      count: `${state.transactions.filter((t) => t.id.startsWith('txn_17') || t.fundingMode === 'wallet').length} live-sim rows`,
      desc: 'Interactive checkout payments executed in Payment Sandbox.',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-sandbox-payments.csv',
          ['Txn ID', 'Order ID', 'Provider', 'Funding Mode', 'Amount (INR)', 'Status', 'Created At (IST)'],
          state.transactions
            .filter((t) => t.fundingMode === 'wallet' || !t.idempotencyKey.startsWith('idem_seed_'))
            .map((t) => [
              t.txnid,
              t.orderId,
              t.provider,
              t.fundingMode,
              (t.amountPaise / 100).toFixed(2),
              t.status,
              formatDateTimeIST(t.createdAt),
            ])
        ),
    },
    {
      title: '4. Payment Providers Benchmarks',
      count: `${ALL_PROVIDERS.length} mock adapters`,
      desc: 'Illustrative benchmark success rates, latencies, fees, and sandbox specs.',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-providers.csv',
          ['Provider', 'Status', 'Success Rate (%)', 'Latency (ms)', 'Fee (%)', 'Sandbox Endpoint'],
          ALL_PROVIDERS.map((p) => {
            const h = MOCK_PROVIDER_ADAPTERS[p].getHealth();
            return [
              p,
              h.healthIndicator,
              h.benchmarkSuccessRate,
              h.avgLatencyMs,
              h.illustrativeFeePct,
              h.sandboxSpec.sandboxEndpoint,
            ];
          })
        ),
    },
    {
      title: '5. Settlements Report',
      count: `${state.settlements.length} batches`,
      desc: 'Gross, fees, tax, adjustments, and net settlement batches.',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-settlements.csv',
          ['Batch ID', 'Provider', 'Gross (INR)', 'Fees+Tax (INR)', 'Net Settlement (INR)', 'Status'],
          state.settlements.map((s) => [
            s.batchId,
            s.provider,
            (s.grossPaise / 100).toFixed(2),
            ((s.feesPaise + s.taxPaise) / 100).toFixed(2),
            (s.netSettlementPaise / 100).toFixed(2),
            s.status,
          ])
        ),
    },
    {
      title: '6. Reconciliation Exceptions',
      count: `${state.reconciliations.length} exceptions`,
      desc: 'Amount, missing record, duplicate, settlement, and timing mismatches.',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-reconciliation.csv',
          ['Exception Ref', 'Txn ID', 'Type', 'Difference (INR)', 'Review Status', 'Note'],
          state.reconciliations.map((r) => [
            r.exceptionRef,
            r.txnid,
            r.exceptionType,
            (r.differencePaise / 100).toFixed(2),
            r.reviewStatus,
            r.reviewerNote,
          ])
        ),
    },
    {
      title: '7. Refunds Report',
      count: `${state.refunds.length} refunds`,
      desc: 'Simulated full and partial refunds with wallet refund credit history.',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-refunds.csv',
          ['Refund Ref', 'Txn ID', 'Provider', 'Funding Mode', 'Amount (INR)', 'Status'],
          state.refunds.map((r) => [
            r.refundRef,
            r.txnid,
            r.provider,
            r.fundingMode,
            (r.amountPaise / 100).toFixed(2),
            r.status,
          ])
        ),
    },
    {
      title: '8. Disputes Report',
      count: `${state.disputes.length} disputes`,
      desc: 'Simulated chargebacks, response deadlines, and evidence states.',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-disputes.csv',
          ['Dispute Ref', 'Txn ID', 'Provider', 'Amount (INR)', 'Status', 'Evidence Status'],
          state.disputes.map((d) => [
            d.disputeRef,
            d.txnid,
            d.provider,
            (d.amountPaise / 100).toFixed(2),
            d.status,
            d.evidenceStatus,
          ])
        ),
    },
    {
      title: '9. Merchant Intelligence Report',
      count: `${state.merchants.length} profiles`,
      desc: 'Fictional D2C, E-commerce, Startup, NBFC, Retail, and Enterprise profiles.',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-merchants.csv',
          ['Merchant', 'Segment', 'Monthly GMV (INR)', 'Primary PSP', 'Status'],
          state.merchants.map((m) => [
            m.merchantName,
            m.segment,
            (m.monthlyGmvPaise / 100).toFixed(2),
            m.currentProvider,
            m.status,
          ])
        ),
    },
    {
      title: '10. Commercial Assumptions Report',
      count: 'Illustrative baseline',
      desc: 'Baseline commercial commission assumptions (0.03%, 0.05%, 0.10%).',
      download: () =>
        triggerCsvDownload(
          'quickpay-report-commercials.csv',
          ['Scenario', 'Monthly GMV (INR)', 'Commission (%)', 'Illustrative Commission (INR)'],
          [
            ['Conservative', '100000000.00', '0.03', '30000.00'],
            ['Baseline', '100000000.00', '0.05', '50000.00'],
            ['Upside', '100000000.00', '0.10', '100000.00'],
          ]
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <DemoMoneyStrip title="CSV REPORT EXPORTS — FORMULA-INJECTION SANITIZED FOR EXCEL & SHEETS" />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {reports.map((rep) => (
          <OsCard key={rep.title} className="p-5 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-[#0B1F44]">{rep.title}</div>
              <div className="mt-0.5 text-xs text-[#758198]">{rep.desc}</div>
              <div className="mt-1.5 font-mono text-[11px] font-medium text-[#2563EB]">
                {rep.count}
              </div>
            </div>
            <OsButton
              size="sm"
              variant="secondary"
              onClick={() => {
                rep.download();
                notify('success', `Downloaded ${rep.title} CSV.`);
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV
            </OsButton>
          </OsCard>
        ))}
      </div>
    </div>
  );
};

export const IntegrationsView: React.FC = () => {
  const { session, firebaseStatus, signInWithGoogle, signOutUser } = useQuickPayOs();

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <OsCard className="p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[#2563EB]" />
              <h2 className="text-sm font-semibold text-[#17243B]">
                Firebase Auth & Cloud Firestore Sync
              </h2>
            </div>
            <OsStatusTag
              label={firebaseStatus.reachable ? 'Active (Demo)' : 'Pending'}
            />
          </div>

          <div className="space-y-2 text-xs">
            <div className="rounded-lg border border-slate-200 bg-[#F3F6FB] p-3">
              <div className="text-[#758198]">Firestore Connection Check</div>
              <div className="mt-0.5 font-medium text-[#0B1F44]">
                {firebaseStatus.message}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3 space-y-1">
              <div className="text-[#758198]">Current Session Identity</div>
              <div className="font-semibold text-[#0B1F44]">
                {session.mode === 'firebase_google'
                  ? `${session.displayName} (${session.email})`
                  : 'Local Demo Session (No sign-in required)'}
              </div>
              <div className="text-[11px] text-[#758198]">
                Role: {session.role} · Mode: {session.mode}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {session.mode === 'firebase_google' ? (
              <OsButton variant="secondary" onClick={() => void signOutUser()}>
                <LogOut className="h-3.5 w-3.5" />
                Sign Out (Revert to Local Demo)
              </OsButton>
            ) : (
              <OsButton variant="primary" onClick={() => void signInWithGoogle()}>
                Sign in with Google for Cloud Sync
              </OsButton>
            )}
          </div>
        </OsCard>

        <OsCard className="p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-sm font-semibold text-[#17243B]">
              Local IndexedDB + Mock PSP Sandbox Registry
            </h2>
            <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
              DEMO / SANDBOX ONLY
            </span>
          </div>

          <div className="space-y-2 text-xs text-[#17243B]">
            <div className="flex items-center gap-2 text-emerald-700 font-medium">
              <CheckCircle2 className="h-4 w-4" />
              IndexedDB persistence (quickpay_merchant_os_db) active for offline-capable demo retention.
            </div>
            <p className="text-[#758198]">
              Captured Sandbox API documentation targets for future backend-mediated test integrations:
            </p>
            <ul className="space-y-1.5 list-disc pl-4 text-[11px] text-[#758198]">
              <li>
                <strong>PayU Test</strong>: <span className="font-mono">https://test.payu.in/_payment</span> (server-side SHA-512 hash + salt).
              </li>
              <li>
                <strong>Razorpay Test Mode</strong>: <span className="font-mono">rzp_test_*</span> Basic Auth (Key Secret server-side only).
              </li>
              <li>
                <strong>Cashfree Sandbox</strong>: <span className="font-mono">https://sandbox.cashfree.com/pg/orders</span> (<span className="font-mono">x-client-id</span>, <span className="font-mono">x-client-secret</span>, <span className="font-mono">x-api-version</span>).
              </li>
            </ul>
          </div>
        </OsCard>
      </div>
    </div>
  );
};

export const AuditLogView: React.FC = () => {
  const { state } = useQuickPayOs();
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('ALL');

  const eventTypes = useMemo(() => {
    return Array.from(new Set(state.auditLogs.map((a) => a.eventType)));
  }, [state.auditLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.auditLogs.filter((a) => {
      if (eventFilter !== 'ALL' && a.eventType !== eventFilter) return false;
      if (
        q &&
        !a.summary.toLowerCase().includes(q) &&
        !a.reference.toLowerCase().includes(q) &&
        !a.actor.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.auditLogs, search, eventFilter]);

  return (
    <div className="space-y-5">
      <OsCard className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <OsInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search audit reference, summary, or actor..."
            className="w-72"
          />
          <OsSelect value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}>
            <option value="ALL">All Event Types</option>
            {eventTypes.map((et) => (
              <option key={et} value={et}>
                {et}
              </option>
            ))}
          </OsSelect>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-[#758198]">
          <History className="h-3.5 w-3.5" />
          Append-only log ({filtered.length} events)
        </div>
      </OsCard>

      <OsCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F3F6FB] text-[11px] uppercase text-[#758198]">
              <tr>
                <th className="px-4 py-3">Timestamp (IST)</th>
                <th className="px-4 py-3">Event Type</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Before → After</th>
                <th className="px-4 py-3">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 text-[#758198] whitespace-nowrap">
                    {formatDateTimeIST(a.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] font-semibold text-[#0B1F44]">
                    {a.eventType}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">{a.reference}</td>
                  <td className="px-4 py-3 text-[#758198]">{a.actor}</td>
                  <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap">
                    {a.beforeValue || a.afterValue
                      ? `${a.beforeValue ?? '—'} → ${a.afterValue ?? '—'}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-[#17243B]">{a.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </OsCard>
    </div>
  );
};

export const SettingsView: React.FC = () => {
  const {
    state,
    handleResetWalletOnly,
    handleRestoreSampleTxns,
    handleResetAllDemo,
  } = useQuickPayOs();

  const [confirmMode, setConfirmMode] = useState<
    null | 'wallet' | 'txns' | 'all'
  >(null);

  const executeConfirm = () => {
    if (confirmMode === 'wallet') handleResetWalletOnly();
    if (confirmMode === 'txns') handleRestoreSampleTxns();
    if (confirmMode === 'all') handleResetAllDemo();
    setConfirmMode(null);
  };

  return (
    <div className="space-y-6">
      <DemoMoneyStrip />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <OsCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#17243B] border-b border-slate-200 pb-3">
            Default Demo Workspace Metadata
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-[#758198]">Business Name</div>
              <div className="mt-0.5 font-semibold">{state.workspace.businessName}</div>
            </div>
            <div>
              <div className="text-[#758198]">Merchant ID</div>
              <div className="mt-0.5 font-mono font-semibold">{state.workspace.merchantId}</div>
            </div>
            <div>
              <div className="text-[#758198]">Country & Currency</div>
              <div className="mt-0.5 font-semibold">
                {state.workspace.country} ({state.workspace.currency})
              </div>
            </div>
            <div>
              <div className="text-[#758198]">Timezone</div>
              <div className="mt-0.5 font-mono">{state.workspace.timezone}</div>
            </div>
            <div>
              <div className="text-[#758198]">Operating Mode</div>
              <div className="mt-0.5 font-mono font-semibold text-amber-700">
                {state.workspace.mode} (Simulated Money Only)
              </div>
            </div>
            <div>
              <div className="text-[#758198]">Current Demo Wallet</div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums">
                {formatInrPaise(state.wallet.balancePaise)}
              </div>
            </div>
          </div>
        </OsCard>

        <OsCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#17243B] border-b border-slate-200 pb-3">
            Demo Reset & Recovery Controls
          </h2>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
              <div>
                <div className="font-semibold text-[#0B1F44]">Reset Wallet Only</div>
                <div className="text-[#758198]">
                  Resets demo wallet to ₹10,000.00 while preserving all transactions and settings.
                </div>
              </div>
              <OsButton size="sm" variant="secondary" onClick={() => setConfirmMode('wallet')}>
                <RefreshCcw className="h-3.5 w-3.5" />
                Reset Wallet
              </OsButton>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
              <div>
                <div className="font-semibold text-[#0B1F44]">Restore Sample Transactions</div>
                <div className="text-[#758198]">
                  Restores the 2,200 seeded synthetic transactions without clearing wallet balance.
                </div>
              </div>
              <OsButton size="sm" variant="secondary" onClick={() => setConfirmMode('txns')}>
                Restore 2,200 Txns
              </OsButton>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50/50 p-3">
              <div>
                <div className="font-semibold text-rose-900">Reset All Demo Data</div>
                <div className="text-rose-700">
                  Restores entire workspace (wallet, 2,200 transactions, settlements, recon, disputes, rules).
                </div>
              </div>
              <OsButton size="sm" variant="danger" onClick={() => setConfirmMode('all')}>
                Reset All Data
              </OsButton>
            </div>
          </div>
        </OsCard>
      </div>

      <OsModal
        open={Boolean(confirmMode)}
        onClose={() => setConfirmMode(null)}
        title="Confirm Demo Reset Action"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[#17243B]">
            {confirmMode === 'wallet'
              ? 'Reset the fictional test-money wallet back to ₹10,000.00? Transactions, settlements, and audit logs remain preserved.'
              : confirmMode === 'txns'
                ? 'Restore the 2,200 seeded synthetic transactions while keeping your current wallet balance?'
                : 'Reset ALL demo workspace data (wallet, transactions, refunds, reconciliations, disputes, and rules) back to initial seed state?'}
          </p>
          <div className="flex justify-end gap-2">
            <OsButton variant="secondary" onClick={() => setConfirmMode(null)}>
              Cancel
            </OsButton>
            <OsButton
              variant={confirmMode === 'all' ? 'danger' : 'primary'}
              onClick={executeConfirm}
            >
              Confirm Reset
            </OsButton>
          </div>
        </div>
      </OsModal>
    </div>
  );
};
