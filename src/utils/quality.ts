import type {
  ColumnProfile,
  CorrelationPair,
  DatasetProfile,
  QualityFlag,
  QualitySeverity,
} from '../types/analytics';

function severityRank(s: QualitySeverity): number {
  if (s === 'High') return 0;
  if (s === 'Medium') return 1;
  return 2;
}

/**
 * Computes deterministic data-quality diagnostics across all 10 required risk areas:
 * missing values, duplicates, outliers, constant columns, identifier columns,
 * high cardinality, class imbalance, high correlation, possible target leakage,
 * and small sample size.
 */
export function computeQualityFlags(
  profile: DatasetProfile,
  normalizedRows: Array<Record<string, string | null>>,
): QualityFlag[] {
  const flags: QualityFlag[] = [];
  const { rowCount, duplicateRowCount, columns, highCorrelationPairs } = profile;

  // 1. Small sample size
  const predictiveCandidates = columns.filter(
    (c) => c.detectedType !== 'identifier' && c.uniqueCount > 1,
  );
  if (rowCount < 50) {
    flags.push({
      id: 'small-sample-critical',
      category: 'small_sample_size',
      title: `Very small sample size (${rowCount} rows)`,
      severity: 'High',
      affectedColumns: [],
      detail: `Only ${rowCount} rows are present across ${predictiveCandidates.length} active columns. Complex nonlinear or deep models will likely overfit.`,
      recommendedPreprocessing:
        'Use low-variance linear/regularized models, apply k-fold or leave-one-out cross-validation, or gather additional observations before production modeling.',
    });
  } else if (
    rowCount < 200 ||
    (predictiveCandidates.length > 0 && rowCount / predictiveCandidates.length < 10)
  ) {
    flags.push({
      id: 'small-sample-moderate',
      category: 'small_sample_size',
      title: `Limited sample size (${rowCount} rows for ${predictiveCandidates.length} active columns)`,
      severity: 'Medium',
      affectedColumns: [],
      detail: `Row-to-feature ratio is ${(rowCount / Math.max(1, predictiveCandidates.length)).toFixed(1)}:1, which restricts high-dimensional modeling.`,
      recommendedPreprocessing:
        'Apply feature selection or L1/L2 regularization, use stratified k-fold cross-validation, and avoid wide one-hot expansions.',
    });
  }

  // 2. Duplicate rows
  if (duplicateRowCount > 0) {
    const dupPct = (duplicateRowCount / Math.max(1, rowCount)) * 100;
    flags.push({
      id: 'duplicate-rows',
      category: 'duplicates',
      title: `${duplicateRowCount.toLocaleString()} exact duplicate row${duplicateRowCount === 1 ? '' : 's'} (${dupPct.toFixed(1)}%)`,
      severity: dupPct >= 5 ? 'High' : dupPct >= 1 ? 'Medium' : 'Low',
      affectedColumns: [],
      detail:
        'Exact duplicate records can inflate apparent sample size and cause train/test leakage if split across folds.',
      recommendedPreprocessing:
        'Verify whether duplicates represent repeated real events or ingestion errors; deduplicate exact rows prior to train/validation splitting.',
    });
  }

  // 3. Constant / zero-variance columns
  const constantCols = columns.filter((c) => c.nonMissingCount === 0 || c.uniqueCount <= 1);
  if (constantCols.length > 0) {
    flags.push({
      id: 'constant-columns',
      category: 'constant_column',
      title: `${constantCols.length} constant or all-missing column${constantCols.length === 1 ? '' : 's'}`,
      severity: 'Medium',
      affectedColumns: constantCols.map((c) => c.name),
      detail: `Columns with <= 1 unique non-missing value (${constantCols.map((c) => c.name).join(', ')}) carry zero variance.`,
      recommendedPreprocessing:
        'Drop constant and empty columns before statistical tests, clustering, or predictive modeling.',
    });
  }

  // 4. Identifier columns
  const idCols = columns.filter((c) => c.detectedType === 'identifier');
  if (idCols.length > 0) {
    flags.push({
      id: 'identifier-columns',
      category: 'identifier_column',
      title: `${idCols.length} identifier column${idCols.length === 1 ? '' : 's'} detected`,
      severity: 'Low',
      affectedColumns: idCols.map((c) => c.name),
      detail: `High-uniqueness key or contact columns (${idCols.map((c) => c.name).join(', ')}) identify rows rather than generalizable patterns.`,
      recommendedPreprocessing:
        'Exclude identifier columns from model inputs (keep only as join keys) and mask before external sharing.',
    });
  }

  // 5. Missing values
  const colsWithMissing = columns
    .filter((c) => c.missingCount > 0)
    .sort((a, b) => b.missingPct - a.missingPct);

  if (colsWithMissing.length > 0) {
    const highMissing = colsWithMissing.filter((c) => c.missingPct >= 20);
    const medMissing = colsWithMissing.filter(
      (c) => c.missingPct >= 5 && c.missingPct < 20,
    );
    const lowMissing = colsWithMissing.filter((c) => c.missingPct < 5);

    if (highMissing.length > 0) {
      flags.push({
        id: 'missing-high',
        category: 'missing_values',
        title: `Substantial missingness (>=20%) in ${highMissing.length} column${highMissing.length === 1 ? '' : 's'}`,
        severity: 'High',
        affectedColumns: highMissing.map((c) => c.name),
        detail: highMissing
          .slice(0, 5)
          .map((c) => `${c.name}: ${c.missingPct.toFixed(1)}% (${c.missingCount.toLocaleString()})`)
          .join('; '),
        recommendedPreprocessing:
          'Assess whether missingness is informative (add binary missingness indicator flags), drop columns exceeding 50–70% missing if non-essential, or use model-based/MICE imputation.',
      });
    }

    if (medMissing.length > 0) {
      flags.push({
        id: 'missing-med',
        category: 'missing_values',
        title: `Moderate missingness (5–20%) in ${medMissing.length} column${medMissing.length === 1 ? '' : 's'}`,
        severity: 'Medium',
        affectedColumns: medMissing.map((c) => c.name),
        detail: medMissing
          .slice(0, 5)
          .map((c) => `${c.name}: ${c.missingPct.toFixed(1)}%`)
          .join('; '),
        recommendedPreprocessing:
          'Impute numeric columns with median (skew-robust) and categoricals with mode or an explicit "Missing" category inside the training pipeline.',
      });
    }

    if (lowMissing.length > 0) {
      flags.push({
        id: 'missing-low',
        category: 'missing_values',
        title: `Minor missing values (<5%) in ${lowMissing.length} column${lowMissing.length === 1 ? '' : 's'}`,
        severity: 'Low',
        affectedColumns: lowMissing.map((c) => c.name),
        detail: lowMissing
          .slice(0, 5)
          .map((c) => `${c.name}: ${c.missingCount} (${c.missingPct.toFixed(2)}%)`)
          .join('; '),
        recommendedPreprocessing:
          'Check if missing values occur in newly onboarded rows (e.g., stored-as-text blanks) and apply simple median/mode imputation or complete-case filtering.',
      });
    }
  }

  // 6. Outliers (IQR rule)
  const outlierCols = columns
    .filter((c) => c.numericStats && c.numericStats.outlierCount > 0)
    .sort(
      (a, b) =>
        b.numericStats!.outlierCount / Math.max(1, b.nonMissingCount) -
        a.numericStats!.outlierCount / Math.max(1, a.nonMissingCount),
    );

  if (outlierCols.length > 0) {
    const severeOutliers = outlierCols.filter(
      (c) => c.numericStats!.outlierCount / Math.max(1, c.nonMissingCount) >= 0.05,
    );
    const mildOutliers = outlierCols.filter(
      (c) => c.numericStats!.outlierCount / Math.max(1, c.nonMissingCount) < 0.05,
    );

    if (severeOutliers.length > 0) {
      flags.push({
        id: 'outliers-high',
        category: 'outliers',
        title: `Frequent IQR outliers (>=5%) in ${severeOutliers.length} numeric column${severeOutliers.length === 1 ? '' : 's'}`,
        severity: 'High',
        affectedColumns: severeOutliers.map((c) => c.name),
        detail: severeOutliers
          .slice(0, 4)
          .map(
            (c) =>
              `${c.name}: ${c.numericStats!.outlierCount} outliers (${((c.numericStats!.outlierCount / Math.max(1, c.nonMissingCount)) * 100).toFixed(1)}%)`,
          )
          .join('; '),
        recommendedPreprocessing:
          'Inspect extreme values for sensor/entry errors; apply log1p or Yeo-Johnson transforms, winsorization (clipping), or RobustScaler for distance/linear models.',
      });
    }

    if (mildOutliers.length > 0) {
      flags.push({
        id: 'outliers-med',
        category: 'outliers',
        title: `IQR outliers detected in ${mildOutliers.length} numeric column${mildOutliers.length === 1 ? '' : 's'}`,
        severity: 'Medium',
        affectedColumns: mildOutliers.map((c) => c.name),
        detail: mildOutliers
          .slice(0, 4)
          .map((c) => `${c.name}: ${c.numericStats!.outlierCount} values outside 1.5x IQR`)
          .join('; '),
        recommendedPreprocessing:
          'Prefer median/IQR summaries over mean/SD and test tree-based models or robust scalers alongside outlier sensitivity checks.',
      });
    }
  }

  // 7. High cardinality
  const highCardCols = columns.filter(
    (c) =>
      (c.detectedType === 'categorical' && c.uniqueCount > 20) ||
      (c.detectedType === 'text' && c.uniqueCount > 30),
  );
  if (highCardCols.length > 0) {
    flags.push({
      id: 'high-cardinality',
      category: 'high_cardinality',
      title: `High cardinality in ${highCardCols.length} categorical/text column${highCardCols.length === 1 ? '' : 's'}`,
      severity: highCardCols.some((c) => c.uniqueCount > 50) ? 'High' : 'Medium',
      affectedColumns: highCardCols.map((c) => c.name),
      detail: highCardCols
        .slice(0, 5)
        .map((c) => `${c.name}: ${c.uniqueCount.toLocaleString()} unique values`)
        .join('; '),
      recommendedPreprocessing:
        'Group rare categories into "Other", use out-of-fold target/frequency encoding instead of naive one-hot encoding, or apply TF-IDF/embeddings for free text.',
    });
  }

  // 8. Class imbalance (on discrete low-cardinality columns: boolean or categorical with 2..10 levels)
  const imbalancedCandidates: Array<{
    col: ColumnProfile;
    minorityPct: number;
    majorityLabel: string;
    minorityLabel: string;
  }> = [];

  for (const col of columns) {
    if (
      (col.detectedType === 'boolean' || col.detectedType === 'categorical') &&
      col.uniqueCount >= 2 &&
      col.uniqueCount <= 10 &&
      col.nonMissingCount >= 20 &&
      col.topCategories &&
      col.topCategories.length >= 2
    ) {
      // Compute full distribution on normalizedRows to get true minority count
      const counts = new Map<string, number>();
      for (let r = 0; r < normalizedRows.length; r++) {
        const val = normalizedRows[r][col.name];
        if (val !== null) counts.set(val, (counts.get(val) ?? 0) + 1);
      }
      const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
      if (sorted.length >= 2) {
        const minEntry = sorted[sorted.length - 1];
        const majEntry = sorted[0];
        const minPct = (minEntry[1] / col.nonMissingCount) * 100;
        if (minPct < 20) {
          imbalancedCandidates.push({
            col,
            minorityPct: minPct,
            majorityLabel: majEntry[0],
            minorityLabel: minEntry[0],
          });
        }
      }
    }
  }

  if (imbalancedCandidates.length > 0) {
    imbalancedCandidates.sort((a, b) => a.minorityPct - b.minorityPct);
    const worst = imbalancedCandidates[0];
    flags.push({
      id: 'class-imbalance',
      category: 'class_imbalance',
      title: `Class imbalance across ${imbalancedCandidates.length} discrete column${imbalancedCandidates.length === 1 ? '' : 's'}`,
      severity: worst.minorityPct < 5 ? 'High' : 'Medium',
      affectedColumns: imbalancedCandidates.map((x) => x.col.name),
      detail: imbalancedCandidates
        .slice(0, 4)
        .map(
          (x) =>
            `${x.col.name}: rarest class "${x.minorityLabel}" is ${x.minorityPct.toFixed(1)}% vs "${x.majorityLabel}"`,
        )
        .join('; '),
      recommendedPreprocessing:
        'If used as a classification target, apply stratified cross-validation, class weights, threshold tuning, or SMOTE, and evaluate with PR-AUC / macro-F1 rather than accuracy alone.',
    });
  }

  // 9. High correlation (multicollinearity)
  const strongCorrs: CorrelationPair[] = highCorrelationPairs.filter(
    (p) => Math.abs(p.r) >= 0.85,
  );
  if (strongCorrs.length > 0) {
    const affected = Array.from(
      new Set(strongCorrs.flatMap((p) => [p.colA, p.colB])),
    );
    const maxR = Math.max(...strongCorrs.map((p) => Math.abs(p.r)));
    flags.push({
      id: 'high-correlation',
      category: 'high_correlation',
      title: `High collinearity (|r| >= 0.85) in ${strongCorrs.length} numeric pair${strongCorrs.length === 1 ? '' : 's'}`,
      severity: maxR >= 0.95 ? 'High' : 'Medium',
      affectedColumns: affected,
      detail: strongCorrs
        .slice(0, 4)
        .map((p) => `${p.colA} & ${p.colB} (r = ${p.r.toFixed(2)})`)
        .join('; '),
      recommendedPreprocessing:
        'Check Variance Inflation Factors (VIF); drop redundant features, combine collinear metrics via domain ratios, or apply PCA / Ridge regularization.',
    });
  }

  // 10. Possible target leakage heuristics (numeric near-identity >= 0.96 OR discrete conditional purity >= 0.92)
  const leakageSuspects: string[] = [];
  const leakageCols = new Set<string>();

  for (const pair of highCorrelationPairs) {
    if (Math.abs(pair.r) >= 0.96) {
      leakageSuspects.push(
        `${pair.colA} <-> ${pair.colB} (r = ${pair.r.toFixed(3)})`,
      );
      leakageCols.add(pair.colA);
      leakageCols.add(pair.colB);
    }
  }

  // Also check if any low-cardinality feature deterministically predicts a binary/low-card categorical column (>= 94% purity across non-trivial groups)
  const discreteTargets = columns.filter(
    (c) =>
      (c.detectedType === 'boolean' || c.detectedType === 'categorical') &&
      c.uniqueCount >= 2 &&
      c.uniqueCount <= 5 &&
      c.nonMissingCount >= 20,
  );
  const discretePredictors = columns.filter(
    (c) =>
      c.detectedType === 'categorical' &&
      c.uniqueCount >= 2 &&
      c.uniqueCount <= 20 &&
      c.nonMissingCount >= 20,
  );

  for (const target of discreteTargets.slice(0, 6)) {
    for (const pred of discretePredictors.slice(0, 10)) {
      if (target.name === pred.name) continue;
      const groupTotals = new Map<string, Map<string, number>>();
      let pairedCount = 0;
      for (let r = 0; r < normalizedRows.length; r++) {
        const pv = normalizedRows[r][pred.name];
        const tv = normalizedRows[r][target.name];
        if (pv !== null && tv !== null) {
          pairedCount++;
          let sub = groupTotals.get(pv);
          if (!sub) {
            sub = new Map<string, number>();
            groupTotals.set(pv, sub);
          }
          sub.set(tv, (sub.get(tv) ?? 0) + 1);
        }
      }
      if (pairedCount >= 20 && groupTotals.size >= 2) {
        let correctByGroup = 0;
        for (const sub of groupTotals.values()) {
          let maxC = 0;
          for (const cnt of sub.values()) {
            if (cnt > maxC) maxC = cnt;
          }
          correctByGroup += maxC;
        }
        const condAccuracy = correctByGroup / pairedCount;
        // Also compute baseline majority accuracy to ensure predictor actually lifts dramatically
        const targetCounts = new Map<string, number>();
        for (let r = 0; r < normalizedRows.length; r++) {
          const tv = normalizedRows[r][target.name];
          if (tv !== null) targetCounts.set(tv, (targetCounts.get(tv) ?? 0) + 1);
        }
        const majCount = Math.max(...Array.from(targetCounts.values()), 0);
        const baseline = majCount / Math.max(1, target.nonMissingCount);
        if (condAccuracy >= 0.96 && condAccuracy - baseline >= 0.12) {
          leakageSuspects.push(
            `${pred.name} maps to ${target.name} with ${(condAccuracy * 100).toFixed(1)}% conditional purity`,
          );
          leakageCols.add(pred.name);
          leakageCols.add(target.name);
        }
      }
    }
  }

  if (leakageSuspects.length > 0) {
    flags.push({
      id: 'possible-target-leakage',
      category: 'target_leakage',
      title: `Potential target leakage or deterministic proxy (${leakageSuspects.length} pair${leakageSuspects.length === 1 ? '' : 's'})`,
      severity: 'High',
      affectedColumns: Array.from(leakageCols),
      detail: leakageSuspects.slice(0, 4).join('; '),
      recommendedPreprocessing:
        'Audit whether strongly coupled columns are derived from or recorded after the outcome of interest; exclude post-event variables before training.',
    });
  }

  // 11. Numbers or dates stored as text strings (type coercion needed)
  const numericAsTextCols = columns.filter(
    (c) => c.detectedType === 'numeric' && c.storedAsTextCount > 0,
  );
  if (numericAsTextCols.length > 0) {
    flags.push({
      id: 'numbers-stored-as-text',
      category: 'stored_as_text',
      title: `Numbers stored as text in ${numericAsTextCols.length} numeric column${numericAsTextCols.length === 1 ? '' : 's'}`,
      severity: 'Medium',
      affectedColumns: numericAsTextCols.map((c) => c.name),
      detail: numericAsTextCols
        .slice(0, 5)
        .map(
          (c) =>
            `${c.name}: ${c.storedAsTextCount.toLocaleString()} of ${c.nonMissingCount.toLocaleString()} values parsed from text strings`,
        )
        .join('; '),
      recommendedPreprocessing:
        'Strip whitespace/currency formatting and explicitly cast these columns to numeric float/int types (coercing blanks or invalid tokens to null/NaN) before scaling or modeling.',
    });
  }

  const datesAsTextCols = columns.filter(
    (c) => c.detectedType === 'date/time' && c.storedAsTextCount > 0,
  );
  if (datesAsTextCols.length > 0) {
    flags.push({
      id: 'dates-stored-as-text',
      category: 'stored_as_text',
      title: `Dates stored as text in ${datesAsTextCols.length} date/time column${datesAsTextCols.length === 1 ? '' : 's'}`,
      severity: 'Low',
      affectedColumns: datesAsTextCols.map((c) => c.name),
      detail: datesAsTextCols
        .slice(0, 5)
        .map(
          (c) =>
            `${c.name}: ${c.storedAsTextCount.toLocaleString()} date values parsed from strings`,
        )
        .join('; '),
      recommendedPreprocessing:
        'Parse date strings into standardized ISO timestamps/datetime objects before sorting, lag creation, or time-based splitting.',
    });
  }

  flags.sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
  return flags;
}
