import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { TranslatePipe } from '@ngx-translate/core';
import { T } from '../../../t.const';
import { PlannerService } from '../planner.service';
import { PlannerTaskComponent } from '../planner-task/planner-task.component';
import { PlannerDay, ScheduleItemType } from '../planner.model';
import { TaskCopy } from '../../tasks/task.model';
import { selectAllTasks, selectUndoneOverdue } from '../../tasks/store/task.selectors';
import { DateService } from '../../../core/date/date.service';
import { DateTimeFormatService } from '../../../core/date-time-format/date-time-format.service';
import { safeFormatDate } from '../../../util/safe-format-date';
import { getDbDateStr } from '../../../util/get-db-date-str';
import { parseDbDateStr } from '../../../util/parse-db-date-str';
import { getDiffInDays } from '../../../util/get-diff-in-days';
import { ShortDate2Pipe } from '../../../ui/pipes/short-date2.pipe';

interface PlannerMobileDay {
  dayDate: string;
  rows: TaskCopy[];
  /** Translation key for 今天 / 明天; absent for other days. */
  labelKey?: string;
  /** Weekday label for other days ("周一"). */
  label?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Upper bound for the day window extended to fit far-future tasks. Beyond a
 * year the planner builds too many day objects at once; those users can still
 * scroll-load via the list (see onScroll).
 */
const MAX_AUTO_WINDOW_DAYS = 366;

/**
 * MS To Do-style planned view for phones: one flat list grouped by day
 * (overdue first), no week strip, no hour budgets. The desktop keeps the
 * timeline plan view.
 */
@Component({
  selector: 'planner-mobile',
  templateUrl: './planner-mobile.component.html',
  styleUrl: './planner-mobile.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PlannerTaskComponent, ShortDate2Pipe],
})
export class PlannerMobileComponent {
  private _plannerService = inject(PlannerService);
  private _store = inject(Store);
  private _dateService = inject(DateService);
  private _dateTimeFormatService = inject(DateTimeFormatService);

  readonly T = T;

  private readonly _days = toSignal(this._plannerService.days$, { initialValue: [] });
  readonly overdue = toSignal(this._store.select(selectUndoneOverdue), {
    initialValue: [],
  });

  readonly days = computed<PlannerMobileDay[]>(() => {
    const todayStr = this._dateService.todayStr();
    const tomorrowStr = getDbDateStr(parseDbDateStr(todayStr).getTime() + DAY_MS);
    const locale = this._dateTimeFormatService.currentLocale();
    const groups: PlannerMobileDay[] = [];
    for (const day of this._days()) {
      const rows = this._rowsForDay(day);
      if (!rows.length) {
        continue;
      }
      groups.push({
        dayDate: day.dayDate,
        rows,
        labelKey:
          day.dayDate === todayStr
            ? T.G.TODAY
            : day.dayDate === tomorrowStr
              ? T.G.TOMORROW
              : undefined,
        label: safeFormatDate(day.dayDate, 'EEE', locale),
      });
    }
    return groups;
  });

  readonly isAnythingPlanned = computed(
    () => this.overdue().length > 0 || this.days().length > 0,
  );

  private readonly _allTasks = toSignal(this._store.select(selectAllTasks), {
    initialValue: [] as TaskCopy[],
  });

  /** Latest due day among undone tasks — the list must reach it, not stop at the initial window. */
  private readonly _furthestPlannedDay = computed<string | null>(() => {
    const todayStr = this._dateService.todayStr();
    let furthest: string | null = null;
    for (const task of this._allTasks()) {
      if (task.isDone) {
        continue;
      }
      const day =
        task.dueDay ??
        (task.dueWithTime ? getDbDateStr(new Date(task.dueWithTime)) : null);
      if (!day || day < todayStr) {
        continue;
      }
      if (!furthest || day > furthest) {
        furthest = day;
      }
    }
    return furthest;
  });

  constructor() {
    // The service starts with a short window (a week on phones); a task planned
    // further out would otherwise never render.
    effect(() => {
      const furthest = this._furthestPlannedDay();
      if (!furthest) {
        return;
      }
      const today = parseDbDateStr(this._dateService.todayStr());
      const diff = getDiffInDays(today, parseDbDateStr(furthest));
      if (diff >= 0 && diff <= MAX_AUTO_WINDOW_DAYS) {
        this._plannerService.ensureDayLoaded(furthest);
      }
    });
  }

  private _rowsForDay(day: PlannerDay): TaskCopy[] {
    const rows: TaskCopy[] = [];
    const seen = new Set<string>();
    const add = (task: TaskCopy): void => {
      if (!seen.has(task.id)) {
        seen.add(task.id);
        rows.push(task);
      }
    };
    // Time-scheduled items first (already sorted by start), then the day's
    // all-day tasks and deadline tasks.
    for (const item of day.scheduledIItems) {
      if (item.type === ScheduleItemType.Task) {
        add(item.task);
      }
    }
    day.tasks.forEach(add);
    day.deadlineTasks.forEach(add);
    return rows;
  }
}
