import React, { useCallback, useEffect, useState } from 'react';
import { FileUp, Send, ShieldCheck } from 'lucide-react';
import { ApiError, apiClient, downloadWithAuth } from '../../lib/api.ts';
import { formatMinorCurrency, formatProviderName, formatShortDate } from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  DisputeRecord,
  DocumentRecord,
  MerchantOnboardingAppRecord,
  MerchantProviderMappingRecord,
} from '../../shared/types.ts';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
  StatusText,
} from '../../components/ui/Primitives.tsx';

const ONBOARDING_STEP_LABELS = [
  '1. Company Info',
  '2. Tax & Entity',
  '3. Signatory & Bank',
  '4. KYC Documents',
  '5. Risk Review',
  '6. Agreement & Sandbox',
  '7. Go-Live Checklist',
];

export function MerchantOnboardingView({
  merchantIdQuery,
  canEditProfile,
}: {
  merchantIdQuery: string;
  canEditProfile: boolean;
}) {
  const { token } = useAuth();
  const [app, setApp] = useState<MerchantOnboardingAppRecord | null>(null);
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form fields
  const [legalEntityName, setLegalEntityName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [constitution, setConstitution] = useState('Private Limited');
  const [gstin, setGstin] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [repName, setRepName] = useState('');
  const [repDesignation, setRepDesignation] = useState('');
  const [repEmail, setRepEmail] = useState('');
  const [repPhone, setRepPhone] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');

  // Document upload
  const [docType, setDocType] = useState('Certificate of Incorporation');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('application/pdf');
  const [contentBase64, setContentBase64] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [onb, dc] = await Promise.all([
        apiClient.get<{ application: MerchantOnboardingAppRecord }>(`/api/merchant/onboarding${merchantIdQuery}`, token),
        apiClient.get<{ documents: DocumentRecord[] }>(`/api/merchant/documents${merchantIdQuery}`, token),
      ]);
      const a = onb.application;
      setApp(a);
      setDocs(dc.documents.filter((d) => d.scope === 'merchant_kyc'));
      setLegalEntityName(a.legalEntityName);
      setBrandName(a.brandName);
      setConstitution(a.constitution);
      setGstin(a.gstin);
      setRepName(a.repName);
      setRepDesignation(a.repDesignation);
      setRepEmail(a.repEmail);
      setRepPhone(a.repPhone);
      setBankAccountHolder(a.bankAccountHolder);
      setBankName(a.bankName);
      setBankIfsc(a.bankIfsc);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load onboarding profile.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const saveDossier = async (submitForReview: boolean) => {
    setError(null);
    try {
      const res = await apiClient.put<{ application: MerchantOnboardingAppRecord }>(
        `/api/merchant/onboarding${merchantIdQuery}`,
        {
          currentStep: submitForReview ? Math.max(app?.currentStep ?? 4, 4) : undefined,
          submitForReview,
          legalEntityName,
          brandName,
          constitution,
          gstin,
          panNumber: panNumber.trim() || undefined,
          repName,
          repDesignation,
          repEmail,
          repPhone,
          bankAccountHolder,
          bankName,
          bankAccountNumber: bankAccountNumber.trim() || undefined,
          bankIfsc,
        },
        token
      );
      setApp(res.application);
      setPanNumber('');
      setBankAccountNumber('');
      setFeedback(
        submitForReview
          ? 'Onboarding & KYC dossier submitted for compliance review.'
          : 'Saved onboarding details (PAN & Bank Account encrypted and masked).'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update onboarding dossier.');
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setMimeType(file.type || 'application/pdf');
    const reader = new FileReader();
    reader.onload = () => setContentBase64(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const uploadKycDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.post(
        `/api/merchant/documents${merchantIdQuery}`,
        {
          scope: 'merchant_kyc',
          ownerType: 'merchant',
          docType,
          fileName: fileName || `${docType.toLowerCase().replace(/\s+/g, '_')}.txt`,
          mimeType,
          contentBase64: contentBase64 || btoa(`QUICKPAY Sandbox KYC Document: ${docType}`),
        },
        token
      );
      setFileName('');
      setContentBase64('');
      setFeedback(`Uploaded "${docType}" to encrypted KYC vault.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Document upload failed.');
    }
  };

  if (loading) return <LoadingState label="Loading 7-Step Onboarding & KYC Dossier..." />;
  if (error && !app) return <ErrorState message={error} onRetry={load} />;
  if (!app) return null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">
            Onboarding, KYC & Verification Dossier
          </h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Bank account numbers & PAN are AES-256 encrypted at rest and displayed masked only
          </p>
        </div>
        <StatusText status={app.status} />
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      {/* 7-Step Progress Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 border border-[#E4E1D6] bg-[#FCFCF9] divide-y sm:divide-y-0 sm:divide-x divide-[#E4E1D6]">
        {ONBOARDING_STEP_LABELS.map((label, idx) => {
          const stepNum = idx + 1;
          const active = app.currentStep >= stepNum;
          return (
            <div
              key={label}
              className={`p-3 text-xs ${active ? 'bg-[#0F2A1E] text-[#F9F8F4]' : 'text-[#5E6760]'}`}
            >
              <p className="font-mono text-[11px]">{label}</p>
            </div>
          );
        })}
      </div>

      {app.reviewerRemarks && (
        <FeedbackBanner type="info" message={`Reviewer Remarks: ${app.reviewerRemarks}`} />
      )}

      {/* Steps 1-3 Form */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-5">
        <h2 className="font-display text-base font-semibold text-[#171B18]">
          Entity, Tax, Signatory & Settlement Bank Profile
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Legal Entity Name</label>
            <input
              disabled={!canEditProfile}
              value={legalEntityName}
              onChange={(e) => setLegalEntityName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Brand Name</label>
            <input
              disabled={!canEditProfile}
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Constitution</label>
            <input
              disabled={!canEditProfile}
              value={constitution}
              onChange={(e) => setConstitution(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">GSTIN</label>
            <input
              disabled={!canEditProfile}
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              Business PAN (Stored Masked: <span className="font-mono">{app.panMasked || 'Unset'}</span>)
            </label>
            <input
              disabled={!canEditProfile}
              value={panNumber}
              onChange={(e) => setPanNumber(e.target.value)}
              placeholder="Enter PAN to set/update"
              className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Authorised Representative</label>
            <input
              disabled={!canEditProfile}
              value={repName}
              onChange={(e) => setRepName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Bank Account Holder</label>
            <input
              disabled={!canEditProfile}
              value={bankAccountHolder}
              onChange={(e) => setBankAccountHolder(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Bank Name & IFSC</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                disabled={!canEditProfile}
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Bank"
                className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
              <input
                disabled={!canEditProfile}
                value={bankIfsc}
                onChange={(e) => setBankIfsc(e.target.value)}
                placeholder="IFSC"
                className="px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              Bank Account (Masked: <span className="font-mono">{app.bankAccountMasked || 'Unset'}</span>)
            </label>
            <input
              disabled={!canEditProfile}
              value={bankAccountNumber}
              onChange={(e) => setBankAccountNumber(e.target.value)}
              placeholder="Enter account to encrypt & mask"
              className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
        </div>

        {canEditProfile && (
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => saveDossier(false)}
              className="px-4 py-2 text-xs font-medium border border-[#0F2A1E] text-[#0F2A1E]"
            >
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => saveDossier(true)}
              className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Submit Application for KYC Review</span>
            </button>
          </div>
        )}
      </div>

      {/* Step 4: KYC Document Upload & Status */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-5">
        <h2 className="font-display text-base font-semibold text-[#171B18]">
          Step 4 · KYC Document Upload & Verification Vault
        </h2>

        {canEditProfile && (
          <form onSubmit={uploadKycDoc} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium mb-1">Document Type</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="Certificate of Incorporation">Certificate of Incorporation</option>
                <option value="PAN Card">Business PAN Card</option>
                <option value="GST Registration">GST Registration Certificate</option>
                <option value="Cancelled Cheque">Cancelled Cheque / Bank Proof</option>
                <option value="Board Resolution">Authorised Signatory Board Resolution</option>
                <option value="MOA & AOA">MOA & AOA</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">File (PDF, PNG, JPG, CSV · Max 5MB)</label>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.csv,.txt"
                onChange={handleFile}
                className="text-xs w-full"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center justify-center gap-1.5"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Upload Document</span>
            </button>
          </form>
        )}

        <div className="border border-[#E4E1D6] divide-y divide-[#F1EFE8]">
          {docs.length === 0 ? (
            <p className="p-5 text-xs text-[#5E6760]">No KYC documents uploaded yet.</p>
          ) : (
            docs.map((d) => (
              <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-medium text-[#171B18]">
                    {d.docType} <span className="font-mono text-[#5E6760]">v{d.versionNumber}</span>
                  </p>
                  <p className="text-[11px] text-[#5E6760]">
                    {d.fileName} · SHA-256: {d.checksumSha256.slice(0, 12)}… · {formatShortDate(d.createdAt)}
                  </p>
                  {d.rejectionReason && (
                    <p className="text-[#991B1B] mt-0.5">Action required: {d.rejectionReason}</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <StatusText status={d.status} />
                  <button
                    type="button"
                    onClick={() => token && downloadWithAuth(`/api/documents/${d.id}/download`, d.fileName, token)}
                    className="text-xs font-medium text-[#0F2A1E] underline underline-offset-4"
                  >
                    Download
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function MerchantProviderConnectionsTable({ merchantIdQuery }: { merchantIdQuery: string }) {
  const { token } = useAuth();
  const [mappings, setMappings] = useState<MerchantProviderMappingRecord[]>([]);

  useEffect(() => {
    apiClient
      .get<{ mappings: MerchantProviderMappingRecord[] }>(`/api/merchant/mappings${merchantIdQuery}`, token)
      .then((res) => setMappings(res.mappings))
      .catch(() => {});
  }, [token, merchantIdQuery]);

  if (mappings.length === 0) return null;

  return (
    <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
      <div>
        <h2 className="font-display text-base font-semibold text-[#171B18]">
          Assigned Provider MIDs & Payment Method Readiness
        </h2>
        <p className="text-xs text-[#5E6760] mt-0.5">
          Sanitized gateway allocation status configured by QUICKPAY Operations
        </p>
      </div>
      <div className="divide-y divide-[#F1EFE8] border border-[#E4E1D6]">
        {mappings.map((m) => (
          <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div>
              <p className="font-semibold text-[#171B18]">
                {m.providerName || formatProviderName(m.providerCode)}
              </p>
              <p className="font-mono text-[11px] text-[#5E6760]">
                MID: {m.midRef || 'Pending'} · Env: {m.integrationStatus.replace(/_/g, ' ')}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(m.methodMatrix).map(([method, st]) => (
                <span
                  key={method}
                  className={`px-2 py-1 font-mono text-[11px] border ${
                    st === 'enabled'
                      ? 'border-[#0F2A1E] text-[#0F2A1E]'
                      : st === 'pending'
                      ? 'border-[#D97706] text-[#854D0E]'
                      : 'border-[#E4E1D6] text-[#5E6760]'
                  }`}
                >
                  {method.toUpperCase()}: {st}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MerchantDisputesView({
  merchantIdQuery,
  canRespond,
}: {
  merchantIdQuery: string;
  canRespond: boolean;
}) {
  const { token } = useAuth();
  const [disputes, setDisputes] = useState<DisputeRecord[]>([]);
  const [selected, setSelected] = useState<DisputeRecord | null>(null);
  const [responseText, setResponseText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ disputes: DisputeRecord[] }>(
        `/api/merchant/disputes${merchantIdQuery}`,
        token
      );
      setDisputes(res.disputes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load disputes.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const submitEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    try {
      await apiClient.post(
        `/api/merchant/disputes/${selected.id}/respond${merchantIdQuery}`,
        { merchantResponse: responseText },
        token
      );
      setSelected(null);
      setResponseText('');
      setFeedback('Submitted dispute evidence response for provider review.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Submission failed.');
    }
  };

  if (loading) return <LoadingState label="Loading disputes & chargebacks..." />;
  if (error && disputes.length === 0) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">
          Disputes & Chargeback Evidence
        </h1>
        <p className="text-xs text-[#5E6760] mt-1">
          Respond before provider deadlines with invoice, shipping, or proof of delivery notes
        </p>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] divide-y divide-[#F1EFE8]">
        {disputes.length === 0 ? (
          <p className="p-8 text-center text-xs text-[#5E6760]">No disputes opened for this merchant workspace.</p>
        ) : (
          disputes.map((d) => (
            <div key={d.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-xs font-semibold text-[#171B18]">{d.id}</span>
                  <StatusText status={d.stage} />
                  <span className="font-mono text-xs tabular-nums">
                    {formatMinorCurrency(d.amountMinor, d.currency)}
                  </span>
                </div>
                <p className="text-xs text-[#171B18]">{d.reason}</p>
                <p className="text-xs text-[#5E6760]">
                  Required: {d.evidenceRequired} · Deadline: <span className="font-mono">{d.responseDeadline}</span>
                </p>
                {d.merchantResponse && (
                  <p className="text-xs text-[#0F2A1E]">Submitted Response: {d.merchantResponse}</p>
                )}
              </div>
              {canRespond && !['won', 'lost', 'reversed', 'closed'].includes(d.stage) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelected(d);
                    setResponseText(d.merchantResponse || '');
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] shrink-0"
                >
                  Submit Evidence
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {selected && (
        <form onSubmit={submitEvidence} className="border border-[#0F2A1E] bg-[#FCFCF9] p-6 space-y-4">
          <h2 className="font-display text-sm font-semibold text-[#171B18]">
            Respond to Dispute {selected.id}
          </h2>
          <textarea
            required
            minLength={5}
            rows={3}
            value={responseText}
            onChange={(e) => setResponseText(e.target.value)}
            placeholder="Provide delivery proof tracking ID, signed invoice summary, or customer confirmation..."
            className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="px-4 py-2 text-xs border border-[#E4E1D6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Submit Response</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
