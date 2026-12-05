import { nanoid } from 'nanoid';
import { TaskSharedActions } from '../../../root-store/meta/task-shared.actions';
import { INBOX_PROJECT } from '../../project/project.const';
import { WorkContextType } from '../../work-context/work-context.model';
import { DEFAULT_TASK, Task, TaskReminderOptionId } from '../task.model';
import { remindOptionToMilliseconds } from '../util/remind-option-to-milliseconds';
import { isValidDBDateStr } from '../../../util/get-db-date-str';
import { getDeadlineAutoPlanFields } from '../util/get-deadline-auto-plan-fields';

const TITLE_MAX_CHARS = 500;
const NOTES_MAX_CHARS = 8 * 1024;
const LINK_MAX_CHARS = 2048;
const DUE_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const AUTOLOAD_TAG = /<(?=\s*(?:img|video|audio|iframe|object|embed|source|picture)\b)/gi;

export interface AgentCapture {
  id: string;
  task: {
    title: string;
    notes?: string;
    createdAt: number;
    dueDay?: string;
    dueTime?: [number, number];
    link?: string;
    deadlineDay?: string;
    deadlineTime?: [number, number];
  } | null;
}

const parseDueDay = (value: unknown): string | undefined =>
  typeof value === 'string' && isValidDBDateStr(value) && !value.startsWith('0')
    ? value
    : undefined;

const parseDueTime = (value: unknown): [number, number] | undefined => {
  if (typeof value !== 'string') return undefined;
  const m = DUE_TIME_RE.exec(value);
  return m ? [Number(m[1]), Number(m[2])] : undefined;
};

const toLocalTimestamp = (day: string, time: [number, number]): number => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, time[0], time[1]).getTime();
};

const toSchedule = (
  due: { dueDay?: string; dueTime?: [number, number] },
  defaultRemindOption: TaskReminderOptionId,
): Pick<Task, 'dueDay' | 'dueWithTime' | 'hasPlannedTime' | 'remindAt'> => {
  if (!due.dueDay) return {};
  if (!due.dueTime) return { dueDay: due.dueDay };
  const dueWithTime = toLocalTimestamp(due.dueDay, due.dueTime);
  const remindAt = remindOptionToMilliseconds(dueWithTime, defaultRemindOption);
  return {
    dueDay: undefined,
    dueWithTime,
    hasPlannedTime: true,
    ...(remindAt === undefined ? {} : { remindAt }),
  };
};

const toDeadline = (deadline: {
  deadlineDay?: string;
  deadlineTime?: [number, number];
}): Pick<Task, 'deadlineDay' | 'deadlineWithTime'> => {
  if (!deadline.deadlineDay) return {};
  if (!deadline.deadlineTime) return { deadlineDay: deadline.deadlineDay };
  return {
    deadlineWithTime: toLocalTimestamp(deadline.deadlineDay, deadline.deadlineTime),
  };
};

export const neutralizeAutoloadMedia = (notes: string): string =>
  notes.replace(/!+\[/g, '[').replace(AUTOLOAD_TAG, '&lt;');

const parseLink = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || value.length > LINK_MAX_CHARS) return undefined;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname
      ? value
      : undefined;
  } catch {
    return undefined;
  }
};

export const toCaptureTask = (
  payload: unknown,
  notesMaxChars: number = NOTES_MAX_CHARS,
): AgentCapture['task'] => {
  const p = payload as Record<string, unknown> | null;
  if (!p || p.v !== 1 || typeof p.title !== 'string') return null;
  const title = p.title.trim();
  const titleChars = [...title].length;
  if (titleChars === 0 || titleChars > TITLE_MAX_CHARS) return null;
  const notes =
    typeof p.notes === 'string'
      ? neutralizeAutoloadMedia([...p.notes].slice(0, notesMaxChars).join(''))
      : '';
  const link = parseLink(p.link);
  const createdAt = typeof p.createdAt === 'number' ? p.createdAt : Date.now();
  const dueDay = parseDueDay(p.dueDate);
  const dueTime = dueDay ? parseDueTime(p.dueTime) : undefined;
  const deadlineDay = parseDueDay(p.deadlineDate);
  const deadlineTime = deadlineDay ? parseDueTime(p.deadlineTime) : undefined;
  return {
    title,
    ...(notes && notes.trim() !== link ? { notes } : {}),
    createdAt,
    ...(dueDay ? { dueDay } : {}),
    ...(dueTime ? { dueTime } : {}),
    ...(link ? { link } : {}),
    ...(deadlineDay ? { deadlineDay } : {}),
    ...(deadlineTime ? { deadlineTime } : {}),
  };
};

export const addInboxTaskAction = (
  capture: AgentCapture,
  defaultEstimate: number,
  defaultRemindOption: TaskReminderOptionId,
  today?: Parameters<typeof getDeadlineAutoPlanFields>[0],
): ReturnType<typeof TaskSharedActions.addTask> => {
  const task = capture.task as NonNullable<AgentCapture['task']>;
  const deadline = toDeadline(task);
  return TaskSharedActions.addTask({
    task: {
      ...DEFAULT_TASK,
      id: capture.id,
      title: task.title,
      notes: task.notes ?? '',
      projectId: INBOX_PROJECT.id,
      created: task.createdAt,
      timeEstimate: defaultEstimate,
      ...toSchedule(task, defaultRemindOption),
      ...deadline,
      attachments: task.link
        ? [
            {
              id: nanoid(),
              type: 'LINK',
              path: task.link,
              title: task.title,
              icon: 'link',
            },
          ]
        : [],
    },
    workContextId: INBOX_PROJECT.id,
    workContextType: WorkContextType.PROJECT,
    isAddToBacklog: false,
    isAddToBottom: true,
    isIgnoreShortSyntax: true,
    ...(today && task.deadlineDay
      ? getDeadlineAutoPlanFields(today, deadline.deadlineDay, deadline.deadlineWithTime)
      : {}),
  });
};
