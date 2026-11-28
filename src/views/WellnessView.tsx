import React, { useMemo, useState } from 'react';
import { Droplets, Moon, Star } from 'lucide-react';
import type { AppLanguage, SleepLog, UserSettings, WaterLog } from '../types';
import { t } from '../lib/i18n';
import { todayKey } from '../lib/db';

interface WellnessViewProps {
  language: AppLanguage;
  settings: UserSettings;
  waterLogs: WaterLog[];
  sleepLogs: SleepLog[];
  onAddWater: (amountMl: number) => Promise<void>;
  onSaveSleep: (
    date: string,
    bedTime: string,
    wakeTime: string,
    durationHours: number,
    quality: 1 | 2 | 3 | 4 | 5
  ) => Promise<void>;
}

function calcDurationHours(bed: string, wake: string): number {
  const [bh, bm] = bed.split(':').map(Number);
  const [wh, wm] = wake.split(':').map(Number);
  if (Number.isNaN(bh) || Number.isNaN(bm) || Number.isNaN(wh) || Number.isNaN(wm)) return 8;
  let diffMin = wh * 60 + wm - (bh * 60 + bm);
  if (diffMin <= 0) diffMin += 24 * 60;
  return Number((diffMin / 60).toFixed(1));
}

export const WellnessView: React.FC<WellnessViewProps> = ({
  language,
  settings,
  waterLogs,
  sleepLogs,
  onAddWater,
  onSaveSleep,
}) => {
  const dict = t(language);
  const today = todayKey();
  const todayWater = useMemo(
    () => waterLogs.find((w) => w.date === today)?.amountMl ?? 0,
    [waterLogs, today]
  );

  const [bedTime, setBedTime] = useState('23:30');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [quality, setQuality] = useState<1 | 2 | 3 | 4 | 5>(4);

  const waterPct = Math.min(100, Math.round((todayWater / Math.max(1, settings.waterGoalMl)) * 100));

  const last7Water = useMemo(() => {
    const out: Array<{ date: string; amount: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = todayKey(d);
      const found = waterLogs.find((w) => w.date === key);
      out.push({ date: key, amount: found?.amountMl ?? 0 });
    }
    return out;
  }, [waterLogs]);

  const sortedSleep = useMemo(
    () => [...sleepLogs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7),
    [sleepLogs]
  );

  const handleSleepSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const duration = calcDurationHours(bedTime, wakeTime);
    await onSaveSleep(today, bedTime, wakeTime, duration, quality);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Water Card */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Droplets className="w-5 h-5 text-blue-600" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {dict.wellness.waterTitle}
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {dict.wellness.goal}: {settings.waterGoalMl} {dict.wellness.ml}
          </span>
        </div>

        <div>
          <div className="flex items-baseline justify-between mb-2">
            <span className="font-mono text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {todayWater} {dict.wellness.ml}
            </span>
            <span className="font-mono text-sm font-semibold text-blue-600 tabular-nums">
              {waterPct}%
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${waterPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onAddWater(250)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer tabular-nums"
          >
            {dict.wellness.add250}
          </button>
          <button
            type="button"
            onClick={() => onAddWater(500)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer tabular-nums"
          >
            {dict.wellness.add500}
          </button>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 mb-3">{dict.wellness.history}</div>
          <div className="grid grid-cols-7 gap-2 items-end h-28">
            {last7Water.map((item) => {
              const hPct = Math.min(
                100,
                Math.max(6, Math.round((item.amount / Math.max(1, settings.waterGoalMl)) * 100))
              );
              return (
                <div key={item.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="w-full max-w-[28px] flex-1 flex items-end">
                    <div
                      title={`${item.date}: ${item.amount} ml`}
                      className="w-full rounded-t bg-blue-600/80 dark:bg-blue-500/80"
                      style={{ height: `${hPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {item.date.slice(8)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Sleep Card */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Moon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {dict.wellness.sleepTitle}
          </h2>
        </div>

        <form onSubmit={handleSleepSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">{dict.wellness.bedTime}</label>
              <input
                type="time"
                value={bedTime}
                onChange={(e) => setBedTime(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">{dict.wellness.wakeTime}</label>
              <input
                type="time"
                value={wakeTime}
                onChange={(e) => setWakeTime(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">{dict.wellness.quality}</span>
            <div className="flex items-center gap-1">
              {([1, 2, 3, 4, 5] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuality(q)}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    className={`w-4 h-4 ${
                      q <= quality
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-300 dark:text-slate-700'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-slate-900 dark:bg-slate-100 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
          >
            {dict.wellness.saveSleep} (
            <span className="font-mono tabular-nums">{calcDurationHours(bedTime, wakeTime)}</span>{' '}
            {dict.wellness.hours})
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="text-xs font-medium text-slate-500">{dict.wellness.history}</div>
          {sortedSleep.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">—</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedSleep.map((s) => (
                <li key={s.id} className="py-2 flex items-center justify-between text-xs">
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {s.date}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                    {s.durationHours} {dict.wellness.hours} · {s.quality}/5
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
};
