import type { PrayerMethod } from '../types';

export interface PrayerTimesResult {
  fajr: Date;
  sunrise: Date;
  dhuhr: Date;
  asr: Date;
  maghrib: Date;
  isha: Date;
}

export interface CityPreset {
  id: string;
  nameAr: string;
  nameEn: string;
  lat: number;
  lng: number;
  method: PrayerMethod;
}

export const CITY_PRESETS: CityPreset[] = [
  { id: 'Cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, method: 'egypt' },
  { id: 'Alexandria', nameAr: 'الإسكندرية', nameEn: 'Alexandria', lat: 31.2001, lng: 29.9187, method: 'egypt' },
  { id: 'Makkah', nameAr: 'مكة المكرمة', nameEn: 'Makkah', lat: 21.4225, lng: 39.8262, method: 'umm_al_qura' },
  { id: 'Riyadh', nameAr: 'الرياض', nameEn: 'Riyadh', lat: 24.7136, lng: 46.6753, method: 'umm_al_qura' },
  { id: 'Dubai', nameAr: 'دبي', nameEn: 'Dubai', lat: 25.2048, lng: 55.2708, method: 'umm_al_qura' },
  { id: 'Istanbul', nameAr: 'إسطنبول', nameEn: 'Istanbul', lat: 41.0082, lng: 28.9784, method: 'mwl' },
  { id: 'London', nameAr: 'لندن', nameEn: 'London', lat: 51.5072, lng: -0.1276, method: 'mwl' },
];

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

function fixAngle(a: number): number {
  return a - 360 * Math.floor(a / 360);
}

function fixHour(h: number): number {
  return h - 24 * Math.floor(h / 24);
}

function julianDate(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + B - 1524.5;
}

function sunPosition(jd: number): { decl: number; eqt: number } {
  const D = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * D);
  const q = fixAngle(280.459 + 0.98564736 * D);
  const L = fixAngle(q + 1.915 * Math.sin(g * D2R) + 0.02 * Math.sin(2 * g * D2R));
  const e = 23.439 - 0.00000036 * D;
  const RA = (Math.atan2(Math.cos(e * D2R) * Math.sin(L * D2R), Math.cos(L * D2R)) * R2D) / 15;
  const eqt = q / 15 - fixHour(RA);
  const decl = Math.asin(Math.sin(e * D2R) * Math.sin(L * D2R)) * R2D;
  return { decl, eqt };
}

function getMethodAngles(method: PrayerMethod): { fajrAngle: number; ishaAngle?: number; ishaMinutes?: number } {
  switch (method) {
    case 'egypt':
      return { fajrAngle: 19.5, ishaAngle: 17.5 };
    case 'umm_al_qura':
      return { fajrAngle: 18.5, ishaMinutes: 90 };
    case 'isna':
      return { fajrAngle: 15, ishaAngle: 15 };
    case 'mwl':
    default:
      return { fajrAngle: 18, ishaAngle: 17 };
  }
}

export function calculatePrayerTimes(
  date: Date,
  lat: number,
  lng: number,
  method: PrayerMethod
): PrayerTimesResult {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const tzOffsetHours = -date.getTimezoneOffset() / 60;
  const jd = julianDate(year, month, day) - lng / (15 * 24);
  const { decl, eqt } = sunPosition(jd + 0.5);

  const dhuhrHour = fixHour(12 + tzOffsetHours - lng / 15 - eqt);

  const sunAngleTime = (angle: number, ccw: boolean): number => {
    const cosVal =
      (-Math.sin(angle * D2R) - Math.sin(lat * D2R) * Math.sin(decl * D2R)) /
      (Math.cos(lat * D2R) * Math.cos(decl * D2R));
    const clamped = Math.max(-1, Math.min(1, cosVal));
    const t = (Math.acos(clamped) * R2D) / 15;
    return dhuhrHour + (ccw ? -t : t);
  };

  const asrHour = (() => {
    const angle = -Math.atan(1 / (1 + Math.tan(Math.abs(lat - decl) * D2R))) * R2D;
    return sunAngleTime(-angle, false);
  })();

  const { fajrAngle, ishaAngle, ishaMinutes } = getMethodAngles(method);
  const fajrHour = sunAngleTime(fajrAngle, true);
  const sunriseHour = sunAngleTime(0.833, true);
  const maghribHour = sunAngleTime(0.833, false);
  const ishaHour = ishaMinutes ? maghribHour + ishaMinutes / 60 : sunAngleTime(ishaAngle ?? 17.5, false);

  const toDate = (hours: number): Date => {
    const d = new Date(year, month - 1, day, 0, 0, 0, 0);
    const totalMinutes = Math.round(fixHour(hours) * 60);
    d.setMinutes(totalMinutes);
    return d;
  };

  return {
    fajr: toDate(fajrHour),
    sunrise: toDate(sunriseHour),
    dhuhr: toDate(dhuhrHour),
    asr: toDate(asrHour),
    maghrib: toDate(maghribHour),
    isha: toDate(ishaHour),
  };
}

export function getNextPrayer(
  times: PrayerTimesResult,
  now = new Date()
): { key: 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'; time: Date; remainingMs: number } {
  const list: Array<{ key: 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'; time: Date }> = [
    { key: 'fajr', time: times.fajr },
    { key: 'dhuhr', time: times.dhuhr },
    { key: 'asr', time: times.asr },
    { key: 'maghrib', time: times.maghrib },
    { key: 'isha', time: times.isha },
  ];

  for (const item of list) {
    if (item.time.getTime() > now.getTime()) {
      return { ...item, remainingMs: item.time.getTime() - now.getTime() };
    }
  }

  const tomorrowFajr = new Date(times.fajr.getTime() + 24 * 60 * 60 * 1000);
  return {
    key: 'fajr',
    time: tomorrowFajr,
    remainingMs: tomorrowFajr.getTime() - now.getTime(),
  };
}
