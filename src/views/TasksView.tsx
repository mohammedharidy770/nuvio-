import React, { memo, useMemo, useState } from 'react';
import {
  Bell,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Search,
  Trash2,
} from 'lucide-react';
import type { AppLanguage, Reminder, Task, TaskPriority } from '../types';
import { t } from '../lib/i18n';
import { downloadReminderICS, requestNotificationPermission } from '../lib/notifications';

interface TasksViewProps {
  language: AppLanguage;
  tasks: Task[];
  reminders: Reminder[];
  onAddTask: (title: string, priority: TaskPriority, dueDate: string | null) => Promise<void>;
  onToggleTask: (task: Task) => Promise<void>;
  onDeleteTask: (task: Task) => Promise<void>;
  onAddReminder: (title: string, triggerAt: number, repeat: Reminder['repeat']) => Promise<void>;
  onDeleteReminder: (reminder: Reminder) => Promise<void>;
}

const TaskRow = memo(function TaskRow({
  task,
  language,
  onToggle,
  onDelete,
}: {
  task: Task;
  language: AppLanguage;
  onToggle: (t: Task) => void;
  onDelete: (t: Task) => void;
}) {
  const dict = t(language);
  return (
    <li className="py-3 px-1 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg transition-colors">
      <button
        type="button"
        onClick={() => onToggle(task)}
        className="flex items-center gap-3 min-w-0 flex-1 text-start cursor-pointer"
      >
        {task.completed ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
        ) : (
          <Circle className="w-5 h-5 text-slate-400 hover:text-blue-600 shrink-0" />
        )}
        <span
          className={`text-sm font-medium truncate ${
            task.completed
              ? 'line-through text-slate-400 dark:text-slate-500'
              : 'text-slate-900 dark:text-slate-100'
          }`}
        >
          {task.title}
        </span>
      </button>

      <div className="flex items-center gap-3 shrink-0 text-xs text-slate-500 dark:text-slate-400">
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
        <button
          type="button"
          onClick={() => onDelete(task)}
          aria-label={dict.tasks.deleteTask}
          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </li>
  );
});

export const TasksView: React.FC<TasksViewProps> = ({
  language,
  tasks,
  reminders,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onAddReminder,
  onDeleteReminder,
}) => {
  const dict = t(language);
  const [tab, setTab] = useState<'tasks' | 'reminders'>('tasks');
  const [filter, setFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [remTitle, setRemTitle] = useState('');
  const [remDateTime, setRemDateTime] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [remRepeat, setRemRepeat] = useState<Reminder['repeat']>('none');
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((tItem) => {
        if (filter === 'active' && tItem.completed) return false;
        if (filter === 'completed' && !tItem.completed) return false;
        if (q && !tItem.title.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Number(a.completed) - Number(b.completed) || b.createdAt - a.createdAt);
  }, [tasks, filter, search]);

  const sortedReminders = useMemo(
    () => [...reminders].sort((a, b) => a.triggerAt - b.triggerAt),
    [reminders]
  );

  const handleTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onAddTask(title.trim(), priority, dueDate || null);
    setTitle('');
  };

  const handleReminderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remDateTime) return;
    const ms = new Date(remDateTime).getTime();
    if (Number.isNaN(ms)) return;
    await onAddReminder(remTitle.trim(), ms, remRepeat);
    setRemTitle('');
  };

  const handleEnableNotifications = async () => {
    const res = await requestNotificationPermission();
    setNotifPermission(res);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => setTab('tasks')}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'tasks'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {dict.tasks.tasksTab} ({tasks.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('reminders')}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'reminders'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {dict.tasks.remindersTab} ({reminders.length})
          </button>
        </div>

        {tab === 'reminders' && (
          <button
            type="button"
            onClick={handleEnableNotifications}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              notifPermission === 'granted'
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>
              {notifPermission === 'granted'
                ? dict.tasks.notificationsActive
                : dict.tasks.enableNotifications}
            </span>
          </button>
        )}
      </div>

      {tab === 'tasks' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <form onSubmit={handleTaskSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={dict.tasks.addTaskPlaceholder}
              className="md:col-span-6 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="low">{dict.tasks.priority.low}</option>
              <option value="medium">{dict.tasks.priority.medium}</option>
              <option value="high">{dict.tasks.priority.high}</option>
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="md:col-span-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              {dict.tasks.addTaskBtn}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {(['all', 'active', 'completed'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    filter === f
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {dict.tasks[f]}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={dict.tasks.searchPlaceholder}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 ps-9 pe-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">{dict.today.noTasks}</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  language={language}
                  onToggle={onToggleTask}
                  onDelete={onDeleteTask}
                />
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {dict.tasks.reminderOfflineNote}
          </p>

          <form onSubmit={handleReminderSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder={dict.tasks.addReminderTitle}
              className="md:col-span-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="datetime-local"
              value={remDateTime}
              onChange={(e) => setRemDateTime(e.target.value)}
              className="md:col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
            <select
              value={remRepeat}
              onChange={(e) => setRemRepeat(e.target.value as Reminder['repeat'])}
              className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="none">{dict.tasks.repeat.none}</option>
              <option value="daily">{dict.tasks.repeat.daily}</option>
              <option value="weekly">{dict.tasks.repeat.weekly}</option>
            </select>
            <button
              type="submit"
              className="md:col-span-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
            >
              {dict.tasks.scheduleBtn}
            </button>
          </form>

          {sortedReminders.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">{dict.today.noReminders}</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedReminders.map((rem) => (
                <li
                  key={rem.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {rem.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                      {new Date(rem.triggerAt).toLocaleString()} · {dict.tasks.repeat[rem.repeat]}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => downloadReminderICS(rem)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>{dict.tasks.exportICS}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteReminder(rem)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
