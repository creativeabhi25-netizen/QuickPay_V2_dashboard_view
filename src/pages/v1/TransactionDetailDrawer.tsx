import React, { useEffect, useState } from 'react';
import { Check, Copy, RotateCcw, ShieldCheck } from 'lucide-react';
import { formatDateTimeShort, formatInrFromPaise } from '../../lib/formatInr.ts';
import {
  QpButton,
  QpDrawer,
  QpErrorState,
  QpStatusBadge,
  cn,
} from '../../components/ui/QuickPayPrimitives.tsx';

interface TimelineEvent {
  label: string;
  timestamp: string;
  detail: string;
  tone?: string;
}

interface PaymentDetail {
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
  customerPhone: string;
  failureReason: string | null;
  rawRequest: unknown;
  rawResponse: unknown;
  timeline: TimelineEvent[];
  verifiedAt: string | null;
  createdAt: string;
}

interface RefundSummary {
  id: string;
  refundToken: string;
  mihpayid: string | null;
  amountPaise: number;
  status: string;
  reason: string;
  createdAt: string;
}

export const TransactionDetailDrawer: React.FC<{
  txnid: string | null;
  onClose: () => void;
}> = ({ txnid, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<PaymentDetail | null>(null);
  const [refunds, setRefunds] = useState<RefundSummary[]>([]);
  const [jsonTab, setJsonTab] = useState<'response' | 'request'>('response');
  const [copied, setCopied] = useState(false);
  const [phaseNote, setPhaseNote] = useState<string | null>(null);

  const loadDetail = async (targetTxnId: string) => {
    setLoading(true);
    setError(null);
    setPhaseNote(null);
    try {
      const res = await fetch(`/api/v1/payments/${encodeURIComponent(targetTxnId)}`);
      const data = (await res.json()) as {
        payment?: PaymentDetail;
        refunds?: RefundSummary[];
        error?: string;
      };
      if (!res.ok || !data.payment) {
        setError(data.error ?? 'Failed to load transaction details.');
        setDetail(null);
      } else {
        setDetail(data.payment);
        setRefunds(data.refunds ?? []);
      }
    } catch {
      setError('Network error while fetching transaction details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (txnid) {
      loadDetail(txnid);
    } else {
      setDetail(null);
      setError(null);
      setPhaseNote(null);
    }
  }, [txnid]);

  const jsonString = detail
    ? JSON.stringify(jsonTab === 'response' ? detail.rawResponse : detail.rawRequest, null, 2)
    : '';

  const handleCopyJson = async () => {
    if (!jsonString) return;
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard unavailability in headless environments
    }
  };

  return (
    <QpDrawer
      open={Boolean(txnid)}
      onClose={onClose}
      title={detail ? `Payment ${detail.txnid}` : 'Transaction Details'}
      subtitle={detail?.mihpayid ? `mihpayid: ${detail.mihpayid}` : 'Awaiting gateway reference'}
    >
      {loading && (
        <div className="space-y-4">
          <div className="h-20 rounded-[10px] bg-[#E5E7EB]/60 animate-pulse" />
          <div className="h-32 rounded-[10px] bg-[#E5E7EB]/60 animate-pulse" />
          <div className="h-44 rounded-[10px] bg-[#E5E7EB]/60 animate-pulse" />
        </div>
      )}

      {!loading && error && (
        <QpErrorState message={error} onRetry={() => txnid && loadDetail(txnid)} />
      )}

      {!loading && !error && detail && (
        <div className="space-y-6">
          {/* Amount & Status Summary */}
          <div className="rounded-[10px] border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-[#475569]">Captured / Order Amount</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
                  {formatInrFromPaise(detail.amountPaise)}
                </div>
                <div className="mt-1 text-xs text-[#475569]">
                  {detail.productInfo} · {detail.method.toUpperCase()} via{' '}
                  <span className="font-medium text-[#0F172A]">{detail.provider}</span>
                </div>
              </div>
              <QpStatusBadge status={detail.status} />
            </div>

            {detail.failureReason && (
              <div className="mt-3 rounded-[8px] border border-[#FECDCA] bg-[#FEF3F2] px-3 py-2 text-xs text-[#D92D20]">
                {detail.failureReason}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3">
              <QpButton
                variant="primary"
                size="sm"
                onClick={() =>
                  setPhaseNote(
                    'Verify with PayU (postservice verify_payment command) activates in Phase 2.'
                  )
                }
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Verify with PayU
              </QpButton>
              <QpButton
                variant="secondary"
                size="sm"
                disabled={detail.status === 'failed' || detail.status === 'created'}
                onClick={() =>
                  setPhaseNote(
                    'Refund creation (cancel_refund_transaction & check_action_status) activates in Phase 2.'
                  )
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Refund
              </QpButton>
            </div>

            {phaseNote && (
              <div className="mt-3 rounded-[8px] border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                {phaseNote}
              </div>
            )}
          </div>

          {/* Status Timeline */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569] mb-3">
              Status Timeline
            </h3>
            <div className="space-y-3 border-l border-[#E5E7EB] ml-2 pl-4">
              {detail.timeline.map((ev, idx) => (
                <div key={idx} className="relative">
                  <span
                    className={cn(
                      'absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white',
                      ev.tone === 'danger'
                        ? 'bg-[#D92D20]'
                        : ev.tone === 'warning'
                          ? 'bg-[#E5A00D]'
                          : ev.tone === 'success'
                            ? 'bg-[#12A150]'
                            : 'bg-[#3B5BFF]'
                    )}
                    aria-hidden="true"
                  />
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A]">{ev.label}</span>
                    <span className="font-mono text-[11px] text-[#64748B] tabular-nums shrink-0">
                      {formatDateTimeShort(ev.timestamp)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#475569]">{ev.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Customer Metadata */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569] mb-2.5">
              Customer
            </h3>
            <div className="grid grid-cols-2 gap-3 rounded-[10px] border border-[#E5E7EB] p-4 text-xs">
              <div>
                <div className="text-[#64748B]">Name</div>
                <div className="mt-0.5 font-medium text-[#0F172A]">{detail.customerName}</div>
              </div>
              <div>
                <div className="text-[#64748B]">Phone</div>
                <div className="mt-0.5 font-mono text-[#0F172A] tabular-nums">
                  {detail.customerPhone || '—'}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[#64748B]">Email</div>
                <div className="mt-0.5 font-mono text-[#0F172A]">{detail.customerEmail}</div>
              </div>
            </div>
          </div>

          {/* Refunds attached to transaction */}
          {refunds.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569] mb-2.5">
                Refunds ({refunds.length})
              </h3>
              <div className="divide-y divide-[#E5E7EB] rounded-[10px] border border-[#E5E7EB]">
                {refunds.map((rf) => (
                  <div key={rf.id} className="flex items-center justify-between px-4 py-3 text-xs">
                    <div>
                      <div className="font-mono font-medium text-[#0F172A]">{rf.refundToken}</div>
                      <div className="text-[#475569] mt-0.5">{rf.reason}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-semibold text-[#0F172A] tabular-nums">
                        {formatInrFromPaise(rf.amountPaise)}
                      </div>
                      <div className="mt-1">
                        <QpStatusBadge status={rf.status} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Raw Request / Response JSON Viewer */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1 rounded-[8px] border border-[#E5E7EB] bg-[#F6F7F9] p-0.5">
                <button
                  type="button"
                  onClick={() => setJsonTab('response')}
                  className={cn(
                    'rounded-[6px] px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors',
                    jsonTab === 'response'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  )}
                >
                  Raw Response
                </button>
                <button
                  type="button"
                  onClick={() => setJsonTab('request')}
                  className={cn(
                    'rounded-[6px] px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors',
                    jsonTab === 'request'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  )}
                >
                  Raw Request
                </button>
              </div>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1 rounded-[6px] border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#12A150]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy JSON'}
              </button>
            </div>
            <pre className="max-h-64 overflow-auto rounded-[10px] border border-[#E5E7EB] bg-[#0B1220] p-4 font-mono text-[11px] leading-relaxed text-[#E2E8F0]">
              {jsonString}
            </pre>
          </div>
        </div>
      )}
    </QpDrawer>
  );
};
