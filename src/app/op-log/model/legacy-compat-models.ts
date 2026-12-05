import { createEntityAdapter, EntityAdapter, EntityState } from '@ngrx/entity';
import { createFeatureSelector, createReducer, createSelector, on } from '@ngrx/store';
import { loadAllData } from '../../root-store/meta/load-all-data.action';
import type { ArchiveModel } from '../../features/archive/archive.model';

export type { ArchiveModel };

// ── Plugin Persistence (retired, kept for sync/backup compatibility) ──────────

export interface PluginUserData {
  id: string;
  data: string;
}

export interface PluginMetadata {
  id: string;
  isEnabled: boolean;
}

export type PluginUserDataState = PluginUserData[];
export type PluginMetaDataState = PluginMetadata[];

export const PLUGIN_USER_DATA_FEATURE_NAME = 'pluginUserData';
export const PLUGIN_METADATA_FEATURE_NAME = 'pluginMetadata';

export const initialPluginUserDataState: PluginUserDataState = [];
export const initialPluginMetaDataState: PluginMetaDataState = [];

export const selectPluginUserDataFeatureState =
  createFeatureSelector<PluginUserDataState>(PLUGIN_USER_DATA_FEATURE_NAME);
export const selectPluginMetadataFeatureState =
  createFeatureSelector<PluginMetaDataState>(PLUGIN_METADATA_FEATURE_NAME);

export const pluginUserDataReducer = createReducer<PluginUserDataState>(
  initialPluginUserDataState,
  on(loadAllData, (state, { appDataComplete }) =>
    'pluginUserData' in appDataComplete && appDataComplete.pluginUserData
      ? appDataComplete.pluginUserData
      : state,
  ),
);

export const pluginMetadataReducer = createReducer<PluginMetaDataState>(
  initialPluginMetaDataState,
  on(loadAllData, (state, { appDataComplete }) =>
    'pluginMetadata' in appDataComplete && appDataComplete.pluginMetadata
      ? appDataComplete.pluginMetadata
      : state,
  ),
);

// ── Time Tracking (retired, kept for archive/sync compatibility) ──────────────

export type TTModelId = string;
export type TTDate = string;

export type TTModelIdMap<T> = Omit<
  Record<TTModelId, T>,
  keyof TTWorkContextData | keyof TimeTrackingState | 'workStart' | 'workEnd'
>;
export type TTDateMap<T> = Omit<
  Record<TTDate, T>,
  keyof TTWorkContextData | keyof TimeTrackingState | 'workStart' | 'workEnd'
>;

export interface TTWorkContextData {
  s?: number;
  e?: number;
  b?: number;
  bt?: number;
}

export type TTWorkSessionByDateMap = TTDateMap<TTWorkContextData>;
export type TTWorkContextSessionMap = TTModelIdMap<TTWorkSessionByDateMap>;

export interface TimeTrackingState {
  project: TTWorkContextSessionMap;
  tag: TTWorkContextSessionMap;
}

export const TIME_TRACKING_FEATURE_KEY = 'timeTracking';

export const initialTimeTrackingState: TimeTrackingState = {
  project: {},
  tag: {},
};

export const selectTimeTrackingState = createFeatureSelector<TimeTrackingState>(
  TIME_TRACKING_FEATURE_KEY,
);

export const timeTrackingReducer = createReducer<TimeTrackingState>(
  initialTimeTrackingState,
  on(loadAllData, (state, { appDataComplete }) =>
    'timeTracking' in appDataComplete && appDataComplete.timeTracking
      ? appDataComplete.timeTracking
      : state,
  ),
);

// ── Notes (retired, kept for sync/backup compatibility) ───────────────────────

export interface Note {
  id: string;
  projectId: string | null;
  isPinnedToToday: boolean;
  content: string;
  imgUrl?: string;
  isLock?: boolean;
  backgroundColor?: string;
  created: number;
  modified: number;
}

export interface NoteState extends EntityState<Note> {
  ids: string[];
  todayOrder: string[];
}

export const NOTE_FEATURE_NAME = 'note';
export const noteAdapter: EntityAdapter<Note> = createEntityAdapter<Note>();
export const initialNoteState: NoteState = noteAdapter.getInitialState({
  todayOrder: [],
}) as NoteState;

export const selectNoteFeatureState = createFeatureSelector<NoteState>(NOTE_FEATURE_NAME);
const { selectEntities: selectNoteEntities } = noteAdapter.getSelectors();
export const selectNoteEntitiesFromAdapter = selectNoteEntities;
export const selectNoteById = createSelector(
  selectNoteFeatureState,
  (state: NoteState, props: { id: string }): Note => state.entities[props.id] as Note,
);

export const noteReducer = createReducer<NoteState>(
  initialNoteState,
  on(loadAllData, (state, { appDataComplete }) =>
    appDataComplete.note ? appDataComplete.note : state,
  ),
);

// ── Issue Providers (retired, kept for sync/backup compatibility) ─────────────

export type IssueProviderKey = string;
export type IssueIntegrationCfgs = Record<string, unknown>;
export type IssueDataReduced = Record<string, unknown>;

export interface IssueProvider {
  id: string;
  isEnabled: boolean;
  issueProviderKey: IssueProviderKey;
  defaultProjectId?: string | null;
  defaultTagIds?: string[];
  pinnedSearch?: string | null;
  migratedFromProjectId?: string;
  isAutoPoll?: boolean;
  isAutoAddToBacklog?: boolean;
  isIntegratedAddTaskBar?: boolean;
  [key: string]: unknown;
}

export interface IssueProviderState extends EntityState<IssueProvider> {
  ids: string[];
}

export const ISSUE_PROVIDER_FEATURE_KEY = 'issueProvider';
export const issueProviderAdapter: EntityAdapter<IssueProvider> =
  createEntityAdapter<IssueProvider>();
export const issueProviderInitialState: IssueProviderState =
  issueProviderAdapter.getInitialState() as IssueProviderState;

export const selectIssueProviderState = createFeatureSelector<IssueProviderState>(
  ISSUE_PROVIDER_FEATURE_KEY,
);
const { selectEntities: selectIssueProviderEntities } =
  issueProviderAdapter.getSelectors();
export const selectIssueProviderEntitiesFromAdapter = selectIssueProviderEntities;
export const selectIssueProviderById = createSelector(
  selectIssueProviderState,
  (state: IssueProviderState, props: { id: string }): IssueProvider =>
    state.entities[props.id] as IssueProvider,
);

export const issueProviderReducer = createReducer<IssueProviderState>(
  issueProviderInitialState,
  on(loadAllData, (state, { appDataComplete }) =>
    appDataComplete.issueProvider ? appDataComplete.issueProvider : state,
  ),
);

// ── Boards (retired, kept for sync/backup compatibility) ──────────────────────

export interface BoardPanelCfg {
  id: string;
  title: string;
  taskIds: string[];
  includedTagIds: string[];
  excludedTagIds: string[];
  projectIds?: string[];
  taskDoneState: number;
  scheduledState: number;
  isParentTasksOnly: boolean;
  [key: string]: unknown;
}

export interface BoardCfg {
  id: string;
  title: string;
  cols: number;
  panels: BoardPanelCfg[];
  boardCols?: number;
}

export interface BoardsState {
  boardCfgs: BoardCfg[];
}

export const BOARDS_FEATURE_NAME = 'boards';
export const initialBoardsState: BoardsState = {
  boardCfgs: [],
};

export const selectBoardsState = createFeatureSelector<BoardsState>(BOARDS_FEATURE_NAME);

export const boardsReducer = createReducer<BoardsState>(
  initialBoardsState,
  on(loadAllData, (state, { appDataComplete }) =>
    appDataComplete.boards ? appDataComplete.boards : state,
  ),
);

// ── Metric (retired, kept for sync/backup compatibility) ──────────────────────

export interface ReflectionEntry {
  text: string;
  created: number;
}

export interface MetricCopy {
  id: string;
  focusSessions?: number[];
  notes?: string | null;
  remindTomorrow?: boolean;
  reflections?: ReflectionEntry[];
  impactOfWork?: number | null;
  energyCheckin?: number | null;
  totalWorkMinutes?: number | null;
  completedTasks?: number | null;
  plannedTasks?: number | null;
}

export type Metric = Readonly<MetricCopy>;
export type MetricState = EntityState<Metric>;

export const METRIC_FEATURE_NAME = 'metric';
export const metricAdapter: EntityAdapter<Metric> = createEntityAdapter<Metric>();
export const initialMetricState: MetricState = metricAdapter.getInitialState();

export const selectMetricFeatureState =
  createFeatureSelector<MetricState>(METRIC_FEATURE_NAME);
const { selectEntities: selectMetricEntities } = metricAdapter.getSelectors();
export const selectMetricEntitiesFromAdapter = selectMetricEntities;
export const selectMetricById = createSelector(
  selectMetricFeatureState,
  (state: MetricState, props: { id: string }): Metric =>
    state.entities[props.id] as Metric,
);

export const metricReducer = createReducer<MetricState>(
  initialMetricState,
  on(loadAllData, (state, { appDataComplete }) =>
    appDataComplete.metric ? appDataComplete.metric : state,
  ),
);
