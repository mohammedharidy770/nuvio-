import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Droplets,
  Moon,
  Play,
  Plus,
} from 'lucide-react';
import type {
  AppLanguage,
  Habit,
  PomodoroSession,
  Reminder,
  SleepLog,
  Task,
  UserSettings,
  ViewId,
  WaterLog,
} from '../types';
import { t } from '../lib/i18n';
import { todayKey } from '../lib/db';
import { calculatePrayerTimes, getNextPrayer } from '../lib/prayer';

interface TodayViewProps {
  language: AppLanguage;
  settings: UserSettings;
  tasks: Task[];
  habits: Habit[];
  reminders: Reminder[];
  waterLogs: WaterLog[];
  sleepLogs: SleepLog[];
  pomodoroSessions: PomodoroSession[];
  onToggleTask: (task: Task) => void;
  onToggleHabitToday: (habit: Habit) => void;
  onAddWater: (amountMl: number) => void;
  onNavigate: (view: ViewId) => void;
  onOpenQuickAdd: () => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  language,
  settings,
  tasks,
  habits,
  reminders,
  waterLogs,
  sleepLogs,
  pomodoroSessions,
  onToggleTask,
  onToggleHabitToday,
  onAddWater,
  onNavigate,
  onOpenQuickAdd,
}) => {
  const dict = t(language);
  const today = todayKey();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const openTasks = useMemo(() => tasks.filter((item) => !item.completed), [tasks]);
  const todayWater = useMemo(
    () => waterLogs.find((w) => w.date === today)?.amountMl ?? 0,
    [waterLogs, today]
  );
  const latestSleep = useMemo(
    () => [...sleepLogs].sort((a, b) => b.date.localeCompare(a.date))[0],
    [sleepLogs]
  );
  const todayFocusCount = useMemo(
    () =>
      pomodoroSessions.filter(
        (s) => s.mode === 'focus' && new Date(s.completedAt).toISOString().slice(0, 10) === today
      ).length,
    [pomodoroSessions, today]
  );

  const habitsCompletedToday = useMemo(
    () => habits.filter((h) => (h.completions[today] || 0) >= h.targetPerDay).length,
    [habits, today]
  );

  const nextPrayer = useMemo(() => {
    const times = calculatePrayerTimes(
      now,
      settings.prayerLat,
      settings.prayerLng,
      settings.prayerMethod
    );
    return getNextPrayer(times, now);
  }, [now, settings.prayerLat, settings.prayerLng, settings.prayerMethod]);

  const upcomingReminders = useMemo(
    () =>
      reminders
        .filter((r) => !r.notified && r.triggerAt >= Date.now() - 60_000)
        .sort((a, b) => a.triggerAt - b.triggerAt)
        .slice(0, 4),
    [reminders]
  );

  const remainingMin = Math.max(0, Math.round(nextPrayer.remainingMs / 60_000));
  const remH = Math.floor(remainingMin / 60);
  const remM = remainingMin % 60;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="text-start rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {dict.today.tasksRemaining}
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {openTasks.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {tasks.length - openTasks.length} / {tasks.length}{' '}
            {language === 'ar' ? 'مكتمل' : 'done'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('habits')}
          className="text-start rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {dict.today.habitsToday}
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {habitsCompletedToday} / {habits.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {language === 'ar' ? 'عادات منجزة' : 'completed today'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('prayer')}
          className="text-start rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {dict.today.nextPrayer}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {dict.prayer.names[nextPrayer.key]}
            </span>
            <span className="font-mono text-sm text-blue-600 dark:text-blue-400 tabular-nums">
              {nextPrayer.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {dict.prayer.remaining} {remH > 0 ? `${remH}h ` : ''}
            {remM}m
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('wellness')}
          className="text-start rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {dict.today.waterToday}
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {todayWater} {dict.wellness.ml}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {dict.wellness.goal}: {settings.waterGoalMl} {dict.wellness.ml}
          </div>
        </button>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Priority Tasks */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {dict.today.priorityTasks}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {language === 'ar' ? 'عرض الكل' : 'View all'}
            </button>
          </div>

          {openTasks.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">{dict.today.noTasks}</p>
              <button
                type="button"
                onClick={onOpenQuickAdd}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{dict.today.addFirstTask}</span>
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {openTasks.slice(0, 6).map((task) => (
                <li key={task.id} className="py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleTask(task)}
                    className="flex items-center gap-3 text-start min-w-0 flex-1 cursor-pointer group"
                  >
                    {task.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-400 group-hover:text-blue-600 shrink-0 transition-colors" />
                    )}
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {task.title}
                    </span>
                  </button>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                    <span
                      className={
                        task.priority === 'high'
                          ? 'text-red-600 dark:text-red-400 font-medium'
                          : task.priority === 'medium'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500'
                      }
                    >
                      {dict.tasks.priority[task.priority]}
                    </span>
                    {task.dueDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{task.dueDate}</span>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Right Column: Habits & Quick Actions */}
        <div className="lg:col-span-5 space-y-6">
          {/* Habits */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {dict.today.habitsToday}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('habits')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {language === 'ar' ? 'إدارة' : 'Manage'}
              </button>
            </div>
            {habits.length === 0 ? (
              <p className="py-5 text-xs text-slate-500">{dict.habits.empty}</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {habits.slice(0, 5).map((habit) => {
                  const done = (habit.completions[today] || 0) >= habit.targetPerDay;
                  return (
                    <li key={habit.id} className="py-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleHabitToday(habit)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-start cursor-pointer"
                      >
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span
                          className={`text-sm truncate ${
                            done
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {habit.title}
                        </span>
                      </button>
                      <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                        {habit.completions[today] || 0}/{habit.targetPerDay}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Quick Wellness + Focus Strip */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Droplets className="w-4 h-4 text-blue-600" />
                <span>{dict.today.waterToday}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAddWater(250)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer tabular-nums"
                >
                  {dict.wellness.add250}
                </button>
                <button
                  type="button"
                  onClick={() => onAddWater(500)}
                  className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer tabular-nums"
                >
                  {dict.wellness.add500}
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <Moon className="w-4 h-4 text-slate-400" />
                <span>
                  {dict.today.sleepLast}:{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {latestSleep ? `${latestSleep.durationHours} ${dict.wellness.hours}` : '—'}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('focus')}
                className="inline-flex items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {dict.today.focusSessions}:{' '}
                  <span className="font-mono tabular-nums">{todayFocusCount}</span>
                </span>
              </button>
            </div>

            {upcomingReminders.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{dict.today.upcomingReminders}</span>
                </div>
                {upcomingReminders.map((rem) => (
                  <div
                    key={rem.id}
                    className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300"
                  >
                    <span className="truncate">{rem.title}</span>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {new Date(rem.triggerAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
