import type { EntityCollection, SyncConflict, SyncableMeta } from '../types';

const META_FIELDS = new Set(['id', 'updatedAt', 'deletedAt', 'rev', 'fieldUpdatedAt']);

export function stampFieldUpdates<T extends SyncableMeta>(
  record: T,
  changedKeys: string[],
  timestamp = Date.now()
): T {
  const nextFieldUpdatedAt = { ...(record.fieldUpdatedAt || {}) };
  for (const key of changedKeys) {
    nextFieldUpdatedAt[key] = timestamp;
  }
  return {
    ...record,
    updatedAt: Math.max(record.updatedAt || 0, timestamp),
    rev: (record.rev || 0) + 1,
    fieldUpdatedAt: nextFieldUpdatedAt,
  };
}

export function mergeRecordFieldLevel<T extends SyncableMeta & Record<string, unknown>>(
  entity: EntityCollection,
  local: T | undefined,
  remote: T
): { merged: T; conflicts: SyncConflict[] } {
  if (!local) {
    return { merged: remote, conflicts: [] };
  }

  const conflicts: SyncConflict[] = [];
  const merged: Record<string, unknown> = { ...local };
  const localFields = local.fieldUpdatedAt || {};
  const remoteFields = remote.fieldUpdatedAt || {};

  const allKeys = new Set([
    ...Object.keys(local).filter((k) => !META_FIELDS.has(k)),
    ...Object.keys(remote).filter((k) => !META_FIELDS.has(k)),
  ]);

  const mergedFieldUpdatedAt: Record<string, number> = { ...localFields };

  for (const key of allKeys) {
    const lTs = localFields[key] ?? local.updatedAt ?? 0;
    const rTs = remoteFields[key] ?? remote.updatedAt ?? 0;
    const lVal = local[key];
    const rVal = remote[key];

    const valuesDiffer = JSON.stringify(lVal) !== JSON.stringify(rVal);

    if (valuesDiffer && lTs > 0 && rTs > 0 && Math.abs(lTs - rTs) <= 60_000) {
      // Genuine near-simultaneous conflicting edit on two devices — record conflict for user resolution
      conflicts.push({
        id: `${entity}:${local.id}:${key}`,
        entity,
        recordId: local.id,
        field: key,
        localValue: lVal,
        remoteValue: rVal,
        localUpdatedAt: lTs,
        remoteUpdatedAt: rTs,
        localRecord: local,
        remoteRecord: remote,
      });
    }

    if (rTs > lTs) {
      merged[key] = rVal;
      mergedFieldUpdatedAt[key] = rTs;
    } else {
      merged[key] = lVal;
      mergedFieldUpdatedAt[key] = lTs;
    }
  }

  // Handle tombstone soft-delete resolution
  const localDeleted = local.deletedAt ?? 0;
  const remoteDeleted = remote.deletedAt ?? 0;
  const maxUpdated = Math.max(local.updatedAt || 0, remote.updatedAt || 0);
  let deletedAt: number | null = null;
  if (localDeleted > 0 || remoteDeleted > 0) {
    const latestDelete = Math.max(localDeleted, remoteDeleted);
    if (latestDelete >= maxUpdated) {
      deletedAt = latestDelete;
    }
  }

  return {
    merged: {
      ...(merged as T),
      id: local.id,
      updatedAt: maxUpdated,
      deletedAt,
      rev: Math.max(local.rev || 0, remote.rev || 0),
      fieldUpdatedAt: mergedFieldUpdatedAt,
    },
    conflicts,
  };
}
