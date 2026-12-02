import React, { useState } from 'react';
import { formatMinorCurrency, formatProviderName } from '../../lib/format.ts';

export interface TrendPoint {
  date: string;
  volumeMinor: number;
  count: number;
  succeeded: number;
}

export function PaymentTrendChart({
  data,
  currency = 'INR',
}: {
  data: TrendPoint[];
  currency?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center border border-dashed border-[#E4E1D6] text-xs text-[#5E6760]">
        No payment trend data recorded yet.
      </div>
    );
  }

  const maxVol = Math.max(...data.map((d) => d.volumeMinor), 100);
  const width = 640;
  const height = 210;
  const padX = 16;
  const padTop = 18;
  const padBottom = 30;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;
  const barWidth = Math.min(36, Math.max(12, Math.floor(chartW / Math.max(data.length, 1)) - 10));

  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : data[data.length - 1];

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-4 mb-4">
        <div>
          <p className="text-xs text-[#5E6760]">
            Selected Day · <span className="font-mono text-[#171B18]">{activePoint.date}</span>
          </p>
          <p className="font-mono text-xl font-semibold text-[#171B18] tabular-nums mt-0.5">
            {formatMinorCurrency(activePoint.volumeMinor, currency)}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-[#5E6760] tabular-nums">
          <span>
            Attempts: <strong className="text-[#171B18] font-mono">{activePoint.count}</strong>
          </span>
          <span>
            Captured: <strong className="text-[#0F2A1E] font-mono">{activePoint.succeeded}</strong>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 overflow-visible"
        role="img"
        aria-label="Sandbox payment volume trend chart"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = padTop + chartH * (1 - ratio);
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="#E4E1D6"
              strokeWidth="1"
              strokeDasharray={ratio === 0 ? undefined : '2 3'}
            />
          );
        })}

        {data.map((d, idx) => {
          const step = chartW / Math.max(data.length, 1);
          const x = padX + idx * step + (step - barWidth) / 2;
          const barH = Math.max(4, (d.volumeMinor / maxVol) * chartH);
          const y = padTop + chartH - barH;
          const isActive =
            hoveredIdx === idx || (hoveredIdx === null && idx === data.length - 1);

          return (
            <g
              key={d.date}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                fill={isActive ? '#0F2A1E' : '#C8D3CA'}
                className="transition-colors duration-150"
              />
              {isActive && (
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={3}
                  fill="#C8F550"
                />
              )}
              <text
                x={x + barWidth / 2}
                y={height - 8}
                textAnchor="middle"
                className="fill-[#5E6760] text-[10px] font-mono"
              >
                {d.date.slice(5)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ProviderShareBars({
  providers,
  currency = 'INR',
}: {
  providers: Array<{
    providerCode: string;
    count: number;
    succeeded: number;
    volumeMinor: number;
    successRate: number;
  }>;
  currency?: string;
}) {
  if (providers.length === 0) {
    return <p className="text-xs text-[#5E6760]">No provider volume recorded yet.</p>;
  }

  const maxVol = Math.max(...providers.map((p) => p.volumeMinor), 1);

  return (
    <div className="space-y-4">
      {providers.map((p) => {
        const pct = Math.max(4, Math.round((p.volumeMinor / maxVol) * 100));
        return (
          <div key={p.providerCode} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#171B18]">
                {formatProviderName(p.providerCode)}
              </span>
              <span className="font-mono text-[#3A423C] tabular-nums">
                {formatMinorCurrency(p.volumeMinor, currency)} · {p.successRate}% ({p.succeeded}/{p.count})
              </span>
            </div>
            <div className="h-2 w-full bg-[#F1EFE8]">
              <div
                className="h-full bg-[#0F2A1E] transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
