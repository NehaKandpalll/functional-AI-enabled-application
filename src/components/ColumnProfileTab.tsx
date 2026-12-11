import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ColumnProfile, ColumnType, DatasetProfile } from '../types/analytics';
import {
  CategoryBarChart,
  CorrelationHeatmap,
  HistogramChart,
  MissingValuesChart,
} from './Charts';

const TYPE_FILTERS: Array<{ value: 'all' | ColumnType; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'numeric', label: 'Numeric' },
  { value: 'categorical', label: 'Categorical' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'date/time', label: 'Date/Time' },
  { value: 'text', label: 'Text' },
  { value: 'identifier', label: 'Identifier' },
];

function formatNum(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs >= 1000) return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (abs >= 10) return val.toFixed(2);
  return val.toFixed(3);
}

function summarizeColumnInline(col: ColumnProfile): string {
  if (col.numericStats) {
    const s = col.numericStats;
    return `min ${formatNum(s.min)} · med ${formatNum(s.median)} · max ${formatNum(s.max)} · outliers ${s.outlierCount}`;
  }
  if (col.dateStats) {
    return `${col.dateStats.minDate} to ${col.dateStats.maxDate} (${col.dateStats.spanDays.toLocaleString()}d)`;
  }
  if (col.topCategories && col.topCategories.length > 0) {
    return col.topCategories
      .slice(0, 3)
      .map((c) => `${c.value} (${c.count})`)
      .join(' · ');
  }
  if (col.detectedType === 'identifier') {
    return 'High-uniqueness identifier key';
  }
  return '—';
}

export function ColumnProfileTab({ profile }: { profile: DatasetProfile }) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ColumnType>('all');
  const [selectedColName, setSelectedColName] = useState<string>(
    profile.columns[0]?.name ?? '',
  );

  const filteredColumns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profile.columns.filter((col) => {
      if (typeFilter !== 'all' && col.detectedType !== typeFilter) return false;
      if (q && !col.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [profile.columns, search, typeFilter]);

  const inspectedColumn =
    profile.columns.find((c) => c.name === selectedColName) ??
    filteredColumns[0] ??
    profile.columns[0];

  const numericColsWithHist = profile.columns.filter(
    (c) => c.numericStats && c.numericStats.histogram.length > 0,
  );
  const categoricalColsWithBars = profile.columns.filter(
    (c) =>
      (c.detectedType === 'categorical' || c.detectedType === 'boolean') &&
      c.topCategories &&
      c.topCategories.length > 0,
  );

  return (
    <div className="space-y-6">
      {/* Search & Type Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter columns by name..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {TYPE_FILTERS.map((f) => {
            const active = typeFilter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setTypeFilter(f.value)}
                className={`px-2.5 py-1 text-xs rounded whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white font-medium'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Master Table + Focused Column Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 border border-slate-200 bg-white rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-3 font-semibold">Column</th>
                  <th className="py-2.5 px-3 font-semibold">Type</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Missing</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Unique</th>
                  <th className="py-2.5 px-3 font-semibold">Distribution Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredColumns.map((col) => {
                  const selected = inspectedColumn?.name === col.name;
                  return (
                    <tr
                      key={col.name}
                      onClick={() => setSelectedColName(col.name)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                        <div>{col.name}</div>
                        {col.mixedTypeWarning && (
                          <div className="text-[10px] font-sans text-amber-700">
                            mixed types
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        <div>{col.detectedType}</div>
                        {col.storedAsTextCount > 0 && (
                          <div className="text-[10px] font-sans text-amber-700">
                            {col.storedAsTextCount.toLocaleString()} stored as text
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                        {col.missingCount > 0 ? (
                          <span className={col.missingPct >= 20 ? 'text-red-700 font-medium' : ''}>
                            {col.missingCount.toLocaleString()} ({col.missingPct.toFixed(1)}%)
                          </span>
                        ) : (
                          <span className="text-slate-400">0 (0.0%)</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {col.uniqueCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 font-mono tabular-nums max-w-xs truncate">
                        {summarizeColumnInline(col)}
                      </td>
                    </tr>
                  );
                })}
                {filteredColumns.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No columns match the current search or type filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Focused Column Detail */}
        {inspectedColumn && (
          <div className="xl:col-span-4 border border-slate-200 bg-white rounded-md p-4 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Selected Column · {inspectedColumn.detectedType}
              </div>
              <div className="text-base font-semibold font-mono text-slate-900 break-all">
                {inspectedColumn.name}
              </div>
              {inspectedColumn.originalHeader !== inspectedColumn.name && (
                <div className="text-xs text-slate-500 mt-0.5">
                  Original header: {inspectedColumn.originalHeader}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Non-missing</div>
                <div className="font-mono tabular-nums font-medium text-slate-900">
                  {inspectedColumn.nonMissingCount.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Missing</div>
                <div className="font-mono tabular-nums font-medium text-slate-900">
                  {inspectedColumn.missingCount.toLocaleString()} (
                  {inspectedColumn.missingPct.toFixed(1)}%)
                </div>
              </div>
              <div>
                <div className="text-slate-500">Unique Values</div>
                <div className="font-mono tabular-nums font-medium text-slate-900">
                  {inspectedColumn.uniqueCount.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Stored as Text</div>
                <div className="font-mono tabular-nums font-medium text-slate-900">
                  {inspectedColumn.storedAsTextCount.toLocaleString()}
                </div>
              </div>
            </div>

            {inspectedColumn.numericStats && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs">
                  <div>
                    <span className="text-slate-500">Min:</span>{' '}
                    <span className="font-mono tabular-nums font-medium">
                      {formatNum(inspectedColumn.numericStats.min)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Max:</span>{' '}
                    <span className="font-mono tabular-nums font-medium">
                      {formatNum(inspectedColumn.numericStats.max)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Mean:</span>{' '}
                    <span className="font-mono tabular-nums font-medium">
                      {formatNum(inspectedColumn.numericStats.mean)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Median:</span>{' '}
                    <span className="font-mono tabular-nums font-medium">
                      {formatNum(inspectedColumn.numericStats.median)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Std Dev:</span>{' '}
                    <span className="font-mono tabular-nums font-medium">
                      {formatNum(inspectedColumn.numericStats.stdDev)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Skewness:</span>{' '}
                    <span className="font-mono tabular-nums font-medium">
                      {formatNum(inspectedColumn.numericStats.skewness)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Q1 / Q3:</span>{' '}
                    <span className="font-mono tabular-nums font-medium">
                      {formatNum(inspectedColumn.numericStats.q1)} /{' '}
                      {formatNum(inspectedColumn.numericStats.q3)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">IQR Outliers:</span>{' '}
                    <span className="font-mono tabular-nums font-medium">
                      {inspectedColumn.numericStats.outlierCount.toLocaleString()}
                    </span>
                  </div>
                </div>

                <HistogramChart
                  columnName={inspectedColumn.name}
                  bins={inspectedColumn.numericStats.histogram}
                />
              </div>
            )}

            {inspectedColumn.topCategories &&
              inspectedColumn.topCategories.length > 0 && (
                <div className="pt-3 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-800 mb-2">
                    Top {inspectedColumn.topCategories.length} Values
                  </div>
                  <CategoryBarChart
                    columnName={inspectedColumn.name}
                    categories={inspectedColumn.topCategories}
                    uniqueCount={inspectedColumn.uniqueCount}
                  />
                </div>
              )}

            {inspectedColumn.dateStats && (
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Earliest</div>
                  <div className="font-mono tabular-nums font-medium">
                    {inspectedColumn.dateStats.minDate}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Latest</div>
                  <div className="font-mono tabular-nums font-medium">
                    {inspectedColumn.dateStats.maxDate}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Time Span</div>
                  <div className="font-mono tabular-nums font-medium">
                    {inspectedColumn.dateStats.spanDays.toLocaleString()} days
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Visual Explorer: Missingness + Histograms + Category Bars + Correlation Heatmap */}
      <div className="space-y-5 pt-2">
        <h2 className="text-sm font-semibold text-slate-900">
          Dataset Distribution &amp; Correlation Charts
        </h2>

        <MissingValuesChart columns={profile.columns} />

        {numericColsWithHist.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Numeric Histograms ({numericColsWithHist.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {numericColsWithHist.slice(0, 12).map((col) => (
                <HistogramChart
                  key={col.name}
                  columnName={col.name}
                  bins={col.numericStats!.histogram}
                />
              ))}
            </div>
          </div>
        )}

        {categoricalColsWithBars.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Categorical &amp; Boolean Distributions ({categoricalColsWithBars.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {categoricalColsWithBars.slice(0, 12).map((col) => (
                <CategoryBarChart
                  key={col.name}
                  columnName={col.name}
                  categories={col.topCategories!}
                  uniqueCount={col.uniqueCount}
                />
              ))}
            </div>
          </div>
        )}

        <CorrelationHeatmap matrixData={profile.correlationMatrix} />
      </div>
    </div>
  );
}
