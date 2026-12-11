import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  LogIn,
  LogOut,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BusinessInsightsTab,
  ObjectivesTab,
  StatisticalTechniquesTab,
} from './components/AiRecommendationsTabs';
import { ColumnProfileTab } from './components/ColumnProfileTab';
import { DataQualityTab } from './components/DataQualityTab';
import { OverviewTab } from './components/OverviewTab';
import { useFirebaseAuth } from './contexts/AuthContext';
import { BUILT_IN_SAMPLES } from './data/sampleDatasets';
import {
  deleteSavedAnalysis,
  formatFirestoreQuotaOrError,
  saveNewAnalysis,
  subscribeUserAnalyses,
  updateSavedAnalysisAi,
  type SavedAnalysisRecord,
} from './services/firestoreAnalyses';
import type {
  DatasetProfile,
  GeminiAnalysisResult,
  WorkspaceTab,
} from './types/analytics';
import { buildMaskedAnalyzePayload } from './utils/masking';
import { downloadJsonReport, downloadMarkdownReport } from './utils/reportExport';
import type { WorkerRequest, WorkerResponse } from './workers/profilerWorker';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['csv', 'xlsx', 'xls']);

const TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'columns', label: 'Column Profile' },
  { id: 'quality', label: 'Data Quality' },
  { id: 'objectives', label: 'Objectives and Algorithms' },
  { id: 'statistics', label: 'Statistical Techniques' },
  { id: 'insights', label: 'Business Insights' },
];

interface PendingWorkbook {
  fileName: string;
  fileSizeBytes: number;
  buffer: ArrayBuffer;
  sheetNames: string[];
}

function getFileExtension(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export default function App() {
  const {
    user,
    authReady,
    signingIn,
    authError,
    signInWithGoogle,
    signOutUser,
    clearAuthError,
  } = useFirebaseAuth();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [isDragging, setIsDragging] = useState(false);

  const [parsing, setParsing] = useState(false);
  const [parseStage, setParseStage] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [pendingWorkbook, setPendingWorkbook] =
    useState<PendingWorkbook | null>(null);

  const [profile, setProfile] = useState<DatasetProfile | null>(null);
  const [businessQuestion, setBusinessQuestion] = useState('');

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<GeminiAnalysisResult | null>(null);

  // Firebase saved analyses state
  const [savedAnalyses, setSavedAnalyses] = useState<SavedAnalysisRecord[]>([]);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [savingCloud, setSavingCloud] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudSuccess, setCloudSuccess] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestIdRef = useRef(0);
  const activeUploadBufferRef = useRef<{
    fileName: string;
    fileSizeBytes: number;
    buffer: ArrayBuffer;
  } | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const businessQuestionRef = useRef(businessQuestion);
  businessQuestionRef.current = businessQuestion;

  // Subscribe to owner-scoped Firestore saved analyses once auth is ready
  const uid = user?.uid ?? null;
  const emailVerified = Boolean(user?.emailVerified);
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) {
      setSavedAnalyses([]);
      return;
    }

    const unsubscribe = subscribeUserAnalyses(
      uid,
      (records) => {
        setSavedAnalyses(records);
      },
      (err) => {
        setCloudError(formatFirestoreQuotaOrError(err));
      },
    );

    return unsubscribe;
  }, [authReady, uid, emailVerified]);

  const triggerAiAnalysis = useCallback(
    async (targetProfile: DatasetProfile, questionOverride?: string) => {
      if (aiAbortRef.current) {
        aiAbortRef.current.abort();
      }
      const controller = new AbortController();
      aiAbortRef.current = controller;

      setAiLoading(true);
      setAiError(null);

      try {
        const maskedPayload = buildMaskedAnalyzePayload(
          targetProfile,
          questionOverride ?? businessQuestionRef.current,
        );

        const baseUrl = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
        const res = await fetch(`${baseUrl}/api/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(maskedPayload),
          signal: controller.signal,
        });

        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const msg =
            data && typeof data.error === 'string'
              ? data.error
              : res.status === 404
                ? 'Analysis API endpoint (/api/analyze) was not found (404). Make sure the Express backend server is running and reload the preview.'
                : `Server returned status ${res.status}.`;
          throw new Error(msg);
        }

        if (!controller.signal.aborted) {
          setAnalysis(data as GeminiAnalysisResult);
          setAiError(null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to reach the AI analysis service.';
        if (!controller.signal.aborted) {
          setAnalysis(null);
          setAiError(message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setAiLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const worker = new Worker(
      new URL('./workers/profilerWorker.ts', import.meta.url),
      { type: 'module' },
    );
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.requestId !== requestIdRef.current) return;

      if (msg.type === 'progress') {
        setParseStage(msg.stage);
        return;
      }

      if (msg.type === 'needs_sheet_selection') {
        setParsing(false);
        setParseStage('');
        const buffered = activeUploadBufferRef.current;
        if (buffered) {
          setPendingWorkbook({
            fileName: buffered.fileName,
            fileSizeBytes: buffered.fileSizeBytes,
            buffer: buffered.buffer,
            sheetNames: msg.sheetNames,
          });
        }
        return;
      }

      if (msg.type === 'error') {
        setParsing(false);
        setParseStage('');
        setPendingWorkbook(null);
        setParseError(msg.message);
        return;
      }

      if (msg.type === 'success') {
        setParsing(false);
        setParseStage('');
        setPendingWorkbook(null);
        setParseError(null);
        setProfile(msg.profile);
        setActiveTab('overview');
        void triggerAiAnalysis(msg.profile);
      }
    };

    worker.onerror = (err) => {
      setParsing(false);
      setParseStage('');
      setParseError(err.message || 'Worker failed while reading the dataset.');
    };

    return () => {
      aiAbortRef.current?.abort();
      worker.terminate();
      workerRef.current = null;
    };
  }, [triggerAiAnalysis]);

  const resetAllPreviousResults = useCallback(() => {
    if (aiAbortRef.current) {
      aiAbortRef.current.abort();
      aiAbortRef.current = null;
    }
    setProfile(null);
    setAnalysis(null);
    setAiError(null);
    setAiLoading(false);
    setParseError(null);
    setPendingWorkbook(null);
    setActiveSavedId(null);
    setCloudError(null);
    setCloudSuccess(null);
    setActiveTab('overview');
  }, []);

  const handleFileUpload = useCallback(
    async (file: File) => {
      resetAllPreviousResults();

      const ext = getFileExtension(file.name);
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        setParseError(
          `Unsupported file format ".${ext || 'unknown'}". Upload a .csv, .xlsx, or .xls file.`,
        );
        return;
      }

      if (file.size === 0) {
        setParseError('The selected file is empty (0 bytes).');
        return;
      }

      if (file.size > MAX_FILE_BYTES) {
        setParseError(
          `File "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB, which exceeds the 20 MB limit.`,
        );
        return;
      }

      setParsing(true);
      setParseStage('Reading file into worker...');

      try {
        const buffer = await file.arrayBuffer();
        const clonedForSheetRetry = buffer.slice(0);
        activeUploadBufferRef.current = {
          fileName: file.name,
          fileSizeBytes: file.size,
          buffer: clonedForSheetRetry,
        };

        const reqId = ++requestIdRef.current;
        const worker = workerRef.current;
        if (!worker) {
          throw new Error('Background parser is not initialized.');
        }

        const msg: WorkerRequest = {
          type: 'parse_file',
          requestId: reqId,
          fileName: file.name,
          fileSizeBytes: file.size,
          buffer,
        };
        worker.postMessage(msg, [buffer]);
      } catch (err) {
        setParsing(false);
        setParseStage('');
        setParseError(
          err instanceof Error ? err.message : 'Could not read the selected file.',
        );
      }
    },
    [resetAllPreviousResults],
  );

  const handleSelectSheet = useCallback(
    (sheetName: string) => {
      if (!pendingWorkbook || !workerRef.current) return;
      const wb = pendingWorkbook;
      setPendingWorkbook(null);
      setParsing(true);
      setParseStage(`Loading sheet "${sheetName}"...`);

      const bufferCopy = wb.buffer.slice(0);
      const reqId = ++requestIdRef.current;
      const msg: WorkerRequest = {
        type: 'parse_file',
        requestId: reqId,
        fileName: wb.fileName,
        fileSizeBytes: wb.fileSizeBytes,
        buffer: bufferCopy,
        selectedSheet: sheetName,
      };
      workerRef.current.postMessage(msg, [bufferCopy]);
    },
    [pendingWorkbook],
  );

  const handleLoadSample = useCallback(
    (sampleId: string) => {
      const sample = BUILT_IN_SAMPLES.find((s) => s.id === sampleId);
      if (!sample || !workerRef.current) return;

      resetAllPreviousResults();
      activeUploadBufferRef.current = null;
      setParsing(true);
      setParseStage(`Profiling ${sample.fileName}...`);

      const reqId = ++requestIdRef.current;
      const msg: WorkerRequest = {
        type: 'parse_csv_text',
        requestId: reqId,
        fileName: sample.fileName,
        csvText: sample.csvContent,
      };
      workerRef.current.postMessage(msg);
    },
    [resetAllPreviousResults],
  );

  const handleSaveToCloud = useCallback(async () => {
    if (!user || !profile) return;
    if (!user.emailVerified) {
      setCloudError(
        'Cloud saving requires a Google account with a verified email address.',
      );
      return;
    }
    setSavingCloud(true);
    setCloudError(null);
    setCloudSuccess(null);

    try {
      if (activeSavedId && analysis) {
        await updateSavedAnalysisAi({
          analysisId: activeSavedId,
          businessQuestion,
          analysis,
        });
        setCloudSuccess('Saved analysis updated in Firestore.');
      } else {
        const newId = await saveNewAnalysis({
          user,
          profile,
          analysis,
          businessQuestion,
        });
        setActiveSavedId(newId);
        setCloudSuccess('Analysis saved to your account.');
      }
    } catch (err) {
      setCloudError(formatFirestoreQuotaOrError(err));
    } finally {
      setSavingCloud(false);
    }
  }, [user, profile, activeSavedId, analysis, businessQuestion]);

  const handleLoadSavedRecord = useCallback(
    (record: SavedAnalysisRecord) => {
      if (aiAbortRef.current) {
        aiAbortRef.current.abort();
        aiAbortRef.current = null;
      }
      setParsing(false);
      setParseError(null);
      setPendingWorkbook(null);
      setAiLoading(false);
      setAiError(null);
      setCloudError(null);
      setCloudSuccess(null);
      setProfile(record.profile);
      setAnalysis(record.analysis);
      setBusinessQuestion(record.businessQuestion);
      setActiveSavedId(record.id);
      setActiveTab('overview');
    },
    [],
  );

  const handleDeleteSavedRecord = useCallback(
    async (recordId: string) => {
      setCloudError(null);
      setCloudSuccess(null);
      try {
        await deleteSavedAnalysis(recordId);
        if (activeSavedId === recordId) {
          setActiveSavedId(null);
        }
      } catch (err) {
        setCloudError(formatFirestoreQuotaOrError(err));
      }
    },
    [activeSavedId],
  );

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) {
        void handleFileUpload(file);
      }
    },
    [handleFileUpload],
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900">
      {/* Left Workspace Sidebar */}
      <aside className="w-full lg:w-[276px] lg:min-h-screen shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-blue-700 text-white flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-slate-900 leading-tight">
              Data Analytics Advisor
            </h1>
            <p className="text-[11px] text-slate-500">
              Deterministic profiler &amp; AI plan
            </p>
          </div>
        </div>

        <div className="p-4 space-y-5 flex-1 overflow-y-auto">
          {/* File Upload Dropzone */}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Upload Dataset
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f);
                e.target.value = '';
              }}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border border-dashed rounded-md p-4 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/70'
                  : 'border-slate-300 hover:border-slate-400 bg-slate-50/60'
              }`}
            >
              <Upload className="w-5 h-5 text-slate-500 mx-auto mb-1.5" />
              <div className="text-xs font-medium text-slate-800">
                Drop CSV or Excel file
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                .csv, .xlsx, .xls up to 20 MB
              </div>
            </div>
          </div>

          {/* Built-in Samples */}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Built-in Samples
            </div>
            <div className="space-y-2">
              {BUILT_IN_SAMPLES.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => handleLoadSample(sample.id)}
                  className="w-full text-left border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-md px-3 py-2.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Database className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span className="truncate">{sample.label}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    {sample.summaryHint}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Optional Business Question Box */}
          <div>
            <label
              htmlFor="business-question"
              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
            >
              What business question do you have?
            </label>
            <textarea
              id="business-question"
              rows={3}
              maxLength={1000}
              value={businessQuestion}
              onChange={(e) => setBusinessQuestion(e.target.value)}
              placeholder="Optional: e.g., Which factors most strongly drive returns or churn?"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600 resize-y"
            />
            <button
              type="button"
              disabled={!profile || parsing || aiLoading}
              onClick={() => {
                if (profile) void triggerAiAnalysis(profile, businessQuestion);
              }}
              className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded bg-blue-700 text-white hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-400 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              {aiLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Analyzing with Gemini...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {analysis ? 'Re-run AI Advisor' : 'Run AI Advisor'}
                </>
              )}
            </button>
            <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">
              Profiling runs locally in your browser. Names, emails, phone numbers, and ID values are masked before sending summaries to Gemini.
            </p>
          </div>

          {/* Saved Analyses History (Firebase Firestore) */}
          <div className="pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <History className="w-3.5 h-3.5" />
                Saved Analyses
              </div>
              {user && (
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {savedAnalyses.length}
                </span>
              )}
            </div>

            {!user ? (
              <div className="space-y-2.5">
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Sign in with Google to save dataset profiles and AI recommendations across sessions.
                </p>
                <button
                  type="button"
                  disabled={!authReady || signingIn}
                  onClick={() => void signInWithGoogle()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  {!authReady || signingIn ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5" />
                  )}
                  {signingIn ? 'Signing in...' : 'Sign in with Google'}
                </button>
              </div>
            ) : !user.emailVerified ? (
              <p className="text-[11px] text-amber-700 leading-relaxed">
                Signed in as {user.email || 'user'}, but cloud saves require a verified email address.
              </p>
            ) : savedAnalyses.length === 0 ? (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                No saved analyses yet. Run an analysis and click Save Analysis to store it here.
              </p>
            ) : (
              <div className="space-y-1.5">
                {savedAnalyses.map((item) => {
                  const selected = activeSavedId === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => handleLoadSavedRecord(item)}
                      className={`group flex items-start justify-between gap-2 border rounded-md px-2.5 py-2 cursor-pointer transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50/70'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-medium text-slate-800 truncate">
                          {item.fileName}
                          {item.sheetName ? ` (${item.sheetName})` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                          {item.rowCount.toLocaleString()} × {item.columnCount}
                          {item.hasAiAnalysis ? ' · AI ready' : ' · Profile only'}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete ${item.fileName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteSavedRecord(item.id);
                        }}
                        className="p-1 text-slate-400 hover:text-red-600 rounded shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 truncate min-w-0">
            <span className="font-medium text-slate-800">Workspace</span>
            {profile ? (
              <>
                <span className="mx-1.5 text-slate-300">/</span>
                <span className="font-mono font-semibold text-slate-900">
                  {profile.fileName}
                </span>
                {profile.sheetName && (
                  <>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span>{profile.sheetName}</span>
                  </>
                )}
                <span className="mx-1.5 text-slate-300">·</span>
                <span className="font-mono tabular-nums">
                  {profile.rowCount.toLocaleString()} rows ·{' '}
                  {profile.columnCount.toLocaleString()} cols
                </span>
              </>
            ) : (
              <>
                <span className="mx-1.5 text-slate-300">/</span>
                <span>No dataset loaded</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {profile && user && (
              <button
                type="button"
                disabled={savingCloud}
                onClick={() => void handleSaveToCloud()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {savingCloud ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : activeSavedId ? (
                  <BookmarkCheck className="w-3.5 h-3.5" />
                ) : (
                  <BookmarkPlus className="w-3.5 h-3.5" />
                )}
                {activeSavedId ? 'Update Saved' : 'Save Analysis'}
              </button>
            )}

            {profile && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    downloadMarkdownReport(profile, analysis, businessQuestion)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Report (.md)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadJsonReport(profile, analysis, businessQuestion)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export (.json)
                </button>
              </>
            )}

            {user ? (
              <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
                <span
                  className="text-xs text-slate-600 max-w-[160px] truncate hidden sm:inline"
                  title={user.email ?? undefined}
                >
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!authReady || signingIn}
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                {!authReady || signingIn ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LogIn className="w-3.5 h-3.5" />
                )}
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            )}
          </div>
        </header>

        {/* Tab Navigation */}
        {profile && (
          <nav
            aria-label="Analytics sections"
            className="bg-white border-b border-slate-200 px-6 flex items-center gap-1 overflow-x-auto"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-700 text-blue-700 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'quality' && profile.qualityFlags.length > 0 && (
                    <span className="ml-1.5 font-mono tabular-nums text-[11px] text-slate-400">
                      ({profile.qualityFlags.length})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Workspace Viewport */}
        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {/* Cloud / Auth feedback banners */}
          {(authError || cloudError) && (
            <div className="mb-4 border border-red-200 bg-white rounded-md px-4 py-3 flex items-start justify-between gap-3 text-xs text-red-700">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError || cloudError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setCloudError(null);
                }}
                className="text-slate-500 hover:text-slate-800 font-medium shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {cloudSuccess && (
            <div className="mb-4 border border-emerald-200 bg-emerald-50/70 rounded-md px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{cloudSuccess}</span>
              </div>
              <button
                type="button"
                onClick={() => setCloudSuccess(null)}
                className="text-emerald-700 hover:underline font-medium shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Parsing Indicator */}
          {parsing && (
            <div className="border border-slate-200 bg-white rounded-md p-8 text-center">
              <Loader2 className="w-6 h-6 text-blue-700 animate-spin mx-auto mb-2.5" />
              <div className="text-sm font-semibold text-slate-900">
                Processing Dataset
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {parseStage || 'Parsing rows and computing statistics...'}
              </p>
            </div>
          )}

          {/* Parse Error Alert */}
          {!parsing && parseError && (
            <div className="border border-red-200 bg-white rounded-md p-6 mb-6">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Unable to Load Dataset
                  </h2>
                  <p className="text-xs text-red-700 mt-1">{parseError}</p>
                </div>
              </div>
            </div>
          )}

          {/* Multi-Sheet Excel Selector */}
          {!parsing && pendingWorkbook && (
            <div className="border border-slate-200 bg-white rounded-md p-6 max-w-xl mx-auto">
              <div className="flex items-center gap-2.5 mb-2">
                <FileSpreadsheet className="w-5 h-5 text-blue-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Choose Worksheet to Analyze
                </h2>
              </div>
              <p className="text-xs text-slate-600 mb-4">
                <span className="font-mono font-medium text-slate-800">
                  {pendingWorkbook.fileName}
                </span>{' '}
                contains {pendingWorkbook.sheetNames.length} worksheets. Select one to profile:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {pendingWorkbook.sheetNames.map((sheet) => (
                  <button
                    key={sheet}
                    type="button"
                    onClick={() => handleSelectSheet(sheet)}
                    className="flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-md cursor-pointer text-left"
                  >
                    <span className="truncate">{sheet}</span>
                    <span className="text-[11px] text-blue-700 ml-2 shrink-0">
                      Profile
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Empty State */}
          {!parsing && !pendingWorkbook && !profile && (
            <div className="border border-slate-200 bg-white rounded-md p-8 lg:p-10 max-w-3xl mx-auto mt-4">
              <div className="max-w-xl">
                <h2 className="text-lg font-semibold text-slate-900">
                  Upload any dataset for profiling and tailored analytics advice
                </h2>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  Drop a CSV or Excel workbook (.csv, .xlsx, .xls up to 20 MB) to compute exact column types, distributions, missingness, correlations, and quality risks in your browser—followed by schema-grounded Gemini modeling and statistical recommendations.
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Choose CSV or Excel File
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSample(BUILT_IN_SAMPLES[0].id)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    Try {BUILT_IN_SAMPLES[0].label}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSample(BUILT_IN_SAMPLES[1].id)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    Try {BUILT_IN_SAMPLES[1].label}
                  </button>
                </div>

                <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Detects numbers &amp; dates stored as text, blanks, NA, null, and ?
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Masks names, emails, phones, and IDs before AI analysis
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Sign in with Google to save &amp; revisit analyses in Firestore
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Active Tab Panels */}
          {!parsing && profile && (
            <>
              {activeTab === 'overview' && (
                <OverviewTab
                  profile={profile}
                  analysis={analysis}
                  aiLoading={aiLoading}
                  aiError={aiError}
                  onRunAi={() => void triggerAiAnalysis(profile, businessQuestion)}
                  onSelectTab={(t) => setActiveTab(t)}
                />
              )}
              {activeTab === 'columns' && <ColumnProfileTab profile={profile} />}
              {activeTab === 'quality' && (
                <DataQualityTab flags={profile.qualityFlags} />
              )}
              {activeTab === 'objectives' && (
                <ObjectivesTab
                  analysis={analysis}
                  aiLoading={aiLoading}
                  aiError={aiError}
                  onRunAi={() => void triggerAiAnalysis(profile, businessQuestion)}
                />
              )}
              {activeTab === 'statistics' && (
                <StatisticalTechniquesTab
                  analysis={analysis}
                  aiLoading={aiLoading}
                  aiError={aiError}
                  onRunAi={() => void triggerAiAnalysis(profile, businessQuestion)}
                />
              )}
              {activeTab === 'insights' && (
                <BusinessInsightsTab
                  analysis={analysis}
                  aiLoading={aiLoading}
                  aiError={aiError}
                  onRunAi={() => void triggerAiAnalysis(profile, businessQuestion)}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
