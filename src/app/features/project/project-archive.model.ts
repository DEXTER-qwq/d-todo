import { Task, TaskState } from '../tasks/task.model';
import { EntityState } from '@ngrx/entity';
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- grandfathered feature-boundary debt (#8299)
import { TaskAttachment } from '../tasks/task-attachment/task-attachment.model';
import { Tag } from '../tag/tag.model';
import { MetricState, NoteState } from '../../op-log/model/legacy-compat-models';
import { Project } from './project.model';

export interface ProjectArchivedRelatedData {
  note?: NoteState;
  task?: TaskState;
  taskArchive?: EntityState<Task>;
  taskAttachment?: EntityState<TaskAttachment>;
  taskTag?: EntityState<Tag>;
  metric?: MetricState;
}

export interface ExportedProject extends Project {
  relatedModels: ProjectArchivedRelatedData;
}

export interface ProjectArchive {
  [key: string]: string;
}
