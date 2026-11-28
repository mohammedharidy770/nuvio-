import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Circle, Compass } from 'lucide-react';
import type { AppLanguage, PrayerLog, PrayerMethod, UserSettings } from '../types';
import { t } from '../lib/i18n';
import { CITY_PRESETS, calculatePrayerTimes, getNextPrayer } from '../lib/prayer';
import { todayKey } from '../lib/db';

interface PrayerViewProps {
  language: AppLanguage;
  settings: UserSettings;
  prayerLogs: PrayerLog[];
  onUpdateLocation: (patch: Partial<UserSettings>) => Promise<void>;
  onTogglePrayer: (prayer: keyof PrayerLog['completed']) => Promise<void>;
}

export const PrayerView: React.FC<PrayerViewProps> = ({
  language,
  settings,
  prayerLogs,
  onUpdateLocation,
  onTogglePrayer,
}) => {
  const dict = t(language);
  const [now, setNow] = useState(() => new Date());
  const today = todayKey();

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const times = useMemo(
    () =>
      calculatePrayerTimes(
        now,
        settings.prayerLat,
        settings.prayerLng,
        settings.prayerMethod
      ),
    [now, settings.prayerLat, settings.prayerLng, settings.prayerMethod]
  );

  const nextPrayer = useMemo(() => getNextPrayer(times, now), [times, now]);
  const todayLog = useMemo(
    () => prayerLogs.find((p) => p.date === today),
    [prayerLogs, today]
  );

  const handleGeo = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      void onUpdateLocation({
        prayerCity: language === 'ar' ? 'موقعي الحالي' : 'Current Location',
        prayerLat: Number(pos.coords.latitude.toFixed(4)),
        prayerLng: Number(pos.coords.longitude.toFixed(4)),
      });
    });
  };

  const rows: Array<{
    key: 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
    time: Date;
    trackable: boolean;
  }> = [
    { key: 'fajr', time: times.fajr, trackable: true },
    { key: 'sunrise', time: times.sunrise, trackable: false },
    { key: 'dhuhr', time: times.dhuhr, trackable: true },
    { key: 'asr', time: times.asr, trackable: true },
    { key: 'maghrib', time: times.maghrib, trackable: true },
    { key: 'isha', time: times.isha, trackable: true },
  ];

  const remMin = Math.max(0, Math.round(nextPrayer.remainingMs / 60_000));

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500">{dict.today.nextPrayer}</div>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              {dict.prayer.names[nextPrayer.key]}
            </span>
            <span className="font-mono text-lg font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {nextPrayer.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              ({dict.prayer.remaining} {Math.floor(remMin / 60)}h {remMin % 60}m)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={settings.prayerCity}
            onChange={(e) => {
              const preset = CITY_PRESETS.find((c) => c.id === e.target.value);
              if (preset) {
                void onUpdateLocation({
                  prayerCity: preset.id,
                  prayerLat: preset.lat,
                  prayerLng: preset.lng,
                  prayerMethod: preset.method,
                });
              }
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          >
            {CITY_PRESETS.map((c) => (
              <option key={c.id} value={c.id}>
                {language === 'ar' ? c.nameAr : c.nameEn}
              </option>
            ))}
          </select>

          <select
            value={settings.prayerMethod}
            onChange={(e) =>
              void onUpdateLocation({ prayerMethod: e.target.value as PrayerMethod })
            }
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="egypt">Egyptian General Authority</option>
            <option value="umm_al_qura">Umm Al-Qura</option>
            <option value="mwl">Muslim World League</option>
            <option value="isna">ISNA</option>
          </select>

          <button
            type="button"
            onClick={handleGeo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{dict.prayer.detectLocation}</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((row) => {
          const isNext = row.key === nextPrayer.key;
          const completed =
            row.trackable && todayLog
              ? todayLog.completed[row.key as keyof PrayerLog['completed']]
              : false;
          return (
            <div
              key={row.key}
              className={`px-5 py-4 flex items-center justify-between ${
                isNext ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''
              }`}
            >
              <div className="flex items-center gap-3">
                {row.trackable ? (
                  <button
                    type="button"
                    onClick={() => onTogglePrayer(row.key as keyof PrayerLog['completed'])}
                    className="cursor-pointer"
                  >
                    {completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-400 hover:text-blue-600" />
                    )}
                  </button>
                ) : (
                  <span className="w-5" />
                )}
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {dict.prayer.names[row.key]}
                </span>
              </div>

              <span className="font-mono text-sm font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                {row.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
