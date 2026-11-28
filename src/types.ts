export type AppLanguage = 'ar' | 'en';
export type AppTheme = 'light' | 'dark';

export type ViewId =
  | 'today'
  | 'tasks'
  | 'habits'
  | 'focus'
  | 'prayer'
  | 'wellness'
  | 'notes'
  | 'ai'
  | 'settings';

export type TaskPriority = 'low' | 'medium' | 'high';

export interface SyncableMeta {
  id: string;
  updatedAt: number;
  deletedAt: number | null;
  rev: number;
  fieldUpdatedAt: Record<string, number>;
}

export interface Task extends SyncableMeta {
  title: string;
  completed: boolean;
  priority: TaskPriority;
  dueDate: string | null; // YYYY-MM-DD
  category: string;
  createdAt: number;
}

export interface Habit extends SyncableMeta {
  title: string;
  targetPerDay: number;
  completions: Record<string, number>; // YYYY-MM-DD -> count
  createdAt: number;
}

export interface Reminder extends SyncableMeta {
  title: string;
  triggerAt: number; // epoch ms
  notified: boolean;
  repeat: 'none' | 'daily' | 'weekly';
  createdAt: number;
}

export interface Note extends SyncableMeta {
  title: string;
  content: string;
  pinned: boolean;
  createdAt: number;
}

export interface WaterLog extends SyncableMeta {
  date: string; // YYYY-MM-DD
  amountMl: number;
}

export interface SleepLog extends SyncableMeta {
  date: string; // YYYY-MM-DD
  bedTime: string; // HH:mm
  wakeTime: string; // HH:mm
  durationHours: number;
  quality: 1 | 2 | 3 | 4 | 5;
}

export interface PrayerLog extends SyncableMeta {
  date: string; // YYYY-MM-DD
  completed: {
    fajr: boolean;
    dhuhr: boolean;
    asr: boolean;
    maghrib: boolean;
    isha: boolean;
  };
}

export interface PomodoroSession extends SyncableMeta {
  mode: 'focus' | 'shortBreak' | 'longBreak';
  durationMinutes: number;
  taskId: string | null;
  taskTitle: string | null;
  completedAt: number;
}

export interface AiActionResult {
  type:
    | 'add_task'
    | 'toggle_task'
    | 'add_habit'
    | 'add_reminder'
    | 'add_note'
    | 'log_water'
    | 'log_sleep';
  summary: string;
  payload: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actions?: AiActionResult[];
  createdAt: number;
}

export type PrayerMethod = 'egypt' | 'umm_al_qura' | 'mwl' | 'isna';

export interface UserSettings extends SyncableMeta {
  id: 'user_settings';
  displayName: string;
  language: AppLanguage;
  theme: AppTheme;
  waterGoalMl: number;
  sleepGoalHours: number;
  pomodoroFocusMin: number;
  pomodoroBreakMin: number;
  prayerCity: string;
  prayerLat: number;
  prayerLng: number;
  prayerMethod: PrayerMethod;
  notificationsEnabled: boolean;
  workspaceId: string;
  lastSyncedRev: number;
  lastSyncedAt: number | null;
  hasAvatarBlob: boolean;
}

export type EntityCollection =
  | 'tasks'
  | 'habits'
  | 'reminders'
  | 'notes'
  | 'waterLogs'
  | 'sleepLogs'
  | 'prayerLogs'
  | 'pomodoroSessions'
  | 'settings';

export interface SyncOperation {
  opId: string;
  entity: EntityCollection;
  recordId: string;
  record: SyncableMeta & Record<string, unknown>;
  queuedAt: number;
}

export interface SyncConflict {
  id: string;
  entity: EntityCollection;
  recordId: string;
  field: string;
  localValue: unknown;
  remoteValue: unknown;
  localUpdatedAt: number;
  remoteUpdatedAt: number;
  localRecord: SyncableMeta & Record<string, unknown>;
  remoteRecord: SyncableMeta & Record<string, unknown>;
}

export interface BackupPayload {
  schemaVersion: 2;
  exportedAt: number;
  tasks: Task[];
  habits: Habit[];
  reminders: Reminder[];
  notes: Note[];
  waterLogs: WaterLog[];
  sleepLogs: SleepLog[];
  prayerLogs: PrayerLog[];
  pomodoroSessions: PomodoroSession[];
  settings: UserSettings;
}
