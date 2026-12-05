import { createSelector } from '@ngrx/store';
import { Dictionary } from '@ngrx/entity';
import { selectTodayTaskIds } from '../../work-context/store/work-context.selectors';
import {
  selectLaterTodayStructure,
  selectTaskEntities,
  SnapshotStructureEntry,
} from '../../tasks/store/task.selectors';
import {
  selectProjectFeatureState,
  selectUnarchivedVisibleProjects,
} from '../../project/store/project.selectors';
import {
  selectStartOfNextDayDiffMs,
  selectTodayStr,
} from '../../../root-store/app-state/app-state.selectors';
import {
  AndroidWidgetData,
  AndroidWidgetProject,
  AndroidWidgetTask,
} from '../android-widget.model';
import { Task } from '../../tasks/task.model';
import { sortDoneTasksByDoneDate } from '../../work-context/work-context.util';
import {
  getEndOfTodayTime,
  isInLaterTodayWindow,
} from '../../tasks/util/later-today-window';
import { selectSectionsByContextIdMap } from '../../section/store/section.selectors';
import { groupTasksBySection } from '../../section/section.util';
import { Section } from '../../section/section.model';
import { TODAY_TAG } from '../../tag/tag.const';

/**
 * The instant the logical day `dayStr` stops being "today": local midnight after it,
 * plus the user's start-of-next-day offset. This is the whole of what native needs to
 * judge staleness (`now >= validUntil`), so the app's day rules never get mirrored
 * into Kotlin/Swift — see AndroidWidgetData.validUntil.
 *
 * Pure in its arguments — deliberately no Date.now(), so the day boundary stays
 * deterministic (only the task order below reads the clock). `new Date(y, m, d)`
 * normalizes month/year overflow and lands on LOCAL midnight, which keeps the
 * boundary right across DST where a naive +24h would drift by an hour.
 */
export const getWidgetValidUntil = (
  dayStr: string,
  startOfNextDayDiffMs: number,
): number => {
  const [year, month, day] = dayStr.split('-').map(Number);
  return new Date(year, month - 1, day + 1).getTime() + startOfNextDayDiffMs;
};

/**
 * Today's tasks in the order the Today screen shows them (#11109): the main list
 * (unsectioned tasks, then each Today section), then the "Later Today" panel's
 * entries in the panel's order (by start time), then the done ones newest-first
 * like the Done list. Membership stays today's task ids; only the order follows
 * the screen. Reusing the panel's selector and the work view's section grouping
 * keeps the two from drifting apart. Not mirrored: the per-device customizer
 * sort/group (localStorage, not store state) and collapsed sections — the widget
 * cannot collapse, so their tasks stay listed.
 *
 * Like the main list, only a task's OWN upcoming start moves it to the later
 * block. A parent the panel lists for a scheduled subtask shows in both lists on
 * screen; the widget has one row per task and keeps its manual main-list place.
 *
 * shortcut: the order is a snapshot. Memoization freezes `now` until an input
 * changes, and nothing pushes while the app is in the background, so an
 * appointment whose start passes stays in the later block (still in time order)
 * until a selector input changes — a push alone (pause, sync end) re-sends the
 * memoized order. Following the clock needs start times in the blob and native
 * ordering.
 */
const orderTodayTasksLikeTodayScreen = (
  todayTaskIds: string[],
  taskEntities: Dictionary<Task>,
  screen: {
    laterTodayStructure: readonly SnapshotStructureEntry[];
    todaySections: readonly Section[];
    endOfTodayTime: number;
  },
): Task[] => {
  const now = Date.now();
  const laterTodayRank = new Map(
    screen.laterTodayStructure.map((entry, i) => [entry.id, i]),
  );
  const mainList: Task[] = [];
  const laterToday: Task[] = [];
  const done: Task[] = [];
  for (const task of todayTaskIds.map((id) => taskEntities[id])) {
    if (!task) {
      continue;
    }
    if (task.isDone) {
      done.push(task);
    } else if (
      laterTodayRank.has(task.id) &&
      isInLaterTodayWindow(task.dueWithTime, now, screen.endOfTodayTime)
    ) {
      laterToday.push(task);
    } else {
      mainList.push(task);
    }
  }
  laterToday.sort(
    (a, b) => (laterTodayRank.get(a.id) ?? 0) - (laterTodayRank.get(b.id) ?? 0),
  );
  const { dict, noSection } = groupTasksBySection(mainList, screen.todaySections);
  return [
    ...noSection,
    ...screen.todaySections.flatMap((section) => dict[section.id]),
    ...laterToday,
    ...sortDoneTasksByDoneDate(done),
  ];
};

/** Rows a project widget can show; matches the native list's MAX_TASKS. */
const MAX_WIDGET_PROJECT_TASKS = 20;

/**
 * Done tasks per project kept for the native tap grace (see selectAndroidWidgetData).
 * Covers several checkbox taps within the five seconds; more would only be
 * filtered out natively on every push.
 */
const MAX_WIDGET_PROJECT_DONE_TASKS = 5;

/**
 * Projects today's tasks, plus the tasks of every project a widget can be
 * pointed at (#9518), into the exact `widget_data` blob shape, so downstream
 * consumers get referential stability from the selector memoization and cheap
 * change detection via JSON comparison in WidgetDataService.
 *
 * A project list holds up to 20 open tasks in the project's own order (list, then
 * backlog), plus its few most recently done tasks in their place. Native shows a
 * done task only for five seconds after the widget's own checkbox tap on it, by
 * local tap time (WidgetData.PROJECT_DONE_TASK_GRACE_MS). Such a task is among the
 * newest done, so keeping those lets the row stay checked through the push that
 * applies the tap. Done tasks never count against the 20 open rows.
 */
export const selectAndroidWidgetData = createSelector(
  selectTodayTaskIds,
  selectTaskEntities,
  selectProjectFeatureState,
  selectUnarchivedVisibleProjects,
  selectTodayStr,
  selectStartOfNextDayDiffMs,
  selectLaterTodayStructure,
  selectSectionsByContextIdMap,
  (
    todayTaskIds,
    taskEntities,
    projectState,
    visibleProjects,
    dayStr,
    startOfNextDayDiffMs,
    laterTodayStructure,
    sectionsByContextId,
  ): AndroidWidgetData => {
    const tasks: AndroidWidgetTask[] = [];
    const projectColors: { [projectId: string]: string } = {};
    const toWidgetTask = (task: Task): AndroidWidgetTask => {
      const widgetTask: AndroidWidgetTask = {
        id: task.id,
        title: task.title,
        isDone: task.isDone,
      };
      if (task.projectId) {
        widgetTask.projectId = task.projectId;
        const color = projectState.entities[task.projectId]?.theme?.primary;
        if (color) {
          projectColors[task.projectId] = color;
        }
      }
      return widgetTask;
    };

    for (const task of orderTodayTasksLikeTodayScreen(todayTaskIds, taskEntities, {
      laterTodayStructure,
      todaySections: sectionsByContextId.get(TODAY_TAG.id) ?? [],
      endOfTodayTime: getEndOfTodayTime(dayStr, startOfNextDayDiffMs),
    })) {
      tasks.push(toWidgetTask(task));
    }

    const projects: AndroidWidgetProject[] = visibleProjects.map((project) => {
      const listed: Task[] = [];
      const done: Task[] = [];
      let openCount = 0;
      for (const taskId of [
        ...(project.taskIds || []),
        ...(project.backlogTaskIds || []),
      ]) {
        const task = taskEntities[taskId];
        if (!task) {
          continue;
        }
        if (task.isDone) {
          done.push(task);
          listed.push(task);
        } else if (openCount < MAX_WIDGET_PROJECT_TASKS) {
          openCount++;
          listed.push(task);
        }
      }
      const recentlyDone = new Set(
        sortDoneTasksByDoneDate(done).slice(0, MAX_WIDGET_PROJECT_DONE_TASKS),
      );
      return {
        id: project.id,
        title: project.title,
        tasks: listed
          .filter((task) => !task.isDone || recentlyDone.has(task))
          .map(toWidgetTask),
      };
    });

    return {
      v: 1,
      dayStr,
      validUntil: getWidgetValidUntil(dayStr, startOfNextDayDiffMs),
      tasks,
      projectColors,
      currentTask: null,
      projects,
    };
  },
);
