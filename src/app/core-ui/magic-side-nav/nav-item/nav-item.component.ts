import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink, RouterModule } from '@angular/router';

import { GlobalThemeService } from '../../../core/theme/global-theme.service';
import {
  WorkContextCommon,
  WorkContextType,
} from '../../../features/work-context/work-context.model';
import { Project } from '../../../features/project/project.model';
import { Tag } from '../../../features/tag/tag.model';
import {
  DEFAULT_PROJECT_ICON,
  INBOX_PROJECT,
} from '../../../features/project/project.const';
import { MagicNavConfigService } from '../magic-nav-config.service';
import { TranslateService } from '@ngx-translate/core';
import { T } from '../../../t.const';
import { CdkDragPlaceholder } from '@angular/cdk/drag-drop';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import {
  MatMenu,
  MatMenuItem,
  MatMenuModule,
  MatMenuTrigger,
} from '@angular/material/menu';
import { toSignal } from '@angular/core/rxjs-interop';
import { selectOpenTaskIds } from '../../../features/tasks/store/task.selectors';
import { Store } from '@ngrx/store';
import { TranslatePipe } from '@ngx-translate/core';
import { isSingleEmoji } from '../../../util/extract-first-emoji';
import { MenuTreeKind } from '../../../features/menu-tree/store/menu-tree.model';
import { PluginIconComponent } from '../../../plugins/ui/plugin-icon/plugin-icon.component';
import { MenuTreeService } from '../../../features/menu-tree/menu-tree.service';
import { ProjectService } from '../../../features/project/project.service';
import { WorkContextMenuComponent } from '../../work-context-menu/work-context-menu.component';
import { FolderContextMenuComponent } from '../../folder-context-menu/folder-context-menu.component';
import { ContextMenuComponent } from '../../../ui/context-menu/context-menu.component';

@Component({
  selector: 'nav-item',
  imports: [
    RouterLink,
    RouterModule,
    CdkDragPlaceholder,
    MatIconButton,
    MatIcon,
    MatMenuItem,
    MatMenuModule,
    TranslatePipe,
    PluginIconComponent,
    WorkContextMenuComponent,
    FolderContextMenuComponent,
    ContextMenuComponent,
  ],
  templateUrl: './nav-item.component.html',
  styleUrl: './nav-item.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'g-multi-btn-wrapper',
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '[class.hasTasks]': 'workContextHasTasks()',
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '[class.isActiveContext]': 'isActiveContext()',
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '[class.isHidden]': 'isHidden()',
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '[class.variant-nav]': "variant() === 'nav'",
    // Top-level nav color rules: Inbox green, Today/Planner/Habits blue.
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '[class.nav-inbox]': "defaultIcon() === 'inbox'",
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '[class.nav-today]': "defaultIcon() === 'today'",
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '[class.nav-planner]': "navRoute() === '/planner'",
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '[class.nav-habits]': "navRoute() === '/habits'",
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '[class.nav-feature]': "container() === 'route'",
  },
  standalone: true,
})
export class NavItemComponent {
  readonly T = T;
  readonly isRenaming = signal(false);
  readonly renameValue = signal('');
  readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');
  readonly isRenamingProject = signal(false);
  readonly projectRenameValue = signal('');
  readonly projectRenameInput =
    viewChild<ElementRef<HTMLInputElement>>('projectRenameInput');
  readonly workContextMenu = viewChild('workContextMenu', {
    read: WorkContextMenuComponent,
  });
  readonly folderContextMenu = viewChild('folderContextMenu', {
    read: FolderContextMenuComponent,
  });
  private readonly _globalThemeService = inject(GlobalThemeService);
  private readonly _menuTreeService = inject(MenuTreeService);
  private readonly _projectService = inject(ProjectService);
  private readonly _navConfigService = inject(MagicNavConfigService);
  readonly isHideNavTaskCount = this._navConfigService.isHideNavTaskCount;
  private readonly _translateService = inject(TranslateService);
  private readonly _iconRegistrationEffect = effect(() => {
    const svgUrl = this.svgIcon();
    if (svgUrl && svgUrl.startsWith('assets/')) {
      const iconName = this._generateIconName(svgUrl);
      this._globalThemeService.registerSvgIcon(iconName, svgUrl);
    }
  });
  private readonly _store = inject(Store);
  private static readonly _registeredIcons = new Set<string>();

  mode = input<'work' | 'folder' | 'row'>('work');
  variant = input<'default' | 'nav'>('default');
  container = input<'route' | 'href' | 'action' | 'group' | null>(null);
  contextMenu = input<MatMenu | undefined>(undefined);
  menuTriggerFor = input<MatMenu | undefined>(undefined);

  navRoute = input<string | any[] | undefined>(undefined);
  navHref = input<string | undefined>(undefined);
  expanded = input<boolean>(false);

  ariaControls = input<string | null>(null);
  // Work context inputs
  workContext = input<WorkContextCommon | null>(null);
  readonly isInboxContext = computed(() => this.workContext()?.id === INBOX_PROJECT.id);

  startRenameFolder(): void {
    this.renameValue.set(this.label() ?? '');
    this.isRenaming.set(true);
    setTimeout(() => {
      const renameEl = this.renameInput()?.nativeElement;
      renameEl?.focus();
      renameEl?.select();
    });
  }

  commitRename(): void {
    if (!this.isRenaming()) return;
    const name = this.renameValue().trim();
    this.isRenaming.set(false);
    if (!name) return;
    const folderId = this.folderId();
    if (!folderId) return;
    const cleanId = folderId.startsWith('folder-') ? folderId.substring(7) : folderId;
    if (this.treeKind() === MenuTreeKind.PROJECT) {
      this._menuTreeService.updateFolderInProject(cleanId, name);
    } else {
      this._menuTreeService.updateFolderInTag(cleanId, name);
    }
  }

  cancelRename(): void {
    this.isRenaming.set(false);
  }

  startRenameProject(): void {
    this.projectRenameValue.set(this.workContext()?.title ?? '');
    this.isRenamingProject.set(true);
    setTimeout(() => {
      const renameEl = this.projectRenameInput()?.nativeElement;
      renameEl?.focus();
      renameEl?.select();
    });
  }

  commitProjectRename(): void {
    if (!this.isRenamingProject()) return;
    const title = this.projectRenameValue().trim();
    this.isRenamingProject.set(false);
    const wc = this.workContext();
    if (!wc || !title) return;
    this._projectService.update(wc.id, { title });
  }

  cancelProjectRename(): void {
    this.isRenamingProject.set(false);
  }

  onContextMenu(event: MouseEvent, trigger: MatMenuTrigger): void {
    if (!this.contextMenu()) return;
    event.preventDefault();
    trigger.openMenu();
  }

  createProjectInFolder(): void {
    const folderId = this.folderId();
    if (!folderId) return;
    const cleanId = folderId.startsWith('folder-') ? folderId.substring(7) : folderId;
    this._navConfigService.createProjectInline(cleanId);
  }

  private readonly _inlineRenameEffect = effect(() => {
    const id = this._navConfigService.pendingRenameId();
    if (!id) return;
    if (this.mode() === 'folder' && this.folderId() === id) {
      this.startRenameFolder();
      this._navConfigService.clearPendingRename(id);
    } else if (this.mode() === 'work' && this.workContext()?.id === id) {
      this.startRenameProject();
      this._navConfigService.clearPendingRename(id);
    }
  });
  type = input<WorkContextType | null>(null);
  defaultIcon = input<string>(DEFAULT_PROJECT_ICON);

  activeWorkContextId = input<string>('');
  // Folder inputs

  folderId = input<string | null>(null);
  treeKind = input<MenuTreeKind>(MenuTreeKind.PROJECT);
  // Variant styling to integrate into magic-side-nav without deep selectors
  showMoreButton = input<boolean>(true);

  // Presentational row inputs
  label = input<string | undefined>(undefined);
  icon = input<string | undefined>(undefined);
  svgIcon = input<string | undefined>(undefined);
  showLabels = input<boolean>(true);
  // Optional: menu trigger for dropdown

  // Tour class for Shepherd.js guide
  tourClass = input<string | null>(null);

  // Feature flag key for disable-feature context menu
  // Menu for a route row (more-button, right-click, long-press) or a section
  // header (right-click, long-press). Ignored when `featureConfigKey` is set.

  // Events
  clicked = output<void>();

  private readonly _openTaskIds = toSignal(this._store.select(selectOpenTaskIds), {
    initialValue: new Set<string>(),
  });

  // Memoized computation for better performance
  nrOfOpenTasks = computed<number>(() => {
    const wc = this.workContext();
    if (!wc || wc.taskIds.length === 0) return 0;

    const openTaskIds = this._openTaskIds();
    const undoneTaskCount = wc.taskIds.filter((tid) => openTaskIds.has(tid)).length;
    return undoneTaskCount;
  });

  workContextHasTasks = computed<boolean>(() => {
    const wc = this.workContext();
    return !!wc && wc.taskIds.length > 0;
  });

  isActiveContext = computed<boolean>(() => {
    const wc = this.workContext();
    return !!wc && wc.id === this.activeWorkContextId();
  });

  isHidden = computed<boolean>(() => {
    const wc = this.workContext();
    return !!(wc as Project | null)?.isHiddenFromMenu;
  });

  // Emoji detection for work context icons
  isWorkContextEmojiIcon = computed<boolean>(() => {
    const wc = this.workContext();
    if (!wc) return false;
    const icon = this.workContextIcon();
    return isSingleEmoji(icon);
  });

  readonly workContextIcon = computed<string>(() => {
    const wc = this.workContext();
    if (!wc) return this.defaultIcon();
    // Projects imported from MS To Do keep their folder icon; render all
    // projects with the same default list icon instead.
    if (this.type() === 'PROJECT') {
      return DEFAULT_PROJECT_ICON;
    }
    return wc.icon || this.defaultIcon();
  });

  workContextIconColor = computed<string | null>(() => {
    if (this.mode() !== 'work') {
      return null;
    }
    const wc = this.workContext();
    const wcType = this.type();
    if (!wc || !wcType) {
      return null;
    }
    const defaultIcon = this.defaultIcon();
    if (defaultIcon === 'today' || defaultIcon === 'inbox') {
      return null;
    }
    if (wcType === WorkContextType.TAG) {
      const tag = wc as Tag;
      if (tag.color) {
        return tag.color;
      }
    }
    return wc.theme?.primary || null;
  });

  // Emoji detection for presentational icons
  isPresentationalEmojiIcon = computed<boolean>(() => {
    const iconValue = this.icon();
    return iconValue ? isSingleEmoji(iconValue) : false;
  });

  private _generateIconName(svgUrl: string): string {
    const match = svgUrl.match(/bundled-plugins\/([^\/]+)\/([^\/]+\.svg)$/);
    if (match) {
      const pluginId = match[1];
      const fileName = match[2].replace('.svg', '');
      return `plugin-${pluginId}-${fileName}`;
    }
    return svgUrl.replace(/\//g, '_').replace(/\.svg$/, '');
  }

  namedSvgIcon = computed<string | undefined>(() => {
    const svgUrl = this.svgIcon();
    if (!svgUrl) return undefined;

    // If it starts with 'assets/', generate a name and register it
    if (svgUrl.startsWith('assets/')) {
      return this._generateIconName(svgUrl);
    }

    // Otherwise, assume it's already a registered icon name (e.g., for custom plugins)
    return svgUrl;
  });

  // Extract plugin ID from custom plugin icon name (pattern: plugin-${pluginId}-icon)
  customPluginId = computed<string | null>(() => {
    const svgUrl = this.svgIcon();
    if (!svgUrl) return null;

    const match = svgUrl.match(/^plugin-(.+)-icon$/);
    return match ? match[1] : null;
  });
}
