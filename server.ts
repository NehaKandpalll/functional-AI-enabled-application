import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AnalyzeRequestPayload } from './src/types/analytics.ts';
import { runGeminiDatasetAnalysis } from './src/server/geminiAdvisor.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProd =
  process.env.NODE_ENV === 'production' ||
  (process.env.npm_lifecycle_event === 'start' &&
    fs.existsSync(path.resolve(__dirname, 'dist')));
const PORT = isProd ? Number(process.env.PORT) || 3000 : 3000;

function validatePayload(body: unknown): {
  valid: boolean;
  error?: string;
  payload?: AnalyzeRequestPayload;
} {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }
  const candidate = body as Partial<AnalyzeRequestPayload>;
  if (typeof candidate.fileName !== 'string' || !candidate.fileName.trim()) {
    return { valid: false, error: 'Missing fileName in analysis request.' };
  }
  if (
    typeof candidate.rowCount !== 'number' ||
    !Number.isFinite(candidate.rowCount) ||
    candidate.rowCount <= 0
  ) {
    return { valid: false, error: 'Dataset rowCount must be a positive number.' };
  }
  if (!Array.isArray(candidate.columns) || candidate.columns.length === 0) {
    return { valid: false, error: 'Dataset columns profile is required.' };
  }
  if (candidate.columns.length > 500) {
    return {
      valid: false,
      error: 'Too many columns (>500) for summary analysis.',
    };
  }
  for (const col of candidate.columns) {
    if (!col || typeof col.name !== 'string' || !col.name.trim()) {
      return { valid: false, error: 'Every column entry must have a valid name.' };
    }
  }
  if (
    candidate.businessQuestion !== undefined &&
    typeof candidate.businessQuestion !== 'string'
  ) {
    return { valid: false, error: 'businessQuestion must be a string.' };
  }
  if (candidate.businessQuestion && candidate.businessQuestion.length > 1000) {
    return {
      valid: false,
      error: 'Business question must be 1,000 characters or fewer.',
    };
  }

  const sanitized: AnalyzeRequestPayload = {
    fileName: candidate.fileName.slice(0, 200),
    sheetName:
      typeof candidate.sheetName === 'string'
        ? candidate.sheetName.slice(0, 120)
        : undefined,
    rowCount: candidate.rowCount,
    columnCount:
      typeof candidate.columnCount === 'number'
        ? candidate.columnCount
        : candidate.columns.length,
    duplicateRowCount:
      typeof candidate.duplicateRowCount === 'number'
        ? candidate.duplicateRowCount
        : 0,
    businessQuestion: candidate.businessQuestion?.trim() || undefined,
    columns: candidate.columns,
    highCorrelationPairs: Array.isArray(candidate.highCorrelationPairs)
      ? candidate.highCorrelationPairs.slice(0, 60)
      : [],
    qualityFlags: Array.isArray(candidate.qualityFlags)
      ? candidate.qualityFlags.slice(0, 50)
      : [],
    maskedSampleRows: Array.isArray(candidate.maskedSampleRows)
      ? candidate.maskedSampleRows.slice(0, 10)
      : [],
  };

  return { valid: true, payload: sanitized };
}

async function startServer() {
  const app = express();
  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze', async (req: Request, res: Response) => {
    const check = validatePayload(req.body);
    if (!check.valid || !check.payload) {
      res.status(400).json({ error: check.error ?? 'Invalid request payload.' });
      return;
    }

    try {
      const result = await runGeminiDatasetAnalysis(check.payload);
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to generate AI analytics recommendations.';
      const lower = message.toLowerCase();
      let status = 502;
      if (lower.includes('429') || lower.includes('rate limit') || lower.includes('quota')) {
        status = 429;
      } else if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
        status = 503;
      } else if (lower.includes('timed out') || lower.includes('timeout')) {
        status = 504;
      } else if (lower.includes('not configured')) {
        status = 500;
      }
      res.status(status).json({ error: message });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build artifacts not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
