import { Injectable } from '@angular/core';
import { BatchedTimeSyncEntry } from '../../core/util/batched-time-sync-accumulator';
import { AppStateSnapshot } from '../../op-log/core/types/backup.types';

/**
 * No-op shim retained for StateSnapshotService compatibility now that built-in
 * time tracking is removed.
 */
@Injectable({ providedIn: 'root' })
export class TaskTimeSyncService {
  accumulate(_taskId: string, _duration: number, _date: string): void {}

  shouldFlush(): boolean {
    return false;
  }

  flush(): void {}

  flushOne(_taskId: string): void {}

  clearOne(_taskId: string): void {}

  clear(): void {}

  projectSnapshot(
    snapshot: AppStateSnapshot,
    _additionalPendingEntries: BatchedTimeSyncEntry[] = [],
  ): AppStateSnapshot {
    return snapshot;
  }
}
