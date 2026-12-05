// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- grandfathered layer-boundary debt
import { DEFAULT_GLOBAL_CONFIG } from '../features/config/default-global-config.const';
import { createEmptyEntity } from './create-empty-entity';
import { AppDataComplete } from '../op-log/model/model-config';
import { initialTimeTrackingState } from '../op-log/model/legacy-compat-models';

export const createAppDataCompleteMock = (): AppDataComplete => ({
  project: {
    ...createEmptyEntity(),
  },
  menuTree: {
    tagTree: [],
    projectTree: [],
  },
  globalConfig: DEFAULT_GLOBAL_CONFIG,

  task: {
    ...createEmptyEntity(),
    ids: [],
    currentTaskId: null,
    selectedTaskId: null,
    taskDetailTargetPanel: null,
    lastCurrentTaskId: null,
    isDataLoaded: false,
  },
  tag: createEmptyEntity(),
  section: createEmptyEntity(),
  simpleCounter: {
    ...createEmptyEntity(),
    ids: [],
  },
  taskRepeatCfg: createEmptyEntity(),

  // OPTIONAL though they are really not
  reminders: [],
  note: {
    ...createEmptyEntity(),
    todayOrder: [],
  },
  metric: createEmptyEntity(),
  planner: { days: {}, addPlannedTasksDialogLastShown: undefined },
  issueProvider: createEmptyEntity() as any,
  boards: {
    boardCfgs: [],
  },
  timeTracking: {
    project: {},
    tag: {},
  },

  archiveYoung: {
    task: createEmptyEntity(),
    timeTracking: initialTimeTrackingState,
    lastTimeTrackingFlush: 0,
  },
  archiveOld: {
    task: createEmptyEntity(),
    timeTracking: initialTimeTrackingState,
    lastTimeTrackingFlush: 0,
  },

  pluginMetadata: [],
  pluginUserData: [],
});
