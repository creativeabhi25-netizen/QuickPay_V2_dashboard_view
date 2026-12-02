import React from 'react';
import { ArrowRight } from 'lucide-react';
import { ResilientImage } from '../../components/ui/Primitives.tsx';

export function PlatformPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const lifecycle = [
    {
      step: '01',
      title: 'Payment Intent Creation',
      detail:
        'Your system submits an idempotent payment request specifying amount, currency, payment method, and order reference.',
      status: 'Available in Sandbox',
    },
    {
      step: '02',
      title: 'Deterministic Routing Evaluation',
      detail:
        'QUICKPAY inspects active rules, method eligibility, amount thresholds, provider health, and fee/priority preferences.',
      status: 'Available in Sandbox',
    },
    {
      step: '03',
      title: 'Adapter Authorization & Failover',
      detail:
        'The chosen sandbox provider adapter executes authorization. If primary fails or is degraded, configured fallback triggers automatically.',
      status: 'Sandbox Adapter Demo',
    },
    {
      step: '04',
      title: 'Settlements, Refunds & Reconciliation',
      detail:
        'Captured transactions flow into refund eligibility checks, batch settlements, variance reconciliation, and HMAC-signed webhooks.',
      status: 'Available in Sandbox',
    },
  ];

  const roadmap = [
    {
      area: 'Live PSP Production Connectors',
      state: 'In Development',
      desc: 'Production API integrations with Razorpay, PayU, Cashfree, and Stripe once commercial merchant agreements and sandbox certifications are finalized.',
    },
    {
      area: 'Adaptive Success-Rate Optimization',
      state: 'Planned',
      desc: 'Measured telemetry-driven routing weights layered on top of deterministic rule guardrails after sufficient historical volume.',
    },
    {
      area: 'Automated Bank-Feed Clearing',
      state: 'Planned',
      desc: 'Direct UTR and bank statement ingestion for automated T+1 settlement matching.',
    },
    {
      area: 'Consumer Wallet & Checkout Extensions',
      state: 'Planned (Phase 2)',
      desc: 'Consumer-facing experiences will follow after the merchant-first orchestration core is battle-tested.',
    },
  ];

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-16 space-y-20">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs font-medium text-[#5E6760] mb-3">Platform Overview</p>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[#171B18] leading-tight">
            One operational control plane for every stage of a payment
          </h1>
          <p className="mt-5 text-base text-[#3A423C] leading-relaxed">
            QUICKPAY separates your product checkout logic from downstream gateway complexity.
            Configure providers, test routing policies, monitor failures, issue refunds, and
            reconcile batches from a unified merchant console.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="px-5 py-2.5 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] transition-colors inline-flex items-center gap-2"
            >
              <span>Try Sandbox Console</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/early-access')}
              className="px-5 py-2.5 text-sm font-semibold border border-[#E4E1D6] bg-[#FCFCF9] text-[#171B18] hover:border-[#0F2A1E] transition-colors"
            >
              Request Early Access
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 border border-[#E4E1D6] bg-[#FCFCF9] overflow-hidden">
          <ResilientImage
            src="/src/assets/images/platform_orchestration_visual_1795956049903.jpg"
            alt="Isometric architectural model of modular payment routing nodes"
            fallbackTitle="QUICKPAY Modular Orchestration"
            className="w-full h-full min-h-[300px] object-cover"
          />
        </div>
      </div>

      {/* Lifecycle */}
      <section>
        <div className="mb-8">
          <p className="text-xs font-medium text-[#5E6760] mb-2">Orchestration Lifecycle</p>
          <h2 className="font-display text-2xl font-bold text-[#171B18]">
            How QUICKPAY processes a sandbox payment intent
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {lifecycle.map((item) => (
            <div key={item.step} className="border border-[#E4E1D6] bg-[#FCFCF9] p-7">
              <div className="flex items-center justify-between text-xs text-[#5E6760] mb-3">
                <span className="font-mono">{item.step}</span>
                <span>{item.status}</span>
              </div>
              <h3 className="font-display text-lg font-semibold text-[#171B18]">{item.title}</h3>
              <p className="text-sm text-[#3A423C] mt-2 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Honest Roadmap */}
      <section className="border-t border-[#E4E1D6] pt-14">
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-medium text-[#5E6760] mb-2">Capability Transparency</p>
          <h2 className="font-display text-2xl font-bold text-[#171B18]">
            Planned and in-development capabilities
          </h2>
          <p className="text-sm text-[#3A423C] mt-2">
            QUICKPAY distinguishes clearly between capabilities operational in today’s sandbox
            platform and items scheduled for future commercial rollout.
          </p>
        </div>

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] divide-y divide-[#E4E1D6]">
          {roadmap.map((r) => (
            <div
              key={r.area}
              className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div>
                <h3 className="font-display text-base font-semibold text-[#171B18]">{r.area}</h3>
                <p className="text-sm text-[#5E6760] mt-1 max-w-2xl">{r.desc}</p>
              </div>
              <span className="font-mono text-xs text-[#0F2A1E] shrink-0">{r.state}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
