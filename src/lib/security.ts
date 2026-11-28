import type { BackupPayload, TaskPriority } from '../types';

export function safeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function sanitizeUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw, window.location.origin);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function clampString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

export function isValidPriority(value: unknown): value is TaskPriority {
  return value === 'low' || value === 'medium' || value === 'high';
}

export function validateBackupPayload(raw: unknown): {
  valid: boolean;
  error?: string;
  data?: BackupPayload;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Invalid backup file format' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 2) {
    return { valid: false, error: 'Unsupported backup schema version' };
  }
  const requiredArrays = [
    'tasks',
    'habits',
    'reminders',
    'notes',
    'waterLogs',
    'sleepLogs',
    'prayerLogs',
    'pomodoroSessions',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      return { valid: false, error: `Missing or invalid collection: ${key}` };
    }
    if ((obj[key] as unknown[]).length > 5000) {
      return { valid: false, error: `Collection exceeds maximum safe size: ${key}` };
    }
  }
  if (!obj.settings || typeof obj.settings !== 'object') {
    return { valid: false, error: 'Missing settings object in backup' };
  }
  return { valid: true, data: obj as unknown as BackupPayload };
}

export async function resizeImageToBlob(file: File, maxSize = 256): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selected file is not an image');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Image exceeds 10 MB maximum upload limit');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = objectUrl;
    });

    const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas context unavailable');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/webp', 0.82);
    });
    if (blob) return blob;

    const jpegBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.84);
    });
    if (!jpegBlob) {
      throw new Error('Failed to encode compressed avatar blob');
    }
    return jpegBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
