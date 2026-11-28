import React, { useRef, useState } from 'react';
import {
  Download,
  RefreshCw,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import type { AppLanguage, AppTheme, UserSettings } from '../types';
import { t } from '../lib/i18n';
import { resizeImageToBlob, validateBackupPayload } from '../lib/security';
import { createFullBackup, restoreBackupPayload } from '../lib/db';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface SettingsSyncViewProps {
  language: AppLanguage;
  settings: UserSettings;
  avatarUrl: string | null;
  avatarBytes: number | null;
  pendingOps: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onUploadAvatarBlob: (blob: Blob) => Promise<void>;
  onRemoveAvatar: () => Promise<void>;
  onSyncNow: (workspaceId: string) => Promise<{
    appliedRemote: number;
    pushedLocal: number;
    conflictCount: number;
  }>;
  onReloadAll: () => Promise<void>;
  onRequestClearAll: () => void;
}

export const SettingsSyncView: React.FC<SettingsSyncViewProps> = ({
  language,
  settings,
  avatarUrl,
  avatarBytes,
  pendingOps,
  onUpdateSettings,
  onUploadAvatarBlob,
  onRemoveAvatar,
  onSyncNow,
  onReloadAll,
  onRequestClearAll,
}) => {
  const dict = t(language);
  const isAr = language === 'ar';
  const [nameInput, setNameInput] = useState(settings.displayName);
  const [workspaceInput, setWorkspaceInput] = useState(settings.workspaceId);
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const blob = await resizeImageToBlob(file, 256);
      await onUploadAvatarBlob(blob);
      setStatusMsg(
        isAr
          ? `تم ضغط الصورة إلى ${Math.round(blob.size / 1024)} كيلوبايت وحفظها كـ Blob في IndexedDB.`
          : `Avatar compressed to ${Math.round(blob.size / 1024)} KB Blob in IndexedDB.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process image');
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await onSyncNow(workspaceInput.trim());
      setStatusMsg(
        isAr
          ? `تمت المزامنة: إرسال ${res.pushedLocal}، واستقبال ${res.appliedRemote}، تعارضات ${res.conflictCount}.`
          : `Synced: pushed ${res.pushedLocal}, pulled ${res.appliedRemote}, conflicts ${res.conflictCount}.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleExport = async () => {
    const backup = await createFullBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nuvio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const check = validateBackupPayload(parsed);
      if (!check.valid || !check.data) {
        throw new Error(check.error || 'Invalid backup');
      }
      await restoreBackupPayload(check.data);
      await onReloadAll();
      setStatusMsg(
        isAr
          ? 'تم استيراد النسخة الاحتياطية بنجاح (مع حفظ نسخة طوارئ قبل الاستعادة).'
          : 'Backup restored successfully (emergency snapshot saved prior to restore).'
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {statusMsg && (
        <div className="rounded-lg border border-emerald-300 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Profile & Blob Avatar */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {dict.settings.profile}
        </h2>

        <div className="flex flex-wrap items-center gap-4">
          <div className="h-16 w-16 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={settings.displayName}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <User className="w-7 h-7 text-slate-400" />
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {dict.settings.uploadAvatar}
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => void onRemoveAvatar()}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  {dict.settings.removeAvatar}
                </button>
              )}
              {avatarBytes !== null && (
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {Math.round(avatarBytes / 1024)} KB Blob
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {dict.settings.avatarHint}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-2">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs text-slate-500 mb-1">
              {dict.settings.displayName}
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="button"
            onClick={() => void onUpdateSettings({ displayName: nameInput.trim() || 'Nuvio' })}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            {dict.settings.save}
          </button>
        </div>
      </section>

      {/* Incremental Delta Cloud Sync */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {dict.settings.syncTitle}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {dict.settings.syncDesc}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-slate-500">{dict.settings.pendingOps}</div>
            <div className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {pendingOps}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 sm:col-span-2">
            <div className="text-slate-500">{dict.settings.lastSynced}</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {settings.lastSyncedAt
                ? `${new Date(settings.lastSyncedAt).toLocaleString()} (rev #${settings.lastSyncedRev})`
                : dict.settings.never}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[220px]">
            <label className="block text-xs text-slate-500 mb-1">
              {dict.settings.workspaceId}
            </label>
            <input
              type="text"
              value={workspaceInput}
              onChange={(e) => setWorkspaceInput(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSync()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{dict.settings.syncNow}</span>
          </button>
        </div>
      </section>

      {/* Appearance & Language & PWA */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {dict.settings.appearance}
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">{dict.settings.theme}:</span>
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {(['light', 'dark'] as AppTheme[]).map((themeVal) => (
                <button
                  key={themeVal}
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: themeVal })}
                  className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                    settings.theme === themeVal
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {dict.settings[themeVal]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">{dict.settings.language}:</span>
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {(['ar', 'en'] as AppLanguage[]).map((langVal) => (
                <button
                  key={langVal}
                  type="button"
                  onClick={() => void onUpdateSettings({ language: langVal })}
                  className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                    settings.language === langVal
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {langVal === 'ar' ? 'العربية' : 'English'}
                </button>
              ))}
            </div>
          </div>

          <PWAInstallButton language={language} />
        </div>
      </section>

      {/* Backup & Safe Data Reset */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {dict.settings.backupTitle}
        </h2>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{dict.settings.exportJson}</span>
          </button>

          <input
            ref={backupInputRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{dict.settings.importJson}</span>
          </button>

          <button
            type="button"
            onClick={onRequestClearAll}
            className="inline-flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{dict.settings.clearAll}</span>
          </button>
        </div>
      </section>
    </div>
  );
};
