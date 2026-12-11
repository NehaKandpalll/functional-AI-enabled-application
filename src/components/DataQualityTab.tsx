import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { QualityFlag, QualitySeverity } from '../types/analytics';

const SEVERITY_FILTERS: Array<'All' | QualitySeverity> = ['All', 'High', 'Medium', 'Low'];

function severityTextClass(severity: QualitySeverity): string {
  if (severity === 'High') return 'text-red-700 font-semibold';
  if (severity === 'Medium') return 'text-amber-700 font-semibold';
  return 'text-slate-600 font-semibold';
}

function categoryLabel(cat: QualityFlag['category']): string {
  const labels: Record<QualityFlag['category'], string> = {
    missing_values: 'Missing Values',
    duplicates: 'Duplicate Rows',
    outliers: 'Outliers (IQR)',
    constant_column: 'Constant Column',
    identifier_column: 'Identifier Column',
    high_cardinality: 'High Cardinality',
    class_imbalance: 'Class Imbalance',
    high_correlation: 'High Correlation',
    target_leakage: 'Possible Leakage',
    small_sample_size: 'Small Sample Size',
    stored_as_text: 'Stored as Text',
  };
  return labels[cat] ?? cat;
}

export function DataQualityTab({ flags }: { flags: QualityFlag[] }) {
  const [severityFilter, setSeverityFilter] = useState<'All' | QualitySeverity>('All');

  const highCount = flags.filter((f) => f.severity === 'High').length;
  const medCount = flags.filter((f) => f.severity === 'Medium').length;
  const lowCount = flags.filter((f) => f.severity === 'Low').length;

  const visibleFlags =
    severityFilter === 'All'
      ? flags
      : flags.filter((f) => f.severity === severityFilter);

  return (
    <div className="space-y-5">
      {/* Summary & Severity Filter */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-slate-200 bg-white rounded-md px-5 py-4">
        <div className="flex flex-wrap items-center gap-5 text-xs">
          <div>
            <span className="text-slate-500">Total Flags:</span>{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {flags.length}
            </span>
          </div>
          <div className="text-slate-300">|</div>
          <div>
            <span className="text-red-700 font-semibold font-mono tabular-nums">
              {highCount}
            </span>{' '}
            <span className="text-slate-600">High</span>
          </div>
          <div>
            <span className="text-amber-700 font-semibold font-mono tabular-nums">
              {medCount}
            </span>{' '}
            <span className="text-slate-600">Medium</span>
          </div>
          <div>
            <span className="text-slate-700 font-semibold font-mono tabular-nums">
              {lowCount}
            </span>{' '}
            <span className="text-slate-600">Low</span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {SEVERITY_FILTERS.map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverityFilter(sev)}
              className={`px-2.5 py-1 text-xs rounded whitespace-nowrap cursor-pointer ${
                severityFilter === sev
                  ? 'bg-slate-900 text-white font-medium'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {sev}
            </button>
          ))}
        </div>
      </div>

      {flags.length === 0 ? (
        <div className="border border-slate-200 bg-white rounded-md p-8 text-center">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
          <div className="text-sm font-semibold text-slate-900">
            No Structural Data Quality Risks Flagged
          </div>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Deterministic checks found no missingness, exact duplicate rows, extreme IQR outliers, constant columns, high collinearity, or severe sample-size issues.
          </p>
        </div>
      ) : (
        <div className="border border-slate-200 bg-white rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4 font-semibold w-24">Severity</th>
                  <th className="py-2.5 px-4 font-semibold w-36">Check</th>
                  <th className="py-2.5 px-4 font-semibold">Finding &amp; Evidence</th>
                  <th className="py-2.5 px-4 font-semibold">Recommended Preprocessing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleFlags.map((flag) => (
                  <tr key={flag.id} className="align-top hover:bg-slate-50/70">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={severityTextClass(flag.severity)}>
                        {flag.severity}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-medium whitespace-nowrap">
                      {categoryLabel(flag.category)}
                    </td>
                    <td className="py-3.5 px-4 space-y-1 max-w-md">
                      <div className="font-semibold text-slate-900">
                        {flag.title}
                      </div>
                      <div className="text-slate-600 leading-relaxed">
                        {flag.detail}
                      </div>
                      {flag.affectedColumns.length > 0 && (
                        <div className="text-[11px] font-mono text-slate-500 pt-0.5">
                          Columns: {flag.affectedColumns.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 leading-relaxed max-w-md">
                      {flag.recommendedPreprocessing}
                    </td>
                  </tr>
                ))}
                {visibleFlags.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      No quality flags match the "{severityFilter}" severity filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
