import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CorrelationMatrix,
  DatasetProfile,
  GeminiAnalysisResult,
} from '../types/analytics';

export interface SavedAnalysisRecord {
  id: string;
  ownerId: string;
  fileName: string;
  sheetName: string;
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  businessQuestion: string;
  hasAiAnalysis: boolean;
  likelyBusinessDomain: string;
  profile: DatasetProfile;
  analysis: GeminiAnalysisResult | null;
  updatedAtMs: number;
}

interface FirestoreCorrelationMatrix {
  columns: string[];
  flatMatrix: number[];
}

interface FirestoreProfileMap {
  fileName: string;
  sheetName?: string;
  fileSizeBytes: number;
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  headerNormalizationNotes: string[];
  previewRows: Array<Record<string, string | null>>;
  columns: DatasetProfile['columns'];
  correlationMatrix: FirestoreCorrelationMatrix;
  highCorrelationPairs: DatasetProfile['highCorrelationPairs'];
  qualityFlags: DatasetProfile['qualityFlags'];
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampString(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').slice(0, maxLen);
}

function flattenCorrelationMatrix(cm: CorrelationMatrix): FirestoreCorrelationMatrix {
  const cols = cm.columns.slice(0, 25);
  const k = cols.length;
  const flatMatrix: number[] = [];
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      const v = cm.matrix[i]?.[j] ?? 0;
      flatMatrix.push(Number.isFinite(v) ? Number(v.toFixed(4)) : 0);
    }
  }
  return { columns: cols, flatMatrix };
}

function unflattenCorrelationMatrix(
  fcm: FirestoreCorrelationMatrix | undefined,
): CorrelationMatrix {
  if (!fcm || !Array.isArray(fcm.columns)) {
    return { columns: [], matrix: [] };
  }
  const cols = fcm.columns;
  const k = cols.length;
  const flat = Array.isArray(fcm.flatMatrix) ? fcm.flatMatrix : [];
  const matrix: number[][] = [];
  for (let i = 0; i < k; i++) {
    const row: number[] = [];
    for (let j = 0; j < k; j++) {
      row.push(flat[i * k + j] ?? (i === j ? 1 : 0));
    }
    matrix.push(row);
  }
  return { columns: cols, matrix };
}

function serializeProfileForFirestore(
  profile: DatasetProfile,
): FirestoreProfileMap {
  const base: FirestoreProfileMap = {
    fileName: clampString(profile.fileName, 200) || 'dataset.csv',
    fileSizeBytes: Math.max(0, Math.round(profile.fileSizeBytes || 0)),
    rowCount: Math.max(1, Math.round(profile.rowCount || 1)),
    columnCount: Math.max(1, Math.round(profile.columnCount || 1)),
    duplicateRowCount: Math.max(0, Math.round(profile.duplicateRowCount || 0)),
    headerNormalizationNotes: profile.headerNormalizationNotes
      .slice(0, 20)
      .map((n) => clampString(n, 300)),
    previewRows: profile.previewRows.slice(0, 10),
    columns: profile.columns.slice(0, 250),
    correlationMatrix: flattenCorrelationMatrix(profile.correlationMatrix),
    highCorrelationPairs: profile.highCorrelationPairs.slice(0, 60),
    qualityFlags: profile.qualityFlags.slice(0, 50),
  };

  if (profile.sheetName && profile.sheetName.trim()) {
    base.sheetName = clampString(profile.sheetName, 120);
  }

  return stripUndefinedDeep(base);
}

function deserializeProfileFromFirestore(
  raw: FirestoreProfileMap,
): DatasetProfile {
  return {
    fileName: raw.fileName,
    sheetName: raw.sheetName,
    fileSizeBytes: raw.fileSizeBytes,
    rowCount: raw.rowCount,
    columnCount: raw.columnCount,
    duplicateRowCount: raw.duplicateRowCount,
    headerNormalizationNotes: raw.headerNormalizationNotes ?? [],
    previewRows: raw.previewRows ?? [],
    columns: raw.columns ?? [],
    correlationMatrix: unflattenCorrelationMatrix(raw.correlationMatrix),
    highCorrelationPairs: raw.highCorrelationPairs ?? [],
    qualityFlags: raw.qualityFlags ?? [],
  };
}

function sanitizeAnalysisForFirestore(
  analysis: GeminiAnalysisResult | null,
): Record<string, unknown> {
  if (!analysis) return {};

  const clean: Record<string, unknown> = {
    datasetSummary: clampString(analysis.datasetSummary, 6000),
    likelyBusinessDomain: clampString(analysis.likelyBusinessDomain, 200),
    objectives: (analysis.objectives ?? []).slice(0, 20),
    statisticalTechniques: (analysis.statisticalTechniques ?? []).slice(0, 40),
    businessApplications: (analysis.businessApplications ?? [])
      .slice(0, 30)
      .map((s) => clampString(s, 1000)),
    expectedOutcomes: (analysis.expectedOutcomes ?? [])
      .slice(0, 30)
      .map((s) => clampString(s, 1000)),
    limitations: (analysis.limitations ?? [])
      .slice(0, 30)
      .map((s) => clampString(s, 1000)),
  };

  if (analysis.businessQuestionAddressed) {
    clean.businessQuestionAddressed = clampString(
      analysis.businessQuestionAddressed,
      2000,
    );
  }
  if (analysis.validationWarnings && analysis.validationWarnings.length > 0) {
    clean.validationWarnings = analysis.validationWarnings
      .slice(0, 20)
      .map((w) => clampString(w, 500));
  }

  return stripUndefinedDeep(clean);
}

export function formatFirestoreQuotaOrError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  let extracted = raw;
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) extracted = parsed.error;
    } catch {
      // keep raw
    }
  }
  if (extracted.includes('Quota exceeded')) {
    return `${extracted} Free-tier daily Firestore quotas reset at midnight Pacific time.`;
  }
  return extracted;
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const displayName = clampString(user.displayName, 120);
  const email = clampString(user.email, 200);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
    return;
  }

  const existing = snap.data() as { displayName?: string; email?: string };
  if (existing.displayName !== displayName || existing.email !== email) {
    try {
      await updateDoc(userRef, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }
}

export async function saveNewAnalysis(params: {
  user: User;
  profile: DatasetProfile;
  analysis: GeminiAnalysisResult | null;
  businessQuestion: string;
}): Promise<string> {
  const { user, profile, analysis, businessQuestion } = params;
  await ensureUserProfile(user);

  const newDocRef = doc(collection(db, 'analyses'));
  const docPath = `analyses/${newDocRef.id}`;
  const payload = {
    ownerId: user.uid,
    fileName: clampString(profile.fileName, 200) || 'dataset.csv',
    sheetName: clampString(profile.sheetName, 120),
    rowCount: Math.max(1, Math.round(profile.rowCount)),
    columnCount: Math.max(1, Math.round(profile.columnCount)),
    duplicateRowCount: Math.max(0, Math.round(profile.duplicateRowCount)),
    businessQuestion: clampString(businessQuestion.trim(), 1000),
    hasAiAnalysis: analysis !== null,
    likelyBusinessDomain: clampString(analysis?.likelyBusinessDomain, 200),
    profile: serializeProfileForFirestore(profile),
    analysis: sanitizeAnalysisForFirestore(analysis),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(newDocRef, payload);
    return newDocRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

export async function updateSavedAnalysisAi(params: {
  analysisId: string;
  businessQuestion: string;
  analysis: GeminiAnalysisResult;
}): Promise<void> {
  const { analysisId, businessQuestion, analysis } = params;
  const docPath = `analyses/${analysisId}`;
  const docRef = doc(db, 'analyses', analysisId);

  try {
    await updateDoc(docRef, {
      businessQuestion: clampString(businessQuestion.trim(), 1000),
      hasAiAnalysis: true,
      likelyBusinessDomain: clampString(analysis.likelyBusinessDomain, 200),
      analysis: sanitizeAnalysisForFirestore(analysis),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function deleteSavedAnalysis(analysisId: string): Promise<void> {
  const docPath = `analyses/${analysisId}`;
  try {
    await deleteDoc(doc(db, 'analyses', analysisId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export function subscribeUserAnalyses(
  uid: string,
  onData: (records: SavedAnalysisRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  const collectionPath = 'analyses';
  const q = query(
    collection(db, collectionPath),
    where('ownerId', '==', uid),
    limit(25),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedAnalysisRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data() as {
          ownerId: string;
          fileName: string;
          sheetName: string;
          rowCount: number;
          columnCount: number;
          duplicateRowCount: number;
          businessQuestion: string;
          hasAiAnalysis: boolean;
          likelyBusinessDomain: string;
          profile: FirestoreProfileMap;
          analysis: GeminiAnalysisResult;
          updatedAt?: { toMillis?: () => number };
        };
        return {
          id: docSnap.id,
          ownerId: d.ownerId,
          fileName: d.fileName,
          sheetName: d.sheetName ?? '',
          rowCount: d.rowCount,
          columnCount: d.columnCount,
          duplicateRowCount: d.duplicateRowCount ?? 0,
          businessQuestion: d.businessQuestion ?? '',
          hasAiAnalysis: Boolean(d.hasAiAnalysis),
          likelyBusinessDomain: d.likelyBusinessDomain ?? '',
          profile: deserializeProfileFromFirestore(d.profile),
          analysis: d.hasAiAnalysis ? d.analysis : null,
          updatedAtMs:
            typeof d.updatedAt?.toMillis === 'function'
              ? d.updatedAt.toMillis()
              : Date.now(),
        };
      });
      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
        );
      }
    },
  );
}
