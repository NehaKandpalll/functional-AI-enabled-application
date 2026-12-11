import type {
  AnalyzeRequestPayload,
  ColumnProfile,
  DatasetProfile,
} from '../types/analytics';

const EMAIL_GLOBAL_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_GLOBAL_REGEX =
  /(?:^|(?<=[\s,;:(]))(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}(?=$|[\s,;.)])/g;
const PERSON_NAME_VALUE_REGEX = /^[A-Z][a-z'’-]{1,20}(?:\s+[A-Z]\.?)?\s+[A-Z][a-z'’-]{1,24}$/;

const EXPLICIT_PERSON_NAME_HEADER_REGEX =
  /(^|[_\s-])(first_?name|last_?name|full_?name|person_?name|contact_?name|customer_?name|client_?name|patient_?name|employee_?name|user_?name|owner_?name|rep_?name|student_?name|member_?name)($|[_\s-])/i;
const GENERIC_NAME_HEADER_REGEX = /(^|[_\s-])name($|[_\s-])/i;
const EMAIL_HEADER_REGEX = /(^|[_\s-])(e?_?mail|email_?address)($|[_\s-])/i;
const PHONE_HEADER_REGEX = /(^|[_\s-])(phone|mobile|cell|tel|telephone|fax)($|[_\s-])/i;
const SENSITIVE_ID_HEADER_REGEX =
  /(^|[_\s-])(ssn|social_?security|passport|national_?id|driver_?license|tax_?id)($|[_\s-])/i;

function columnLooksLikePersonName(col: ColumnProfile): boolean {
  if (EXPLICIT_PERSON_NAME_HEADER_REGEX.test(col.name)) return true;

  if (
    GENERIC_NAME_HEADER_REGEX.test(col.name) &&
    col.sampleValues.length > 0
  ) {
    const personLikeCount = col.sampleValues.filter((v) =>
      PERSON_NAME_VALUE_REGEX.test(v.trim()),
    ).length;
    if (personLikeCount / col.sampleValues.length >= 0.4) return true;
  }

  // Pattern-only check even without header hint: if high-uniqueness string column looks predominantly like First Last names
  if (
    (col.detectedType === 'text' || col.detectedType === 'identifier') &&
    col.nonMissingCount >= 5 &&
    col.uniqueCount / col.nonMissingCount >= 0.7 &&
    col.sampleValues.length > 0
  ) {
    const personLikeCount = col.sampleValues.filter((v) =>
      PERSON_NAME_VALUE_REGEX.test(v.trim()),
    ).length;
    if (personLikeCount / col.sampleValues.length >= 0.7) return true;
  }

  return false;
}

export function maskTextValue(value: string): string {
  let masked = value.replace(EMAIL_GLOBAL_REGEX, '[MASKED_EMAIL]');
  masked = masked.replace(PHONE_GLOBAL_REGEX, '[MASKED_PHONE]');
  return masked;
}

export function buildMaskedAnalyzePayload(
  profile: DatasetProfile,
  businessQuestion?: string,
): AnalyzeRequestPayload {
  const personNameColumns = new Set<string>();
  const identifierColumns = new Set<string>();
  const emailColumns = new Set<string>();
  const phoneColumns = new Set<string>();

  for (const col of profile.columns) {
    if (
      col.detectedType === 'identifier' ||
      SENSITIVE_ID_HEADER_REGEX.test(col.name)
    ) {
      identifierColumns.add(col.name);
    }
    if (EMAIL_HEADER_REGEX.test(col.name)) {
      emailColumns.add(col.name);
    }
    if (PHONE_HEADER_REGEX.test(col.name)) {
      phoneColumns.add(col.name);
    }
    if (columnLooksLikePersonName(col)) {
      personNameColumns.add(col.name);
    }
  }

  const maskCellForColumn = (
    colName: string,
    raw: string | null,
  ): string | null => {
    if (raw === null) return null;
    if (emailColumns.has(colName)) return '[MASKED_EMAIL]';
    if (phoneColumns.has(colName)) return '[MASKED_PHONE]';
    if (personNameColumns.has(colName)) return '[MASKED_NAME]';
    if (identifierColumns.has(colName)) return '[MASKED_ID]';
    const textMasked = maskTextValue(raw);
    if (PERSON_NAME_VALUE_REGEX.test(textMasked.trim()) && colName.toLowerCase().includes('name')) {
      return '[MASKED_NAME]';
    }
    return textMasked;
  };

  const maskedSampleRows = profile.previewRows.slice(0, 10).map((row) => {
    const out: Record<string, string | null> = {};
    for (const col of profile.columns) {
      out[col.name] = maskCellForColumn(col.name, row[col.name] ?? null);
    }
    return out;
  });

  const columns = profile.columns.map((col) => {
    const isSensitiveCol =
      identifierColumns.has(col.name) ||
      personNameColumns.has(col.name) ||
      emailColumns.has(col.name) ||
      phoneColumns.has(col.name);

    const sanitizedTopCategories = isSensitiveCol
      ? undefined
      : col.topCategories?.map((cat) => ({
          ...cat,
          value: maskTextValue(cat.value),
        }));

    return {
      name: col.name,
      detectedType: col.detectedType,
      nonMissingCount: col.nonMissingCount,
      missingCount: col.missingCount,
      missingPct: Number(col.missingPct.toFixed(2)),
      uniqueCount: col.uniqueCount,
      storedAsTextCount: col.storedAsTextCount,
      mixedTypeWarning: col.mixedTypeWarning,
      numericStats: col.numericStats
        ? {
            min: col.numericStats.min,
            max: col.numericStats.max,
            mean: Number(col.numericStats.mean.toFixed(4)),
            median: Number(col.numericStats.median.toFixed(4)),
            stdDev: Number(col.numericStats.stdDev.toFixed(4)),
            skewness:
              col.numericStats.skewness !== null
                ? Number(col.numericStats.skewness.toFixed(4))
                : null,
            q1: col.numericStats.q1,
            q3: col.numericStats.q3,
            iqr: col.numericStats.iqr,
            lowerFence: col.numericStats.lowerFence,
            upperFence: col.numericStats.upperFence,
            outlierCount: col.numericStats.outlierCount,
          }
        : undefined,
      topCategories: sanitizedTopCategories,
      dateStats: col.dateStats,
    };
  });

  const trimmedQuestion = businessQuestion?.trim();

  return {
    fileName: profile.fileName,
    sheetName: profile.sheetName,
    rowCount: profile.rowCount,
    columnCount: profile.columnCount,
    duplicateRowCount: profile.duplicateRowCount,
    businessQuestion: trimmedQuestion ? maskTextValue(trimmedQuestion) : undefined,
    columns,
    highCorrelationPairs: profile.highCorrelationPairs,
    qualityFlags: profile.qualityFlags,
    maskedSampleRows,
  };
}
