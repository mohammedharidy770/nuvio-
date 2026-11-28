import React from 'react';
import { GitMerge } from 'lucide-react';
import type { AppLanguage, SyncConflict } from '../types';

interface ConflictModalProps {
  conflicts: SyncConflict[];
  language: AppLanguage;
  onResolve: (conflict: SyncConflict, choice: 'local' | 'remote') => void;
  onClose: () => void;
}

export const ConflictModal: React.FC<ConflictModalProps> = ({
  conflicts,
  language,
  onResolve,
  onClose,
}) => {
  if (conflicts.length === 0) return null;
  const current = conflicts[0];
  const isAr = language === 'ar';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GitMerge className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'حل تعارض المزامنة' : 'Resolve Sync Conflict'}
            </h3>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {conflicts.length} {isAr ? 'متبقي' : 'remaining'}
          </span>
        </div>

        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          {isAr
            ? `تم تعديل الحقل (${current.field}) في (${current.entity}) على جهازين في وقت متقارب. اختر النسخة التي تريد الاحتفاظ بها:`
            : `Field "${current.field}" in "${current.entity}" was edited on two devices concurrently. Choose which value to keep:`}
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onResolve(current, 'local')}
            className="text-start rounded-lg border border-slate-200 dark:border-slate-700 p-3.5 hover:border-blue-500 dark:hover:border-blue-500 transition-colors cursor-pointer"
          >
            <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              {isAr ? 'النسخة المحلية' : 'Local Version'}
            </div>
            <div className="mt-1.5 text-sm text-slate-900 dark:text-slate-100 break-words">
              {String(current.localValue ?? '—')}
            </div>
            <div className="mt-2 text-xs text-slate-500 tabular-nums">
              {new Date(current.localUpdatedAt).toLocaleTimeString()}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onResolve(current, 'remote')}
            className="text-start rounded-lg border border-slate-200 dark:border-slate-700 p-3.5 hover:border-blue-500 dark:hover:border-blue-500 transition-colors cursor-pointer"
          >
            <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {isAr ? 'النسخة السحابية' : 'Remote Version'}
            </div>
            <div className="mt-1.5 text-sm text-slate-900 dark:text-slate-100 break-words">
              {String(current.remoteValue ?? '—')}
            </div>
            <div className="mt-2 text-xs text-slate-500 tabular-nums">
              {new Date(current.remoteUpdatedAt).toLocaleTimeString()}
            </div>
          </button>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {isAr ? 'تخطي والاحتفاظ بالأحدث' : 'Keep Latest Automatically'}
          </button>
        </div>
      </div>
    </div>
  );
};
