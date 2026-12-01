import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { GlobalConfigService } from '../../features/config/global-config.service';
import { getChangedConfigFields } from '../../features/config/get-changed-config-fields.util';
import { NEW_INSTALL_CONFIG_SECTION_KEYS } from '../../features/config/new-install-config.const';
import { TaskWidgetSettingsService } from '../../features/config/task-widget-settings.service';
import { TaskWidgetConfig } from '../../features/config/global-config.model';
import {
  GLOBAL_GENERAL_FORM_CONFIG,
  GLOBAL_IMEX_FORM_CONFIG,
  GLOBAL_TASKS_FORM_CONFIG,
} from '../../features/config/global-config-form-config.const';
import {
  ConfigFormConfig,
  GenericConfigFormSection,
  GlobalConfigFormSectionKey,
  GlobalConfigSectionKey,
  GlobalConfigState,
  GlobalSectionConfig,
} from '../../features/config/global-config.model';
import { from, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ProjectCfgFormKey } from '../../features/project/project.model';
import { T } from '../../t.const';
import { versions } from '../../../environments/versions';
import { IS_ELECTRON } from '../../app.constants';
import { IS_ANDROID_WEB_VIEW_TOKEN } from '../../util/is-android-web-view';
import { getAutomaticBackUpFormCfg } from '../../features/config/form-cfgs/automatic-backups-form.const';
import { getAppVersionStr } from '../../util/get-app-version-str';
import { ConfigSectionComponent } from '../../features/config/config-section/config-section.component';
import { ConfigSoundFormComponent } from '../../features/config/config-sound-form/config-sound-form.component';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { SyncProviderManager } from '../../op-log/sync-providers/provider-manager.service';
import { SyncConfigService } from '../../imex/sync/sync-config.service';
import { ThemeSelectorComponent } from '../../core/theme/theme-selector/theme-selector.component';
import { Log } from '../../core/log';
import { DialogLogsComponent } from '../../ui/dialog-logs/dialog-logs.component';
import { SnackService } from '../../core/snack/snack.service';
import { ShareService } from '../../core/share/share.service';
import { SyncWrapperService } from '../../imex/sync/sync-wrapper.service';
import { MatDialog } from '@angular/material/dialog';
import { SyncProviderId } from '../../op-log/sync-providers/provider.const';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { MatButton, MatIconButton } from '@angular/material/button';
import { LocalBackupService } from '../../imex/local-backup/local-backup.service';
import { DialogBackupsListComponent } from '../../imex/local-backup/dialog-backups-list/dialog-backups-list.component';
import { FormsModule } from '@angular/forms';
import {
  MatFormField,
  MatLabel,
  MatPrefix,
  MatSuffix,
} from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatAutocomplete, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatOption } from '@angular/material/core';
import {
  searchSettings,
  SETTINGS_SYNC_BACKUP_TAB_INDEX,
  SettingsSearchTarget,
} from '../../features/config/settings-search.util';
import { openSyncSettingsDialog } from '../../imex/sync/open-sync-settings-dialog';

/**
 * Starts expanded so the feature toggles are visible on opening Settings —
 * the point of leading the default tab with them. Collapsing it sticks until
 * the page is left.
 */
const OPEN_BY_DEFAULT_SECTION_KEY = 'appFeatures';

@Component({
  selector: 'config-page',
  templateUrl: './config-page.component.html',
  styleUrls: ['./config-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ThemeSelectorComponent,
    ConfigSectionComponent,
    ConfigSoundFormComponent,
    TranslatePipe,
    MatIcon,
    MatTooltip,
    MatButton,
    MatIconButton,
    FormsModule,
    MatFormField,
    MatLabel,
    MatInput,
    MatPrefix,
    MatSuffix,
    MatAutocomplete,
    MatAutocompleteTrigger,
    MatOption,
  ],
})
export class ConfigPageComponent implements OnInit {
  private readonly _cd = inject(ChangeDetectorRef);
  private readonly _elRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly _route = inject(ActivatedRoute);
  private readonly _providerManager = inject(SyncProviderManager);
  private readonly _syncWrapperService = inject(SyncWrapperService);
  private readonly _snackService = inject(SnackService);
  private readonly _shareService = inject(ShareService);
  private readonly _matDialog = inject(MatDialog);
  private readonly _localBackupService = inject(LocalBackupService);
  private readonly _translateService = inject(TranslateService);
  private readonly _isAndroidWebView = inject(IS_ANDROID_WEB_VIEW_TOKEN);

  readonly configService = inject(GlobalConfigService);
  readonly syncSettingsService = inject(SyncConfigService);
  readonly taskWidgetSettingsService = inject(TaskWidgetSettingsService);

  T: typeof T = T;

  selectedTabIndex = 0;
  expandedSection: string | null = null;
  private _isDefaultSectionCollapsed = false;

  searchQuery = '';
  /** Flat, cross-tab search hits in tab order. Empty while not searching. */
  searchResults: SettingsSearchTarget[] = [];

  // @todo - find better names for tabs configs forms
  // Tab-specific form configurations
  generalFormCfg: ConfigFormConfig;
  globalTasksFormCfg: ConfigFormConfig;
  globalImexFormCfg: ConfigFormConfig;
  globalCfg?: GlobalConfigState;

  // `providerId === null` ⇒ empty state (sync disabled or no provider chosen).
  // switchMap drops stale signal writes if a new sync-config emission arrives
  // before the previous provider probe resolves — the underlying probe promise
  // still runs to completion in the background; only the result is ignored.
  // try/catch keeps the stream alive when isReady() rejects (otherwise the
  // observable error would kill the subscription and freeze the status).
  syncStatus = toSignal(
    this.syncSettingsService.syncSettingsForm$.pipe(
      switchMap((sync) => {
        const providerId = sync.isEnabled
          ? (sync.syncProvider as SyncProviderId | null)
          : null;
        const isEncrypted = !!sync.isEncryptionEnabled;
        if (!providerId) {
          return of({ providerId: null, needsAuth: false, isEncrypted });
        }
        return from(
          (async () => {
            const provider = await this._providerManager.getProviderById(providerId);
            const requiresAuth = !!provider?.getAuthHelper;
            try {
              const isAuthed = !!(await provider?.isReady());
              return { providerId, needsAuth: requiresAuth && !isAuthed, isEncrypted };
            } catch {
              // Don't claim a non-OAuth provider needs auth — only surface
              // the auth pill if the provider could plausibly require it.
              return { providerId, needsAuth: requiresAuth, isEncrypted };
            }
          })(),
        );
      }),
    ),
    { initialValue: { providerId: null, needsAuth: false, isEncrypted: false } },
  );

  readonly settingsNavItems = [
    { index: 0, icon: 'settings', labelKey: T.PS.TABS.GENERAL },
    { index: 1, icon: 'task', labelKey: T.PS.TABS.TASKS },
    { index: 2, icon: 'cloud_sync', labelKey: T.PS.TABS.SYNC_BACKUP },
  ];

  get displayName(): string {
    return this.globalCfg?.misc?.userDisplayName?.trim() || '';
  }

  get displayInitial(): string {
    const name = this.displayName;
    return name ? (Array.from(name)[0]?.toUpperCase() ?? 'S') : 'S';
  }

  onDisplayNameChange(event: Event): void {
    const userDisplayName = (event.target as HTMLInputElement).value;
    this.configService.updateSection('misc', { userDisplayName }, true);
  }

  get selectedTab(): { index: number; icon: string; labelKey: string } {
    return this.settingsNavItems[this.selectedTabIndex] ?? this.settingsNavItems[0];
  }

  selectTab(index: number): void {
    this.selectedTabIndex = index;
  }

  appVersion: string = getAppVersionStr();
  versions?: typeof versions = versions;

  private readonly _destroyRef = inject(DestroyRef);

  constructor() {
    // Initialize tab-specific form configurations
    this.generalFormCfg = GLOBAL_GENERAL_FORM_CONFIG.slice();
    // "Browse backups" lives on the Import/Export section so every platform
    // (incl. web, which has no automatic backups) can reach the recovery ring.
    this.globalImexFormCfg = GLOBAL_IMEX_FORM_CONFIG.map((section) =>
      section.customSection === 'FILE_IMPORT_EXPORT'
        ? {
            ...section,
            actions: [
              ...(section.actions ?? []),
              {
                label: T.GCF.AUTO_BACKUPS.BROWSE,
                icon: 'history',
                onClick: () => {
                  this._matDialog.open(DialogBackupsListComponent, {
                    restoreFocus: true,
                  });
                },
              },
            ],
          }
        : section,
    );
    this.globalTasksFormCfg = GLOBAL_TASKS_FORM_CONFIG.slice();

    // NOTE: needs special handling cause of the async stuff
    if (this._isAndroidWebView) {
      this.globalImexFormCfg = [
        ...this.globalImexFormCfg,
        getAutomaticBackUpFormCfg(
          undefined,
          [
            {
              label: T.GCF.AUTO_BACKUPS.RESTORE_LATEST,
              icon: 'settings_backup_restore',
              onClick: () =>
                this._localBackupService.restoreLatestMobileBackupFromSettings(),
            },
          ],
          this._lastBackupInfo(),
        ),
      ];
    } else if (IS_ELECTRON) {
      window.ea.getBackupPath().then((backupPath) => {
        this.globalImexFormCfg = [
          ...this.globalImexFormCfg,
          getAutomaticBackUpFormCfg(backupPath),
        ];
        this._cd.detectChanges();
      });
    }
  }

  /**
   * Pre-formatted "Last backup: <date>" line for the mobile auto-backups section
   * (#7901), or undefined when no local backup has run yet. Reflects the time as
   * of opening Settings — good enough for a "you're protected" indicator without
   * wiring a live subscription. Uses toLocaleString() to match the Electron
   * restore prompt's date formatting.
   */
  private _lastBackupInfo(): string | undefined {
    const ts = this._localBackupService.getLastBackupTime();
    if (ts === null) {
      return undefined;
    }
    return this._translateService.instant(T.GCF.AUTO_BACKUPS.LAST_BACKUP_INFO, {
      date: new Date(ts).toLocaleString(),
    });
  }

  ngOnInit(): void {
    this.configService.cfg$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((cfg) => {
        this.globalCfg = cfg;
      });

    // Check for tab query parameter and set selected tab
    this._route.queryParams
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((params) => {
        if (params['tab'] !== undefined) {
          const tabIndex = parseInt(params['tab'], 10);
          if (
            !isNaN(tabIndex) &&
            tabIndex >= 0 &&
            tabIndex <= SETTINGS_SYNC_BACKUP_TAB_INDEX
          ) {
            this.selectedTabIndex = tabIndex;
            this._cd.detectChanges();
          }
        }
        if (params['section'] !== undefined) {
          this.expandedSection = params['section'];
          this._cd.detectChanges();
        }
      });
  }

  async openSyncCfgDialog(): Promise<void> {
    await openSyncSettingsDialog(this._matDialog, this.configService.sync());
  }

  triggerSync(): void {
    this._syncWrapperService.sync(true);
  }

  saveGlobalCfg($event: {
    sectionKey: GlobalConfigFormSectionKey | ProjectCfgFormKey;
    config: Record<string, unknown>;
  }): void {
    const config = $event.config;
    const formSectionKey = $event.sectionKey;

    if (!formSectionKey || !config) {
      throw new Error('Not enough data');
    }

    // taskWidget is per-instance (not synced) — handled by a dedicated service
    if (formSectionKey === 'taskWidget') {
      this.taskWidgetSettingsService.update(config as Partial<TaskWidgetConfig>);
      return;
    }

    // From here on we know it's a real GlobalConfigState section.
    const sectionKey = formSectionKey as GlobalConfigSectionKey;

    if ((NEW_INSTALL_CONFIG_SECTION_KEYS as readonly string[]).includes(sectionKey)) {
      // Sync only the fields that changed, never this device's untouched defaults.
      const changed = getChangedConfigFields<Record<string, unknown>>(
        (this.configService.cfg()?.[sectionKey] as Record<string, unknown>) ?? {},
        config,
      );
      if (Object.keys(changed).length > 0) {
        this.configService.updateSection(sectionKey, changed);
      }
      return;
    }

    this.configService.updateSection(sectionKey, config);
  }

  /**
   * Recomputes the result list. Done on input rather than in a `computed()`
   * because the per-tab configs are plain fields reassigned after construction
   * (the Electron backup path).
   */
  onSearchChange(query: unknown): void {
    // Picking an option makes the autocomplete write the result object back
    // into the model — ignore it, `goToSearchResult` clears the field anyway.
    this.searchQuery = typeof query === 'string' ? query : '';
    // Tab order must match the `mat-tab-group` — the index is what we navigate to.
    this.searchResults = searchSettings(
      [
        { labelKey: T.PS.TABS.GENERAL, sections: this.generalFormCfg },
        { labelKey: T.PS.TABS.TASKS, sections: this.globalTasksFormCfg },
        { labelKey: T.PS.TABS.SYNC_BACKUP, sections: this.globalImexFormCfg },
      ],
      this.searchQuery,
      (key) => this._translateService.instant(key),
    );
  }

  /** Jumps to a hit: right tab, section expanded, scrolled into view. */
  goToSearchResult(target: SettingsSearchTarget): void {
    this.onSearchChange('');
    this.selectedTabIndex = target.tabIndex;
    this.expandedSection = target.sectionKey ?? null;
    this._cd.detectChanges();
    // The pane renders synchronously after detectChanges; one tick lets the
    // browser lay it out before scrolling to the matched section.
    setTimeout(() => {
      this._elRef.nativeElement
        .querySelector(target.scrollSelector)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  }

  /** Shared `[isExpanded]` check for the `config-section` repeated across every tab. */
  isSectionExpanded(section: GenericConfigFormSection): boolean {
    return (
      section.key === this.expandedSection ||
      section.customSection === this.expandedSection ||
      (section.key === OPEN_BY_DEFAULT_SECTION_KEY && !this._isDefaultSectionCollapsed)
    );
  }

  /**
   * Forgets the expanded section once it is collapsed by hand, so selecting its
   * search result again changes `[isExpanded]` and reopens it (#9643).
   */
  onSectionExpandedChange(section: GenericConfigFormSection, isExpanded: boolean): void {
    if (section.key === OPEN_BY_DEFAULT_SECTION_KEY) {
      this._isDefaultSectionCollapsed = !isExpanded;
      // Only drop `expandedSection` if it points here — another section's
      // search-driven expansion must survive collapsing this one.
      if (!isExpanded && this.expandedSection === section.key) {
        this.expandedSection = null;
      }
      return;
    }
    if (!isExpanded && this.isSectionExpanded(section)) {
      this.expandedSection = null;
    }
  }

  getGlobalCfgSection(
    sectionKey: GlobalConfigFormSectionKey | ProjectCfgFormKey,
  ): GlobalSectionConfig {
    if (sectionKey === 'taskWidget') {
      return this.taskWidgetSettingsService.settings() as GlobalSectionConfig;
    }
    return (this.globalCfg as unknown as Record<string, GlobalSectionConfig>)[sectionKey];
  }

  showLogs(): void {
    this._matDialog.open(DialogLogsComponent, {
      width: '600px',
      maxWidth: '95vw',
      data: { logs: Log.exportLogHistory() },
    });
  }

  async copyVersionToClipboard(text: string): Promise<void> {
    const result = await this._shareService.copyToClipboard(text, 'Version');
    if (!result.success) {
      this._snackService.open({
        type: 'ERROR',
        msg: T.PS.FAILED_TO_COPY_TO_CLIPBOARD,
      });
    }
  }
}
