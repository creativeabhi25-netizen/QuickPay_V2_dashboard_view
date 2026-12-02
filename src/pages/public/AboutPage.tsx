import React from 'react';

export function AboutPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <div className="max-w-[1200px] mx-auto px-6 py-16 space-y-16">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[#5E6760] mb-3">About QUICKPAY</p>
        <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[#171B18]">
          Merchant-first payment infrastructure built with operational clarity
        </h1>
        <p className="mt-5 text-base text-[#3A423C] leading-relaxed">
          QUICKPAY exists to remove friction between growing businesses and the payment providers
          they rely on. Instead of hardcoding gateway logic across fragmented dashboards, teams
          orchestrate payments, routing rules, refunds, and reconciliation from one cohesive layer.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-7">
          <p className="font-mono text-xs text-[#5E6760] mb-2">01 · Strategy</p>
          <h2 className="font-display text-lg font-semibold text-[#171B18]">
            Merchant-First Before Consumer
          </h2>
          <p className="text-sm text-[#3A423C] mt-2 leading-relaxed">
            Our initial roadmap concentrates exclusively on merchant orchestration, developer
            tooling, and finance reconciliation before introducing any consumer-facing experiences.
          </p>
        </div>

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-7">
          <p className="font-mono text-xs text-[#5E6760] mb-2">02 · Commercial Model</p>
          <h2 className="font-display text-lg font-semibold text-[#171B18]">
            Transparent Technology Services
          </h2>
          <p className="text-sm text-[#3A423C] mt-2 leading-relaxed">
            QUICKPAY operates on agreed transaction-based commercial margins and orchestration
            technology services, aligned with merchant operational outcomes and documented provider
            arrangements.
          </p>
        </div>

        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-7">
          <p className="font-mono text-xs text-[#5E6760] mb-2">03 · Integrity</p>
          <h2 className="font-display text-lg font-semibold text-[#171B18]">
            Accurate Provider Representation
          </h2>
          <p className="text-sm text-[#3A423C] mt-2 leading-relaxed">
            We do not claim unverified commercial partnerships, certifications, or live volume.
            Today’s release provides a complete sandbox orchestration environment ready for future
            authorised PSP integration.
          </p>
        </div>
      </div>

      <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#171B18]">
            Interested in early access or partnership discussions?
          </h2>
          <p className="text-sm text-[#3A423C] mt-1">
            Reach our team directly or request a guided sandbox walkthrough.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('/early-access')}
            className="px-5 py-2.5 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] transition-colors"
          >
            Request Early Access
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/contact')}
            className="px-5 py-2.5 text-sm font-semibold border border-[#E4E1D6] text-[#171B18] hover:border-[#0F2A1E] transition-colors"
          >
            Contact Team
          </button>
        </div>
      </div>
    </div>
  );
}
