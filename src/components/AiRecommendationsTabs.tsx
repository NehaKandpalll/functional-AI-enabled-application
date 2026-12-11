import { useState } from 'react';
import { AlertCircle, Award, RefreshCw, Sparkles } from 'lucide-react';
import type { GeminiAnalysisResult } from '../types/analytics';

interface AiStateWrapperProps {
  analysis: GeminiAnalysisResult | null;
  aiLoading: boolean;
  aiError: string | null;
  onRunAi: () => void;
  children: (result: GeminiAnalysisResult) => React.ReactNode;
}

function AiStateWrapper({
  analysis,
  aiLoading,
  aiError,
  onRunAi,
  children,
}: AiStateWrapperProps) {
  if (aiLoading) {
    return (
      <div className="border border-slate-200 bg-white rounded-md p-6 space-y-4 animate-pulse">
        <div className="h-5 bg-slate-200 rounded w-1/3" />
        <div className="h-4 bg-slate-100 rounded w-3/4" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="h-28 bg-slate-100 rounded" />
          <div className="h-28 bg-slate-100 rounded" />
          <div className="h-28 bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (aiError) {
    return (
      <div className="border border-red-200 bg-white rounded-md p-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Could not generate AI recommendations
            </h3>
            <p className="text-xs text-red-700 mt-1">{aiError}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRunAi}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="border border-slate-200 bg-white rounded-md p-8 text-center">
        <Sparkles className="w-6 h-6 text-blue-700 mx-auto mb-2" />
        <h3 className="text-sm font-semibold text-slate-900">
          AI Analytics Advisor Not Run Yet
        </h3>
        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
          Send the deterministic column profile, quality flags, correlations, and masked 10-row sample to Gemini to generate grounded objectives, algorithm rankings, and statistical recommendations.
        </p>
        <button
          type="button"
          onClick={onRunAi}
          className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Run AI Advisor
        </button>
      </div>
    );
  }

  return <>{children(analysis)}</>;
}

export function ObjectivesTab(props: Omit<AiStateWrapperProps, 'children'>) {
  const [activeObjIdx, setActiveObjIdx] = useState(0);

  return (
    <AiStateWrapper {...props}>
      {(result) => {
        const objectives = result.objectives;
        if (objectives.length === 0) {
          return (
            <div className="border border-slate-200 bg-white rounded-md p-6 text-sm text-slate-600">
              No defensible analytical objectives could be verified against the columns in this dataset.
            </div>
          );
        }

        const safeIdx = activeObjIdx < objectives.length ? activeObjIdx : 0;
        const obj = objectives[safeIdx];

        return (
          <div className="space-y-5">
            {result.validationWarnings && result.validationWarnings.length > 0 && (
              <div className="border border-amber-200 bg-amber-50/70 rounded-md px-4 py-3 text-xs text-amber-900">
                <span className="font-semibold">Schema Guardrail Note:</span>{' '}
                {result.validationWarnings.join(' ')}
              </div>
            )}

            {/* Objective Selector Bar */}
            <div className="flex flex-wrap items-center gap-2">
              {objectives.map((item, idx) => {
                const active = idx === safeIdx;
                return (
                  <button
                    key={`${item.objectiveType}-${idx}`}
                    type="button"
                    onClick={() => setActiveObjIdx(idx)}
                    className={`px-3 py-1.5 text-xs rounded border whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-blue-700 border-blue-700 text-white font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="opacity-75 mr-1.5 capitalize">
                      {item.objectiveType}:
                    </span>
                    {item.title}
                  </button>
                );
              })}
            </div>

            {/* Active Objective Overview & Column Assignment */}
            <div className="border border-slate-200 bg-white rounded-md p-5 space-y-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-blue-700 font-semibold">
                  {obj.objectiveType}
                </div>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                  {obj.title}
                </h2>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {obj.rationale}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px] mb-1">
                    Target Variable
                  </div>
                  <div className="font-mono font-semibold text-slate-900">
                    {obj.targetVariable}
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px] mb-1">
                    Input Variables ({obj.inputVariables.length})
                  </div>
                  <div className="font-mono text-slate-800 leading-relaxed">
                    {obj.inputVariables.length > 0
                      ? obj.inputVariables.join(', ')
                      : 'None'}
                  </div>
                </div>
              </div>

              {obj.excludedColumns.length > 0 && (
                <div className="pt-3 border-t border-slate-100 text-xs">
                  <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px] mb-1.5">
                    Columns to Exclude &amp; Reasons
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5">
                    {obj.excludedColumns.map((ex) => (
                      <div key={ex.column} className="text-slate-700">
                        <span className="font-mono font-medium text-slate-900">
                          {ex.column}
                        </span>
                        <span className="text-slate-400"> — </span>
                        <span className="text-slate-600">{ex.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {obj.preprocessingSteps.length > 0 && (
                <div className="pt-3 border-t border-slate-100 text-xs">
                  <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px] mb-1.5">
                    Required Preprocessing Steps
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-slate-700">
                    {obj.preprocessingSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}
            </div>

            {/* Highlighted Best Choice Card */}
            <div className="border border-blue-200 bg-blue-50/50 rounded-md p-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-800">
                <Award className="w-4 h-4" />
                Best Choice for {obj.objectiveType}
              </div>
              <div className="text-base font-semibold text-slate-900 mt-1">
                {obj.bestAlgorithm.name}
              </div>
              <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">
                {obj.bestAlgorithm.justification}
              </p>
            </div>

            {/* Ranked Algorithm Comparison Table */}
            <div className="border border-slate-200 bg-white rounded-md overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Ranked Candidate Algorithms ({obj.algorithms.length})
                </h3>
                <span className="text-[11px] text-slate-500">
                  Suitability scores (/100) reflect qualitative architectural judgement, not measured performance
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4 font-semibold w-12 text-right">Rank</th>
                      <th className="py-2.5 px-4 font-semibold w-44">Algorithm</th>
                      <th className="py-2.5 px-4 font-semibold w-36">
                        Judgement Score
                      </th>
                      <th className="py-2.5 px-4 font-semibold">
                        Dataset-Tied Rationale &amp; Tradeoffs
                      </th>
                      <th className="py-2.5 px-4 font-semibold w-48">
                        Evaluation Metrics
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {obj.algorithms.map((alg, idx) => {
                      const isBest =
                        alg.name.toLowerCase() ===
                        obj.bestAlgorithm.name.toLowerCase();
                      return (
                        <tr
                          key={`${alg.name}-${idx}`}
                          className={`align-top ${
                            isBest ? 'bg-blue-50/30' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-500">
                            #{idx + 1}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-900">
                              {alg.name}
                            </div>
                            {isBest && (
                              <div className="text-[11px] font-medium text-blue-700 mt-0.5">
                                Top recommendation
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-mono tabular-nums font-semibold text-slate-900">
                              {alg.suitabilityJudgementScore}/100
                            </div>
                            <div className="text-[10px] text-slate-400 mb-1">
                              Judgement only
                            </div>
                            <div className="h-1.5 w-24 bg-slate-100 rounded-sm overflow-hidden">
                              <div
                                className="h-full bg-blue-700"
                                style={{ width: `${alg.suitabilityJudgementScore}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-3.5 px-4 space-y-2 max-w-xl">
                            <p className="text-slate-700 leading-relaxed">
                              {alg.reasonsTiedToData}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                              <div>
                                <div className="font-semibold text-emerald-700 mb-0.5">
                                  Pros
                                </div>
                                <ul className="list-disc list-inside text-slate-600 space-y-0.5">
                                  {alg.pros.map((p, i) => (
                                    <li key={i}>{p}</li>
                                  ))}
                                </ul>
                              </div>
                              <div>
                                <div className="font-semibold text-amber-700 mb-0.5">
                                  Cons
                                </div>
                                <ul className="list-disc list-inside text-slate-600 space-y-0.5">
                                  {alg.cons.map((c, i) => (
                                    <li key={i}>{c}</li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-slate-700">
                            {alg.evaluationMetrics.join(' · ')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      }}
    </AiStateWrapper>
  );
}

export function StatisticalTechniquesTab(
  props: Omit<AiStateWrapperProps, 'children'>,
) {
  return (
    <AiStateWrapper {...props}>
      {(result) => (
        <div className="space-y-4">
          {result.validationWarnings && result.validationWarnings.length > 0 && (
            <div className="border border-amber-200 bg-amber-50/70 rounded-md px-4 py-3 text-xs text-amber-900">
              <span className="font-semibold">Schema Guardrail Note:</span>{' '}
              {result.validationWarnings.join(' ')}
            </div>
          )}

          <div className="border border-slate-200 bg-white rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Recommended Statistical &amp; Analytical Techniques (
                {result.statisticalTechniques.length})
              </h2>
              <p className="text-xs text-slate-500">
                Each method is mapped strictly to verified columns in the uploaded dataset
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4 font-semibold w-48">Technique</th>
                    <th className="py-2.5 px-4 font-semibold w-36">Category</th>
                    <th className="py-2.5 px-4 font-semibold w-56">
                      Applicable Columns
                    </th>
                    <th className="py-2.5 px-4 font-semibold">
                      Purpose &amp; Assumptions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.statisticalTechniques.map((tech, idx) => (
                    <tr key={`${tech.name}-${idx}`} className="align-top hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        {tech.name}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {tech.category}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-blue-800">
                        {tech.applicableColumns.join(', ')}
                      </td>
                      <td className="py-3.5 px-4 space-y-1 text-slate-700 leading-relaxed">
                        <div>{tech.purpose}</div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-medium text-slate-600">
                            Assumptions / Notes:
                          </span>{' '}
                          {tech.assumptionsOrNotes}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {result.statisticalTechniques.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        No statistical techniques were returned for the active columns.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </AiStateWrapper>
  );
}

export function BusinessInsightsTab(
  props: Omit<AiStateWrapperProps, 'children'>,
) {
  return (
    <AiStateWrapper {...props}>
      {(result) => (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <div className="border border-slate-200 bg-white rounded-md p-5">
            <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Business Applications
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs text-slate-700 leading-relaxed list-disc list-inside">
              {result.businessApplications.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="border border-slate-200 bg-white rounded-md p-5">
            <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Expected Outcomes
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs text-slate-700 leading-relaxed list-disc list-inside">
              {result.expectedOutcomes.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="border border-slate-200 bg-white rounded-md p-5">
            <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Limitations &amp; Caveats
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs text-slate-700 leading-relaxed list-disc list-inside">
              {result.limitations.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </AiStateWrapper>
  );
}
