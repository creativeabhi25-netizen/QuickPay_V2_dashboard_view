import React, { useCallback, useEffect, useState } from 'react';
import { Key, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { ApiError, apiClient } from '../../lib/api.ts';
import { formatDateTime, formatProviderName, formatRoleLabel } from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  ApiKeyRecord,
  ProviderCode,
  SupportTicketRecord,
  WebhookEventRecord,
} from '../../shared/types.ts';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
  StatusText,
} from '../../components/ui/Primitives.tsx';

export function WebhooksView({
  merchantIdQuery,
  canEditDev,
}: {
  merchantIdQuery: string;
  canEditDev: boolean;
}) {
  const { token } = useAuth();
  const [events, setEvents] = useState<WebhookEventRecord[]>([]);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [maskedSecret, setMaskedSecret] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Simulator & verifier
  const [simProvider, setSimProvider] = useState<ProviderCode>('razorpay');
  const [simEvent, setSimEvent] = useState('payment.captured');
  const [verifyPayload, setVerifyPayload] = useState('');
  const [verifyHeader, setVerifyHeader] = useState('');
  const [verifyResult, setVerifyResult] = useState<{ valid: boolean; reason: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{
        config: { webhookUrl: string; signingSecretMasked: string };
        events: WebhookEventRecord[];
      }>(`/api/merchant/webhooks${merchantIdQuery}`, token);
      setWebhookUrl(res.config.webhookUrl);
      setMaskedSecret(res.config.signingSecretMasked);
      setEvents(res.events);
      if (res.events.length > 0 && !verifyPayload) {
        setVerifyPayload(res.events[0].payloadJson);
        setVerifyHeader(res.events[0].signatureHeader);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load webhooks.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const simulateInbound = async () => {
    setError(null);
    try {
      const res = await apiClient.post<{
        id: string;
        signatureHeader: string;
        payloadJson: string;
      }>(
        `/api/merchant/webhooks/simulate-inbound${merchantIdQuery}`,
        { providerCode: simProvider, eventType: simEvent, amountMinor: 150000 },
        token
      );
      setVerifyPayload(res.payloadJson);
      setVerifyHeader(res.signatureHeader);
      setFeedback(`Simulated & verified inbound ${simProvider} webhook (${res.id}).`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Inbound simulation failed.');
    }
  };

  const testVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiClient.post<{ valid: boolean; reason: string }>(
        `/api/merchant/webhooks/verify${merchantIdQuery}`,
        { payloadString: verifyPayload, signatureHeader: verifyHeader },
        token
      );
      setVerifyResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification check failed.');
    }
  };

  if (loading) return <LoadingState label="Loading webhook logs..." />;
  if (error && events.length === 0) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">Webhooks & Signatures</h1>
        <p className="text-xs text-[#5E6760] mt-1">
          Endpoint: <span className="font-mono">{webhookUrl || 'Not configured'}</span> · Signing
          Secret: <span className="font-mono">{maskedSecret}</span>
        </p>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {canEditDev && (
          <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#171B18]">
              Simulate Inbound Provider Webhook
            </h2>
            <p className="text-xs text-[#5E6760]">
              Generates a signed webhook event using your merchant HMAC-SHA256 secret and runs
              signature verification.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={simProvider}
                onChange={(e) => setSimProvider(e.target.value as ProviderCode)}
                aria-label="Provider for webhook simulation"
                className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="razorpay">Razorpay</option>
                <option value="payu">PayU</option>
                <option value="cashfree">Cashfree</option>
                <option value="paytm">Paytm</option>
                <option value="stripe">Stripe</option>
              </select>
              <select
                value={simEvent}
                onChange={(e) => setSimEvent(e.target.value)}
                aria-label="Event type for webhook simulation"
                className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="payment.captured">payment.captured</option>
                <option value="payment.failed">payment.failed</option>
                <option value="refund.succeeded">refund.succeeded</option>
                <option value="settlement.processed">settlement.processed</option>
              </select>
            </div>
            <button
              type="button"
              onClick={simulateInbound}
              className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A]"
            >
              Trigger Signed Webhook Event
            </button>
          </div>
        )}

        <form onSubmit={testVerification} className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-3">
          <h2 className="font-display text-base font-semibold text-[#171B18]">
            Verify HMAC-SHA256 Signature
          </h2>
          <input
            value={verifyHeader}
            onChange={(e) => setVerifyHeader(e.target.value)}
            placeholder="t=1795900000,v1=..."
            aria-label="Signature header"
            className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
          />
          <textarea
            rows={2}
            value={verifyPayload}
            onChange={(e) => setVerifyPayload(e.target.value)}
            placeholder='{"event":"payment.captured",...}'
            aria-label="Webhook JSON payload"
            className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
          />
          <div className="flex items-center justify-between gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold border border-[#0F2A1E] text-[#0F2A1E] hover:bg-[#0F2A1E] hover:text-[#F9F8F4] inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Verify Signature</span>
            </button>
            {verifyResult && (
              <span
                className={`text-xs font-medium ${
                  verifyResult.valid ? 'text-[#0F2A1E]' : 'text-[#991B1B]'
                }`}
              >
                {verifyResult.reason}
              </span>
            )}
          </div>
        </form>
      </div>

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-4 font-medium">Event</th>
              <th className="py-3 px-4 font-medium">Direction / Adapter</th>
              <th className="py-3 px-4 font-medium">Signature Header</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {events.map((e) => (
              <tr key={e.id}>
                <td className="py-3 px-4 font-mono text-xs text-[#171B18]">{e.eventType}</td>
                <td className="py-3 px-4 text-xs text-[#3A423C]">
                  {e.source === 'provider_inbound' ? 'Inbound' : 'Outbound'} ·{' '}
                  {e.providerCode ? formatProviderName(e.providerCode) : 'Platform'}
                </td>
                <td className="py-3 px-4 font-mono text-[11px] text-[#5E6760] max-w-xs truncate">
                  {e.signatureHeader}
                </td>
                <td className="py-3 px-4">
                  <StatusText status={e.deliveryStatus} />
                </td>
                <td className="py-3 px-4 font-mono text-xs text-[#5E6760] tabular-nums">
                  {formatDateTime(e.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DeveloperSettingsView({
  merchantIdQuery,
  canEditDev,
}: {
  merchantIdQuery: string;
  canEditDev: boolean;
}) {
  const { token } = useAuth();
  const [devTab, setDevTab] = useState<'credentials' | 'docs' | 'errors' | 'snippets'>('credentials');
  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [keyName, setKeyName] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [revealedWhSecret, setRevealedWhSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [keyRes, whRes] = await Promise.all([
        apiClient.get<{ apiKeys: ApiKeyRecord[] }>(`/api/merchant/api-keys${merchantIdQuery}`, token),
        apiClient.get<{ config: { webhookUrl: string } }>(`/api/merchant/webhooks${merchantIdQuery}`, token),
      ]);
      setKeys(keyRes.apiKeys);
      setWebhookUrl(whRes.config.webhookUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load developer settings.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const createKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiClient.post<{ rawKey: string }>(
        `/api/merchant/api-keys${merchantIdQuery}`,
        { name: keyName, scopes: ['payments:write', 'refunds:write'] },
        token
      );
      setRevealedKey(res.rawKey);
      setKeyName('');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not generate sandbox key.');
    }
  };

  const revokeKey = async (id: string) => {
    try {
      await apiClient.del(`/api/merchant/api-keys/${id}${merchantIdQuery}`, token);
      setFeedback('Sandbox API key revoked.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to revoke key.');
    }
  };

  const saveWebhookConfig = async (rotateSecret = false) => {
    setError(null);
    try {
      const res = await apiClient.patch<{ revealedSecret?: string }>(
        `/api/merchant/webhooks/config${merchantIdQuery}`,
        { webhookUrl, rotateSecret },
        token
      );
      if (res.revealedSecret) setRevealedWhSecret(res.revealedSecret);
      setFeedback(rotateSecret ? 'Webhook signing secret rotated.' : 'Webhook endpoint saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update webhook settings.');
    }
  };

  if (loading) return <LoadingState label="Loading developer settings..." />;
  if (error && keys.length === 0) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">
            Developer Portal & Sandbox Credentials
          </h1>
          <p className="text-xs text-[#5E6760] mt-1">
            Sandbox API credentials (SHA-256 hashed), API endpoint specs, failure codes, and SDK snippets
          </p>
        </div>

        <div className="flex flex-wrap gap-1 border border-[#E4E1D6] bg-[#FCFCF9] p-1">
          {[
            { id: 'credentials', label: 'Keys & Webhooks' },
            { id: 'docs', label: 'API Endpoints' },
            { id: 'errors', label: 'Error Codes (11)' },
            { id: 'snippets', label: 'Code Snippets' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDevTab(t.id as typeof devTab)}
              className={`px-3 py-1.5 text-xs font-medium ${
                devTab === t.id ? 'bg-[#0F2A1E] text-[#F9F8F4]' : 'text-[#5E6760] hover:text-[#171B18]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {devTab === 'docs' && (
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] divide-y divide-[#F1EFE8]">
          {[
            { method: 'POST', path: '/api/merchant/payments', desc: 'Create idempotent sandbox payment intent with deterministic routing & automatic provider fallback.' },
            { method: 'GET', path: '/api/merchant/transactions', desc: 'List tenant-isolated sandbox transactions filtered by status, provider, or payment method.' },
            { method: 'POST', path: '/api/merchant/routing-rules/simulate', desc: 'Dry-run evaluate routing rules and provider health without creating a ledger transaction.' },
            { method: 'POST', path: '/api/merchant/refunds', desc: 'Execute full or partial sandbox refund with server-side balance & over-refund validation.' },
            { method: 'POST', path: '/api/merchant/webhooks/verify', desc: 'Verify HMAC-SHA256 webhook signature timestamps (t=...,v1=...) against merchant secret.' },
          ].map((ep) => (
            <div key={ep.path} className="p-5 space-y-1">
              <div className="flex items-center gap-3 font-mono text-xs">
                <span className="px-2 py-0.5 bg-[#0F2A1E] text-[#C8F550] font-semibold">{ep.method}</span>
                <span className="text-[#171B18] font-medium">{ep.path}</span>
              </div>
              <p className="text-xs text-[#5E6760]">{ep.desc}</p>
            </div>
          ))}
        </div>
      )}

      {devTab === 'errors' && (
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E4E1D6] text-[#5E6760]">
                <th className="py-3 px-4 font-medium">Normalized Error Code</th>
                <th className="py-3 px-4 font-medium">Standard Failure Category</th>
                <th className="py-3 px-4 font-medium">Fallback Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFE8]">
              {[
                ['ISSUER_DECLINED', 'Insufficient funds / Bank or card issuer decline', 'Surface decline to customer or retry backup rail'],
                ['GATEWAY_TIMEOUT', 'Provider / network timeout', 'Automatic fallback + Ops timeout alert triggered'],
                ['INVALID_AUTH', 'Authentication / OTP / 3DS failure', 'Customer re-authentication required'],
                ['RISK_BLOCKED', 'Risk / fraud block', 'Hold or reject via compliance check'],
                ['INVALID_PAYLOAD', 'Invalid card / UPI / request parameters', '400 Bad Request — fix payload'],
                ['DUPLICATE_ORDER', 'Duplicate order or idempotency conflict', 'Returns original transaction safely'],
                ['EXPIRED_SESSION', 'Expired payment link / session', 'Initialize new PaymentIntent'],
                ['PROVIDER_UNAVAILABLE', 'Provider gateway down or maintenance', 'Automatic fallback to secondary priority adapter'],
                ['UNSUPPORTED_INSTRUMENT', 'Payment method/currency unsupported by provider', 'Skipped during candidate pre-filtering'],
                ['LIMIT_EXCEEDED', 'Merchant ticket limit or velocity exceeded', 'Rejected by routing min/max bounds'],
                ['UNMAPPED_ERROR', 'Unknown or unmapped error', 'Logged for engineering triage'],
              ].map(([code, cat, act]) => (
                <tr key={code}>
                  <td className="py-2.5 px-4 font-mono text-[#991B1B]">{code}</td>
                  <td className="py-2.5 px-4 font-medium text-[#171B18]">{cat}</td>
                  <td className="py-2.5 px-4 text-[#5E6760]">{act}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {devTab === 'snippets' && (
        <div className="border border-[#E4E1D6] bg-[#121513] text-[#F9F8F4] p-6 space-y-4 font-mono text-xs overflow-x-auto">
          <p className="text-[#C8F550]"># Create Idempotent Sandbox Payment (cURL)</p>
          <pre>{`curl -X POST https://your-quickpay-host/api/merchant/payments \\
  -H "Authorization: Bearer <SESSION_OR_API_TOKEN>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "idempotencyKey": "ord_9912_attempt_1",
    "amountMinor": 250000,
    "currency": "INR",
    "paymentMethod": "upi",
    "customerRef": "cust_ananya_01",
    "orderRef": "ORD-2026-9912"
  }'`}</pre>
        </div>
      )}

      {devTab === 'credentials' && (
      <>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}
      {revealedKey && (
        <FeedbackBanner
          type="info"
          message={`New Sandbox Key (copy now — will not be shown again): ${revealedKey}`}
          onDismiss={() => setRevealedKey(null)}
        />
      )}
      {revealedWhSecret && (
        <FeedbackBanner
          type="info"
          message={`New Webhook Signing Secret: ${revealedWhSecret}`}
          onDismiss={() => setRevealedWhSecret(null)}
        />
      )}

      {canEditDev && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={createKey} className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#171B18]">
              Generate Sandbox API Key
            </h2>
            <div className="flex gap-3">
              <input
                required
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder="e.g. Staging Checkout Server"
                className="flex-1 px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
              >
                <Key className="w-3.5 h-3.5" />
                <span>Create Key</span>
              </button>
            </div>
          </form>

          <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#171B18]">
              Webhook Endpoint Configuration
            </h2>
            <div className="flex gap-2">
              <input
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-domain.example/webhooks/quickpay"
                className="flex-1 px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
              <button
                type="button"
                onClick={() => saveWebhookConfig(false)}
                className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => saveWebhookConfig(true)}
                title="Rotate Webhook Signing Secret"
                className="px-3 py-2 text-xs border border-[#E4E1D6] inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Rotate Secret</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-4 font-medium">Name</th>
              <th className="py-3 px-4 font-medium">Prefix</th>
              <th className="py-3 px-4 font-medium">Scopes</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Created</th>
              {canEditDev && <th className="py-3 px-4 font-medium text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {keys.map((k) => (
              <tr key={k.id}>
                <td className="py-3 px-4 text-xs font-medium text-[#171B18]">{k.name}</td>
                <td className="py-3 px-4 font-mono text-xs text-[#3A423C]">{k.keyPrefix}••••</td>
                <td className="py-3 px-4 font-mono text-xs text-[#5E6760]">
                  {k.scopes.join(', ')}
                </td>
                <td className="py-3 px-4">
                  <StatusText status={k.status} />
                </td>
                <td className="py-3 px-4 font-mono text-xs text-[#5E6760] tabular-nums">
                  {formatDateTime(k.createdAt)}
                </td>
                {canEditDev && (
                  <td className="py-3 px-4 text-right">
                    {k.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => revokeKey(k.id)}
                        className="text-xs text-[#991B1B] inline-flex items-center gap-1 hover:underline"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Revoke</span>
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>
      )}
    </div>
  );
}

export function TeamView({
  merchantIdQuery,
  canManageTeam,
}: {
  merchantIdQuery: string;
  canManageTeam: boolean;
}) {
  const { token } = useAuth();
  const [members, setMembers] = useState<
    Array<{
      userId: string;
      email: string;
      fullName: string;
      roleCode: string;
      status: string;
      createdAt: string;
    }>
  >([]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [roleCode, setRoleCode] = useState('merchant_analyst');
  const [tempPassword, setTempPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ members: typeof members }>(
        `/api/merchant/team${merchantIdQuery}`,
        token
      );
      setMembers(res.members);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load team.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const addMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.post(
        `/api/merchant/team${merchantIdQuery}`,
        { fullName, email, roleCode, temporaryPassword: tempPassword },
        token
      );
      setFullName('');
      setEmail('');
      setTempPassword('');
      setFeedback('Added team member to merchant workspace.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add member.');
    }
  };

  if (loading) return <LoadingState label="Loading team permissions..." />;
  if (error && members.length === 0) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">Team & Permissions</h1>
        <p className="text-xs text-[#5E6760] mt-1">
          Role-based access control across Merchant Administrators, Analysts, and Developers
        </p>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      {canManageTeam && (
        <form
          onSubmit={addMember}
          className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-[#3A423C] mb-1">Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3A423C] mb-1">Work Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3A423C] mb-1">Role</label>
            <select
              value={roleCode}
              onChange={(e) => setRoleCode(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              <option value="merchant_owner">Merchant Owner</option>
              <option value="merchant_admin">Merchant Administrator</option>
              <option value="finance_manager">Finance Manager</option>
              <option value="ops_user">Operations User</option>
              <option value="developer">Developer</option>
              <option value="merchant_analyst">Read-only Analyst</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3A423C] mb-1">Password (8+)</label>
            <input
              type="password"
              minLength={8}
              required
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Member</span>
          </button>
        </form>
      )}

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-4 font-medium">Member</th>
              <th className="py-3 px-4 font-medium">Email</th>
              <th className="py-3 px-4 font-medium">Assigned Role</th>
              <th className="py-3 px-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {members.map((m) => (
              <tr key={m.userId}>
                <td className="py-3 px-4 text-xs font-medium text-[#171B18]">{m.fullName}</td>
                <td className="py-3 px-4 font-mono text-xs text-[#3A423C]">{m.email}</td>
                <td className="py-3 px-4 text-xs">{formatRoleLabel(m.roleCode)}</td>
                <td className="py-3 px-4">
                  <StatusText status={m.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ProfileView({
  merchantIdQuery,
  canEditProfile,
}: {
  merchantIdQuery: string;
  canEditProfile: boolean;
}) {
  const { token } = useAuth();
  const [name, setName] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [merchantCode, setMerchantCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{
        profile: {
          name: string;
          businessType: string;
          websiteUrl: string;
          supportEmail: string;
          merchantCode: string;
        };
      }>(`/api/merchant/profile${merchantIdQuery}`, token);
      setName(res.profile.name);
      setBusinessType(res.profile.businessType);
      setWebsiteUrl(res.profile.websiteUrl);
      setSupportEmail(res.profile.supportEmail);
      setMerchantCode(res.profile.merchantCode);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load profile.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.patch(
        `/api/merchant/profile${merchantIdQuery}`,
        { name, businessType, websiteUrl, supportEmail },
        token
      );
      setFeedback('Business profile updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Update failed.');
    }
  };

  if (loading) return <LoadingState label="Loading business profile..." />;
  if (error && !merchantCode) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">Business Profile</h1>
        <p className="text-xs text-[#5E6760] mt-1 font-mono">Merchant Code: {merchantCode}</p>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <form onSubmit={save} className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#3A423C] mb-1">Display Name</label>
          <input
            disabled={!canEditProfile}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4] disabled:opacity-60"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#3A423C] mb-1">Business Category</label>
          <input
            disabled={!canEditProfile}
            value={businessType}
            onChange={(e) => setBusinessType(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4] disabled:opacity-60"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#3A423C] mb-1">Support Email</label>
          <input
            type="email"
            disabled={!canEditProfile}
            value={supportEmail}
            onChange={(e) => setSupportEmail(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4] disabled:opacity-60"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#3A423C] mb-1">Website URL</label>
          <input
            disabled={!canEditProfile}
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-[#E4E1D6] bg-[#F9F8F4] disabled:opacity-60"
          />
        </div>
        {canEditProfile && (
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
          >
            Save Profile Changes
          </button>
        )}
      </form>
    </div>
  );
}

export function SupportView({ merchantIdQuery }: { merchantIdQuery: string }) {
  const { token } = useAuth();
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Integration & API');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{ tickets: SupportTicketRecord[] }>(
        `/api/merchant/support${merchantIdQuery}`,
        token
      );
      setTickets(res.tickets);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load support tickets.');
    } finally {
      setLoading(false);
    }
  }, [token, merchantIdQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.post(
        `/api/merchant/support${merchantIdQuery}`,
        { subject, category, priority, description },
        token
      );
      setSubject('');
      setDescription('');
      setFeedback('Support ticket submitted to operations queue.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create ticket.');
    }
  };

  if (loading) return <LoadingState label="Loading support queue..." />;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">Merchant Support</h1>
        <p className="text-xs text-[#5E6760] mt-1">
          Log operational, routing, or sandbox integration questions
        </p>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <form onSubmit={submitTicket} className="border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-[#171B18]">Open Support Ticket</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <input
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="sm:col-span-1 px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
          >
            <option value="Integration & API">Integration & API</option>
            <option value="Routing & Providers">Routing & Providers</option>
            <option value="Settlements & Recon">Settlements & Recon</option>
            <option value="Account & Access">Account & Access</option>
          </select>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}
            className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
          >
            <option value="low">Low Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="high">High Priority</option>
          </select>
        </div>
        <textarea
          required
          minLength={10}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe your question or transaction ID..."
          className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
        />
        <button
          type="submit"
          className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
        >
          Submit Support Ticket
        </button>
      </form>

      {tickets.length > 0 && (
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] divide-y divide-[#F1EFE8]">
          {tickets.map((t) => (
            <div key={t.id} className="p-5 flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#171B18]">{t.subject}</p>
                <p className="text-xs text-[#5E6760] mt-1">{t.description}</p>
                <p className="font-mono text-[11px] text-[#5E6760] mt-2">
                  {t.id} · {t.category} · {formatDateTime(t.createdAt)}
                </p>
              </div>
              <StatusText status={t.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
