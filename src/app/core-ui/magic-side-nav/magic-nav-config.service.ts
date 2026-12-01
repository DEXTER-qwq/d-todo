import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { MatDialog } from '@angular/material/dialog';

import { WorkContextType } from '../../features/work-context/work-context.model';
import { WorkContextService } from '../../features/work-context/work-context.service';
import { TagService } from '../../features/tag/tag.service';
import { T } from '../../t.const';
import { LS } from '../../core/persistence/storage-keys.const';
import {
  selectArchivedProjects,
  selectUnarchivedProjects,
  selectUnarchivedVisibleProjects,
} from '../../features/project/store/project.selectors';
import { toggleHideFromMenu } from '../../features/project/store/project.actions';
import { NavConfig, NavItem } from './magic-side-nav.model';
import { NAV_SECTION_ICON } from './nav-section-icons.const';
import { lsGetBoolean, lsSetItem } from '../../util/ls-util';
import { MenuTreeService } from '../../features/menu-tree/menu-tree.service';
import { Router } from '@angular/router';
import { LayoutService } from '../layout/layout.service';

import { GlobalConfigService } from '../../features/config/global-config.service';
import { AppFeaturesConfig } from '../../features/config/global-config.model';
import { SnackService } from '../../core/snack/snack.service';
import { ProjectService } from '../../features/project/project.service';
import { TranslateService } from '@ngx-translate/core';
import { MenuTreeKind } from '../../features/menu-tree/store/menu-tree.model';
import { NavTreeItem } from './magic-side-nav.model';

@Injectable({
  providedIn: 'root',
})
export class MagicNavConfigService {
  private readonly _workContextService = inject(WorkContextService);
  private readonly _tagService = inject(TagService);
  private readonly _matDialog = inject(MatDialog);
  private readonly _store = inject(Store);
  private readonly _menuTreeService = inject(MenuTreeService);
  private readonly _configService = inject(GlobalConfigService);
  private readonly _snackService = inject(SnackService);
  private readonly _router = inject(Router);
  private readonly _projectService = inject(ProjectService);
  private readonly _translateService = inject(TranslateService);
  private readonly _layoutService = inject(LayoutService);

  private readonly _pendingRenameId = signal<string | null>(null);
  readonly pendingRenameId = this._pendingRenameId.asReadonly();

  // Simple state signals
  // Projects start expanded (MS To Do-style); the header can still collapse
  // them for the current session, but a reload starts expanded again.
  private readonly _isProjectsExpanded = signal(true);
  private readonly _isTagsExpanded = signal(lsGetBoolean(LS.IS_TAG_LIST_EXPANDED, true));
  private readonly _isViewsExpanded = signal(
    lsGetBoolean(LS.IS_VIEW_LIST_EXPANDED, true),
  );

  // Data signals
  private readonly _mainWorkContext = toSignal(
    this._workContextService.mainWorkContext$,
    { initialValue: null },
  );
  private readonly _inboxContext = toSignal(this._workContextService.inboxWorkContext$, {
    initialValue: null,
  });
  private readonly _visibleProjects = toSignal(
    this._store.select(selectUnarchivedVisibleProjects),
    { initialValue: [] },
  );

  private readonly _allUnarchivedProjects = toSignal(
    this._store.select(selectUnarchivedProjects),
    { initialValue: [] },
  );
  private readonly _archivedProjects = toSignal(
    this._store.select(selectArchivedProjects),
    { initialValue: [] },
  );
  private readonly _tags = toSignal(this._tagService.tagsNoMyDayAndNoList$, {
    initialValue: [],
  });
  private readonly isPlannerEnabled = computed(
    () => this._configService.appFeatures().isPlannerEnabled,
  );
  private readonly isHabitsEnabled = computed(
    () => this._configService.appFeatures().isHabitsEnabled,
  );
  readonly isHideNavTaskCount = computed(
    () => this._configService.misc()?.isHideNavTaskCount ?? false,
  );
  readonly areInitialTreesReady = computed(() => {
    const visibleProjects = this._visibleProjects();
    const tags = this._tags();

    const areProjectsReady =
      visibleProjects.length === 0 || this._menuTreeService.hasProjectTree();
    const areTagsReady = tags.length === 0 || this._menuTreeService.hasTagTree();

    return areProjectsReady && areTagsReady;
  });

  constructor() {
    // TODO these should probably live in the _menuTreeService
    effect(() => {
      const projects = this._visibleProjects();
      if (projects.length && !this._menuTreeService.hasProjectTree()) {
        this._menuTreeService.initializeProjectTree(projects);
      }
    });

    // TODO these should probably live in the _menuTreeService
    effect(() => {
      const tags = this._tags();
      if (tags.length && !this._menuTreeService.hasTagTree()) {
        this._menuTreeService.initializeTagTree(tags);
      }
    });
  }

  // Main navigation configuration
  readonly navConfig = computed<NavConfig>(() => ({
    items: [
      // Work Context Items
      ...this._buildWorkContextItems(),

      // Separator

      // Main Routes
      ...this._buildMainRoutesItems(),

      // Flat project list: no "Projects" group/header, no folder hierarchy.
      { type: 'separator', id: 'sep-projects' },
      this._buildProjectTreeItem(),

      // Settings moved into the desktop account header; this route stays for
      // the mobile drawer and is filtered out on desktop. The "new project"
      // action is a pinned footer in magic-side-nav, not a scrolling item.
      {
        type: 'route',
        id: 'settings',
        label: T.MH.SETTINGS,
        icon: NAV_SECTION_ICON.SETTINGS,
        route: '/config',
        tourClass: 'tour-settingsMenuBtn',
      },
    ],
    fullModeByDefault: true,
    showLabels: true,
    resizable: true,
    minWidth: 190,
    maxWidth: 400,
    defaultWidth: 260,
    collapseThreshold: 150,
    expandThreshold: 180,
  }));

  // Simple action handler
  onNavItemClick(item: NavItem): void {
    switch (item.type) {
      case 'href':
        window.open(item.href, '_blank');
        break;
      case 'action':
      case 'plugin':
        item.action?.();
        break;
      default:
        // Routes and groups handled elsewhere
        break;
    }
  }

  // Private helpers
  private _buildWorkContextItems(): NavItem[] {
    const items: NavItem[] = [];
    const mainContext = this._mainWorkContext();
    const inboxContext = this._inboxContext();

    if (mainContext) {
      items.push({
        type: 'workContext',
        id: `main-${mainContext.id}`,
        label: mainContext.title,
        icon: mainContext.icon || 'today',
        route: `/tag/${mainContext.id}/tasks`,
        workContext: mainContext,
        workContextType: WorkContextType.TAG,
        defaultIcon: 'today',
      });
    }

    if (inboxContext) {
      items.push({
        type: 'workContext',
        id: `inbox-${inboxContext.id}`,
        label: inboxContext.title,
        icon: inboxContext.icon || 'inbox',
        route: `/project/${inboxContext.id}/tasks`,
        workContext: inboxContext,
        workContextType: WorkContextType.PROJECT,
        defaultIcon: 'inbox',
      });
    }

    return items;
  }

  private _buildProjectTreeItem(): NavItem {
    const treeItem: NavTreeItem = {
      type: 'tree',
      id: 'project-tree',
      label: T.MH.PROJECTS,
      icon: 'folder',
      treeKind: MenuTreeKind.PROJECT,
      tree: this._menuTreeService.buildProjectViewTree(this._visibleProjects()),
      hideHeader: true,
      action: () => this._toggleProjectsExpanded(),
      additionalButtons: [
        {
          id: 'add-project-folder',
          icon: 'create_new_folder',
          tooltip: T.F.PROJECT_FOLDER.TOOLTIP_CREATE,
          action: () => this.createProjectFolderInline(null),
        },
        {
          id: 'add-project',
          icon: 'add',
          tooltip: T.MH.CREATE_PROJECT,
          action: () => this.createProjectInline(null),
        },
      ],
    };
    return treeItem;
  }

  createProjectFolderInline(
    parentFolderId: string | null,
    projectIdToMove?: string,
  ): void {
    const name = this._translateService.instant(T.F.PROJECT_FOLDER.UNNAMED);
    const folderId = this._menuTreeService.createProjectFolder(name, parentFolderId);
    if (!folderId) return;
    if (projectIdToMove) {
      this._menuTreeService.addProjectToFolder(projectIdToMove, folderId);
    }
    this._pendingRenameId.set(`folder-${folderId}`);
  }

  createProjectInline(folderId: string | null): void {
    // Phones get MS To Do's "new list" card: type the name (the keyboard is
    // already up), pick a colour, create. The old inline-rename path cannot
    // work there — its input sits inside the row <button>, so tapping it
    // navigates away from the drawer instead of editing.
    if (this._layoutService.isXs()) {
      this._openCreateProjectDialog(folderId);
      return;
    }

    const title = this._translateService.instant(T.F.PROJECT.D_CREATE.UNNAMED);
    const newId = this._projectService.add({ title });
    if (folderId) {
      this._menuTreeService.addProjectToFolder(newId, folderId);
    }
    void this._router.navigate([`project/${newId}/tasks`]);
    this._pendingRenameId.set(newId);
  }

  private _openCreateProjectDialog(folderId: string | null): void {
    void import('../../features/project/dialogs/create-project/dialog-create-project.component').then(
      ({ DialogCreateProjectComponent }) => {
        this._matDialog
          .open(DialogCreateProjectComponent, {
            panelClass: 'create-project-dialog',
            autoFocus: 'input',
            restoreFocus: true,
            // The drawer is closed right after this opens, and closing it pops
            // the history entry it pushed (`syncMobileNavHistory`), which makes
            // the router emit a navigation. With Material's default the dialog
            // would be torn down by that navigation the instant it appeared.
            closeOnNavigation: false,
          })
          .afterClosed()
          .subscribe((newProjectId: string | undefined) => {
            if (!newProjectId) {
              return;
            }
            if (folderId) {
              this._menuTreeService.addProjectToFolder(newProjectId, folderId);
            }
            void this._router.navigate([`project/${newProjectId}/tasks`]);
          });
      },
    );
  }

  clearPendingRename(id: string): void {
    if (this._pendingRenameId() === id) {
      this._pendingRenameId.set(null);
    }
  }

  private _buildMainRoutesItems(): NavItem[] {
    const items: NavItem[] = [];

    if (this.isPlannerEnabled()) {
      items.push({
        type: 'route',
        id: 'planner',
        label: T.MH.PLANNER,
        icon: NAV_SECTION_ICON.PLANNER,
        route: '/planner',
        featureConfigKey: 'isPlannerEnabled',
        tourClass: 'tour-planner',
      });
    }

    if (this.isHabitsEnabled()) {
      items.push({
        type: 'route',
        id: 'habits',
        label: T.MH.HABITS,
        icon: NAV_SECTION_ICON.HABITS,
        route: '/habits',
        featureConfigKey: 'isHabitsEnabled',
      });
    }

    return items;
  }

  // Public computed signals for expansion state (for component to check)
  readonly isProjectsExpanded = computed(() => this._isProjectsExpanded());
  readonly isTagsExpanded = computed(() => this._isTagsExpanded());
  readonly isViewsExpanded = computed(() => this._isViewsExpanded());

  // Used by the nav tree component's project visibility/archive menu.
  readonly allUnarchivedProjects = computed(() => this._allUnarchivedProjects());
  readonly archivedProjectsCount = computed(() => this._archivedProjects().length);

  // Simple toggle functions
  private _toggleProjectsExpanded(): void {
    const newState = !this._isProjectsExpanded();
    this._isProjectsExpanded.set(newState);
    lsSetItem(LS.IS_PROJECT_LIST_EXPANDED, newState);
  }

  private _toggleTagsExpanded(): void {
    const newState = !this._isTagsExpanded();
    this._isTagsExpanded.set(newState);
    lsSetItem(LS.IS_TAG_LIST_EXPANDED, newState);
  }

  private _toggleViewsExpanded(): void {
    const newState = !this._isViewsExpanded();
    this._isViewsExpanded.set(newState);
    lsSetItem(LS.IS_VIEW_LIST_EXPANDED, newState);
  }

  // Simple action handlers

  toggleProjectVisibility(projectId: string): void {
    this._store.dispatch(toggleHideFromMenu({ id: projectId }));
  }

  // Public methods for empty states
  createNewProject(): void {
    this.createProjectInline(null);
  }

  disableFeature(configKey: keyof AppFeaturesConfig, featureName: string): void {
    this._configService.updateSection(
      'appFeatures',
      { [configKey]: false } as Partial<AppFeaturesConfig>,
      true,
    );
    this._snackService.open({
      msg: T.MH.FEATURE_DISABLED_SNACK,
      translateParams: { featureName },
      actionStr: T.MH.OPEN_APP_FEATURES,
      actionFn: () => this._router.navigate(['/config']),
    });
  }
}
