import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { T } from '../../../t.const';
import { TaskMultiSelectService } from '../../tasks/task-multi-select.service';
import {
  CdkDrag,
  CdkDragPreview,
  CdkDragStart,
  CdkDropList,
} from '@angular/cdk/drag-drop';
import { PlannerTaskComponent } from '../planner-task/planner-task.component';
import { PlannerDeadlineTaskComponent } from '../planner-deadline-task/planner-deadline-task.component';
import { MatIcon } from '@angular/material/icon';
import { TaskCopy } from '../../tasks/task.model';
import { OVERDUE_LIST_ID } from '../planner.model';
import { TranslatePipe } from '@ngx-translate/core';
import { dragDelayForTouch } from '../../../util/input-intent';
import { LayoutService } from '../../../core-ui/layout/layout.service';
import { TaskMultiDragService } from '../../tasks/task-multi-drag.service';
import { TaskGroupDragPreviewComponent } from '../../tasks/task-group-drag-preview/task-group-drag-preview.component';

@Component({
  selector: 'planner-day-overdue',
  templateUrl: './planner-day-overdue.component.html',
  styleUrl: './planner-day-overdue.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CdkDropList,
    PlannerTaskComponent,
    PlannerDeadlineTaskComponent,
    CdkDrag,
    CdkDragPreview,
    TaskGroupDragPreviewComponent,
    MatIcon,
    TranslatePipe,
  ],
})
export class PlannerDayOverdueComponent {
  protected readonly multiSelect = inject(TaskMultiSelectService);
  protected readonly multiDrag = inject(TaskMultiDragService);
  private _layoutService = inject(LayoutService);
  overdueTasks = input<TaskCopy[] | null>();
  overdueDeadlineTasks = input<TaskCopy[] | null>();

  OVERDUE_LIST_ID = OVERDUE_LIST_ID;
  protected readonly T = T;
  protected readonly dragDelayForTouch = dragDelayForTouch;
  // Lock Y-axis on small screens only — on wider screens the planner uses a
  // multi-column grid where cross-column dragging requires horizontal movement.
  protected readonly isXs = this._layoutService.isXs;

  onDragStarted(task: TaskCopy, _ev: CdkDragStart): void {
    this.multiDrag.start(task, 'PLANNER');
  }

  onDragEnded(): void {
    this.multiDrag.finish();
  }

  onDropped(): void {}

  enterPredicate(drag: CdkDrag, drop: CdkDropList): boolean {
    return false;
  }
}
