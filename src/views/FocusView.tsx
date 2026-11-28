import React, { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { AppLanguage, PomodoroSession, Task, UserSettings } from '../types';
import { t } from '../lib/i18n';
import { playSoftChime, showAppNotification } from '../lib/notifications';

interface FocusViewProps {
  language: AppLanguage;
  settings: UserSettings;
  tasks: Task[];
  sessions: PomodoroSession[];
  onCompleteSession: (
    mode: PomodoroSession['mode'],
    durationMinutes: number,
    task: Task | null
  ) => Promise<void>;
}

export const FocusView: React.FC<FocusViewProps> = ({
  language,
  settings,
  tasks,
  sessions,
  onCompleteSession,
}) => {
  const dict = t(language);
  const [mode, setMode] = useState<PomodoroSession['mode']>('focus');
  const [running, setRunning] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');

  const modeDurationMin =
    mode === 'focus'
      ? settings.pomodoroFocusMin || 25
      : mode === 'shortBreak'
        ? settings.pomodoroBreakMin || 5
        : 15;

  const [secondsLeft, setSecondsLeft] = useState(modeDurationMin * 60);

  useEffect(() => {
    setRunning(false);
    setSecondsLeft(modeDurationMin * 60);
  }, [mode, modeDurationMin]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setRunning(false);
          playSoftChime();
          const linked = tasks.find((tk) => tk.id === selectedTaskId) || null;
          void onCompleteSession(mode, modeDurationMin, linked);
          void showAppNotification(
            'Nuvio Focus',
            language === 'ar' ? 'انتهت جلسة البومودورو!' : 'Pomodoro session completed!'
          );
          return modeDurationMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, mode, modeDurationMin, selectedTaskId, tasks, onCompleteSession, language]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const activeTasks = tasks.filter((item) => !item.completed);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col items-center">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
          {(['focus', 'shortBreak', 'longBreak'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === m
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {m === 'focus'
                ? dict.focus.focusMode
                : m === 'shortBreak'
                  ? dict.focus.shortBreak
                  : dict.focus.longBreak}
            </button>
          ))}
        </div>

        <div className="my-10 font-mono text-6xl sm:text-7xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
          {mins}:{secs}
        </div>

        <div className="w-full max-w-sm mb-6">
          <label className="block text-xs font-medium text-slate-500 mb-1.5">
            {dict.focus.linkTask}
          </label>
          <select
            value={selectedTaskId}
            onChange={(e) => setSelectedTaskId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="">{dict.focus.noTask}</option>
            {activeTasks.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{running ? dict.focus.pause : dict.focus.start}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setSecondsLeft(modeDurationMin * 60);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{dict.focus.reset}</span>
          </button>
        </div>
      </section>

      <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-100 dark:border-slate-800">
          {dict.focus.recentSessions}
        </h2>
        {sessions.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">{dict.focus.noSessions}</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...sessions]
              .sort((a, b) => b.completedAt - a.completedAt)
              .slice(0, 10)
              .map((s) => (
                <li key={s.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {s.taskTitle || dict.focus.focusMode}
                    </div>
                    <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                      {new Date(s.completedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                    {s.durationMinutes} {dict.focus.minutes}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>
    </div>
  );
};
