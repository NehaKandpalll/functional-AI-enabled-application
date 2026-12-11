import type {
  DatasetProfile,
  GeminiAnalysisResult,
} from '../types/analytics';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function baseFileStem(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
}

export function downloadJsonReport(
  profile: DatasetProfile,
  analysis: GeminiAnalysisResult | null,
  businessQuestion?: string,
) {
  const payload = {
    generatedAt: new Date().toISOString(),
    businessQuestion: businessQuestion?.trim() || null,
    profile,
    aiRecommendations: analysis,
  };
  triggerDownload(
    `${baseFileStem(profile.fileName)}_analytics_report.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
}

export function downloadMarkdownReport(
  profile: DatasetProfile,
  analysis: GeminiAnalysisResult | null,
  businessQuestion?: string,
) {
  const lines: string[] = [];
  lines.push(`# AI-Powered Data Analytics Advisor Report`);
  lines.push(``);
  lines.push(`- **Dataset**: ${profile.fileName}${profile.sheetName ? ` (Sheet: ${profile.sheetName})` : ''}`);
  lines.push(`- **Rows**: ${profile.rowCount.toLocaleString()}`);
  lines.push(`- **Columns**: ${profile.columnCount.toLocaleString()}`);
  lines.push(`- **Duplicate Rows**: ${profile.duplicateRowCount.toLocaleString()}`);
  lines.push(`- **Generated**: ${new Date().toISOString()}`);
  if (businessQuestion?.trim()) {
    lines.push(`- **Business Question**: ${businessQuestion.trim()}`);
  }
  lines.push(``);

  if (analysis) {
    lines.push(`## Executive Summary & Domain`);
    lines.push(`- **Likely Business Domain**: ${analysis.likelyBusinessDomain}`);
    lines.push(``);
    lines.push(analysis.datasetSummary);
    lines.push(``);
    if (analysis.businessQuestionAddressed) {
      lines.push(`**Addressing Your Question**: ${analysis.businessQuestionAddressed}`);
      lines.push(``);
    }
  }

  lines.push(`## Deterministic Column Profile`);
  lines.push(``);
  lines.push(`| Column | Type | Missing | Unique | Summary |`);
  lines.push(`| --- | --- | --- | --- | --- |`);
  for (const col of profile.columns) {
    let summary = '';
    if (col.numericStats) {
      summary = `Min ${col.numericStats.min.toFixed(2)}, Max ${col.numericStats.max.toFixed(2)}, Mean ${col.numericStats.mean.toFixed(2)}, Median ${col.numericStats.median.toFixed(2)}, SD ${col.numericStats.stdDev.toFixed(2)}, IQR Outliers ${col.numericStats.outlierCount}`;
    } else if (col.dateStats) {
      summary = `${col.dateStats.minDate} to ${col.dateStats.maxDate} (${col.dateStats.spanDays} days)`;
    } else if (col.topCategories && col.topCategories.length > 0) {
      summary = col.topCategories
        .slice(0, 3)
        .map((c) => `${c.value} (${c.count})`)
        .join(', ');
    } else {
      summary = '—';
    }
    lines.push(
      `| ${col.name} | ${col.detectedType} | ${col.missingCount} (${col.missingPct.toFixed(1)}%) | ${col.uniqueCount} | ${summary.replace(/\|/g, '/')} |`,
    );
  }
  lines.push(``);

  lines.push(`## Data Quality Diagnostics`);
  lines.push(``);
  if (profile.qualityFlags.length === 0) {
    lines.push(`No data quality issues flagged.`);
  } else {
    for (const flag of profile.qualityFlags) {
      lines.push(`### [${flag.severity}] ${flag.title}`);
      if (flag.affectedColumns.length > 0) {
        lines.push(`- **Affected Columns**: ${flag.affectedColumns.join(', ')}`);
      }
      lines.push(`- **Detail**: ${flag.detail}`);
      lines.push(`- **Recommended Preprocessing**: ${flag.recommendedPreprocessing}`);
      lines.push(``);
    }
  }

  if (analysis) {
    lines.push(`## Analytical Objectives & Ranked Algorithms`);
    lines.push(``);
    lines.push(
      `> Note: Suitability scores (/100) represent qualitative architectural judgement based on dataset profile characteristics, not measured model performance.`,
    );
    lines.push(``);

    for (const obj of analysis.objectives) {
      lines.push(`### ${obj.title} (${obj.objectiveType})`);
      lines.push(obj.rationale);
      lines.push(``);
      lines.push(`- **Target Variable**: ${obj.targetVariable}`);
      lines.push(
        `- **Input Variables**: ${obj.inputVariables.length > 0 ? obj.inputVariables.join(', ') : 'None'}`,
      );
      if (obj.excludedColumns.length > 0) {
        lines.push(
          `- **Excluded Columns**: ${obj.excludedColumns.map((e) => `${e.column} (${e.reason})`).join('; ')}`,
        );
      }
      if (obj.preprocessingSteps.length > 0) {
        lines.push(`- **Preprocessing Steps**: ${obj.preprocessingSteps.join(' -> ')}`);
      }
      lines.push(
        `- **Best Choice**: **${obj.bestAlgorithm.name}** — ${obj.bestAlgorithm.justification}`,
      );
      lines.push(``);
      lines.push(`| Rank | Algorithm | Judgement Score | Reasons Tied to Data | Evaluation Metrics |`);
      lines.push(`| --- | --- | --- | --- | --- |`);
      obj.algorithms.forEach((alg, idx) => {
        lines.push(
          `| ${idx + 1} | ${alg.name} | ${alg.suitabilityJudgementScore}/100 | ${alg.reasonsTiedToData.replace(/\|/g, '/')} | ${alg.evaluationMetrics.join(', ')} |`,
        );
      });
      lines.push(``);
    }

    if (analysis.statisticalTechniques.length > 0) {
      lines.push(`## Statistical & Analytical Techniques`);
      lines.push(``);
      for (const tech of analysis.statisticalTechniques) {
        lines.push(`- **${tech.name}** (${tech.category}) — Columns: \`${tech.applicableColumns.join(', ')}\`. ${tech.purpose} (${tech.assumptionsOrNotes})`);
      }
      lines.push(``);
    }

    lines.push(`## Business Insights & Limitations`);
    lines.push(``);
    lines.push(`### Business Applications`);
    for (const item of analysis.businessApplications) lines.push(`- ${item}`);
    lines.push(``);
    lines.push(`### Expected Outcomes`);
    for (const item of analysis.expectedOutcomes) lines.push(`- ${item}`);
    lines.push(``);
    lines.push(`### Limitations`);
    for (const item of analysis.limitations) lines.push(`- ${item}`);
    lines.push(``);
  }

  triggerDownload(
    `${baseFileStem(profile.fileName)}_analytics_report.md`,
    lines.join('\n'),
    'text/markdown;charset=utf-8',
  );
}
