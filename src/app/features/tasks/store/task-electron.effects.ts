import { inject, Injectable } from '@angular/core';
import { createEffect } from '@ngrx/effects';
import { combineLatest } from 'rxjs';
import { selectTaskSchedulingSnapshot } from './task.selectors';
import {
  selectTodayStr,
  selectStartOfNextDayDiffMs,
} from '../../../root-store/app-state/app-state.selectors';
import { countDueTasks } from '../util/count-due-tasks';
import { IS_ELECTRON_TOKEN } from '../../../app.constants';
import { skipDuringSyncWindow } from '../../../util/skip-during-sync-window.operator';
import { HydrationStateService } from '../../../op-log/apply/hydration-state.service';
import { SyncTriggerService } from '../../../imex/sync/sync-trigger.service';
import { Store } from '@ngrx/store';
import { distinctUntilChanged, map, skipWhile, tap } from 'rxjs/operators';
import { GlobalConfigService } from '../../config/global-config.service';

@Injectable()
export class TaskElectronEffects {
  private _store$ = inject<Store<any>>(Store);
  private _configService = inject(GlobalConfigService);
  private _hydrationState = inject(HydrationStateService);
  private _syncTrigger = inject(SyncTriggerService);
  private _isElectron = inject(IS_ELECTRON_TOKEN);

  syncDueTaskBadge$ = createEffect(
    () =>
      combineLatest([
        this._store$.select(selectTaskSchedulingSnapshot),
        this._store$.select(selectTodayStr),
        this._store$.select(selectStartOfNextDayDiffMs),
        this._configService.misc$,
        this._hydrationState.isInSyncWindow$,
        this._syncTrigger.initialSyncGateOpen$,
      ]).pipe(
        skipDuringSyncWindow(),
        map(([tasks, today, dayOffset, misc]) =>
          misc.isShowDueTaskBadge && today
            ? countDueTasks(tasks, today, dayOffset ?? 0)
            : 0,
        ),
        distinctUntilChanged(),
        skipWhile((count) => count === 0),
        tap((count) => {
          if (this._isElectron) {
            window.ea.setDueTaskBadge(count);
          }
        }),
      ),
    { dispatch: false },
  );
}
