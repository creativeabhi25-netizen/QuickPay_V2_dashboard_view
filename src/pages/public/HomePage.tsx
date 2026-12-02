import React from 'react';
import { ArrowRight, Check, Layers, ShieldCheck, Sliders, Terminal } from 'lucide-react';
import { ResilientImage } from '../../components/ui/Primitives.tsx';

export function HomePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <div>
      {/* Hero Split */}
      <section className="max-w-[1200px] mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <p className="text-xs font-medium text-[#5E6760] mb-5">
                QUICKPAY · Merchant-First Payment Orchestration · Sandbox Platform
              </p>

              <h1
                className="font-display font-bold tracking-tight text-[#171B18] leading-[1.08]"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                  textWrap: 'balance',
                }}
              >
                Payments should move your business forward. Not slow it down.
              </h1>

              <p className="mt-6 text-base md:text-lg text-[#3A423C] leading-relaxed max-w-xl">
                Meet QUICKPAY — an intelligent payment technology ecosystem built to simplify how
                businesses connect, manage and optimise digital payments.
              </p>
            </div>

            <div className="mt-10 space-y-5">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('/early-access')}
                  className="px-6 py-3 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <span>Request Early Access</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/platform')}
                  className="px-6 py-3 text-sm font-semibold border border-[#171B18]/20 bg-[#FCFCF9] text-[#171B18] hover:border-[#0F2A1E] transition-colors whitespace-nowrap shrink-0"
                >
                  Explore Platform
                </button>
              </div>

              <p className="text-xs text-[#5E6760]">
                Evaluating the platform?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="underline underline-offset-4 text-[#0F2A1E] font-medium hover:text-[#163A2A]"
                >
                  Launch Interactive Merchant & Admin Sandbox
                </button>
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full border border-[#E4E1D6] bg-[#FCFCF9] overflow-hidden">
              <ResilientImage
                src="/src/assets/images/hero_payment_infrastructure_1795956049542.jpg"
                alt="Architectural sculpture depicting layered payment orchestration infrastructure in ivory travertine, forest green aluminum, and charcoal steel"
                fallbackTitle="QUICKPAY Payment Orchestration Infrastructure"
                className="w-full h-full min-h-[320px] lg:min-h-[420px] object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Conceptual Architecture Flow */}
      <section className="border-y border-[#E4E1D6] bg-[#FCFCF9]">
        <div className="max-w-[1200px] mx-auto px-6 py-16">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-medium text-[#5E6760] mb-2">Conceptual Architecture</p>
            <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[#171B18]">
              One integration surface between your commerce stack and payment providers
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="border border-[#E4E1D6] bg-[#F9F8F4] p-7 flex flex-col justify-between">
              <div>
                <p className="font-mono text-xs text-[#5E6760] mb-3">01 · Upstream</p>
                <h3 className="font-display text-lg font-semibold text-[#171B18]">
                  Merchant Systems
                </h3>
                <p className="text-sm text-[#3A423C] mt-2 leading-relaxed">
                  Checkout APIs, ERP billing ledgers, loan collection engines, and D2C storefronts
                  issue idempotent payment intents to a single schema.
                </p>
              </div>
              <p className="mt-6 pt-4 border-t border-[#E4E1D6] font-mono text-xs text-[#0F2A1E]">
                Idempotency Keys · Scoped Auth · Webhooks
              </p>
            </div>

            <div className="border border-[#0F2A1E] bg-[#0F2A1E] text-[#F9F8F4] p-7 flex flex-col justify-between">
              <div>
                <p className="font-mono text-xs text-[#C8F550] mb-3">02 · Core Engine</p>
                <h3 className="font-display text-lg font-semibold">
                  QUICKPAY Orchestration Layer
                </h3>
                <p className="text-sm text-[#F9F8F4]/80 mt-2 leading-relaxed">
                  Evaluates deterministic routing rules, payment method eligibility, cost/priority
                  preferences, automatic fallback, and ledger reconciliation.
                </p>
              </div>
              <p className="mt-6 pt-4 border-t border-[#F9F8F4]/15 font-mono text-xs text-[#C8F550]">
                Deterministic Rules · Explainable Trace · Audit Trail
              </p>
            </div>

            <div className="border border-[#E4E1D6] bg-[#F9F8F4] p-7 flex flex-col justify-between">
              <div>
                <p className="font-mono text-xs text-[#5E6760] mb-3">03 · Downstream Adapters</p>
                <h3 className="font-display text-lg font-semibold text-[#171B18]">
                  Payment Provider Connections
                </h3>
                <p className="text-sm text-[#3A423C] mt-2 leading-relaxed">
                  Modular adapter interfaces for Razorpay, PayU, Cashfree, and Stripe. Currently
                  implemented as local sandbox adapters for workflow verification.
                </p>
              </div>
              <p className="mt-6 pt-4 border-t border-[#E4E1D6] font-mono text-xs text-[#5E6760]">
                Sandbox Adapters Active · Live PSPs Planned
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Grid */}
      <section className="max-w-[1200px] mx-auto px-6 py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-[#5E6760] mb-2">Platform Capabilities</p>
            <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[#171B18]">
              Built for payment operations, engineering, and finance teams
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/technology')}
            className="text-sm font-semibold text-[#0F2A1E] hover:underline underline-offset-4 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Inspect technical architecture</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 border border-[#E4E1D6] bg-[#FCFCF9] p-8 flex flex-col justify-between">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
              <div>
                <Sliders className="w-5 h-5 text-[#0F2A1E] mb-4" />
                <h3 className="font-display text-xl font-semibold text-[#171B18]">
                  01. Explainable Deterministic Routing
                </h3>
                <p className="text-sm text-[#3A423C] mt-3 leading-relaxed">
                  Define transparent rules by payment method, amount band, provider health, fee
                  basis points, and priority rank. Every transaction records why a provider was
                  selected and which fallback fired.
                </p>
                <p className="mt-4 text-xs text-[#5E6760]">
                  Available in Sandbox · Measured ML optimization planned post-pilot
                </p>
              </div>
              <div className="border border-[#E4E1D6] bg-[#F9F8F4] p-4 font-mono text-xs space-y-2">
                <p className="text-[#5E6760]">Routing Trace Sample</p>
                <div className="border-t border-[#E4E1D6] pt-2 space-y-1.5 text-[#171B18]">
                  <p>Method: UPI · Amount: INR 2,499.00</p>
                  <p>Rule: UPI Low-Cost Primary Route</p>
                  <p className="text-[#0F2A1E]">Selected: Cashfree Sandbox (165 bps)</p>
                  <p className="text-[#5E6760]">Fallback: Razorpay Sandbox (185 bps)</p>
                </div>
              </div>
            </div>
          </div>

          <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-8 flex flex-col justify-between">
            <div>
              <Layers className="w-5 h-5 text-[#0F2A1E] mb-4" />
              <h3 className="font-display text-xl font-semibold text-[#171B18]">
                02. Unified Ledger & Recon
              </h3>
              <p className="text-sm text-[#3A423C] mt-3 leading-relaxed">
                Track captured payments, partial and full refunds, settlement batches, and variance
                flags across adapters in one operational schema.
              </p>
            </div>
            <p className="mt-6 text-xs text-[#5E6760]">CSV & JSON export included</p>
          </div>

          <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-8 flex flex-col justify-between">
            <div>
              <ShieldCheck className="w-5 h-5 text-[#0F2A1E] mb-4" />
              <h3 className="font-display text-xl font-semibold text-[#171B18]">
                03. Tenant-Isolated Security
              </h3>
              <p className="text-sm text-[#3A423C] mt-3 leading-relaxed">
                Strict server-side tenant scoping, role-based access control across 5 operational
                roles, HMAC-SHA256 webhook verification, and zero raw card data storage.
              </p>
            </div>
            <p className="mt-6 text-xs text-[#5E6760]">Audit logged by default</p>
          </div>

          <div className="md:col-span-2 border border-[#E4E1D6] bg-[#FCFCF9] p-8">
            <Terminal className="w-5 h-5 text-[#0F2A1E] mb-4" />
            <h3 className="font-display text-xl font-semibold text-[#171B18]">
              04. Built for Initial Launch Segments
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
              {[
                {
                  title: 'D2C Brands & E-Commerce',
                  desc: 'Reduce checkout drop-offs with automatic provider failover and unified refund tracking.',
                },
                {
                  title: 'Startups & Digital-First',
                  desc: 'Integrate once via clean REST APIs and add provider adapters later without rewrites.',
                },
                {
                  title: 'NBFCs & Financial Services',
                  desc: 'Maintain auditable repayment logs, settlement UTR matching, and role-segregated access.',
                },
                {
                  title: 'Enterprise Merchants',
                  desc: 'Enforce cost-aware or performance-ranked routing policies across multiple gateways.',
                },
              ].map((seg) => (
                <div key={seg.title} className="border-t border-[#E4E1D6] pt-3">
                  <p className="font-display text-sm font-semibold text-[#171B18]">{seg.title}</p>
                  <p className="text-xs text-[#5E6760] mt-1 leading-relaxed">{seg.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Conversion Band */}
      <section className="max-w-[1200px] mx-auto px-6 pb-8">
        <div className="bg-[#0F2A1E] text-[#F9F8F4] p-10 md:p-14 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
              Start evaluating QUICKPAY in the Merchant Sandbox
            </h2>
            <p className="mt-3 text-sm md:text-base text-[#F9F8F4]/80 leading-relaxed">
              Request early access for guided commercial onboarding, or register a sandbox
              workspace immediately to test routing rules, simulated transactions, refunds, and
              signed webhooks.
            </p>
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#C8F550]">
              <li className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" /> Deterministic Routing Sandbox
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" /> 4 Provider Adapter Models
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" /> Role-Based Admin Console
              </li>
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/early-access')}
              className="px-6 py-3 text-sm font-semibold bg-[#C8F550] text-[#0F2A1E] hover:bg-[#B4E82E] transition-colors whitespace-nowrap"
            >
              Request Early Access
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="px-6 py-3 text-sm font-semibold border border-[#F9F8F4]/30 text-[#F9F8F4] hover:border-[#F9F8F4] transition-colors whitespace-nowrap"
            >
              Open Sandbox Console
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
