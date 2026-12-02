import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Play, Plus, ShieldAlert } from 'lucide-react';
import { ApiError, apiClient } from '../../lib/api.ts';
import { formatDateTime, formatMinorCurrency, formatProviderName } from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  PROVIDER_ONBOARDING_STAGES,
  type MerchantProviderMappingRecord,
  type MerchantSummary,
  type ProviderOnboardingProfileRecord,
  type ProviderOnboardingStage,
} from '../../shared/types.ts';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
  ModalPanel,
  StatusText,
} from '../../components/ui/Primitives.tsx';

type ProviderWithMetrics = ProviderOnboardingProfileRecord & {
  metrics: {
    txnCount: number;
    successCount: number;
    failCount: number;
    successRate: number;
    volumeMinor: number;
  };
};

export function AdminProvidersView() {
  const { token, hasPermission } = useAuth();
  const canWriteProviders = hasPermission('providers:write');
  const canManageSecrets = hasPermission('secrets:manage');

  const [providers, setProviders] = useState<ProviderWithMetrics[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Add custom provider modal
  const [showAdd, setShowAdd] = useState(false);
  const [code, setCode] = useState('');
  const [legalName, setLegalName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [category, setCategory] = useState('Aggregator / Gateway');
  const [settlementCycleDays, setSettlementCycleDays] = useState('2');
  const [baseFeeBps, setBaseFeeBps] = useState('175');

  // Credential Vault Rotation Modal (strictly gated by secrets:manage)
  const [credProvider, setCredProvider] = useState<ProviderWithMetrics | null>(null);
  const [credLabel, setCredLabel] = useState('');
  const [credSecret, setCredSecret] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ providers: ProviderWithMetrics[] }>('/api/admin/providers', token);
      setProviders(res.providers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load providers.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const addProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.post(
        '/api/admin/providers',
        {
          code: code.toLowerCase().trim(),
          legalName,
          brandName,
          category,
          settlementCycleDays: Number(settlementCycleDays),
          baseFeeBps: Number(baseFeeBps),
        },
        token
      );
      setShowAdd(false);
      setCode('');
      setLegalName('');
      setBrandName('');
      setFeedback(`Added custom sandbox provider "${brandName}".`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add provider.');
    }
  };

  const updateProvider = async (
    providerCode: string,
    patch: {
      onboardingStage?: ProviderOnboardingStage;
      productionStatus?: 'not_integrated' | 'sandbox_testing' | 'uat' | 'production_ready' | 'suspended';
    }
  ) => {
    try {
      await apiClient.patch(`/api/admin/providers/${providerCode}`, patch, token);
      setFeedback(`Updated ${formatProviderName(providerCode)} onboarding profile.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Provider update failed.');
    }
  };

  const testSandbox = async (providerCode: string) => {
    setError(null);
    try {
      const res = await apiClient.post<{
        ok: boolean;
        latencyMs: number;
        providerRef: string;
      }>(`/api/admin/providers/${providerCode}/test-sandbox`, {}, token);
      setFeedback(
        `Sandbox probe for ${formatProviderName(providerCode)} succeeded (${res.latencyMs}ms · Ref: ${res.providerRef}).`
      );
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sandbox test failed.');
    }
  };

  const rotateSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!credProvider) return;
    setError(null);
    try {
      const res = await apiClient.post<{ maskedPreview: string; versionNumber: number }>(
        `/api/admin/providers/${credProvider.providerCode}/credentials`,
        { label: credLabel, sandboxSecretPlaceholder: credSecret },
        token
      );
      setCredProvider(null);
      setCredLabel('');
      setCredSecret('');
      setFeedback(
        `Rotated encrypted vault credential v${res.versionNumber} (${res.maskedPreview}). Raw secret will never be displayed again.`
      );
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Credential rotation failed.');
    }
  };

  if (loading) return <LoadingState label="Loading payment provider onboarding & vault..." />;
  if (error && providers.length === 0) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">
            Payment Provider Onboarding & Vault
          </h1>
          <p className="text-xs text-[#5E6760] mt-1">
            PayU, Razorpay, Cashfree, Paytm, Stripe & custom providers · 17-stage progression & AES-256-GCM secret vault
          </p>
        </div>

        {canWriteProviders && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Custom Provider</span>
          </button>
        )}
      </div>

      {!canManageSecrets && (
        <FeedbackBanner
          type="info"
          message="Credential Vault Write Access Restricted: Secret rotation is limited to Super Admin and Tech Admin roles (masked previews shown only)."
        />
      )}

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <div className="grid grid-cols-1 gap-5">
        {providers.map((p) => (
          <div key={p.id} className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-display text-lg font-bold text-[#171B18]">{p.brandName}</h2>
                  <span className="font-mono text-xs text-[#5E6760]">({p.providerCode})</span>
                  <StatusText status={p.productionStatus} />
                </div>
                <p className="text-xs text-[#3A423C] mt-1">
                  {p.legalName} · {p.category} · {p.commercialModel}
                </p>
                <p className="text-xs text-[#5E6760] mt-1">
                  Settlement T+{p.settlementCycleDays} · Contacts: {p.businessContact || '—'} /{' '}
                  {p.technicalContact || '—'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canWriteProviders && (
                  <button
                    type="button"
                    onClick={() => testSandbox(p.providerCode)}
                    className="px-3 py-1.5 text-xs font-medium border border-[#E4E1D6] bg-[#F9F8F4] hover:border-[#0F2A1E] inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3 h-3" />
                    <span>Run Sandbox Probe</span>
                  </button>
                )}
                {canManageSecrets && (
                  <button
                    type="button"
                    onClick={() => {
                      setCredProvider(p);
                      setCredLabel(`${p.brandName} Sandbox Key v${p.credentialVersion + 1}`);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>Rotate Vault Secret</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 border-y border-[#F1EFE8] py-3 text-xs">
              <div>
                <p className="text-[#5E6760]">Sandbox Txns</p>
                <p className="font-mono font-semibold tabular-nums mt-0.5">{p.metrics.txnCount}</p>
              </div>
              <div>
                <p className="text-[#5E6760]">Success Rate</p>
                <p className="font-mono font-semibold tabular-nums mt-0.5">{p.metrics.successRate}%</p>
              </div>
              <div>
                <p className="text-[#5E6760]">Sandbox Volume</p>
                <p className="font-mono font-semibold tabular-nums mt-0.5">
                  {formatMinorCurrency(p.metrics.volumeMinor)}
                </p>
              </div>
              <div>
                <p className="text-[#5E6760]">Vault Secret Ref</p>
                <p className="font-mono text-[#171B18] mt-0.5 truncate">
                  {p.credentialMasked} (v{p.credentialVersion})
                </p>
              </div>
              <div>
                <p className="text-[#5E6760]">Last Health Probe</p>
                <p className="font-mono text-[#5E6760] mt-0.5">
                  {p.lastTestedAt ? formatDateTime(p.lastTestedAt) : 'Not probed'}
                </p>
              </div>
            </div>

            {canWriteProviders && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#5E6760] mb-1">
                    Onboarding Lifecycle Stage (17-Stage)
                  </label>
                  <select
                    value={p.onboardingStage}
                    onChange={(e) =>
                      updateProvider(p.providerCode, {
                        onboardingStage: e.target.value as ProviderOnboardingStage,
                      })
                    }
                    className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
                  >
                    {PROVIDER_ONBOARDING_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#5E6760] mb-1">
                    Environment Integration Status
                  </label>
                  <select
                    value={p.productionStatus}
                    onChange={(e) =>
                      updateProvider(p.providerCode, {
                        productionStatus: e.target.value as ProviderOnboardingProfileRecord['productionStatus'],
                      })
                    }
                    className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
                  >
                    <option value="not_integrated">Not Integrated</option>
                    <option value="sandbox_testing">Sandbox Testing Only</option>
                    <option value="uat">UAT</option>
                    <option value="production_ready">Production Ready (Sign-off Required)</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Add Custom Provider Modal */}
      <ModalPanel open={showAdd} onClose={() => setShowAdd(false)} title="Add Custom Sandbox Provider">
        <form onSubmit={addProvider} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Provider Code * (lowercase)</label>
              <input
                required
                pattern="^[a-z0-9_]+$"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. easebuzz"
                className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Brand Display Name *</label>
              <input
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="e.g. Easebuzz"
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Legal Entity Name *</label>
            <input
              required
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="e.g. Easebuzz Private Limited"
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Settlement T+Days</label>
              <input
                type="number"
                value={settlementCycleDays}
                onChange={(e) => setSettlementCycleDays(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Base Fee (bps)</label>
              <input
                type="number"
                value={baseFeeBps}
                onChange={(e) => setBaseFeeBps(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 text-xs border border-[#E4E1D6]"
            >
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]">
              Create Provider Profile
            </button>
          </div>
        </form>
      </ModalPanel>

      {/* Vault Credential Rotation Modal */}
      <ModalPanel
        open={Boolean(credProvider)}
        onClose={() => setCredProvider(null)}
        title={`Encrypt & Rotate Vault Secret: ${credProvider?.brandName ?? ''}`}
        subtitle="Encrypted via AES-256-GCM at rest. Masked preview stored only; plaintext never returned."
      >
        <form onSubmit={rotateSecret} className="space-y-4">
          <div className="border border-[#E4E1D6] bg-[#F9F8F4] p-3 flex items-start gap-2.5 text-xs text-[#3A423C]">
            <ShieldAlert className="w-4 h-4 text-[#0F2A1E] shrink-0 mt-0.5" />
            <span>Sandbox test placeholder credentials only. Never enter live production PSP secrets.</span>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Vault Label *</label>
            <input
              required
              value={credLabel}
              onChange={(e) => setCredLabel(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Sandbox Secret Placeholder (min 8 chars) *</label>
            <input
              type="password"
              required
              minLength={8}
              value={credSecret}
              onChange={(e) => setCredSecret(e.target.value)}
              placeholder="sbx_secret_placeholder_..."
              className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCredProvider(null)}
              className="px-4 py-2 text-xs border border-[#E4E1D6]"
            >
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]">
              Encrypt & Store Version
            </button>
          </div>
        </form>
      </ModalPanel>
    </div>
  );
}

const MATRIX_METHODS = ['upi', 'card', 'netbanking', 'wallet', 'emi', 'debit_emi', 'pay_later'];

export function AdminMappingsView() {
  const { token, hasPermission } = useAuth();
  const canWrite = hasPermission('providers:write');

  const [mappings, setMappings] = useState<MerchantProviderMappingRecord[]>([]);
  const [merchants, setMerchants] = useState<MerchantSummary[]>([]);
  const [providers, setProviders] = useState<ProviderWithMetrics[]>([]);
  const [filterMerchant, setFilterMerchant] = useState('all');

  const [showForm, setShowForm] = useState(false);
  const [merchantId, setMerchantId] = useState('');
  const [providerCode, setProviderCode] = useState('paytm');
  const [midRef, setMidRef] = useState('');
  const [tidRef, setTidRef] = useState('');
  const [integrationStatus, setIntegrationStatus] =
    useState<MerchantProviderMappingRecord['integrationStatus']>('sandbox_configured');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = filterMerchant !== 'all' ? `?merchantId=${encodeURIComponent(filterMerchant)}` : '';
      const [mp, mer, pr] = await Promise.all([
        apiClient.get<{ mappings: MerchantProviderMappingRecord[] }>(`/api/admin/merchant-mappings${qs}`, token),
        apiClient.get<{ merchants: MerchantSummary[] }>('/api/admin/merchants', token),
        apiClient.get<{ providers: ProviderWithMetrics[] }>('/api/admin/providers', token),
      ]);
      setMappings(mp.mappings);
      setMerchants(mer.merchants);
      setProviders(pr.providers);
      if (mer.merchants.length > 0 && !merchantId) {
        setMerchantId(mer.merchants[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load merchant-provider mappings.');
    } finally {
      setLoading(false);
    }
  }, [token, filterMerchant]);

  useEffect(() => {
    load();
  }, [load]);

  const upsertMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.post(
        '/api/admin/merchant-mappings',
        {
          merchantId,
          providerCode,
          providerMerchantRef: `MER_${providerCode.toUpperCase()}`,
          midRef,
          tidRef,
          integrationStatus,
          sandboxStatus: 'active',
          productionStatus: 'not_requested',
        },
        token
      );
      setShowForm(false);
      setMidRef('');
      setTidRef('');
      setFeedback('Saved merchant-provider mapping and synchronized sandbox adapter.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save mapping.');
    }
  };

  const cycleMethodStatus = async (
    m: MerchantProviderMappingRecord,
    method: string
  ) => {
    if (!canWrite) return;
    const current = m.methodMatrix[method] || 'unsupported';
    const next = current === 'enabled' ? 'pending' : current === 'pending' ? 'unsupported' : 'enabled';
    try {
      await apiClient.post(
        '/api/admin/merchant-mappings',
        {
          merchantId: m.merchantId,
          providerCode: m.providerCode,
          providerMerchantRef: m.providerMerchantRef,
          midRef: m.midRef,
          tidRef: m.tidRef,
          methodMatrix: { ...m.methodMatrix, [method]: next },
          integrationStatus: m.integrationStatus,
          sandboxStatus: m.sandboxStatus,
          productionStatus: m.productionStatus,
        },
        token
      );
      setFeedback(`Updated ${m.merchantName} · ${m.providerName} ${method.toUpperCase()} -> ${next}.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Method matrix update failed.');
    }
  };

  if (loading) return <LoadingState label="Loading Merchant-Provider MID mappings..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">
            Merchant–Provider Mappings & Payment Methods Matrix
          </h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Assign MIDs/TIDs per merchant + toggle method readiness (UPI, Card, Netbanking, Wallet, EMI)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={filterMerchant}
            onChange={(e) => setFilterMerchant(e.target.value)}
            aria-label="Filter mappings by merchant"
            className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#FCFCF9]"
          >
            <option value="all">All Merchants</option>
            {merchants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {canWrite && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="px-3.5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Map Provider MID</span>
            </button>
          )}
        </div>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] divide-y divide-[#E4E1D6]">
        {mappings.map((m) => (
          <div key={m.id} className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#171B18]">
                  {m.merchantName} {'->'} {m.providerName}
                </p>
                <p className="font-mono text-xs text-[#5E6760] mt-0.5">
                  MID: {m.midRef || '—'} · TID: {m.tidRef || '—'} · Ref: {m.providerMerchantRef || '—'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <StatusText status={m.integrationStatus} />
                <StatusText status={m.sandboxStatus} />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {MATRIX_METHODS.map((method) => {
                const st = m.methodMatrix[method] || 'unsupported';
                return (
                  <button
                    key={method}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => cycleMethodStatus(m, method)}
                    title="Click to cycle enabled / pending / unsupported"
                    className={`px-2.5 py-1.5 text-[11px] font-mono border transition-colors ${
                      st === 'enabled'
                        ? 'border-[#0F2A1E] bg-[#0F2A1E] text-[#F9F8F4]'
                        : st === 'pending'
                        ? 'border-[#D97706] bg-[#FEF3C7] text-[#854D0E]'
                        : 'border-[#E4E1D6] bg-[#F9F8F4] text-[#5E6760]'
                    }`}
                  >
                    {method.toUpperCase()}: {st}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <ModalPanel
        open={showForm}
        onClose={() => setShowForm(false)}
        title="Provision Merchant–Provider MID Mapping"
      >
        <form onSubmit={upsertMapping} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Merchant *</label>
              <select
                value={merchantId}
                onChange={(e) => setMerchantId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Payment Provider *</label>
              <select
                value={providerCode}
                onChange={(e) => setProviderCode(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                {providers.map((p) => (
                  <option key={p.providerCode} value={p.providerCode}>
                    {p.brandName} ({p.providerCode})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Sandbox MID Ref</label>
              <input
                required
                value={midRef}
                onChange={(e) => setMidRef(e.target.value)}
                placeholder="MID_SBX_001"
                className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">TID Ref</label>
              <input
                value={tidRef}
                onChange={(e) => setTidRef(e.target.value)}
                placeholder="TID_SBX_01"
                className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Integration Status</label>
              <select
                value={integrationStatus}
                onChange={(e) => setIntegrationStatus(e.target.value as typeof integrationStatus)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="draft">Draft</option>
                <option value="sandbox_configured">Sandbox Configured</option>
                <option value="uat_passed">UAT Passed</option>
                <option value="active">Sandbox Active</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs border border-[#E4E1D6]"
            >
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]">
              Save Mapping
            </button>
          </div>
        </form>
      </ModalPanel>
    </div>
  );
}
