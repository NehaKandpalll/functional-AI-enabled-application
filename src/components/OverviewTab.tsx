import { AlertCircle, RefreshCw, Sparkles } from 'lucide-react';
import type { DatasetProfile, GeminiAnalysisResult } from '../types/analytics';

interface OverviewTabProps {
  profile: DatasetProfile;
  analysis: GeminiAnalysisResult | null;
  aiLoading: boolean;
  aiError: string | null;
  onRunAi: () => void;
  onSelectTab: (tab: 'quality' | 'objectives') => void;
}

export function OverviewTab({
  profile,
  analysis,
  aiLoading,
  aiError,
  onRunAi,
  onSelectTab,
}: OverviewTabProps) {
  const totalCells = profile.rowCount * profile.columnCount;
  const totalMissing = profile.columns.reduce((acc, c) => acc + c.missingCount, 0);
  const completenessPct =
    totalCells > 0 ? ((totalCells - totalMissing) / totalCells) * 100 : 100;

  const typeCounts = profile.columns.reduce<Record<string, number>>((acc, c) => {
    acc[c.detectedType] = (acc[c.detectedType] ?? 0) + 1;
    return acc;
  }, {});

  const highSeverityCount = profile.qualityFlags.filter(
    (f) => f.severity === 'High',
  ).length;

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border border-slate-200 bg-white rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">Rows</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {profile.rowCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {(profile.fileSizeBytes / 1024).toFixed(1)} KB source
          </div>
        </div>

        <div className="border border-slate-200 bg-white rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">Columns</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {profile.columnCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 truncate">
            {Object.entries(typeCounts)
              .map(([k, v]) => `${v} ${k}`)
              .join(' · ')}
          </div>
        </div>

        <div className="border border-slate-200 bg-white rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">Duplicate Rows</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {profile.duplicateRowCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {((profile.duplicateRowCount / Math.max(1, profile.rowCount)) * 100).toFixed(2)}% of total
          </div>
        </div>

        <div className="border border-slate-200 bg-white rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">Cell Completeness</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {completenessPct.toFixed(1)}%
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('quality')}
            className="mt-1 text-xs text-blue-700 hover:underline font-medium text-left"
          >
            {profile.qualityFlags.length} quality flag{profile.qualityFlags.length === 1 ? '' : 's'}
            {highSeverityCount > 0 ? ` (${highSeverityCount} High)` : ''}
          </button>
        </div>
      </div>

      {/* Header normalization notes if any */}
      {profile.headerNormalizationNotes.length > 0 && (
        <div className="border border-amber-200 bg-amber-50/70 rounded-md px-4 py-3 text-xs text-amber-900">
          <span className="font-semibold">Header Cleanup Applied:</span>{' '}
          {profile.headerNormalizationNotes.join(' ')}
        </div>
      )}

      {/* Gemini Executive Summary Section */}
      <div className="border border-slate-200 bg-white rounded-md p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              AI Dataset Summary &amp; Business Domain
            </h2>
            <p className="text-xs text-slate-500">
              Generated server-side from profiled schema, quality diagnostics, and PII-masked sample rows
            </p>
          </div>
          {!aiLoading && (
            <button
              type="button"
              onClick={onRunAi}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {analysis ? 'Refresh AI Analysis' : 'Run AI Advisor'}
            </button>
          )}
        </div>

        {aiLoading && (
          <div className="pt-4 space-y-3 animate-pulse">
            <div className="h-4 bg-slate-200 rounded w-1/3" />
            <div className="h-3.5 bg-slate-100 rounded w-full" />
            <div className="h-3.5 bg-slate-100 rounded w-5/6" />
          </div>
        )}

        {!aiLoading && aiError && (
          <div className="pt-4 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">AI Analysis Failed</div>
                <p className="mt-0.5 text-red-600">{aiError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRunAi}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-red-600 text-white hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        {!aiLoading && !aiError && !analysis && (
          <div className="pt-4 flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-slate-600 max-w-2xl">
              Deterministic profiling and quality diagnostics are ready. Run the AI Advisor to infer the likely business domain, analytical objectives, ranked algorithms, and statistical tests.
            </p>
            <button
              type="button"
              onClick={onRunAi}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Generate Analytics Recommendations
            </button>
          </div>
        )}

        {!aiLoading && !aiError && analysis && (
          <div className="pt-4 space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
              <span className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                Likely Domain
              </span>
              <span className="font-semibold text-blue-800">
                {analysis.likelyBusinessDomain}
              </span>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                onClick={() => onSelectTab('objectives')}
                className="text-blue-700 hover:underline font-medium"
              >
                {analysis.objectives.length} analytical objective{analysis.objectives.length === 1 ? '' : 's'} identified
              </button>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              {analysis.datasetSummary}
            </p>
            {analysis.businessQuestionAddressed && (
              <div className="pt-2 border-t border-slate-100 text-xs text-slate-700">
                <span className="font-semibold text-slate-900">
                  Business Question Focus:{' '}
                </span>
                {analysis.businessQuestionAddressed}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 10-Row Preview Table */}
      <div className="border border-slate-200 bg-white rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              10-Row Data Preview
            </h2>
            <p className="text-xs text-slate-500">
              Showing first {profile.previewRows.length} non-empty rows from{' '}
              <span className="font-mono">{profile.fileName}</span>
              {profile.sheetName ? ` (${profile.sheetName})` : ''}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="py-2.5 px-3 font-mono font-medium text-slate-400 w-10 text-right">
                  #
                </th>
                {profile.columns.map((col) => (
                  <th
                    key={col.name}
                    className="py-2.5 px-3 font-mono font-semibold text-slate-700 whitespace-nowrap"
                  >
                    <div>{col.name}</div>
                    <div className="text-[10px] font-normal text-slate-400">
                      {col.detectedType}
                      {col.storedAsTextCount > 0 ? ' · text-stored' : ''}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profile.previewRows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50/80">
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-400 text-right">
                    {rIdx + 1}
                  </td>
                  {profile.columns.map((col) => {
                    const val = row[col.name];
                    const isNum = col.detectedType === 'numeric';
                    return (
                      <td
                        key={`${rIdx}-${col.name}`}
                        className={`py-2 px-3 max-w-[220px] truncate ${
                          isNum ? 'text-right font-mono tabular-nums' : 'text-left'
                        } ${val === null ? 'text-slate-400 italic' : 'text-slate-800'}`}
                        title={val === null ? 'missing' : val}
                      >
                        {val === null ? 'null' : val}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
