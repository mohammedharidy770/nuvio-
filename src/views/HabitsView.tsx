import React, { useMemo, useState } from 'react';
import { Check, Flame, Plus, Trash2 } from 'lucide-react';
import type { AppLanguage, Habit } from '../types';
import { t } from '../lib/i18n';
import { todayKey } from '../lib/db';

interface HabitsViewProps {
  language: AppLanguage;
  habits: Habit[];
  onAddHabit: (title: string) => Promise<void>;
  onToggleHabitDay: (habit: Habit, dateKey: string) => Promise<void>;
  onDeleteHabit: (habit: Habit) => Promise<void>;
}

function getLast7Days(): string[] {
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(todayKey(d));
  }
  return days;
}

function calculateStreak(habit: Habit): number {
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = todayKey(d);
    if ((habit.completions[key] || 0) >= habit.targetPerDay) {
      streak += 1;
    } else if (i === 0) {
      // Allow today not yet checked without breaking yesterday's streak
      continue;
    } else {
      break;
    }
  }
  return streak;
}

export const HabitsView: React.FC<HabitsViewProps> = ({
  language,
  habits,
  onAddHabit,
  onToggleHabitDay,
  onDeleteHabit,
}) => {
  const dict = t(language);
  const [title, setTitle] = useState('');
  const days = useMemo(() => getLast7Days(), []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onAddHabit(title.trim());
    setTitle('');
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={dict.habits.newPlaceholder}
          className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{dict.habits.addBtn}</span>
        </button>
      </form>

      {habits.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">{dict.habits.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-2.5 text-start font-medium">{dict.habits.title}</th>
                {days.map((d) => (
                  <th key={d} className="py-2.5 px-2 text-center font-mono tabular-nums font-medium">
                    {d.slice(5)}
                  </th>
                ))}
                <th className="py-2.5 px-2 text-center font-medium">{dict.habits.streak}</th>
                <th className="py-2.5 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {habits.map((habit) => {
                const streak = calculateStreak(habit);
                return (
                  <tr key={habit.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 font-medium text-slate-900 dark:text-slate-100">
                      {habit.title}
                    </td>
                    {days.map((d) => {
                      const done = (habit.completions[d] || 0) >= habit.targetPerDay;
                      return (
                        <td key={d} className="py-3 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => onToggleHabitDay(habit, d)}
                            aria-label={`${habit.title} ${d}`}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                              done
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 dark:border-slate-700 text-transparent hover:border-blue-500'
                            }`}
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-3 px-2 text-center font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      <span className="inline-flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5 text-amber-500" />
                        {streak} {dict.habits.days}
                      </span>
                    </td>
                    <td className="py-3 text-end">
                      <button
                        type="button"
                        onClick={() => onDeleteHabit(habit)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
