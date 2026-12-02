import React from 'react';
import { ResilientImage } from '../../components/ui/Primitives.tsx';

export function SolutionsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const segments = [
    {
      index: '01',
      name: 'D2C Brands & E-Commerce',
      headline: 'Keep checkout conversion steady across peak sales and gateway hiccups',
      points: [
        'Route UPI transactions to low-fee adapters while keeping backup gateways ready.',
        'Monitor failed attempts and fallback triggers in real time inside one dashboard.',
        'Issue full or partial customer refunds without logging into four separate portals.',
      ],
    },
    {
      index: '02',
      name: 'Startups & Digital-First Companies',
      headline: 'Ship payments once without locking into a single provider',
      points: [
        'Single idempotent API contract across payment methods and sandbox adapters.',
        'Developer console with scoped sandbox API keys and HMAC-SHA256 webhook verification.',
        'Add new payment providers behind the adapter interface as your product scales.',
      ],
    },
    {
      index: '03',
      name: 'NBFCs & Financial Services',
      headline: 'Auditability, reconciliation rigor, and strict role separation',
      points: [
        'Dedicated Merchant Analyst, Developer, and Merchant Administrator role boundaries.',
        'Structured reconciliation records highlighting expected vs settled amounts and variances.',
        'Immutable audit trail for every routing policy, refund, and configuration change.',
      ],
    },
    {
      index: '04',
      name: 'Enterprise & High-Volume Merchants',
      headline: 'Policy-driven orchestration across commercial gateway relationships',
      points: [
        'Rule precedence by transaction ticket size, payment instrument, and cost bps.',
        'Multi-entity administration and tenant-isolated operational reporting.',
        'Exportable CSV and JSON settlement ledgers ready for ERP ingestion.',
      ],
    },
  ];

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-16 space-y-16">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[#5E6760] mb-3">Solutions by Business Model</p>
        <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[#171B18]">
          Designed for merchants managing multi-provider payment complexity
        </h1>
        <p className="mt-4 text-base text-[#3A423C] leading-relaxed">
          QUICKPAY focuses first on merchant payment infrastructure across four core segments before
          expanding into consumer-facing products.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-hidden">
          <ResilientImage
            src="/src/assets/images/solutions_d2c_commerce_1795956049942.jpg"
            alt="Minimalist D2C brand operations desk with packaging and tablet"
            fallbackTitle="D2C & E-Commerce Operations"
            className="w-full h-64 object-cover"
          />
          <div className="p-6">
            <p className="text-xs text-[#5E6760]">Commerce & Digital-First</p>
            <h2 className="font-display text-lg font-semibold text-[#171B18] mt-1">
              D2C Checkouts & High-Velocity Startups
            </h2>
            <p className="text-sm text-[#3A423C] mt-2">
              Eliminate single-gateway bottlenecks and simplify reconciliation as order volume grows.
            </p>
          </div>
        </div>

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-hidden">
          <ResilientImage
            src="/src/assets/images/solutions_enterprise_finance_1795956049857.jpg"
            alt="Modern financial services treasury conference room"
            fallbackTitle="Financial Services & Enterprise"
            className="w-full h-64 object-cover"
          />
          <div className="p-6">
            <p className="text-xs text-[#5E6760]">Regulated & High-Volume</p>
            <h2 className="font-display text-lg font-semibold text-[#171B18] mt-1">
              NBFC Collections & Enterprise Finance
            </h2>
            <p className="text-sm text-[#3A423C] mt-2">
              Enforce strict internal access controls, settlement verification, and clear audit logs.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {segments.map((seg) => (
          <div key={seg.index} className="border border-[#E4E1D6] bg-[#FCFCF9] p-8">
            <p className="font-mono text-xs text-[#5E6760] mb-2">
              {seg.index} · {seg.name}
            </p>
            <h3 className="font-display text-xl font-semibold text-[#171B18]">{seg.headline}</h3>
            <ul className="mt-5 space-y-2.5 text-sm text-[#3A423C]">
              {seg.points.map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 bg-[#0F2A1E] mt-2 shrink-0" aria-hidden="true" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border border-[#E4E1D6] bg-[#F1EFE8] p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#171B18]">
            Discuss your payment architecture with QUICKPAY
          </h2>
          <p className="text-sm text-[#3A423C] mt-1">
            Tell us about your payment methods, volume profile, and current gateway setup.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/early-access')}
          className="px-5 py-2.5 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] transition-colors whitespace-nowrap shrink-0"
        >
          Request Early Access
        </button>
      </div>
    </div>
  );
}
