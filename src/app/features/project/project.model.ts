import {
  IssueIntegrationCfgs,
  IssueProviderKey,
} from '../../op-log/model/legacy-compat-models';
import {
  WorkContextAdvancedCfgKey,
  WorkContextCommon,
} from '../work-context/work-context.model';
import { EntityState } from '@ngrx/entity';

// Lives in util/ so pure rounding helpers (round-time, round-duration) can
// consume it without importing from features/ (layer boundary). Re-exported
// here to keep the canonical import site stable for feature code.
export type { RoundTimeOption } from '../../util/round-time-option.model';

export interface ProjectBasicCfg {
  title: string;
  // TODO remove maybe
  isArchived?: boolean;
  // Completed projects are a celebrated finish; completing also sets isArchived
  // (so the project hides from the active menu), but isDone stays distinct so a
  // finish can be told apart from a quietly-shelved archive.
  isDone?: boolean;
  doneOn?: number | null;
  isHiddenFromMenu?: boolean;
  isEnableBacklog?: boolean;
  taskIds: string[];
  backlogTaskIds: string[];
  noteIds: string[];
}

export interface ProjectCopy extends ProjectBasicCfg, WorkContextCommon {
  id: string;
  created?: number;
  updated?: number;
  icon?: string | null;
  issueIntegrationCfgs?: IssueIntegrationCfgs;
}

export type Project = Readonly<ProjectCopy>;

export type ProjectCfgFormKey =
  | WorkContextAdvancedCfgKey
  | IssueProviderKey
  | 'basic'
  | 'theme';

export type ProjectState = EntityState<Project>;
