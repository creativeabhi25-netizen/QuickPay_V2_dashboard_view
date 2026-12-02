import React from 'react';
import { QpButton, QpCard, QpStatusBadge } from '../../components/ui/QuickPayPrimitives.tsx';
import type { QuickPayRouteId } from '../../components/layout/QuickPayShell.tsx';

export const PhaseStubPage: React.FC<{
  title: string;
  phase: 'Phase 2' | 'Phase 3';
  description: string;
  capabilities: string[];
  onBackOverview: () => void;
  onNavigate?: (route: QuickPayRouteId) => void;
}> = ({ title, phase, description, capabilities, onBackOverview }) => (
  <QpCard className="p-6">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
      <div>
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-semibold text-[#0F172A]">{title}</h2>
          <QpStatusBadge status={phase === 'Phase 2' ? 'pending' : 'created'} />
        </div>
        <p className="mt-1 text-sm text-[#475569]">{description}</p>
      </div>
      <QpButton variant="secondary" size="sm" onClick={onBackOverview}>
        Back to Overview
      </QpButton>
    </div>
    <div className="pt-5">
      <div className="text-xs font-semibold uppercase tracking-wider text-[#475569]">
        Scheduled for {phase} (awaits your "continue" approval)
      </div>
      <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {capabilities.map((cap) => (
          <li
            key={cap}
            className="rounded-[8px] border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#0F172A]"
          >
            {cap}
          </li>
        ))}
      </ul>
    </div>
  </QpCard>
);
