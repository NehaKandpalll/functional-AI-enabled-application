import { useState } from 'react';
import type {
  CategoryValueCount,
  ColumnProfile,
  CorrelationMatrix,
  HistogramBin,
} from '../types/analytics';

export function MissingValuesChart({ columns }: { columns: ColumnProfile[] }) {
  const withMissing = columns
    .filter((c) => c.missingCount > 0)
    .sort((a, b) => b.missingPct - a.missingPct);

  if (withMissing.length === 0) {
    return (
      <div className="border border-slate-200 bg-white rounded-md p-5">
        <div className="flex items-center justify-between gap-2 mb-1">
          <h3 className="text-sm font-semibold text-slate-900">
            Missing Values by Column
          </h3>
          <span className="text-xs font-medium text-emerald-700 tabular-nums">
            100% complete
          </span>
        </div>
        <p className="text-xs text-slate-500">
          Zero missing values, blanks, or missing tokens (NA, N/A, null, ?) were found across all {columns.length} columns.
        </p>
      </div>
    );
  }

  const displayed = withMissing.slice(0, 12);
  const maxPct = Math.max(...displayed.map((c) => c.missingPct), 1);

  return (
    <div className="border border-slate-200 bg-white rounded-md p-5">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Missing Values by Column
          </h3>
          <p className="text-xs text-slate-500">
            Showing {displayed.length} of {withMissing.length} columns with missing tokens
          </p>
        </div>
        <span className="text-xs text-slate-500 font-mono tabular-nums">
          % of rows
        </span>
      </div>

      <div className="space-y-2.5">
        {displayed.map((col) => {
          const widthPct = Math.max(2, (col.missingPct / maxPct) * 100);
          const barColor =
            col.missingPct >= 20
              ? 'bg-red-600'
              : col.missingPct >= 5
                ? 'bg-amber-500'
                : 'bg-blue-600';
          return (
            <div key={col.name} className="grid grid-cols-12 items-center gap-3 text-xs">
              <div
                className="col-span-4 truncate font-mono text-slate-700"
                title={col.name}
              >
                {col.name}
              </div>
              <div className="col-span-5 h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                <div
                  className={`h-full ${barColor} rounded-sm transition-all`}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
              <div className="col-span-3 text-right font-mono tabular-nums text-slate-600">
                {col.missingCount.toLocaleString()} ({col.missingPct.toFixed(1)}%)
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HistogramChart({
  columnName,
  bins,
}: {
  columnName: string;
  bins: HistogramBin[];
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  if (!bins || bins.length === 0) return null;

  const maxCount = Math.max(...bins.map((b) => b.count), 1);

  return (
    <div className="border border-slate-200 bg-white rounded-md p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="truncate font-mono text-xs font-semibold text-slate-900" title={columnName}>
          {columnName}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
          {hoveredIdx !== null
            ? `${bins[hoveredIdx].label}: ${bins[hoveredIdx].count.toLocaleString()}`
            : `${bins.length} bins`}
        </div>
      </div>

      <div className="h-28 flex items-end gap-1 pt-2 border-b border-slate-200">
        {bins.map((bin, idx) => {
          const hPct = Math.max(bin.count > 0 ? 4 : 0, (bin.count / maxCount) * 100);
          const active = hoveredIdx === idx;
          return (
            <div
              key={`${bin.label}-${idx}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 h-full flex items-end cursor-crosshair group"
              title={`${bin.label}: ${bin.count.toLocaleString()} rows`}
            >
              <div
                className={`w-full rounded-t-[2px] transition-colors ${
                  active ? 'bg-blue-700' : 'bg-blue-500/85 group-hover:bg-blue-700'
                }`}
                style={{ height: `${hPct}%` }}
              />
            </div>
          );
        })}
      </div>

      <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-400 mt-1.5">
        <span>{bins[0]?.label.split('–')[0]}</span>
        <span>{bins[bins.length - 1]?.label.split('–').slice(-1)[0]}</span>
      </div>
    </div>
  );
}

export function CategoryBarChart({
  columnName,
  categories,
  uniqueCount,
}: {
  columnName: string;
  categories: CategoryValueCount[];
  uniqueCount: number;
}) {
  if (!categories || categories.length === 0) return null;
  const maxCount = Math.max(...categories.map((c) => c.count), 1);

  return (
    <div className="border border-slate-200 bg-white rounded-md p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="truncate font-mono text-xs font-semibold text-slate-900" title={columnName}>
          {columnName}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
          {uniqueCount.toLocaleString()} unique
        </div>
      </div>

      <div className="space-y-2">
        {categories.map((item) => {
          const widthPct = Math.max(3, (item.count / maxCount) * 100);
          return (
            <div key={item.value} className="space-y-0.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate text-slate-700" title={item.value}>
                  {item.value}
                </span>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  {item.count.toLocaleString()} ({item.percentage.toFixed(1)}%)
                </span>
              </div>
              <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-slate-700 rounded-sm"
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function correlationColorStyle(r: number): { bg: string; text: string } {
  const abs = Math.abs(r);
  if (abs < 0.08) return { bg: 'rgb(248, 250, 252)', text: '#64748b' };
  if (r > 0) {
    // Cobalt blue ramp
    const alpha = Math.min(0.92, 0.14 + abs * 0.78);
    return {
      bg: `rgba(37, 99, 235, ${alpha.toFixed(2)})`,
      text: abs >= 0.55 ? '#ffffff' : '#0f172a',
    };
  }
  // Crimson/rose ramp for negative correlation
  const alpha = Math.min(0.92, 0.14 + abs * 0.78);
  return {
    bg: `rgba(220, 38, 38, ${alpha.toFixed(2)})`,
    text: abs >= 0.55 ? '#ffffff' : '#0f172a',
  };
}

export function CorrelationHeatmap({ matrixData }: { matrixData: CorrelationMatrix }) {
  const [hovered, setHovered] = useState<{
    colA: string;
    colB: string;
    r: number;
  } | null>(null);

  const { columns, matrix } = matrixData;

  if (columns.length < 2) {
    return (
      <div className="border border-slate-200 bg-white rounded-md p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-1">
          Numeric Correlation Heatmap
        </h3>
        <p className="text-xs text-slate-500">
          At least two non-constant numeric columns are required to compute a Pearson correlation matrix.
        </p>
      </div>
    );
  }

  return (
    <div className="border border-slate-200 bg-white rounded-md p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Numeric Correlation Heatmap (Pearson r)
          </h3>
          <p className="text-xs text-slate-500">
            Pairwise linear correlations across {columns.length} numeric columns
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-700 min-h-4">
          {hovered ? (
            <span>
              {hovered.colA} × {hovered.colB}:{' '}
              <strong className="text-slate-900">{hovered.r.toFixed(3)}</strong>
            </span>
          ) : (
            <span className="text-slate-400">Hover any cell for exact r</span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <div
          className="inline-grid gap-1"
          style={{
            gridTemplateColumns: `140px repeat(${columns.length}, minmax(44px, 1fr))`,
          }}
        >
          <div />
          {columns.map((col) => (
            <div
              key={`hdr-${col}`}
              className="text-[10px] font-mono text-slate-600 truncate px-1 pb-1 text-center"
              title={col}
            >
              {col}
            </div>
          ))}

          {columns.map((rowCol, i) => (
            <div key={`row-wrap-${rowCol}`} className="contents">
              <div
                className="text-[11px] font-mono text-slate-700 truncate pr-2 flex items-center"
                title={rowCol}
              >
                {rowCol}
              </div>
              {columns.map((colName, j) => {
                const r = matrix[i]?.[j] ?? 0;
                const style = correlationColorStyle(r);
                return (
                  <div
                    key={`cell-${rowCol}-${colName}`}
                    onMouseEnter={() =>
                      setHovered({ colA: rowCol, colB: colName, r })
                    }
                    onMouseLeave={() => setHovered(null)}
                    className="h-9 rounded-[2px] flex items-center justify-center text-[10px] font-mono tabular-nums cursor-crosshair border border-slate-200/60"
                    style={{
                      backgroundColor: style.bg,
                      color: style.text,
                    }}
                    title={`${rowCol} × ${colName}: r = ${r.toFixed(3)}`}
                  >
                    {r.toFixed(2)}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3 text-[11px] text-slate-500 font-mono tabular-nums">
        <span>-1.00 Negative</span>
        <div className="h-2 w-36 rounded-sm bg-gradient-to-r from-red-600 via-slate-100 to-blue-600 border border-slate-200" />
        <span>+1.00 Positive</span>
      </div>
    </div>
  );
}
