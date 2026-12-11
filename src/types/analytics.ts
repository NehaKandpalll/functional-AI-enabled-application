export type ColumnType =
  | 'numeric'
  | 'categorical'
  | 'boolean'
  | 'date/time'
  | 'text'
  | 'identifier';

export interface HistogramBin {
  label: string;
  start: number;
  end: number;
  count: number;
}

export interface NumericStats {
  min: number;
  max: number;
  mean: number;
  median: number;
  stdDev: number;
  skewness: number | null;
  q1: number;
  q3: number;
  iqr: number;
  lowerFence: number;
  upperFence: number;
  outlierCount: number;
  histogram: HistogramBin[];
}

export interface CategoryValueCount {
  value: string;
  count: number;
  percentage: number;
}

export interface DateStats {
  minDate: string;
  maxDate: string;
  spanDays: number;
  storedAsTextCount: number;
}

export interface ColumnProfile {
  name: string;
  originalHeader: string;
  index: number;
  detectedType: ColumnType;
  nonMissingCount: number;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  storedAsTextCount: number;
  mixedTypeWarning: boolean;
  sampleValues: string[];
  numericStats?: NumericStats;
  topCategories?: CategoryValueCount[];
  dateStats?: DateStats;
}

export interface CorrelationMatrix {
  columns: string[];
  matrix: number[][];
}

export interface CorrelationPair {
  colA: string;
  colB: string;
  r: number;
}

export type QualitySeverity = 'High' | 'Medium' | 'Low';

export type QualityCategory =
  | 'missing_values'
  | 'duplicates'
  | 'outliers'
  | 'constant_column'
  | 'identifier_column'
  | 'high_cardinality'
  | 'class_imbalance'
  | 'high_correlation'
  | 'target_leakage'
  | 'small_sample_size'
  | 'stored_as_text';

export interface QualityFlag {
  id: string;
  category: QualityCategory;
  title: string;
  severity: QualitySeverity;
  affectedColumns: string[];
  detail: string;
  recommendedPreprocessing: string;
}

export interface DatasetProfile {
  fileName: string;
  sheetName?: string;
  fileSizeBytes: number;
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  headerNormalizationNotes: string[];
  previewRows: Array<Record<string, string | null>>;
  columns: ColumnProfile[];
  correlationMatrix: CorrelationMatrix;
  highCorrelationPairs: CorrelationPair[];
  qualityFlags: QualityFlag[];
}

export interface AlgorithmRecommendation {
  name: string;
  suitabilityJudgementScore: number;
  reasonsTiedToData: string;
  pros: string[];
  cons: string[];
  evaluationMetrics: string[];
}

export interface ExcludedColumnReason {
  column: string;
  reason: string;
}

export interface AnalyticalObjective {
  objectiveType: string;
  title: string;
  rationale: string;
  targetVariable: string;
  inputVariables: string[];
  excludedColumns: ExcludedColumnReason[];
  preprocessingSteps: string[];
  bestAlgorithm: {
    name: string;
    justification: string;
  };
  algorithms: AlgorithmRecommendation[];
}

export interface StatisticalTechnique {
  name: string;
  category: string;
  applicableColumns: string[];
  purpose: string;
  assumptionsOrNotes: string;
}

export interface GeminiAnalysisResult {
  datasetSummary: string;
  likelyBusinessDomain: string;
  businessQuestionAddressed?: string;
  objectives: AnalyticalObjective[];
  statisticalTechniques: StatisticalTechnique[];
  businessApplications: string[];
  expectedOutcomes: string[];
  limitations: string[];
  validationWarnings?: string[];
}

export interface AnalyzeRequestPayload {
  fileName: string;
  sheetName?: string;
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  businessQuestion?: string;
  columns: Array<{
    name: string;
    detectedType: ColumnType;
    nonMissingCount: number;
    missingCount: number;
    missingPct: number;
    uniqueCount: number;
    storedAsTextCount: number;
    mixedTypeWarning: boolean;
    numericStats?: Omit<NumericStats, 'histogram'>;
    topCategories?: CategoryValueCount[];
    dateStats?: DateStats;
  }>;
  highCorrelationPairs: CorrelationPair[];
  qualityFlags: QualityFlag[];
  maskedSampleRows: Array<Record<string, string | null>>;
}

export type WorkspaceTab =
  | 'overview'
  | 'columns'
  | 'quality'
  | 'objectives'
  | 'statistics'
  | 'insights';
