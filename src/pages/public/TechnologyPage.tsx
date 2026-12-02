import React, { useEffect, useState } from 'react';
import { apiClient } from '../../lib/api.ts';
import type { PaymentProviderDefinition } from '../../shared/types.ts';

export function TechnologyPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [providers, setProviders] = useState<PaymentProviderDefinition[]>([]);

  useEffect(() => {
    apiClient
      .get<{ providers: PaymentProviderDefinition[] }>('/api/public/providers')
      .then((res) => setProviders(res.providers))
      .catch(() => {});
  }, []);

  const architecturePillars = [
    {
      title: 'Modular Provider Adapter Interface',
      desc: 'Every payment gateway implements a typed adapter contract covering authorization, refund execution, and webhook verification. Adding a new provider never requires rewriting orchestration core logic.',
    },
    {
      title: 'Deterministic & Explainable Routing',
      desc: 'Rules evaluate in strict priority order against payment method, amount bounds, provider health status, fee basis points, and fallback configuration—storing a full candidate evaluation trace per intent.',
    },
    {
      title: 'Idempotent Payment Intents',
      desc: 'Unique (merchant_id, idempotency_key) database constraints prevent duplicate charges when upstream clients retry timed-out requests.',
    },
    {
      title: 'Zero Sensitive Card Data Footprint',
      desc: 'QUICKPAY never collects, stores, or logs raw card numbers (PAN), CVVs, or cardholder authentication secrets. Future live card flows are designed strictly around provider-hosted checkout interfaces.',
    },
    {
      title: 'HMAC-SHA256 Webhook Integrity',
      desc: 'Outbound and inbound webhook payloads carry timestamped HMAC-SHA256 headers verified with constant-time comparison and a replay tolerance window.',
    },
    {
      title: 'Server-Enforced Tenant Isolation',
      desc: 'Every merchant query resolves tenant scope strictly from the authenticated server session—blocking cross-tenant reads or mutations at the API boundary.',
    },
  ];

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-16 space-y-16">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[#5E6760] mb-3">Technology & Security</p>
        <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[#171B18]">
          Engineered for correctness, explainability, and security boundaries
        </h1>
        <p className="mt-4 text-base text-[#3A423C] leading-relaxed">
          Every layer of QUICKPAY is built to make payment orchestration deterministic, auditable,
          and safe for financial operations.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {architecturePillars.map((p) => (
          <div key={p.title} className="border border-[#E4E1D6] bg-[#FCFCF9] p-7">
            <h2 className="font-display text-lg font-semibold text-[#171B18]">{p.title}</h2>
            <p className="text-sm text-[#3A423C] mt-2.5 leading-relaxed">{p.desc}</p>
          </div>
        ))}
      </div>

      <section className="border-t border-[#E4E1D6] pt-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-medium text-[#5E6760] mb-1">Sandbox Adapter Catalog</p>
            <h2 className="font-display text-2xl font-bold text-[#171B18]">
              Registered demonstration adapters
            </h2>
          </div>
          <p className="text-xs text-[#5E6760]">
            Simulated local adapters only · No live PSP credentials
          </p>
        </div>

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
                <th className="py-3.5 px-5 font-medium">Provider</th>
                <th className="py-3.5 px-5 font-medium">Category</th>
                <th className="py-3.5 px-5 font-medium">Simulated Methods</th>
                <th className="py-3.5 px-5 font-medium text-right">Baseline Fee</th>
                <th className="py-3.5 px-5 font-medium">Integration Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFE8]">
              {providers.map((p) => (
                <tr key={p.id}>
                  <td className="py-3.5 px-5 font-medium text-[#171B18]">{p.displayName}</td>
                  <td className="py-3.5 px-5 text-[#3A423C]">{p.category}</td>
                  <td className="py-3.5 px-5 font-mono text-xs text-[#3A423C]">
                    {p.supportedMethods.join(', ').toUpperCase()}
                  </td>
                  <td className="py-3.5 px-5 font-mono text-right tabular-nums text-[#171B18]">
                    {p.baseFeeBps} bps
                  </td>
                  <td className="py-3.5 px-5 text-xs text-[#5E6760]">
                    Sandbox Adapter Demo (Live Planned)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex flex-wrap gap-4">
        <button
          type="button"
          onClick={() => onNavigate('/login')}
          className="px-5 py-2.5 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] transition-colors"
        >
          Inspect Developer Console
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/contact')}
          className="px-5 py-2.5 text-sm font-semibold border border-[#E4E1D6] bg-[#FCFCF9] text-[#171B18] hover:border-[#0F2A1E] transition-colors"
        >
          Ask a Security Question
        </button>
      </div>
    </div>
  );
}
