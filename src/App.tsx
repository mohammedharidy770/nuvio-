import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Compass,
  Droplets,
  Flame,
  LayoutDashboard,
  Menu,
  MessageSquare,
  NotebookPen,
  Plus,
  Settings,
  Timer,
  X,
} from 'lucide-react';
import type {
  AiActionResult,
  ChatMessage,
  Habit,
  Note,
  PomodoroSession,
  PrayerLog,
  Reminder,
  SleepLog,
  SyncConflict,
  Task,
  TaskPriority,
  UserSettings,
  ViewId,
  WaterLog,
} from './types';
import {
  appendChatMessage,
  clearAllUserData,
  clearAvatarBlob,
  clearChatHistory,
  createDefaultSettings,
  getAvatarBlob,
  getChatHistory,
  getOutboxCount,
  getSettings,
  listActiveRecords,
  putEntityRecord,
  runDeltaSync,
  saveAvatarBlob,
  saveSettings,
  seedInitialDemoIfEmpty,
  softDeleteEntityRecord,
  todayKey,
} from './lib/db';
import { t } from './lib/i18n';
import { clampString, isValidPriority, safeId } from './lib/security';
import { playSoftChime, showAppNotification } from './lib/notifications';
import { TodayView } from './views/TodayView';
import { TasksView } from './views/TasksView';
import { HabitsView } from './views/HabitsView';
import { FocusView } from './views/FocusView';
import { PrayerView } from './views/PrayerView';
import { WellnessView } from './views/WellnessView';
import { NotesView } from './views/NotesView';
import { AiAssistantView } from './views/AiAssistantView';
import { SettingsSyncView } from './views/SettingsSyncView';
import { ConfirmModal } from './components/ConfirmModal';
import { ConflictModal } from './components/ConflictModal';
import { QuickAddModal } from './components/QuickAddModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

const VALID_VIEWS: ViewId[] = [
  'today',
  'tasks',
  'habits',
  'focus',
  'prayer',
  'wellness',
  'notes',
  'ai',
  'settings',
];

function getInitialViewFromUrl(): ViewId {
  if (typeof window === 'undefined') return 'today';
  const param = new URLSearchParams(window.location.search).get('view') as ViewId | null;
  if (param && VALID_VIEWS.includes(param)) return param;
  return 'today';
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewId>(getInitialViewFromUrl);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<UserSettings>(createDefaultSettings);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [waterLogs, setWaterLogs] = useState<WaterLog[]>([]);
  const [sleepLogs, setSleepLogs] = useState<SleepLog[]>([]);
  const [prayerLogs, setPrayerLogs] = useState<PrayerLog[]>([]);
  const [pomodoroSessions, setPomodoroSessions] = useState<PomodoroSession[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarBytes, setAvatarBytes] = useState<number | null>(null);
  const [pendingOps, setPendingOps] = useState(0);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);

  const loadAllState = useCallback(async () => {
    await seedInitialDemoIfEmpty();
    const [
      loadedSettings,
      loadedTasks,
      loadedHabits,
      loadedReminders,
      loadedNotes,
      loadedWater,
      loadedSleep,
      loadedPrayers,
      loadedPomodoro,
      loadedChat,
      outbox,
      avatarBlob,
    ] = await Promise.all([
      getSettings(),
      listActiveRecords<Task>('tasks'),
      listActiveRecords<Habit>('habits'),
      listActiveRecords<Reminder>('reminders'),
      listActiveRecords<Note>('notes'),
      listActiveRecords<WaterLog>('waterLogs'),
      listActiveRecords<SleepLog>('sleepLogs'),
      listActiveRecords<PrayerLog>('prayerLogs'),
      listActiveRecords<PomodoroSession>('pomodoroSessions'),
      getChatHistory(),
      getOutboxCount(),
      getAvatarBlob(),
    ]);

    setSettings(loadedSettings);
    setTasks(loadedTasks);
    setHabits(loadedHabits);
    setReminders(loadedReminders);
    setNotes(loadedNotes);
    setWaterLogs(loadedWater);
    setSleepLogs(loadedSleep);
    setPrayerLogs(loadedPrayers);
    setPomodoroSessions(loadedPomodoro);
    setMessages(loadedChat);
    setPendingOps(outbox);

    setAvatarUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return avatarBlob ? URL.createObjectURL(avatarBlob.blob) : null;
    });
    setAvatarBytes(avatarBlob ? avatarBlob.blob.size : null);
  }, []);

  useEffect(() => {
    void loadAllState().finally(() => setLoading(false));
  }, [loadAllState]);

  // Sync theme + RTL/LTR direction on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', settings.theme === 'dark');
    root.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
    root.lang = settings.language;
  }, [settings.theme, settings.language]);

  // Keep single SPA URL synced (?view=...) without duplicate HTML pages
  const navigateTo = useCallback((nextView: ViewId) => {
    setView(nextView);
    setMobileMenuOpen(false);
    const url = new URL(window.location.href);
    if (nextView === 'today') {
      url.searchParams.delete('view');
    } else {
      url.searchParams.set('view', nextView);
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  const refreshOutboxCount = useCallback(async () => {
    setPendingOps(await getOutboxCount());
  }, []);

  // Due-reminder check loop using Service Worker showNotification + chime
  useEffect(() => {
    const checkDue = async () => {
      const now = Date.now();
      for (const rem of reminders) {
        if (!rem.notified && rem.triggerAt <= now) {
          await showAppNotification('Nuvio', rem.title, `rem-${rem.id}`);
          playSoftChime();
          let nextTrigger = rem.triggerAt;
          let nextNotified = true;
          if (rem.repeat === 'daily') {
            nextTrigger += 24 * 60 * 60 * 1000;
            nextNotified = false;
          } else if (rem.repeat === 'weekly') {
            nextTrigger += 7 * 24 * 60 * 60 * 1000;
            nextNotified = false;
          }
          const updated = await putEntityRecord(
            'reminders',
            { ...rem, notified: nextNotified, triggerAt: nextTrigger },
            ['notified', 'triggerAt']
          );
          setReminders((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          await refreshOutboxCount();
        }
      }
    };
    const interval = window.setInterval(() => void checkDue(), 15_000);
    return () => window.clearInterval(interval);
  }, [reminders, refreshOutboxCount]);

  // ---------- Domain Mutations ----------
  const handleAddTask = useCallback(
    async (title: string, priority: TaskPriority, dueDate: string | null) => {
      const now = Date.now();
      const created = await putEntityRecord<Task>(
        'tasks',
        {
          id: safeId(),
          title: clampString(title, 200),
          completed: false,
          priority,
          dueDate,
          category: settings.language === 'ar' ? 'عام' : 'General',
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          rev: 0,
          fieldUpdatedAt: {},
        },
        ['title', 'completed', 'priority', 'dueDate', 'category', 'createdAt']
      );
      setTasks((prev) => [created, ...prev]);
      await refreshOutboxCount();
    },
    [settings.language, refreshOutboxCount]
  );

  const handleToggleTask = useCallback(
    async (task: Task) => {
      const updated = await putEntityRecord(
        'tasks',
        { ...task, completed: !task.completed },
        ['completed']
      );
      setTasks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleDeleteTask = useCallback(
    async (task: Task) => {
      await softDeleteEntityRecord('tasks', task.id);
      setTasks((prev) => prev.filter((item) => item.id !== task.id));
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleAddHabit = useCallback(
    async (title: string, targetPerDay = 1) => {
      const now = Date.now();
      const created = await putEntityRecord<Habit>(
        'habits',
        {
          id: safeId(),
          title: clampString(title, 140),
          targetPerDay,
          completions: {},
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          rev: 0,
          fieldUpdatedAt: {},
        },
        ['title', 'targetPerDay', 'completions', 'createdAt']
      );
      setHabits((prev) => [created, ...prev]);
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleToggleHabitDay = useCallback(
    async (habit: Habit, dateKey = todayKey()) => {
      const current = habit.completions[dateKey] || 0;
      const nextCount = current >= habit.targetPerDay ? 0 : habit.targetPerDay;
      const nextCompletions = { ...habit.completions, [dateKey]: nextCount };
      const updated = await putEntityRecord(
        'habits',
        { ...habit, completions: nextCompletions },
        ['completions']
      );
      setHabits((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleDeleteHabit = useCallback(
    async (habit: Habit) => {
      await softDeleteEntityRecord('habits', habit.id);
      setHabits((prev) => prev.filter((h) => h.id !== habit.id));
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleAddReminder = useCallback(
    async (title: string, triggerAt: number, repeat: Reminder['repeat']) => {
      const now = Date.now();
      const created = await putEntityRecord<Reminder>(
        'reminders',
        {
          id: safeId(),
          title: clampString(title, 200),
          triggerAt,
          notified: false,
          repeat,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          rev: 0,
          fieldUpdatedAt: {},
        },
        ['title', 'triggerAt', 'notified', 'repeat', 'createdAt']
      );
      setReminders((prev) => [...prev, created]);
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleDeleteReminder = useCallback(
    async (reminder: Reminder) => {
      await softDeleteEntityRecord('reminders', reminder.id);
      setReminders((prev) => prev.filter((r) => r.id !== reminder.id));
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleAddWater = useCallback(
    async (amountMl: number) => {
      const today = todayKey();
      const existing = waterLogs.find((w) => w.date === today);
      const now = Date.now();
      if (existing) {
        const updated = await putEntityRecord(
          'waterLogs',
          { ...existing, amountMl: Math.max(0, existing.amountMl + amountMl) },
          ['amountMl']
        );
        setWaterLogs((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      } else {
        const created = await putEntityRecord<WaterLog>(
          'waterLogs',
          {
            id: `water-${today}`,
            date: today,
            amountMl: Math.max(0, amountMl),
            updatedAt: now,
            deletedAt: null,
            rev: 0,
            fieldUpdatedAt: {},
          },
          ['date', 'amountMl']
        );
        setWaterLogs((prev) => [...prev, created]);
      }
      await refreshOutboxCount();
    },
    [waterLogs, refreshOutboxCount]
  );

  const handleSaveSleep = useCallback(
    async (
      date: string,
      bedTime: string,
      wakeTime: string,
      durationHours: number,
      quality: 1 | 2 | 3 | 4 | 5
    ) => {
      const existing = sleepLogs.find((s) => s.date === date);
      const now = Date.now();
      const record: SleepLog = existing
        ? { ...existing, bedTime, wakeTime, durationHours, quality }
        : {
            id: `sleep-${date}`,
            date,
            bedTime,
            wakeTime,
            durationHours,
            quality,
            updatedAt: now,
            deletedAt: null,
            rev: 0,
            fieldUpdatedAt: {},
          };
      const saved = await putEntityRecord('sleepLogs', record, [
        'date',
        'bedTime',
        'wakeTime',
        'durationHours',
        'quality',
      ]);
      setSleepLogs((prev) => {
        const without = prev.filter((s) => s.id !== saved.id);
        return [...without, saved];
      });
      await refreshOutboxCount();
    },
    [sleepLogs, refreshOutboxCount]
  );

  const handleTogglePrayer = useCallback(
    async (prayer: keyof PrayerLog['completed']) => {
      const today = todayKey();
      const existing = prayerLogs.find((p) => p.date === today);
      const now = Date.now();
      const baseCompleted = existing?.completed || {
        fajr: false,
        dhuhr: false,
        asr: false,
        maghrib: false,
        isha: false,
      };
      const nextCompleted = { ...baseCompleted, [prayer]: !baseCompleted[prayer] };
      const saved = await putEntityRecord<PrayerLog>(
        'prayerLogs',
        existing
          ? { ...existing, completed: nextCompleted }
          : {
              id: `prayer-${today}`,
              date: today,
              completed: nextCompleted,
              updatedAt: now,
              deletedAt: null,
              rev: 0,
              fieldUpdatedAt: {},
            },
        ['date', 'completed']
      );
      setPrayerLogs((prev) => [...prev.filter((p) => p.id !== saved.id), saved]);
      await refreshOutboxCount();
    },
    [prayerLogs, refreshOutboxCount]
  );

  const handleCompletePomodoro = useCallback(
    async (mode: PomodoroSession['mode'], durationMinutes: number, task: Task | null) => {
      const now = Date.now();
      const saved = await putEntityRecord<PomodoroSession>(
        'pomodoroSessions',
        {
          id: safeId(),
          mode,
          durationMinutes,
          taskId: task?.id || null,
          taskTitle: task?.title || null,
          completedAt: now,
          updatedAt: now,
          deletedAt: null,
          rev: 0,
          fieldUpdatedAt: {},
        },
        ['mode', 'durationMinutes', 'taskId', 'taskTitle', 'completedAt']
      );
      setPomodoroSessions((prev) => [...prev, saved]);
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleCreateNote = useCallback(
    async (title = '', content = ''): Promise<Note> => {
      const now = Date.now();
      const created = await putEntityRecord<Note>(
        'notes',
        {
          id: safeId(),
          title: clampString(title, 180),
          content: clampString(content, 20000),
          pinned: false,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          rev: 0,
          fieldUpdatedAt: {},
        },
        ['title', 'content', 'pinned', 'createdAt']
      );
      setNotes((prev) => [created, ...prev]);
      await refreshOutboxCount();
      return created;
    },
    [refreshOutboxCount]
  );

  const handleUpdateNote = useCallback(
    async (note: Note, patch: Partial<Note>, changedKeys: string[]) => {
      const updated = await putEntityRecord('notes', { ...note, ...patch }, changedKeys);
      setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleDeleteNote = useCallback(
    async (note: Note) => {
      await softDeleteEntityRecord('notes', note.id);
      setNotes((prev) => prev.filter((n) => n.id !== note.id));
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  const handleUpdateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      const updated = await saveSettings(patch, true);
      setSettings(updated);
      await refreshOutboxCount();
    },
    [refreshOutboxCount]
  );

  // ---------- Gemini AI Chat with Action Execution ----------
  const handleSendAiMessage = useCallback(
    async (userText: string): Promise<{ reply: string; actions: AiActionResult[] }> => {
      const userMsg: ChatMessage = {
        id: safeId(),
        role: 'user',
        text: userText,
        createdAt: Date.now(),
      };
      await appendChatMessage(userMsg);
      setMessages((prev) => [...prev, userMsg]);

      const today = todayKey();
      const contextSnapshot = {
        displayName: settings.displayName,
        today,
        openTasks: tasks.filter((item) => !item.completed).slice(0, 15).map((item) => ({
          title: item.title,
          priority: item.priority,
          dueDate: item.dueDate,
        })),
        habitsCount: habits.length,
        todayWaterMl: waterLogs.find((w) => w.date === today)?.amountMl ?? 0,
        waterGoalMl: settings.waterGoalMl,
        lastSleepHours: [...sleepLogs].sort((a, b) => b.date.localeCompare(a.date))[0]?.durationHours ?? null,
      };

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userText,
          language: settings.language,
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          context: contextSnapshot,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `AI request failed (${res.status})`);
      }

      const rawActions = Array.isArray(data.actions) ? data.actions : [];
      const executed: AiActionResult[] = [];

      for (const act of rawActions) {
        const name = act?.name;
        const args = (act?.args || {}) as Record<string, unknown>;

        if (name === 'add_task') {
          const tTitle = clampString(args.title, 200);
          if (tTitle) {
            const prio = isValidPriority(args.priority) ? args.priority : 'medium';
            const due = typeof args.dueDate === 'string' ? args.dueDate.slice(0, 10) : today;
            await handleAddTask(tTitle, prio, due);
            executed.push({
              type: 'add_task',
              summary: tTitle,
              payload: args,
            });
          }
        } else if (name === 'toggle_task') {
          const query = clampString(args.taskTitle, 200).toLowerCase();
          const match = tasks.find((tk) => tk.title.toLowerCase().includes(query));
          if (match) {
            const targetCompleted = Boolean(args.completed);
            if (match.completed !== targetCompleted) {
              await handleToggleTask(match);
            }
            executed.push({
              type: 'toggle_task',
              summary: match.title,
              payload: args,
            });
          }
        } else if (name === 'add_habit') {
          const hTitle = clampString(args.title, 140);
          if (hTitle) {
            const target = typeof args.targetPerDay === 'number' ? Math.max(1, Math.min(20, args.targetPerDay)) : 1;
            await handleAddHabit(hTitle, target);
            executed.push({
              type: 'add_habit',
              summary: hTitle,
              payload: args,
            });
          }
        } else if (name === 'add_reminder') {
          const rTitle = clampString(args.title, 200);
          if (rTitle) {
            let triggerMs = Date.now() + 30 * 60 * 1000;
            if (typeof args.triggerAtISO === 'string') {
              const parsed = new Date(args.triggerAtISO).getTime();
              if (!Number.isNaN(parsed)) triggerMs = parsed;
            } else if (typeof args.minutesFromNow === 'number') {
              triggerMs = Date.now() + Math.max(1, args.minutesFromNow) * 60 * 1000;
            }
            const rep =
              args.repeat === 'daily' || args.repeat === 'weekly' ? args.repeat : 'none';
            await handleAddReminder(rTitle, triggerMs, rep);
            executed.push({
              type: 'add_reminder',
              summary: `${rTitle} (${new Date(triggerMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
              payload: args,
            });
          }
        } else if (name === 'add_note') {
          const nTitle = clampString(args.title, 180) || 'Note';
          const nBody = clampString(args.content, 5000);
          await handleCreateNote(nTitle, nBody);
          executed.push({
            type: 'add_note',
            summary: nTitle,
            payload: args,
          });
        } else if (name === 'log_water') {
          const ml = typeof args.amountMl === 'number' ? Math.min(5000, Math.max(50, args.amountMl)) : 250;
          await handleAddWater(ml);
          executed.push({
            type: 'log_water',
            summary: `${ml} ml`,
            payload: args,
          });
        } else if (name === 'log_sleep') {
          const hrs = typeof args.hours === 'number' ? Math.min(24, Math.max(0.5, args.hours)) : 8;
          const qual =
            typeof args.quality === 'number' && args.quality >= 1 && args.quality <= 5
              ? (Math.round(args.quality) as 1 | 2 | 3 | 4 | 5)
              : 4;
          await handleSaveSleep(today, '23:00', '07:00', hrs, qual);
          executed.push({
            type: 'log_sleep',
            summary: `${hrs}h`,
            payload: args,
          });
        }
      }

      const assistantMsg: ChatMessage = {
        id: safeId(),
        role: 'assistant',
        text: typeof data.reply === 'string' ? data.reply : '',
        actions: executed,
        createdAt: Date.now(),
      };
      await appendChatMessage(assistantMsg);
      setMessages((prev) => [...prev, assistantMsg]);
      return { reply: assistantMsg.text, actions: executed };
    },
    [
      settings,
      tasks,
      habits,
      waterLogs,
      sleepLogs,
      messages,
      handleAddTask,
      handleToggleTask,
      handleAddHabit,
      handleAddReminder,
      handleCreateNote,
      handleAddWater,
      handleSaveSleep,
    ]
  );

  const handleClearChat = useCallback(async () => {
    await clearChatHistory();
    setMessages([]);
  }, []);

  const handleUploadAvatarBlob = useCallback(
    async (blob: Blob) => {
      await saveAvatarBlob(blob);
      setAvatarUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
      setAvatarBytes(blob.size);
    },
    []
  );

  const handleRemoveAvatar = useCallback(async () => {
    await clearAvatarBlob();
    setAvatarUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setAvatarBytes(null);
  }, []);

  const handleSyncNow = useCallback(
    async (workspaceId: string) => {
      const res = await runDeltaSync(workspaceId);
      await loadAllState();
      if (res.conflicts.length > 0) {
        setConflicts(res.conflicts);
      }
      return {
        appliedRemote: res.appliedRemote,
        pushedLocal: res.pushedLocal,
        conflictCount: res.conflicts.length,
      };
    },
    [loadAllState]
  );

  const handleResolveConflict = useCallback(
    async (conflict: SyncConflict, choice: 'local' | 'remote') => {
      const chosenVal = choice === 'local' ? conflict.localValue : conflict.remoteValue;
      if (conflict.entity === 'settings') {
        await saveSettings({ [conflict.field]: chosenVal } as Partial<UserSettings>, true);
      } else {
        const record = {
          ...(choice === 'local' ? conflict.localRecord : conflict.remoteRecord),
          [conflict.field]: chosenVal,
        };
        await putEntityRecord(conflict.entity, record, [conflict.field]);
      }
      setConflicts((prev) => prev.slice(1));
      await loadAllState();
    },
    [loadAllState]
  );

  const handleConfirmClearAll = useCallback(async () => {
    await clearAllUserData();
    setClearModalOpen(false);
    await loadAllState();
  }, [loadAllState]);

  const dict = t(settings.language);

  const navItems: Array<{ id: ViewId; label: string; icon: React.ReactNode }> = useMemo(
    () => [
      { id: 'today', label: dict.nav.today, icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'tasks', label: dict.nav.tasks, icon: <CheckSquare className="w-4 h-4" /> },
      { id: 'habits', label: dict.nav.habits, icon: <Flame className="w-4 h-4" /> },
      { id: 'focus', label: dict.nav.focus, icon: <Timer className="w-4 h-4" /> },
      { id: 'prayer', label: dict.nav.prayer, icon: <Compass className="w-4 h-4" /> },
      { id: 'wellness', label: dict.nav.wellness, icon: <Droplets className="w-4 h-4" /> },
      { id: 'notes', label: dict.nav.notes, icon: <NotebookPen className="w-4 h-4" /> },
      { id: 'ai', label: dict.nav.ai, icon: <MessageSquare className="w-4 h-4" /> },
      { id: 'settings', label: dict.nav.settings, icon: <Settings className="w-4 h-4" /> },
    ],
    [dict]
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        Nuvio...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col border-e border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            {dict.brand}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <PWAInstallButton language={settings.language} />
          <button
            type="button"
            onClick={() => navigateTo('settings')}
            className="w-full flex items-center gap-2.5 text-start cursor-pointer"
          >
            <div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex items-center justify-center text-xs font-bold shrink-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={settings.displayName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                settings.displayName.slice(0, 1).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {settings.displayName}
              </div>
              <div className="text-[11px] text-slate-500 truncate font-mono">
                {settings.workspaceId}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white dark:bg-slate-900 h-full flex flex-col border-e border-slate-200 dark:border-slate-800">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
              <span className="text-base font-bold">{dict.brand}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    view === item.id
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        {/* Top Bar Contract: Breadcrumb / Section Title — Primary CTA */}
        <header className="h-14 md:h-16 px-4 md:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="md:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base md:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              {dict.nav[view]}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{dict.quickAdd}</span>
          </button>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-6xl w-full mx-auto">
          {view === 'today' && (
            <TodayView
              language={settings.language}
              settings={settings}
              tasks={tasks}
              habits={habits}
              reminders={reminders}
              waterLogs={waterLogs}
              sleepLogs={sleepLogs}
              pomodoroSessions={pomodoroSessions}
              onToggleTask={handleToggleTask}
              onToggleHabitToday={(h) => void handleToggleHabitDay(h)}
              onAddWater={(ml) => void handleAddWater(ml)}
              onNavigate={navigateTo}
              onOpenQuickAdd={() => setQuickAddOpen(true)}
            />
          )}

          {view === 'tasks' && (
            <TasksView
              language={settings.language}
              tasks={tasks}
              reminders={reminders}
              onAddTask={handleAddTask}
              onToggleTask={handleToggleTask}
              onDeleteTask={handleDeleteTask}
              onAddReminder={handleAddReminder}
              onDeleteReminder={handleDeleteReminder}
            />
          )}

          {view === 'habits' && (
            <HabitsView
              language={settings.language}
              habits={habits}
              onAddHabit={handleAddHabit}
              onToggleHabitDay={handleToggleHabitDay}
              onDeleteHabit={handleDeleteHabit}
            />
          )}

          {view === 'focus' && (
            <FocusView
              language={settings.language}
              settings={settings}
              tasks={tasks}
              sessions={pomodoroSessions}
              onCompleteSession={handleCompletePomodoro}
            />
          )}

          {view === 'prayer' && (
            <PrayerView
              language={settings.language}
              settings={settings}
              prayerLogs={prayerLogs}
              onUpdateLocation={handleUpdateSettings}
              onTogglePrayer={handleTogglePrayer}
            />
          )}

          {view === 'wellness' && (
            <WellnessView
              language={settings.language}
              settings={settings}
              waterLogs={waterLogs}
              sleepLogs={sleepLogs}
              onAddWater={handleAddWater}
              onSaveSleep={handleSaveSleep}
            />
          )}

          {view === 'notes' && (
            <NotesView
              language={settings.language}
              notes={notes}
              onCreateNote={() => handleCreateNote()}
              onUpdateNote={handleUpdateNote}
              onDeleteNote={handleDeleteNote}
            />
          )}

          {view === 'ai' && (
            <AiAssistantView
              language={settings.language}
              messages={messages}
              onSendMessage={handleSendAiMessage}
              onClearChat={handleClearChat}
            />
          )}

          {view === 'settings' && (
            <SettingsSyncView
              language={settings.language}
              settings={settings}
              avatarUrl={avatarUrl}
              avatarBytes={avatarBytes}
              pendingOps={pendingOps}
              onUpdateSettings={handleUpdateSettings}
              onUploadAvatarBlob={handleUploadAvatarBlob}
              onRemoveAvatar={handleRemoveAvatar}
              onSyncNow={handleSyncNow}
              onReloadAll={loadAllState}
              onRequestClearAll={() => setClearModalOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav (<= 15% mobile viewport height) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 h-14 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-5 z-30">
        {(['today', 'tasks', 'habits', 'ai', 'settings'] as ViewId[]).map((id) => {
          const item = navItems.find((n) => n.id === id)!;
          const active = view === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigateTo(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[60px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator language={settings.language} />

      <QuickAddModal
        open={quickAddOpen}
        language={settings.language}
        onClose={() => setQuickAddOpen(false)}
        onAddTask={handleAddTask}
        onAddNote={async (nTitle, nContent) => {
          await handleCreateNote(nTitle, nContent);
        }}
        onAddWater={handleAddWater}
      />

      <ConfirmModal
        open={clearModalOpen}
        title={dict.settings.clearConfirmTitle}
        body={dict.settings.clearConfirmBody}
        confirmLabel={dict.settings.confirmDelete}
        cancelLabel={dict.settings.cancel}
        onConfirm={() => void handleConfirmClearAll()}
        onCancel={() => setClearModalOpen(false)}
      />

      <ConflictModal
        conflicts={conflicts}
        language={settings.language}
        onResolve={(c, choice) => void handleResolveConflict(c, choice)}
        onClose={() => setConflicts([])}
      />
    </div>
  );
}
