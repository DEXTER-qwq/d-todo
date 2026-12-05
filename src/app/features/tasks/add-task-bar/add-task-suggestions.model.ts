import { Tag } from '../../tag/tag.model';
import { Project } from '../../project/project.model';

export interface AddTaskSuggestion {
  title: string;
  titleHighlighted?: string;

  // task only
  taskId?: string;
  isFromOtherContextAndTagOnlySearch?: boolean;

  // for add from tag context only
  ctx?: Tag | Project;
  tagIds?: string[];
  projectId: string;
}
