import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';

const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const SYNC_DIR = path.resolve(process.cwd(), '.nuvio-sync-data');

if (!fs.existsSync(SYNC_DIR)) {
  fs.mkdirSync(SYNC_DIR, { recursive: true });
}

// ---------- Gemini Client ----------
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// ---------- Rate Limiter ----------
const rateBuckets = new Map<string, number[]>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const history = (rateBuckets.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    history.push(now);
    rateBuckets.set(ip, history);
    next();
  };
}

// ---------- Sync Store (Normalized per-workspace records, no single-blob client overwrite) ----------
interface ServerRecord {
  entity: string;
  recordId: string;
  serverRev: number;
  record: {
    id: string;
    updatedAt: number;
    deletedAt: number | null;
    rev: number;
    fieldUpdatedAt: Record<string, number>;
    [key: string]: unknown;
  };
}

interface WorkspaceStore {
  rev: number;
  records: Record<string, ServerRecord>;
}

const META_FIELDS = new Set(['id', 'updatedAt', 'deletedAt', 'rev', 'fieldUpdatedAt']);

function sanitizeWorkspaceId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{4,48}$/.test(trimmed)) return null;
  return trimmed;
}

function getWorkspacePath(workspaceId: string): string {
  return path.join(SYNC_DIR, `${workspaceId}.json`);
}

function readWorkspace(workspaceId: string): WorkspaceStore {
  const filePath = getWorkspacePath(workspaceId);
  if (!fs.existsSync(filePath)) {
    return { rev: 0, records: {} };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as WorkspaceStore;
  } catch {
    return { rev: 0, records: {} };
  }
}

function writeWorkspace(workspaceId: string, store: WorkspaceStore): void {
  const filePath = getWorkspacePath(workspaceId);
  fs.writeFileSync(filePath, JSON.stringify(store), 'utf-8');
}

function mergeServerRecord(
  existing: ServerRecord['record'] | undefined,
  incoming: ServerRecord['record']
): ServerRecord['record'] {
  if (!existing) return incoming;
  const merged: Record<string, unknown> = { ...existing };
  const eFields = existing.fieldUpdatedAt || {};
  const iFields = incoming.fieldUpdatedAt || {};
  const mergedFields: Record<string, number> = { ...eFields };

  const allKeys = new Set([
    ...Object.keys(existing).filter((k) => !META_FIELDS.has(k)),
    ...Object.keys(incoming).filter((k) => !META_FIELDS.has(k)),
  ]);

  for (const key of allKeys) {
    const eTs = eFields[key] ?? existing.updatedAt ?? 0;
    const iTs = iFields[key] ?? incoming.updatedAt ?? 0;
    if (iTs >= eTs) {
      merged[key] = incoming[key];
      mergedFields[key] = iTs;
    } else {
      merged[key] = existing[key];
      mergedFields[key] = eTs;
    }
  }

  const eDel = existing.deletedAt ?? 0;
  const iDel = incoming.deletedAt ?? 0;
  const maxUpdated = Math.max(existing.updatedAt || 0, incoming.updatedAt || 0);
  let deletedAt: number | null = null;
  if (eDel > 0 || iDel > 0) {
    const latestDel = Math.max(eDel, iDel);
    if (latestDel >= maxUpdated) deletedAt = latestDel;
  }

  return {
    ...(merged as ServerRecord['record']),
    id: existing.id,
    updatedAt: maxUpdated,
    deletedAt,
    rev: Math.max(existing.rev || 0, incoming.rev || 0),
    fieldUpdatedAt: mergedFields,
  };
}

// ---------- Gemini Function Declarations ----------
const nuvioTools: FunctionDeclaration[] = [
  {
    name: 'add_task',
    description: 'Create a new task in the user task list.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Clear task title' },
        priority: {
          type: Type.STRING,
          description: 'Task priority: low, medium, or high',
        },
        dueDate: {
          type: Type.STRING,
          description: 'Optional YYYY-MM-DD due date',
        },
        category: {
          type: Type.STRING,
          description: 'Short category label',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'toggle_task',
    description: 'Mark an existing task as completed or active by matching its title.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        taskTitle: { type: Type.STRING, description: 'Title or partial title of the task' },
        completed: { type: Type.BOOLEAN, description: 'Target completion state' },
      },
      required: ['taskTitle', 'completed'],
    },
  },
  {
    name: 'add_habit',
    description: 'Create a new daily habit to track.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Habit name' },
        targetPerDay: { type: Type.NUMBER, description: 'Daily target count, default 1' },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_reminder',
    description: 'Schedule a reminder for a future ISO timestamp or relative minutes from now.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Reminder message' },
        minutesFromNow: {
          type: Type.NUMBER,
          description: 'Minutes from now if relative time requested',
        },
        triggerAtISO: {
          type: Type.STRING,
          description: 'Optional ISO 8601 timestamp if specific time requested',
        },
        repeat: {
          type: Type.STRING,
          description: 'none, daily, or weekly',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_note',
    description: 'Save a quick note.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Note title' },
        content: { type: Type.STRING, description: 'Note body' },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'log_water',
    description: 'Add water intake in milliliters for today.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amountMl: { type: Type.NUMBER, description: 'Milliliters of water, e.g. 250 or 500' },
      },
      required: ['amountMl'],
    },
  },
  {
    name: 'log_sleep',
    description: 'Log sleep duration in hours and optional quality rating 1-5.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hours: { type: Type.NUMBER, description: 'Total sleep duration in hours' },
        quality: { type: Type.NUMBER, description: 'Sleep quality 1 to 5' },
      },
      required: ['hours'],
    },
  },
];

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  // Security headers middleware (CSP + nosniff + frame protection)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' blob: data:",
        "connect-src 'self' ws: wss:",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'self'",
      ].join('; ')
    );
    next();
  });

  // Incremental Delta Sync Endpoint
  app.post('/api/sync', rateLimit(60, 60_000), (req, res) => {
    const workspaceId = sanitizeWorkspaceId(req.body?.workspaceId);
    if (!workspaceId) {
      res.status(400).json({ error: 'Invalid workspaceId (use 4-48 alphanumeric, _ or - chars).' });
      return;
    }

    const sinceRev = typeof req.body?.sinceRev === 'number' ? Math.max(0, req.body.sinceRev) : 0;
    const ops = Array.isArray(req.body?.ops) ? req.body.ops : [];

    if (ops.length > 500) {
      res.status(400).json({ error: 'Too many operations in a single sync batch (max 500).' });
      return;
    }

    const store = readWorkspace(workspaceId);
    const allowedEntities = new Set([
      'tasks',
      'habits',
      'reminders',
      'notes',
      'waterLogs',
      'sleepLogs',
      'prayerLogs',
      'pomodoroSessions',
      'settings',
    ]);

    for (const rawOp of ops) {
      if (!rawOp || typeof rawOp !== 'object') continue;
      const entity = typeof rawOp.entity === 'string' ? rawOp.entity : '';
      const recordId = typeof rawOp.recordId === 'string' ? rawOp.recordId.slice(0, 80) : '';
      const record = rawOp.record;
      if (!allowedEntities.has(entity) || !recordId || !record || typeof record !== 'object') continue;

      const key = `${entity}:${recordId}`;
      const existing = store.records[key];
      const mergedRecord = mergeServerRecord(existing?.record, record as ServerRecord['record']);
      store.rev += 1;
      store.records[key] = {
        entity,
        recordId,
        serverRev: store.rev,
        record: mergedRecord,
      };
    }

    writeWorkspace(workspaceId, store);

    const deltas = Object.values(store.records)
      .filter((entry) => entry.serverRev > sinceRev)
      .map((entry) => ({
        entity: entry.entity,
        record: entry.record,
      }));

    res.json({
      serverRev: store.rev,
      deltas,
    });
  });

  // Gemini AI Chat Endpoint
  app.post('/api/chat', rateLimit(25, 60_000), async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets to enable Nuvio AI.',
      });
      return;
    }

    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
    if (!rawMessage) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    const lang = req.body?.language === 'en' ? 'en' : 'ar';
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-10)
          .filter((m: unknown) => m && typeof m === 'object')
          .map((m: { role?: unknown; text?: unknown }) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: typeof m.text === 'string' ? m.text.slice(0, 1500) : '' }],
          }))
      : [];

    const contextObj = req.body?.context && typeof req.body.context === 'object' ? req.body.context : {};
    const sanitizedContext = JSON.stringify(contextObj).slice(0, 6000);

    const systemInstruction = [
      'You are Nuvio, a concise, practical personal operating system assistant.',
      lang === 'ar'
        ? 'Respond in natural, clear Arabic unless the user writes in English.'
        : 'Respond in clear, concise English unless the user writes in Arabic.',
      'Use the provided tools whenever the user asks to create tasks, toggle tasks, add habits, schedule reminders, save notes, log water, or log sleep.',
      `Current user context (read-only snapshot): ${sanitizedContext}`,
      `Current server ISO time: ${new Date().toISOString()}`,
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [...history, { role: 'user', parts: [{ text: rawMessage }] }],
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: nuvioTools }],
        },
      });

      const functionCalls = response.functionCalls || [];
      const actions = functionCalls.map((call) => ({
        name: call.name || '',
        args: (call.args || {}) as Record<string, unknown>,
      }));

      let replyText = (response.text || '').trim();
      if (!replyText && actions.length > 0) {
        replyText =
          lang === 'ar'
            ? `تم تنفيذ ${actions.length} إجراء في نظامك بنجاح.`
            : `Executed ${actions.length} action(s) in your workspace.`;
      }

      res.json({
        reply: replyText,
        actions,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gemini request failed';
      const status =
        message.includes('PERMISSION_DENIED') || message.includes('403')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED') || message.includes('429')
            ? 429
            : 500;
      res.status(status).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nuvio server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Nuvio server:', err);
  process.exit(1);
});
