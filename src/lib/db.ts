import { openDB, type DBSchema, type IDBPDatabase, type StoreNames } from 'idb';
import type {
  BackupPayload,
  ChatMessage,
  EntityCollection,
  Habit,
  Note,
  PomodoroSession,
  PrayerLog,
  Reminder,
  SleepLog,
  SyncConflict,
  SyncOperation,
  SyncableMeta,
  Task,
  UserSettings,
  WaterLog,
} from '../types';
import { safeId } from './security';
import { mergeRecordFieldLevel, stampFieldUpdates } from './sync';

interface NuvioDB extends DBSchema {
  tasks: { key: string; value: Task };
  habits: { key: string; value: Habit };
  reminders: { key: string; value: Reminder };
  notes: { key: string; value: Note };
  waterLogs: { key: string; value: WaterLog };
  sleepLogs: { key: string; value: SleepLog };
  prayerLogs: { key: string; value: PrayerLog };
  pomodoroSessions: { key: string; value: PomodoroSession };
  aiMessages: { key: string; value: ChatMessage };
  settings: { key: string; value: UserSettings };
  assets: { key: string; value: { id: string; blob: Blob; mimeType: string; updatedAt: number } };
  syncOutbox: { key: string; value: SyncOperation };
  emergencyBackups: { key: string; value: { id: string; createdAt: number; payload: BackupPayload } };
}

const DB_NAME = 'nuvio-os-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<NuvioDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<NuvioDB>> {
  if (!dbPromise) {
    dbPromise = openDB<NuvioDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const stores: StoreNames<NuvioDB>[] = [
          'tasks',
          'habits',
          'reminders',
          'notes',
          'waterLogs',
          'sleepLogs',
          'prayerLogs',
          'pomodoroSessions',
          'aiMessages',
          'settings',
          'assets',
          'syncOutbox',
          'emergencyBackups',
        ];
        for (const storeName of stores) {
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: storeName === 'syncOutbox' ? 'opId' : 'id' });
          }
        }
      },
    });
  }
  return dbPromise;
}

export function createDefaultSettings(): UserSettings {
  const now = Date.now();
  return {
    id: 'user_settings',
    displayName: 'محمد',
    language: 'ar',
    theme: 'dark',
    waterGoalMl: 2500,
    sleepGoalHours: 8,
    pomodoroFocusMin: 25,
    pomodoroBreakMin: 5,
    prayerCity: 'Cairo',
    prayerLat: 30.0444,
    prayerLng: 31.2357,
    prayerMethod: 'egypt',
    notificationsEnabled: false,
    workspaceId: `nuvio-${safeId().slice(0, 8)}`,
    lastSyncedRev: 0,
    lastSyncedAt: null,
    hasAvatarBlob: false,
    updatedAt: now,
    deletedAt: null,
    rev: 1,
    fieldUpdatedAt: {
      displayName: now,
      language: now,
      theme: now,
      waterGoalMl: now,
      sleepGoalHours: now,
      pomodoroFocusMin: now,
      pomodoroBreakMin: now,
      prayerCity: now,
      prayerLat: now,
      prayerLng: now,
      prayerMethod: now,
    },
  };
}

export function todayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function getSettings(): Promise<UserSettings> {
  const db = await getDb();
  const existing = await db.get('settings', 'user_settings');
  if (existing) return existing;
  const fresh = createDefaultSettings();
  await db.put('settings', fresh);
  return fresh;
}

export async function saveSettings(
  patch: Partial<UserSettings>,
  queueSync = true
): Promise<UserSettings> {
  const db = await getDb();
  const current = await getSettings();
  const changedKeys = Object.keys(patch).filter(
    (k) => k !== 'id' && k !== 'updatedAt' && k !== 'rev' && k !== 'fieldUpdatedAt' && k !== 'deletedAt'
  );
  const updated: UserSettings = stampFieldUpdates(
    { ...current, ...patch, id: 'user_settings' as const },
    changedKeys
  );
  await db.put('settings', updated);
  if (queueSync && changedKeys.length > 0) {
    await enqueueSyncOp('settings', updated.id, updated as unknown as SyncableMeta & Record<string, unknown>);
  }
  return updated;
}

export async function enqueueSyncOp(
  entity: EntityCollection,
  recordId: string,
  record: SyncableMeta & Record<string, unknown>
): Promise<void> {
  const db = await getDb();
  const op: SyncOperation = {
    opId: `${entity}:${recordId}`,
    entity,
    recordId,
    record,
    queuedAt: Date.now(),
  };
  await db.put('syncOutbox', op);
}

export async function getOutboxCount(): Promise<number> {
  const db = await getDb();
  return db.count('syncOutbox');
}

export async function putEntityRecord<T extends SyncableMeta>(
  entity: Exclude<EntityCollection, 'settings'>,
  record: T,
  changedKeys: string[]
): Promise<T> {
  const db = await getDb();
  const stamped = stampFieldUpdates(record, changedKeys);
  await db.put(entity, stamped as never);
  await enqueueSyncOp(entity, stamped.id, stamped as unknown as SyncableMeta & Record<string, unknown>);
  return stamped;
}

export async function softDeleteEntityRecord(
  entity: Exclude<EntityCollection, 'settings'>,
  id: string
): Promise<void> {
  const db = await getDb();
  const existing = (await db.get(entity, id)) as (SyncableMeta & Record<string, unknown>) | undefined;
  if (!existing) return;
  const now = Date.now();
  const deleted = {
    ...existing,
    deletedAt: now,
    updatedAt: now,
    rev: (existing.rev || 0) + 1,
    fieldUpdatedAt: { ...(existing.fieldUpdatedAt || {}), deletedAt: now },
  };
  await db.put(entity, deleted as never);
  await enqueueSyncOp(entity, id, deleted);
}

export async function listActiveRecords<T extends SyncableMeta>(
  entity: Exclude<EntityCollection, 'settings'>
): Promise<T[]> {
  const db = await getDb();
  const all = (await db.getAll(entity)) as unknown as T[];
  return all.filter((item) => !item.deletedAt);
}

export async function saveAvatarBlob(blob: Blob): Promise<void> {
  const db = await getDb();
  await db.put('assets', {
    id: 'user_avatar',
    blob,
    mimeType: blob.type,
    updatedAt: Date.now(),
  });
  await saveSettings({ hasAvatarBlob: true }, false);
}

export async function getAvatarBlob(): Promise<{ blob: Blob; mimeType: string } | null> {
  const db = await getDb();
  const asset = await db.get('assets', 'user_avatar');
  if (!asset) return null;
  return { blob: asset.blob, mimeType: asset.mimeType };
}

export async function clearAvatarBlob(): Promise<void> {
  const db = await getDb();
  await db.delete('assets', 'user_avatar');
  await saveSettings({ hasAvatarBlob: false }, false);
}

export async function getChatHistory(): Promise<ChatMessage[]> {
  const db = await getDb();
  const msgs = await db.getAll('aiMessages');
  return msgs.sort((a, b) => a.createdAt - b.createdAt);
}

export async function appendChatMessage(msg: ChatMessage): Promise<void> {
  const db = await getDb();
  await db.put('aiMessages', msg);
}

export async function clearChatHistory(): Promise<void> {
  const db = await getDb();
  await db.clear('aiMessages');
}

export async function createFullBackup(): Promise<BackupPayload> {
  const db = await getDb();
  const [
    tasks,
    habits,
    reminders,
    notes,
    waterLogs,
    sleepLogs,
    prayerLogs,
    pomodoroSessions,
    settings,
  ] = await Promise.all([
    db.getAll('tasks'),
    db.getAll('habits'),
    db.getAll('reminders'),
    db.getAll('notes'),
    db.getAll('waterLogs'),
    db.getAll('sleepLogs'),
    db.getAll('prayerLogs'),
    db.getAll('pomodoroSessions'),
    getSettings(),
  ]);

  return {
    schemaVersion: 2,
    exportedAt: Date.now(),
    tasks,
    habits,
    reminders,
    notes,
    waterLogs,
    sleepLogs,
    prayerLogs,
    pomodoroSessions,
    settings,
  };
}

export async function saveEmergencySnapshot(): Promise<void> {
  const db = await getDb();
  const payload = await createFullBackup();
  await db.put('emergencyBackups', {
    id: `backup-${Date.now()}`,
    createdAt: Date.now(),
    payload,
  });
}

export async function restoreBackupPayload(payload: BackupPayload): Promise<void> {
  await saveEmergencySnapshot();
  const db = await getDb();
  const collections: Exclude<EntityCollection, 'settings'>[] = [
    'tasks',
    'habits',
    'reminders',
    'notes',
    'waterLogs',
    'sleepLogs',
    'prayerLogs',
    'pomodoroSessions',
  ];
  for (const col of collections) {
    await db.clear(col);
    for (const item of payload[col]) {
      await db.put(col, item as never);
    }
  }
  await db.put('settings', { ...payload.settings, id: 'user_settings' });
}

export async function clearAllUserData(): Promise<void> {
  await saveEmergencySnapshot();
  const db = await getDb();
  const stores: StoreNames<NuvioDB>[] = [
    'tasks',
    'habits',
    'reminders',
    'notes',
    'waterLogs',
    'sleepLogs',
    'prayerLogs',
    'pomodoroSessions',
    'aiMessages',
    'assets',
    'syncOutbox',
  ];
  for (const s of stores) {
    await db.clear(s);
  }
  await db.put('settings', createDefaultSettings());
}

export async function seedInitialDemoIfEmpty(): Promise<void> {
  const db = await getDb();
  const existingTasks = await db.count('tasks');
  const existingNotes = await db.count('notes');
  const existingHabits = await db.count('habits');
  if (existingTasks > 0 || existingNotes > 0 || existingHabits > 0) return;

  const now = Date.now();
  const today = todayKey();
  const fieldStamp = (keys: string[]) =>
    Object.fromEntries(keys.map((k) => [k, now]));

  const initialTasks: Task[] = [
    {
      id: safeId(),
      title: 'مراجعة خطة اليوم وترتيب الأولويات',
      completed: false,
      priority: 'high',
      dueDate: today,
      category: 'العمل',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      rev: 1,
      fieldUpdatedAt: fieldStamp(['title', 'completed', 'priority', 'dueDate', 'category']),
    },
    {
      id: safeId(),
      title: 'جلسة تركيز عميق 25 دقيقة',
      completed: false,
      priority: 'medium',
      dueDate: today,
      category: 'إنتاجية',
      createdAt: now - 1000,
      updatedAt: now - 1000,
      deletedAt: null,
      rev: 1,
      fieldUpdatedAt: fieldStamp(['title', 'completed', 'priority', 'dueDate', 'category']),
    },
  ];

  const initialHabits: Habit[] = [
    {
      id: safeId(),
      title: 'قراءة 15 صفحة',
      targetPerDay: 1,
      completions: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      rev: 1,
      fieldUpdatedAt: fieldStamp(['title', 'targetPerDay', 'completions']),
    },
    {
      id: safeId(),
      title: 'مشي أو تمرين 20 دقيقة',
      targetPerDay: 1,
      completions: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      rev: 1,
      fieldUpdatedAt: fieldStamp(['title', 'targetPerDay', 'completions']),
    },
  ];

  const initialNote: Note = {
    id: safeId(),
    title: 'أفكار سريعة',
    content: 'تنظيم المهام الصباحية والالتزام بشرب الماء بانتظام طوال اليوم.',
    pinned: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    rev: 1,
    fieldUpdatedAt: fieldStamp(['title', 'content', 'pinned']),
  };

  for (const t of initialTasks) await db.put('tasks', t);
  for (const h of initialHabits) await db.put('habits', h);
  await db.put('notes', initialNote);
}

export async function runDeltaSync(workspaceId: string): Promise<{
  appliedRemote: number;
  pushedLocal: number;
  conflicts: SyncConflict[];
  serverRev: number;
}> {
  const db = await getDb();
  const settings = await getSettings();
  const outbox = await db.getAll('syncOutbox');

  const response = await fetch('/api/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workspaceId,
      sinceRev: settings.lastSyncedRev || 0,
      ops: outbox,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Sync failed' }));
    throw new Error(err.error || `Sync failed (${response.status})`);
  }

  const result = (await response.json()) as {
    serverRev: number;
    deltas: Array<{
      entity: EntityCollection;
      record: SyncableMeta & Record<string, unknown>;
    }>;
  };

  if (result.deltas.length > 0) {
    await saveEmergencySnapshot();
  }

  const allConflicts: SyncConflict[] = [];
  for (const delta of result.deltas) {
    if (delta.entity === 'settings') {
      const localSettings = await getSettings();
      const { merged, conflicts } = mergeRecordFieldLevel(
        'settings',
        localSettings as unknown as SyncableMeta & Record<string, unknown>,
        delta.record
      );
      allConflicts.push(...conflicts);
      await db.put('settings', merged as unknown as UserSettings);
    } else {
      const local = (await db.get(delta.entity, delta.record.id)) as
        | (SyncableMeta & Record<string, unknown>)
        | undefined;
      const { merged, conflicts } = mergeRecordFieldLevel(delta.entity, local, delta.record);
      allConflicts.push(...conflicts);
      await db.put(delta.entity, merged as never);
    }
  }

  // Clear acknowledged outbox operations
  for (const op of outbox) {
    await db.delete('syncOutbox', op.opId);
  }

  await saveSettings(
    {
      workspaceId,
      lastSyncedRev: result.serverRev,
      lastSyncedAt: Date.now(),
    },
    false
  );

  return {
    appliedRemote: result.deltas.length,
    pushedLocal: outbox.length,
    conflicts: allConflicts,
    serverRev: result.serverRev,
  };
}
