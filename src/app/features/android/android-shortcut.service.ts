import { computed, inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { filter, map } from 'rxjs/operators';
import { IS_ANDROID_WEB_VIEW } from '../../util/is-android-web-view';
import { isSingleEmoji } from '../../util/extract-first-emoji';
import { SnackService } from '../../core/snack/snack.service';
import { T } from '../../t.const';
import { WorkContextService } from '../work-context/work-context.service';
import { WorkContext, WorkContextType } from '../work-context/work-context.model';
import { TODAY_TAG } from '../tag/tag.const';
import { INBOX_PROJECT } from '../project/project.const';
import { androidInterface } from './android-interface';

export interface HomeScreenShortcutTarget {
  id: string;
  label: string;
  route: string;
  colorHex: string;
  glyph: string;
}

const DEFAULT_SHORTCUT_COLOR = '#2e7d6f';

const PINNABLE_SECTION_ROUTES: ReadonlyArray<{
  pattern: RegExp;
  id: string;
  route: string;
  titleKey: string;
  colorHex: string;
  glyph: string;
}> = [
  {
    pattern: /^\/planner$/,
    id: 'section:planner',
    route: '/planner',
    titleKey: T.MH.PLANNER,
    colorHex: '#3f51b5',
    glyph: '📅',
  },
  {
    pattern: /^\/habits$/,
    id: 'section:habits',
    route: '/habits',
    titleKey: T.MH.HABITS,
    colorHex: '#00897b',
    glyph: '♥',
  },
  {
    pattern: /^\/scheduled-list$/,
    id: 'section:scheduled-list',
    route: '/scheduled-list',
    titleKey: T.WW.RECURRING_TASKS,
    colorHex: '#5c6bc0',
    glyph: '↻',
  },
  {
    pattern: /^\/search$/,
    id: 'section:search',
    route: '/search',
    titleKey: T.MH.SEARCH,
    colorHex: '#546e7a',
    glyph: '⌕',
  },
  {
    pattern: /^\/archived-projects$/,
    id: 'section:archived-projects',
    route: '/archived-projects',
    titleKey: T.MH.ARCHIVED_PROJECTS,
    colorHex: '#607d8b',
    glyph: '□',
  },
];

const WORK_CONTEXT_ROUTE_REGEX = /^\/(project|tag)\/([^/]+)\/(tasks|history)$/;

export const resolveHomeScreenShortcutTarget = (
  rawUrl: string,
  activeWorkContext: WorkContext | null | undefined,
  activeTitle: string | null | undefined,
  translate: (key: string) => string,
): HomeScreenShortcutTarget | null => {
  const path = rawUrl.split(/[?#]/, 1)[0];

  const section = PINNABLE_SECTION_ROUTES.find((s) => s.pattern.test(path));
  if (section) {
    return {
      id: section.id,
      label: translate(section.titleKey),
      route: section.route,
      colorHex: section.colorHex,
      glyph: section.glyph,
    };
  }

  const match = WORK_CONTEXT_ROUTE_REGEX.exec(path);
  if (!match || !activeWorkContext) {
    return null;
  }

  const [, kind, contextId, subPage] = match;
  const baseLabel = (activeTitle || activeWorkContext.title || '').trim();
  if (!baseLabel) {
    return null;
  }

  const label =
    subPage === 'history' ? `${baseLabel} · ${translate(T.MH.HISTORY)}` : baseLabel;

  const tagColor =
    activeWorkContext.type === WorkContextType.TAG
      ? (activeWorkContext as { color?: string | null }).color
      : null;
  const colorHex = tagColor || activeWorkContext.theme?.primary || DEFAULT_SHORTCUT_COLOR;

  let glyph = '';
  if (activeWorkContext.icon && isSingleEmoji(activeWorkContext.icon)) {
    glyph = activeWorkContext.icon;
  } else if (kind === 'tag' && contextId === TODAY_TAG.id) {
    glyph = '☀';
  } else if (kind === 'project' && contextId === INBOX_PROJECT.id) {
    glyph = '✓';
  }

  return {
    id: `${kind}:${contextId}:${subPage}`,
    label,
    route: path,
    colorHex,
    glyph,
  };
};

@Injectable({
  providedIn: 'root',
})
export class AndroidShortcutService {
  private readonly _router = inject(Router);
  private readonly _workContextService = inject(WorkContextService);
  private readonly _translateService = inject(TranslateService);
  private readonly _snackService = inject(SnackService);

  private readonly _langChange = toSignal(this._translateService.onLangChange, {
    initialValue: null,
  });

  private readonly _activeWorkContext = toSignal(
    this._workContextService.activeWorkContext$,
    { initialValue: null },
  );

  private readonly _activeWorkContextTitle = toSignal(
    this._workContextService.activeWorkContextTitle$,
    { initialValue: null },
  );

  private readonly _url = toSignal(
    this._router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this._router.url },
  );

  readonly isNativeSupported =
    IS_ANDROID_WEB_VIEW && typeof androidInterface?.pinHomeScreenShortcut === 'function';

  readonly currentTarget = computed<HomeScreenShortcutTarget | null>(() => {
    this._langChange();
    return resolveHomeScreenShortcutTarget(
      this._url(),
      this._activeWorkContext(),
      this._activeWorkContextTitle(),
      (key) => this._translateService.instant(key),
    );
  });

  readonly canPinCurrentPage = computed<boolean>(
    () => this.isNativeSupported && this.currentTarget() !== null,
  );

  pinCurrentPage(): void {
    const target = this.currentTarget();
    if (!target || !this.isNativeSupported) {
      return;
    }

    const result = androidInterface.pinHomeScreenShortcut?.(
      target.id,
      target.label,
      target.route,
      target.colorHex,
      target.glyph,
    );

    if (result === 'requested') {
      this._snackService.open({
        type: 'SUCCESS',
        msg: T.F.ANDROID.SHORTCUT_REQUESTED,
        translateParams: { title: target.label },
      });
    } else if (result === 'unsupported') {
      this._snackService.open({
        type: 'WARNING',
        msg: T.F.ANDROID.SHORTCUT_UNSUPPORTED,
      });
    } else {
      this._snackService.open({
        type: 'ERROR',
        msg: T.F.ANDROID.SHORTCUT_FAILED,
      });
    }
  }
}
