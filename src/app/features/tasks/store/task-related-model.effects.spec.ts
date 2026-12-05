import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import { of, Subject } from 'rxjs';
import { Action } from '@ngrx/store';
import { TaskRelatedModelEffects } from './task-related-model.effects';
import { GlobalConfigService } from '../../config/global-config.service';
import { HydrationStateService } from '../../../op-log/apply/hydration-state.service';
import { LOCAL_ACTIONS } from '../../../util/local-actions.token';
import { DEFAULT_TASK, Task } from '../task.model';
import { getDbDateStr } from '../../../util/get-db-date-str';
import { selectTodayTaskIds } from '../../work-context/store/work-context.selectors';
import { DateService } from '../../../core/date/date.service';
import { moveProjectTaskToRegularList } from '../../project/store/project.actions';
import { TaskSharedActions } from '../../../root-store/meta/task-shared.actions';
import { selectTaskEntities } from './task.selectors';

describe('TaskRelatedModelEffects', () => {
  let effects: TaskRelatedModelEffects;
  let actions$: Subject<Action>;
  let store: MockStore;

  const createTask = (id: string, partial: Partial<Task> = {}): Task => ({
    ...DEFAULT_TASK,
    id,
    title: `Task ${id}`,
    projectId: 'project-1',
    created: Date.now(),
    ...partial,
  });

  beforeEach(() => {
    actions$ = new Subject<Action>();

    const hydrationStateServiceSpy = jasmine.createSpyObj('HydrationStateService', [
      'isApplyingRemoteOps',
    ]);
    hydrationStateServiceSpy.isApplyingRemoteOps.and.returnValue(false);
    const dateServiceSpy = jasmine.createSpyObj<DateService>('DateService', [
      'todayStr',
      'getStartOfNextDayDiffMs',
    ]);
    dateServiceSpy.todayStr.and.returnValue(getDbDateStr());
    dateServiceSpy.getStartOfNextDayDiffMs.and.returnValue(0);

    TestBed.configureTestingModule({
      providers: [
        TaskRelatedModelEffects,
        provideMockActions(() => actions$),
        provideMockStore({
          selectors: [{ selector: selectTodayTaskIds, value: [] }],
        }),
        { provide: DateService, useValue: dateServiceSpy },
        {
          provide: GlobalConfigService,
          useValue: {
            tasks$: of({ isAutoAddWorkedOnToToday: true }),
          },
        },
        { provide: HydrationStateService, useValue: hydrationStateServiceSpy },
        { provide: LOCAL_ACTIONS, useValue: actions$ },
      ],
    });

    effects = TestBed.inject(TaskRelatedModelEffects);
    store = TestBed.inject(MockStore);
  });

  afterEach(() => {
    store.resetSelectors();
    actions$.complete();
  });

  describe('moveTaskToDone$', () => {
    const dropFromBacklogOnDone = (task: Task): Action[] => {
      store.overrideSelector(selectTaskEntities, { [task.id]: task });
      store.refreshState();
      const emissions: Action[] = [];
      const subscription = effects.moveTaskToDone$.subscribe((action) =>
        emissions.push(action),
      );
      actions$.next(
        moveProjectTaskToRegularList({
          taskId: task.id,
          afterTaskId: null,
          workContextId: 'project-1',
          src: 'BACKLOG',
          target: 'DONE',
        }),
      );
      subscription.unsubscribe();
      return emissions;
    };

    it('marks an open backlog task done', () => {
      expect(dropFromBacklogOnDone(createTask('task-1'))).toEqual([
        TaskSharedActions.updateTask({
          task: { id: 'task-1', changes: { isDone: true } },
        }),
      ]);
    });

    // A new `doneOn` stamp would turn a won't-do task into a completed one.
    it('leaves a done backlog task alone', () => {
      const wontDo = createTask('task-1', { isDone: true, doneOn: 5, wontDoOn: 5 });

      expect(dropFromBacklogOnDone(wontDo)).toEqual([]);
    });
  });
});
