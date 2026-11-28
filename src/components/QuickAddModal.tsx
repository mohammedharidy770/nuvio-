import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { AppLanguage, TaskPriority } from '../types';
import { t } from '../lib/i18n';

interface QuickAddModalProps {
  open: boolean;
  language: AppLanguage;
  onClose: () => void;
  onAddTask: (title: string, priority: TaskPriority, dueDate: string | null) => Promise<void>;
  onAddNote: (title: string, content: string) => Promise<void>;
  onAddWater: (amountMl: number) => Promise<void>;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  open,
  language,
  onClose,
  onAddTask,
  onAddNote,
  onAddWater,
}) => {
  const [kind, setKind] = useState<'task' | 'note' | 'water'>('task');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [submitting, setSubmitting] = useState(false);
  const dict = t(language);
  const isAr = language === 'ar';

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      if (kind === 'task' && title.trim()) {
        await onAddTask(title.trim(), priority, new Date().toISOString().slice(0, 10));
      } else if (kind === 'note' && (title.trim() || content.trim())) {
        await onAddNote(title.trim() || (isAr ? 'ملاحظة سريعة' : 'Quick Note'), content.trim());
      } else if (kind === 'water') {
        await onAddWater(250);
      }
      setTitle('');
      setContent('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {dict.quickAdd}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.settings.cancel}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
          {(['task', 'note', 'water'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setKind(tab)}
              className={`rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                kind === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab === 'task'
                ? isAr ? 'مهمة' : 'Task'
                : tab === 'note'
                  ? isAr ? 'ملاحظة' : 'Note'
                  : isAr ? 'ماء 250 مل' : 'Water 250ml'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {kind === 'task' && (
            <>
              <input
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={dict.tasks.addTaskPlaceholder}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="flex items-center gap-2">
                {(['low', 'medium', 'high'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`flex-1 rounded-lg border py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      priority === p
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {dict.tasks.priority[p]}
                  </button>
                ))}
              </div>
            </>
          )}

          {kind === 'note' && (
            <>
              <input
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={dict.notes.titlePlaceholder}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <textarea
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={dict.notes.bodyPlaceholder}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </>
          )}

          {kind === 'water' && (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isAr
                ? 'سيتم تسجيل كوب ماء (250 مل) في سجل اليوم.'
                : 'Log one glass of water (250 ml) for today.'}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              {dict.settings.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {dict.settings.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
