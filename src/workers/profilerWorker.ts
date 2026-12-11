import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { DatasetProfile } from '../types/analytics';
import { buildDatasetProfile } from '../utils/profiler';
import { computeQualityFlags } from '../utils/quality';

const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

export type WorkerRequest =
  | {
      type: 'parse_file';
      requestId: number;
      fileName: string;
      fileSizeBytes: number;
      buffer: ArrayBuffer;
      selectedSheet?: string;
    }
  | {
      type: 'parse_csv_text';
      requestId: number;
      fileName: string;
      csvText: string;
    };

export type WorkerResponse =
  | {
      type: 'progress';
      requestId: number;
      stage: string;
    }
  | {
      type: 'needs_sheet_selection';
      requestId: number;
      fileName: string;
      sheetNames: string[];
    }
  | {
      type: 'success';
      requestId: number;
      profile: DatasetProfile;
    }
  | {
      type: 'error';
      requestId: number;
      message: string;
    };

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function postProgress(requestId: number, stage: string) {
  self.postMessage({ type: 'progress', requestId, stage } satisfies WorkerResponse);
}

function parseCsvStringToMatrix(csvText: string): unknown[][] {
  const trimmed = csvText.replace(/^\uFEFF/, '');
  if (!trimmed.trim()) {
    throw new Error('The uploaded CSV file is empty.');
  }

  const parsed = Papa.parse<string[]>(trimmed, {
    header: false,
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', '\t', ';', '|'],
  });

  if (parsed.errors && parsed.errors.length > 0) {
    const fatal = parsed.errors.find(
      (e) => e.type === 'Quotes' || e.type === 'Delimiter',
    );
    if (fatal && (!parsed.data || parsed.data.length === 0)) {
      throw new Error(`Could not parse CSV: ${fatal.message}`);
    }
  }

  if (!parsed.data || parsed.data.length === 0) {
    throw new Error('The uploaded CSV file contains no rows.');
  }

  return parsed.data;
}

function finalizeProfile(params: {
  requestId: number;
  fileName: string;
  sheetName?: string;
  fileSizeBytes: number;
  rawMatrix: unknown[][];
}) {
  postProgress(params.requestId, 'Profiling columns and distributions...');
  const { profile, rawRowsNormalized } = buildDatasetProfile({
    fileName: params.fileName,
    sheetName: params.sheetName,
    fileSizeBytes: params.fileSizeBytes,
    rawMatrix: params.rawMatrix,
  });

  postProgress(params.requestId, 'Evaluating data quality flags...');
  profile.qualityFlags = computeQualityFlags(profile, rawRowsNormalized);

  self.postMessage({
    type: 'success',
    requestId: params.requestId,
    profile,
  } satisfies WorkerResponse);
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  try {
    if (msg.type === 'parse_csv_text') {
      postProgress(msg.requestId, 'Parsing sample CSV...');
      const rawMatrix = parseCsvStringToMatrix(msg.csvText);
      finalizeProfile({
        requestId: msg.requestId,
        fileName: msg.fileName,
        fileSizeBytes: new Blob([msg.csvText]).size,
        rawMatrix,
      });
      return;
    }

    const { requestId, fileName, fileSizeBytes, buffer, selectedSheet } = msg;

    if (fileSizeBytes === 0 || buffer.byteLength === 0) {
      throw new Error('The uploaded file is empty (0 bytes).');
    }

    if (fileSizeBytes > MAX_FILE_BYTES) {
      throw new Error('File exceeds the 20 MB size limit. Please upload a smaller file.');
    }

    const ext = getExtension(fileName);
    if (ext !== 'csv' && ext !== 'xlsx' && ext !== 'xls') {
      throw new Error(
        `Unsupported file type ".${ext || 'unknown'}". Please upload a .csv, .xlsx, or .xls file.`,
      );
    }

    if (ext === 'csv') {
      postProgress(requestId, 'Parsing CSV file...');
      const decoder = new TextDecoder('utf-8');
      const text = decoder.decode(buffer);
      const rawMatrix = parseCsvStringToMatrix(text);
      finalizeProfile({
        requestId,
        fileName,
        fileSizeBytes,
        rawMatrix,
      });
      return;
    }

    // Excel (.xlsx / .xls)
    postProgress(requestId, 'Reading Excel workbook...');
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(buffer, {
        type: 'array',
        cellDates: true,
        dense: false,
      });
    } catch {
      throw new Error(
        'Could not read the Excel file. The file appears corrupt or password-protected.',
      );
    }

    const sheetNames = workbook.SheetNames ?? [];
    if (sheetNames.length === 0) {
      throw new Error('The Excel workbook contains no worksheets.');
    }

    if (sheetNames.length > 1 && !selectedSheet) {
      self.postMessage({
        type: 'needs_sheet_selection',
        requestId,
        fileName,
        sheetNames,
      } satisfies WorkerResponse);
      return;
    }

    const targetSheetName = selectedSheet ?? sheetNames[0];
    const worksheet = workbook.Sheets[targetSheetName];
    if (!worksheet) {
      throw new Error(`Worksheet "${targetSheetName}" was not found in the workbook.`);
    }

    postProgress(requestId, `Extracting rows from "${targetSheetName}"...`);
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      raw: true,
      defval: '',
    });

    if (!rawMatrix || rawMatrix.length === 0) {
      throw new Error(`Worksheet "${targetSheetName}" is empty.`);
    }

    finalizeProfile({
      requestId,
      fileName,
      sheetName: targetSheetName,
      fileSizeBytes,
      rawMatrix,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'An unexpected error occurred while parsing the file.';
    self.postMessage({
      type: 'error',
      requestId: msg.requestId,
      message,
    } satisfies WorkerResponse);
  }
};
