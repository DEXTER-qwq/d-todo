import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { combineLatest, Observable } from 'rxjs';
import { map, shareReplay, startWith } from 'rxjs/operators';
import { MentionConfig, Mentions } from '../../ui/mentions/mention-config';
import { GlobalConfigService } from '../config/global-config.service';
import { TagService } from '../tag/tag.service';
import { ProjectService } from '../project/project.service';
import {
  CHRONO_SUGGESTIONS,
  REPEAT_SUGGESTIONS,
} from './add-task-bar/add-task-bar.const';
import { DEFAULT_PROJECT_ICON, INBOX_PROJECT } from '../project/project.const';
import {
  DEFAULT_PROJECT_COLOR,
  DEFAULT_TAG_COLOR,
} from '../work-context/work-context.const';
import { isSingleEmoji } from '../../util/extract-first-emoji';
import { MentionItem } from '../../ui/mentions/mention-types';
import { ShortSyntaxConfig } from '../config/global-config.model';
import { Tag } from '../tag/tag.model';
import { Project } from '../project/project.model';
import { getProjectTitle } from '../project/project-title.util';

interface MentionListItem extends MentionItem {
  title: string;
  id?: string;
  icon?: string;
  color?: string;
  isEmoji?: boolean;
  isProject?: boolean;
}

const toChronoItems = (titles: string[]): MentionListItem[] =>
  titles.map((title) => ({ title, icon: 'schedule' }));

const buildMentionConfig = (
  cfg: ShortSyntaxConfig,
  tagSuggestions: Tag[],
  projectSuggestions: Project[],
  isWithRepeat: boolean,
  isIncludeProjectsInHash = false,
  translate?: TranslateService,
): MentionConfig => {
  const mentions: Mentions[] = [];
  if (cfg.isEnableTag || (cfg.isEnableProject && isIncludeProjectsInHash)) {
    const hashProjects: MentionListItem[] =
      cfg.isEnableProject && isIncludeProjectsInHash
        ? projectSuggestions
            .filter((project) => !project.isArchived)
            .map(
              (project): MentionListItem => ({
                title: translate ? getProjectTitle(project, translate) : project.title,
                id: project.id,
                icon: project.icon || DEFAULT_PROJECT_ICON,
                color: project.theme?.primary || DEFAULT_PROJECT_COLOR,
                isEmoji: !!project.icon && isSingleEmoji(project.icon),
                isProject: true,
              }),
            )
            // Inbox is the default destination for tasks without a project;
            // keep it at the top of the # list so it is one Enter away.
            .sort((a, b) =>
              a.id === INBOX_PROJECT.id ? -1 : b.id === INBOX_PROJECT.id ? 1 : 0,
            )
        : [];
    // Project-first: a same-named tag is not offered under `#` (the project
    // wins in the parser), so the list has no dead entry. Tags with other
    // names keep working through the same trigger.
    const hashProjectTitles = new Set(
      hashProjects.map((project) => project.title.trim().toLowerCase()),
    );
    const hashTags: MentionListItem[] = cfg.isEnableTag
      ? tagSuggestions
          .filter(
            (tag) =>
              !isIncludeProjectsInHash ||
              !hashProjectTitles.has(tag.title.trim().toLowerCase()),
          )
          .map(
            (tag): MentionListItem => ({
              title: tag.title,
              id: tag.id,
              icon: tag.icon || 'label',
              color: tag.color || tag.theme?.primary || DEFAULT_TAG_COLOR,
              isEmoji: !!tag.icon && isSingleEmoji(tag.icon),
            }),
          )
      : [];
    if (hashProjects.length || hashTags.length) {
      mentions.push({
        items: [...hashProjects, ...hashTags],
        labelKey: 'title',
        triggerChar: '#',
        // Keep the deliberate order: Inbox first, then projects, then tags.
        disableSort: true,
      });
    }
  }
  if (cfg.isEnableDue) {
    mentions.push({
      items: toChronoItems(
        isWithRepeat
          ? [...CHRONO_SUGGESTIONS, ...REPEAT_SUGGESTIONS]
          : CHRONO_SUGGESTIONS,
      ),
      labelKey: 'title',
      triggerChar: '@',
    });
  }
  if (cfg.isEnableDeadline) {
    mentions.push({
      items: toChronoItems(CHRONO_SUGGESTIONS),
      labelKey: 'title',
      triggerChar: '!',
    });
  }
  if (cfg.isEnableProject) {
    mentions.push({
      items: projectSuggestions.map(
        (project): MentionListItem => ({
          title: project.title,
          id: project.id,
          icon: project.icon || DEFAULT_PROJECT_ICON,
          color: project.theme?.primary || DEFAULT_PROJECT_COLOR,
          isEmoji: !!project.icon && isSingleEmoji(project.icon),
        }),
      ),
      labelKey: 'title',
      triggerChar: '+',
    });
  }
  return {
    mentions,
    triggerChar: undefined,
  } as MentionConfig;
};

/**
 * Single source of truth for the task short-syntax (#tag, @due, +project)
 * autocomplete config. Used by AddTaskBarComponent and TaskTitleComponent.
 *
 * Exposed as a root-provided service (not a factory) so the sort/filter
 * pipeline runs once, shared across every editor instance.
 */
@Injectable({ providedIn: 'root' })
export class MentionConfigService {
  private readonly _globalConfigService = inject(GlobalConfigService);
  private readonly _tagService = inject(TagService);
  private readonly _projectService = inject(ProjectService);
  private readonly _translateService = inject(TranslateService);

  private readonly _sources$ = combineLatest([
    this._globalConfigService.shortSyntax$,
    this._tagService.tagsNoMyDayAndNoListSorted$,
    // includes menu-hidden projects: hiding only affects the sidebar (#11190)
    this._projectService.listSorted$,
    // Project titles are translated at build time (Inbox); rebuild the list
    // when the UI language changes or it keeps the previous language's label.
    this._translateService.onLangChange.pipe(startWith(null)),
  ]);

  // Title edits of existing tasks: recurrence phrases are parsed as plain
  // dates there, so they are not offered.
  readonly mentionConfig$: Observable<MentionConfig> = this._sources$.pipe(
    map(([cfg, tags, projects]) =>
      buildMentionConfig(cfg, tags, projects, false, false, this._translateService),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  // Task creation: the due-date trigger also offers recurrence phrases.
  readonly addTaskBarMentionConfig$: Observable<MentionConfig> = this._sources$.pipe(
    // Project-first while composing a task: `#` autocompletes existing
    // projects too, not just tags (the parser assigns the project).
    map(([cfg, tags, projects]) =>
      buildMentionConfig(cfg, tags, projects, true, true, this._translateService),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );
}
