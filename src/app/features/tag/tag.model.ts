import { EntityState } from '@ngrx/entity';
import {
  WorkContextAdvancedCfgKey,
  WorkContextCommon,
} from '../work-context/work-context.model';

export interface TagCopy extends WorkContextCommon {
  id: string;
  title: string;
  color?: string | null;
  created: number;
  updated?: number;
  taskIds: string[];
  icon?: string | null;
}

export type Tag = Readonly<TagCopy>;

export type TagState = EntityState<Tag>;

export type TagCfgFormKey = WorkContextAdvancedCfgKey | 'basic' | 'theme';
