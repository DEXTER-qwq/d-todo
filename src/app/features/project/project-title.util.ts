import { TranslateService } from '@ngx-translate/core';
import { T } from '../../t.const';
import { Project } from './project.model';
import { INBOX_PROJECT } from './project.const';

/**
 * Project titles are stored data, but the built-in Inbox project is a special
 * case: its stored title is the English "Inbox" while the UI exposes it through
 * G.INBOX_PROJECT_TITLE. Use this anywhere a project title is rendered outside
 * the work-context service (pickers, menus, chips).
 */
export const getProjectTitle = (
  project: Pick<Project, 'id' | 'title'>,
  translate: TranslateService,
): string =>
  project.id === INBOX_PROJECT.id && project.title === INBOX_PROJECT.title
    ? translate.instant(T.G.INBOX_PROJECT_TITLE)
    : project.title;
