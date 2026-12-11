import type {
  CategoryValueCount,
  ColumnProfile,
  ColumnType,
  CorrelationMatrix,
  CorrelationPair,
  DatasetProfile,
  DateStats,
  HistogramBin,
  NumericStats,
} from '../types/analytics';

const MISSING_TOKEN_REGEX =
  /^(na|n\/a|n\.a\.|null|nan|none|nil|\?|-|--|#n\/a|#na|#value!|#ref!|#div\/0!)$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
const PHONE_REGEX = /^(?:\+?\d[\d\s\-().]{6,}\d)$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID_CODE_REGEX = /^[A-Za-z]{1,6}[-_]?\d{3,}[A-Za-z0-9_-]*$|^\d{3,}[-_][A-Za-z0-9_-]+$/;
const ID_HEADER_HINT_REGEX = /(^|[_\s-])(id|uuid|guid|pk|key|code|account|invoice|order_?no|record)$/i;

const MONTH_NAMES: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

export function isMissingCell(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'number') return !Number.isFinite(value);
  if (value instanceof Date) return Number.isNaN(value.getTime());
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return true;
    return MISSING_TOKEN_REGEX.test(trimmed);
  }
  return false;
}

export function normalizeCellString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  }
  return String(value).trim();
}

export function parseNumericCell(
  value: unknown,
): { num: number; storedAsText: boolean } | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { num: value, storedAsText: false } : null;
  }
  if (typeof value !== 'string') return null;

  let trimmed = value.trim().replace(/^\uFEFF/, '');
  if (!trimmed || MISSING_TOKEN_REGEX.test(trimmed)) return null;

  // Strip Excel leading text-escape apostrophe (e.g., "'29.85")
  if (trimmed.startsWith("'") && trimmed.length > 1) {
    trimmed = trimmed.slice(1).trim();
  }

  // Normalize Unicode minus / dash variants used for negative numbers
  let cleaned = trimmed.replace(/^[\u2212\u2013]/, '-');

  // Handle accounting negatives in parentheses like "($1,234.50)" or "(45.2)"
  let negativeParen = false;
  if (/^\(.+\)$/.test(cleaned)) {
    negativeParen = true;
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Extract leading sign if placed before currency symbol (e.g., "-$29.85" or "+ $29.85")
  let signMultiplier = negativeParen ? -1 : 1;
  const leadingSignMatch = cleaned.match(/^([-+])\s*(.+)$/);
  if (leadingSignMatch) {
    if (leadingSignMatch[1] === '-') signMultiplier *= -1;
    cleaned = leadingSignMatch[2].trim();
  }

  // Strip currency symbols / codes (before or after) and trailing percent
  cleaned = cleaned
    .replace(/^[$€£¥₹]\s*/, '')
    .replace(/^(?:USD|EUR|GBP|INR|CAD|AUD|JPY)\s+/i, '')
    .replace(/\s+(?:USD|EUR|GBP|INR|CAD|AUD|JPY)$/i, '')
    .replace(/\s*%$/, '')
    .trim();

  // Handle sign after currency symbol (e.g., "$-29.85")
  const innerSignMatch = cleaned.match(/^([-+])\s*(.+)$/);
  if (innerSignMatch) {
    if (innerSignMatch[1] === '-') signMultiplier *= -1;
    cleaned = innerSignMatch[2].trim();
  }

  if (!cleaned) return null;

  // Normalize space-separated thousands: "1 234.50" or "1 234"
  if (/^\d{1,3}(?:[\s\u00A0]\d{3})+(?:\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/[\s\u00A0]/g, '');
  }

  // Handle European formatting: "1.234,56" -> "1234.56", or single decimal comma "29,85" -> "29.85"
  if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  }

  // Reject zero-padded identifiers like "00123" (unless "0" or "0.xxx")
  const unsignedCheck = cleaned.replace(/,/g, '');
  if (/^0\d+$/.test(unsignedCheck)) {
    return null;
  }

  // Match integer/decimal with optional grouped commas, leading dot, or scientific notation
  const commaNumber = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
  const leadingDot = /^\.\d+$/;
  const sciNotation = /^\d+(?:\.\d+)?[eE][-+]?\d+$/;

  if (
    !commaNumber.test(cleaned) &&
    !leadingDot.test(cleaned) &&
    !sciNotation.test(cleaned)
  ) {
    return null;
  }

  const normalized = cleaned.replace(/,/g, '');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;

  return {
    num: parsed === 0 ? 0 : signMultiplier * parsed,
    storedAsText: true,
  };
}

export function parseBooleanCell(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return null;
  const lower = value.trim().toLowerCase();
  if (lower === 'true' || lower === 'yes' || lower === 'y' || lower === 't') {
    return true;
  }
  if (lower === 'false' || lower === 'no' || lower === 'n' || lower === 'f') {
    return false;
  }
  return null;
}

export function parseDateCell(
  value: unknown,
): { timestamp: number; iso: string; storedAsText: boolean } | null {
  if (value instanceof Date) {
    const ts = value.getTime();
    if (Number.isNaN(ts)) return null;
    const year = value.getUTCFullYear();
    if (year < 1850 || year > 2150) return null;
    return { timestamp: ts, iso: value.toISOString(), storedAsText: false };
  }
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed || trimmed.length < 6 || trimmed.length > 40) return null;
  if (MISSING_TOKEN_REGEX.test(trimmed)) return null;

  // Must contain clear date delimiter so plain numbers aren't parsed as years
  if (!/[\/\-,\sT]/.test(trimmed)) return null;
  // Reject pure numbers/currencies
  if (parseNumericCell(trimmed) !== null) return null;

  // 1. ISO date/datetime: YYYY-MM-DD or YYYY/MM/DD (optional time)
  const isoMatch = trimmed.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/,
  );
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (year >= 1850 && year <= 2150 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const hour = Number(isoMatch[4] ?? 0);
      const min = Number(isoMatch[5] ?? 0);
      const sec = Number(isoMatch[6] ?? 0);
      if (hour <= 23 && min <= 59 && sec <= 59) {
        const d = new Date(Date.UTC(year, month - 1, day, hour, min, sec));
        if (d.getUTCMonth() === month - 1 && d.getUTCDate() === day) {
          return {
            timestamp: d.getTime(),
            iso: d.toISOString(),
            storedAsText: true,
          };
        }
      }
    }
    return null;
  }

  // 2. Slash/dash numeric dates: MM/DD/YYYY or DD/MM/YYYY (with 4-digit year)
  const slashMatch = trimmed.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (year >= 1850 && year <= 2150) {
      let month = a;
      let day = b;
      // If first component > 12, interpret as DD/MM/YYYY
      if (a > 12 && b <= 12) {
        day = a;
        month = b;
      }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        const hour = Number(slashMatch[4] ?? 0);
        const min = Number(slashMatch[5] ?? 0);
        const sec = Number(slashMatch[6] ?? 0);
        const d = new Date(Date.UTC(year, month - 1, day, hour, min, sec));
        if (d.getUTCMonth() === month - 1 && d.getUTCDate() === day) {
          return {
            timestamp: d.getTime(),
            iso: d.toISOString(),
            storedAsText: true,
          };
        }
      }
    }
    return null;
  }

  // 3. Named month formats: "Jan 15, 2024" or "15 Jan 2024" or "15-Jan-2024"
  const namedMonthA = trimmed.match(
    /^([A-Za-z]{3,9})[\s-]+(\d{1,2}),?[\s-]+(\d{4})$/,
  );
  if (namedMonthA) {
    const month = MONTH_NAMES[namedMonthA[1].toLowerCase()];
    const day = Number(namedMonthA[2]);
    const year = Number(namedMonthA[3]);
    if (month !== undefined && year >= 1850 && year <= 2150 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month, day));
      if (d.getUTCMonth() === month && d.getUTCDate() === day) {
        return { timestamp: d.getTime(), iso: d.toISOString(), storedAsText: true };
      }
    }
  }

  const namedMonthB = trimmed.match(
    /^(\d{1,2})[\s-]+([A-Za-z]{3,9}),?[\s-]+(\d{4})$/,
  );
  if (namedMonthB) {
    const day = Number(namedMonthB[1]);
    const month = MONTH_NAMES[namedMonthB[2].toLowerCase()];
    const year = Number(namedMonthB[3]);
    if (month !== undefined && year >= 1850 && year <= 2150 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month, day));
      if (d.getUTCMonth() === month && d.getUTCDate() === day) {
        return { timestamp: d.getTime(), iso: d.toISOString(), storedAsText: true };
      }
    }
  }

  return null;
}

export function normalizeHeaders(rawHeaders: unknown[]): {
  headers: string[];
  notes: string[];
} {
  const seen = new Map<string, number>();
  const headers: string[] = [];
  const notes: string[] = [];
  let blankCount = 0;
  let dupCount = 0;

  for (let i = 0; i < rawHeaders.length; i++) {
    const raw = normalizeCellString(rawHeaders[i]);
    let base = raw;
    if (!base) {
      blankCount++;
      base = `Column_${i + 1}`;
    }

    const existingCount = seen.get(base) ?? 0;
    if (existingCount === 0) {
      seen.set(base, 1);
      headers.push(base);
    } else {
      dupCount++;
      let suffix = existingCount + 1;
      let candidate = `${base} (${suffix})`;
      while (seen.has(candidate)) {
        suffix++;
        candidate = `${base} (${suffix})`;
      }
      seen.set(base, suffix);
      seen.set(candidate, 1);
      headers.push(candidate);
    }
  }

  if (blankCount > 0) {
    notes.push(`Renamed ${blankCount} blank header${blankCount > 1 ? 's' : ''} (e.g., Column_1).`);
  }
  if (dupCount > 0) {
    notes.push(`Disambiguated ${dupCount} duplicate header${dupCount > 1 ? 's' : ''} with numbered suffixes.`);
  }

  return { headers, notes };
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * p;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1] ?? sorted[base];
  return sorted[base] + rest * (next - sorted[base]);
}

function formatBinEdge(n: number): string {
  const abs = Math.abs(n);
  if (abs === 0) return '0';
  if (abs >= 10000) return Math.round(n).toLocaleString('en-US');
  if (abs >= 100) return n.toFixed(0);
  if (abs >= 10) return n.toFixed(1);
  return n.toFixed(2);
}

function computeNumericStats(values: number[]): NumericStats {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const min = sorted[0];
  const max = sorted[n - 1];

  let sum = 0;
  for (let i = 0; i < n; i++) sum += sorted[i];
  const mean = sum / n;
  const median = quantile(sorted, 0.5);

  let sqDiffSum = 0;
  let cubeDiffSum = 0;
  for (let i = 0; i < n; i++) {
    const d = sorted[i] - mean;
    sqDiffSum += d * d;
    cubeDiffSum += d * d * d;
  }

  const variance = n > 1 ? sqDiffSum / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);

  let skewness: number | null = null;
  if (n >= 3 && stdDev > 0) {
    const m3 = cubeDiffSum / n;
    const popStd = Math.sqrt(sqDiffSum / n);
    if (popStd > 0) {
      const g1 = m3 / (popStd * popStd * popStd);
      skewness = (Math.sqrt(n * (n - 1)) / (n - 2)) * g1;
    }
  }

  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;

  let outlierCount = 0;
  if (iqr > 0) {
    for (let i = 0; i < n; i++) {
      if (sorted[i] < lowerFence || sorted[i] > upperFence) {
        outlierCount++;
      }
    }
  }

  // Build histogram bins
  let histogram: HistogramBin[] = [];
  if (min === max) {
    histogram = [
      {
        label: formatBinEdge(min),
        start: min,
        end: max,
        count: n,
      },
    ];
  } else {
    const binCount = Math.min(12, Math.max(5, Math.round(Math.sqrt(n))));
    const width = (max - min) / binCount;
    const counts = new Array<number>(binCount).fill(0);
    for (let i = 0; i < n; i++) {
      let idx = Math.floor((sorted[i] - min) / width);
      if (idx >= binCount) idx = binCount - 1;
      if (idx < 0) idx = 0;
      counts[idx]++;
    }
    histogram = counts.map((count, i) => {
      const start = min + i * width;
      const end = i === binCount - 1 ? max : min + (i + 1) * width;
      return {
        label: `${formatBinEdge(start)}–${formatBinEdge(end)}`,
        start,
        end,
        count,
      };
    });
  }

  return {
    min,
    max,
    mean,
    median,
    stdDev,
    skewness,
    q1,
    q3,
    iqr,
    lowerFence,
    upperFence,
    outlierCount,
    histogram,
  };
}

function isSequentialIntegerColumn(nums: number[]): boolean {
  if (nums.length < 10) return false;
  let consecutiveSteps = 0;
  for (let i = 0; i < nums.length; i++) {
    if (!Number.isInteger(nums[i])) return false;
    if (i > 0 && nums[i] - nums[i - 1] === 1) {
      consecutiveSteps++;
    }
  }
  return consecutiveSteps / (nums.length - 1) >= 0.95;
}

export interface ProfileBuildResult {
  profile: DatasetProfile;
  /** Raw parsed numeric vectors per numeric column name (for cross-column diagnostics if needed) */
  rawRowsNormalized: Array<Record<string, string | null>>;
}

export function buildDatasetProfile(params: {
  fileName: string;
  sheetName?: string;
  fileSizeBytes: number;
  rawMatrix: unknown[][];
}): ProfileBuildResult {
  const { fileName, sheetName, fileSizeBytes, rawMatrix } = params;

  if (rawMatrix.length === 0) {
    throw new Error('The uploaded file is empty.');
  }

  // Trim completely empty trailing rows
  let lastNonEmptyRow = rawMatrix.length - 1;
  while (
    lastNonEmptyRow >= 0 &&
    rawMatrix[lastNonEmptyRow].every((c) => isMissingCell(c))
  ) {
    lastNonEmptyRow--;
  }

  if (lastNonEmptyRow < 0) {
    throw new Error('The uploaded file contains no readable data.');
  }

  const trimmedMatrix = rawMatrix.slice(0, lastNonEmptyRow + 1);
  const rawHeaderRow = trimmedMatrix[0] ?? [];
  const maxWidth = trimmedMatrix.reduce(
    (acc, row) => Math.max(acc, row.length),
    rawHeaderRow.length,
  );

  const paddedHeaderRow = Array.from({ length: maxWidth }, (_, idx) =>
    idx < rawHeaderRow.length ? rawHeaderRow[idx] : '',
  );

  // Drop trailing completely empty columns if header AND all data cells are empty
  let activeWidth = maxWidth;
  while (
    activeWidth > 1 &&
    isMissingCell(paddedHeaderRow[activeWidth - 1]) &&
    trimmedMatrix.slice(1).every((r) => isMissingCell(r[activeWidth - 1]))
  ) {
    activeWidth--;
  }

  const { headers, notes: headerNormalizationNotes } = normalizeHeaders(
    paddedHeaderRow.slice(0, activeWidth),
  );

  const dataRows = trimmedMatrix.slice(1);
  // Filter out rows where every cell is missing
  const validDataRows = dataRows.filter((row) =>
    headers.some((_, colIdx) => !isMissingCell(row[colIdx])),
  );

  if (validDataRows.length === 0) {
    throw new Error(
      'Header-only file detected: headers were found, but there are 0 data rows.',
    );
  }

  const rowCount = validDataRows.length;
  const columnCount = headers.length;

  // Build normalized row records & count exact duplicates
  const seenRowHashes = new Set<string>();
  let duplicateRowCount = 0;
  const previewRows: Array<Record<string, string | null>> = [];
  const normalizedRows: Array<Record<string, string | null>> = [];

  for (let r = 0; r < rowCount; r++) {
    const rawRow = validDataRows[r];
    const rowObj: Record<string, string | null> = {};
    const hashParts: string[] = new Array(columnCount);

    for (let c = 0; c < columnCount; c++) {
      const cell = rawRow[c];
      if (isMissingCell(cell)) {
        rowObj[headers[c]] = null;
        hashParts[c] = '\u0000';
      } else {
        const str = normalizeCellString(cell);
        rowObj[headers[c]] = str;
        hashParts[c] = str;
      }
    }

    const rowKey = hashParts.join('\u0001');
    if (seenRowHashes.has(rowKey)) {
      duplicateRowCount++;
    } else {
      seenRowHashes.add(rowKey);
    }

    if (r < 10) {
      previewRows.push(rowObj);
    }
    // Keep normalizedRows for quality/leakage checks (cap memory if huge, still safe up to ~150k rows)
    normalizedRows.push(rowObj);
  }

  // Per-column profiling
  const columns: ColumnProfile[] = [];
  const numericColumnVectors = new Map<string, Array<number | null>>();

  for (let c = 0; c < columnCount; c++) {
    const colName = headers[c];
    const originalHeader = normalizeCellString(paddedHeaderRow[c]) || '(blank)';

    let missingCount = 0;
    let nonMissingCount = 0;
    const uniqueValues = new Set<string>();
    const valueCounts = new Map<string, number>();
    const sampleValues: string[] = [];

    const numericValues: number[] = [];
    const numericVector: Array<number | null> = new Array(rowCount).fill(null);
    let numericAsTextCount = 0;

    let boolCount = 0;
    const dateTimestamps: number[] = [];
    let dateAsTextCount = 0;

    let emailOrPhoneOrUuidHits = 0;
    let idCodeHits = 0;
    let totalWordCount = 0;
    let maxStringLen = 0;
    let spaceCountSum = 0;

    for (let r = 0; r < rowCount; r++) {
      const rawCell = validDataRows[r][c];
      if (isMissingCell(rawCell)) {
        missingCount++;
        continue;
      }

      nonMissingCount++;
      const strVal = normalizeCellString(rawCell);
      uniqueValues.add(strVal);
      valueCounts.set(strVal, (valueCounts.get(strVal) ?? 0) + 1);
      if (sampleValues.length < 10) {
        sampleValues.push(strVal);
      }

      if (strVal.length > maxStringLen) maxStringLen = strVal.length;
      if (/\s/.test(strVal)) spaceCountSum++;
      totalWordCount += strVal.split(/\s+/).filter(Boolean).length;

      const parsedBool = parseBooleanCell(rawCell);
      if (parsedBool !== null) {
        boolCount++;
      }

      const parsedNum = parseNumericCell(rawCell);
      if (parsedNum !== null) {
        numericValues.push(parsedNum.num);
        numericVector[r] = parsedNum.num;
        if (parsedNum.storedAsText) numericAsTextCount++;
      } else {
        const parsedDate = parseDateCell(rawCell);
        if (parsedDate !== null) {
          dateTimestamps.push(parsedDate.timestamp);
          if (parsedDate.storedAsText) dateAsTextCount++;
        }
      }

      if (
        EMAIL_REGEX.test(strVal) ||
        PHONE_REGEX.test(strVal) ||
        UUID_REGEX.test(strVal)
      ) {
        emailOrPhoneOrUuidHits++;
      } else if (ID_CODE_REGEX.test(strVal)) {
        idCodeHits++;
      }
    }

    const uniqueCount = uniqueValues.size;
    const missingPct = rowCount > 0 ? (missingCount / rowCount) * 100 : 0;

    let detectedType: ColumnType = 'categorical';
    let storedAsTextCount = 0;
    let mixedTypeWarning = false;

    if (nonMissingCount === 0) {
      detectedType = 'categorical';
    } else {
      const numRatio = numericValues.length / nonMissingCount;
      const boolRatio = boolCount / nonMissingCount;
      const dateRatio = dateTimestamps.length / nonMissingCount;
      const uniquenessRatio = uniqueCount / nonMissingCount;
      const avgWords = totalWordCount / nonMissingCount;
      const spaceRatio = spaceCountSum / nonMissingCount;
      const contactOrUuidRatio = emailOrPhoneOrUuidHits / nonMissingCount;
      const idCodeRatio = idCodeHits / nonMissingCount;

      if (boolRatio >= 0.9) {
        detectedType = 'boolean';
        if (boolRatio < 0.98 && nonMissingCount - boolCount >= 2) {
          mixedTypeWarning = true;
        }
      } else if (dateRatio >= 0.85) {
        detectedType = 'date/time';
        storedAsTextCount = dateAsTextCount;
        if (dateRatio < 0.98 && nonMissingCount - dateTimestamps.length >= 2) {
          mixedTypeWarning = true;
        }
      } else if (
        numRatio >= 0.7 &&
        (numericValues.length >= 3 || numRatio >= 0.85)
      ) {
        // Check if strictly sequential row-index integer ID
        const allParsedNums = numericValues;
        if (
          nonMissingCount >= 10 &&
          uniquenessRatio === 1 &&
          (isSequentialIntegerColumn(allParsedNums) ||
            (ID_HEADER_HINT_REGEX.test(colName) &&
              allParsedNums.every((n) => Number.isInteger(n))))
        ) {
          detectedType = 'identifier';
        } else {
          detectedType = 'numeric';
          storedAsTextCount = numericAsTextCount;
          numericColumnVectors.set(colName, numericVector);
          if (numRatio < 0.99 && nonMissingCount - numericValues.length >= 1) {
            mixedTypeWarning = true;
          }
        }
      } else {
        // String / mixed non-numeric column
        if (
          numRatio >= 0.1 ||
          dateRatio >= 0.1 ||
          boolRatio >= 0.1
        ) {
          mixedTypeWarning = true;
        }

        const looksLikeIdentifier =
          (nonMissingCount >= 3 && contactOrUuidRatio >= 0.8) ||
          (nonMissingCount >= 8 &&
            uniquenessRatio >= 0.92 &&
            (contactOrUuidRatio >= 0.7 ||
              idCodeRatio >= 0.6 ||
              (spaceRatio < 0.1 &&
                maxStringLen <= 48 &&
                (uniquenessRatio >= 0.98 || ID_HEADER_HINT_REGEX.test(colName))))) ||
          (nonMissingCount >= 5 &&
            uniquenessRatio === 1 &&
            ID_HEADER_HINT_REGEX.test(colName) &&
            spaceRatio < 0.2);

        if (looksLikeIdentifier) {
          detectedType = 'identifier';
        } else if (
          uniqueCount <= 30 ||
          (uniqueCount <= 60 && uniquenessRatio <= 0.35 && avgWords <= 2.5 && maxStringLen <= 45)
        ) {
          detectedType = 'categorical';
        } else if (avgWords >= 3.2 || maxStringLen > 60 || uniquenessRatio > 0.6) {
          detectedType = 'text';
        } else {
          detectedType = 'categorical';
        }
      }
    }

    let numericStats: NumericStats | undefined;
    if (detectedType === 'numeric' && numericValues.length > 0) {
      numericStats = computeNumericStats(numericValues);
    }

    let topCategories: CategoryValueCount[] | undefined;
    if (
      detectedType === 'categorical' ||
      detectedType === 'boolean' ||
      detectedType === 'text'
    ) {
      const sortedEntries = Array.from(valueCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
      topCategories = sortedEntries.map(([value, count]) => ({
        value,
        count,
        percentage: nonMissingCount > 0 ? (count / nonMissingCount) * 100 : 0,
      }));
    }

    let dateStats: DateStats | undefined;
    if (detectedType === 'date/time' && dateTimestamps.length > 0) {
      let minTs = dateTimestamps[0];
      let maxTs = dateTimestamps[0];
      for (let i = 1; i < dateTimestamps.length; i++) {
        if (dateTimestamps[i] < minTs) minTs = dateTimestamps[i];
        if (dateTimestamps[i] > maxTs) maxTs = dateTimestamps[i];
      }
      dateStats = {
        minDate: new Date(minTs).toISOString().slice(0, 10),
        maxDate: new Date(maxTs).toISOString().slice(0, 10),
        spanDays: Math.max(0, Math.round((maxTs - minTs) / 86400000)),
        storedAsTextCount: dateAsTextCount,
      };
    }

    columns.push({
      name: colName,
      originalHeader,
      index: c,
      detectedType,
      nonMissingCount,
      missingCount,
      missingPct,
      uniqueCount,
      storedAsTextCount,
      mixedTypeWarning,
      sampleValues,
      numericStats,
      topCategories,
      dateStats,
    });
  }

  // Compute Pearson correlation matrix for numeric columns with variance > 0
  const activeNumericCols = columns
    .filter(
      (c) =>
        c.detectedType === 'numeric' &&
        c.numericStats &&
        c.numericStats.stdDev > 0 &&
        numericColumnVectors.has(c.name),
    )
    .slice(0, 25);

  const corrColNames = activeNumericCols.map((c) => c.name);
  const k = corrColNames.length;
  const matrix: number[][] = Array.from({ length: k }, () =>
    new Array<number>(k).fill(0),
  );
  const highCorrelationPairs: CorrelationPair[] = [];

  for (let i = 0; i < k; i++) {
    matrix[i][i] = 1;
    const vecA = numericColumnVectors.get(corrColNames[i])!;
    for (let j = i + 1; j < k; j++) {
      const vecB = numericColumnVectors.get(corrColNames[j])!;
      let nPair = 0;
      let sumA = 0;
      let sumB = 0;
      for (let r = 0; r < rowCount; r++) {
        const a = vecA[r];
        const b = vecB[r];
        if (a !== null && b !== null) {
          nPair++;
          sumA += a;
          sumB += b;
        }
      }

      let rVal = 0;
      if (nPair >= 3) {
        const meanA = sumA / nPair;
        const meanB = sumB / nPair;
        let num = 0;
        let denA = 0;
        let denB = 0;
        for (let r = 0; r < rowCount; r++) {
          const a = vecA[r];
          const b = vecB[r];
          if (a !== null && b !== null) {
            const da = a - meanA;
            const db = b - meanB;
            num += da * db;
            denA += da * da;
            denB += db * db;
          }
        }
        const denom = Math.sqrt(denA * denB);
        rVal = denom > 0 ? Math.max(-1, Math.min(1, num / denom)) : 0;
      }

      matrix[i][j] = rVal;
      matrix[j][i] = rVal;

      if (Math.abs(rVal) >= 0.7) {
        highCorrelationPairs.push({
          colA: corrColNames[i],
          colB: corrColNames[j],
          r: Number(rVal.toFixed(4)),
        });
      }
    }
  }

  highCorrelationPairs.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));

  const correlationMatrix: CorrelationMatrix = {
    columns: corrColNames,
    matrix,
  };

  const profile: DatasetProfile = {
    fileName,
    sheetName,
    fileSizeBytes,
    rowCount,
    columnCount,
    duplicateRowCount,
    headerNormalizationNotes,
    previewRows,
    columns,
    correlationMatrix,
    highCorrelationPairs,
    qualityFlags: [],
  };

  return { profile, rawRowsNormalized: normalizedRows };
}
