import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnDestroy,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MatDialog,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { T } from '../../../t.const';
import {
  SYNC_FORM,
  SyncCollapsibleProps,
  OFFERED_SYNC_PROVIDER_IDS,
} from '../../../features/config/form-cfgs/sync-form.const';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { FormlyFieldConfig, FormlyModule } from '@ngx-formly/core';
import { SyncConfig } from '../../../features/config/global-config.model';
import {
  OAUTH_SYNC_PROVIDERS,
  SyncProviderId,
} from '../../../op-log/sync-providers/provider.const';
import { SyncConfigService } from '../sync-config.service';
import { SyncWrapperService } from '../sync-wrapper.service';
import { firstValueFrom } from 'rxjs';
import { first } from 'rxjs/operators';
import { toSyncProviderId } from '../../../op-log/sync-exports';
import { isFileBasedProviderId } from '../../../op-log/sync/operation-sync.util';
import { SyncLog } from '../../../core/log';
import { SyncProviderManager } from '../../../op-log/sync-providers/provider-manager.service';
import { GlobalConfigService } from '../../../features/config/global-config.service';
import { isOnline } from '../../../util/is-online';
import { SnackService } from '../../../core/snack/snack.service';
import { SyncLocalStateService } from '../../../op-log/sync/sync-local-state.service';
import { DIALOG_AUTO_FOCUS_TYPING } from '../../../util/dialog-auto-focus';

type SyncFormModel = SyncConfig & {
  _isInitialSetup?: boolean;
  _activeProviderId?: SyncProviderId | null;
};

@Component({
  selector: 'dialog-sync-cfg',
  templateUrl: './dialog-sync-cfg.component.html',
  styleUrls: ['./dialog-sync-cfg.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatButton,
    MatIcon,
    TranslatePipe,
    ReactiveFormsModule,
    FormlyModule,
  ],
})
export class DialogSyncCfgComponent implements AfterViewInit, OnDestroy {
  syncConfigService = inject(SyncConfigService);
  syncWrapperService = inject(SyncWrapperService);
  private _providerManager = inject(SyncProviderManager);
  private _globalConfigService = inject(GlobalConfigService);
  private _matDialog = inject(MatDialog);
  private _snackService = inject(SnackService);
  private _syncLocalStateService = inject(SyncLocalStateService);
  private _destroyRef = inject(DestroyRef);

  T = T;
  isWasEnabled = signal(false);
  fields = computed<FormlyFieldConfig[]>(() => {
    const includeEnabledToggle = this.isWasEnabled();
    return SYNC_FORM.items!.filter(
      (f) => includeEnabledToggle || f.key !== 'isEnabled',
    ).map((item) => this._injectProviderHelpers(item));
  });
  form = new FormGroup({});

  private _injectProviderHelpers(item: FormlyFieldConfig): FormlyFieldConfig {
    if (
      item.type === 'collapsible' &&
      (item.props as SyncCollapsibleProps | undefined)?.syncRole === 'advanced' &&
      this.isWasEnabled()
    ) {
      return {
        ...item,
        fieldGroup: [
          ...(item.fieldGroup ?? []),
          this._reauthBtn(),
          this._forceOverwriteBtn(),
        ],
      };
    }
    return item;
  }

  private _actionBtn(opts: {
    text: string;
    onClick: (model: unknown) => void | Promise<void>;
    className?: string;
    btnType?: 'warn';
    hideExpression?: FormlyFieldConfig['hideExpression'];
  }): FormlyFieldConfig {
    return {
      type: 'btn',
      className: opts.className ?? 'mt2 block',
      hideExpression: opts.hideExpression,
      templateOptions: {
        text: opts.text,
        btnStyle: 'stroked',
        btnType: opts.btnType,
        required: false,
        onClick: (_field: unknown, _form: unknown, model: unknown) => opts.onClick(model),
      },
    };
  }

  private _forceOverwriteBtn(): FormlyFieldConfig {
    return this._actionBtn({
      text: T.F.SYNC.S.BTN_FORCE_OVERWRITE,
      btnType: 'warn',
      onClick: () => this.forceOverwrite(),
    });
  }

  private _reauthBtn(): FormlyFieldConfig {
    return this._actionBtn({
      text: T.F.SYNC.FORM.BTN_REAUTHENTICATE,
      onClick: () => this.reauth(),
      hideExpression: (m, v, field) => {
        const id = field?.parent?.parent?.model?.syncProvider as
          | SyncProviderId
          | undefined;
        return !id || !OAUTH_SYNC_PROVIDERS.has(id);
      },
    });
  }

  _tmpUpdatedCfg: SyncFormModel = {
    isEnabled: true,
    syncProvider: OFFERED_SYNC_PROVIDER_IDS[0],
    syncInterval: 300000,
    encryptKey: '',
    isEncryptionEnabled: false,
    localFileSync: {},
    webDav: {},
    nextcloud: {},
    superSync: {},
    _isInitialSetup: true,
    _activeProviderId: null,
  };

  private _matDialogRef = inject<MatDialogRef<DialogSyncCfgComponent>>(MatDialogRef);
  private _initialProviderId: SyncProviderId | null = null;
  private _providerConfigLoad: Promise<void> = Promise.resolve();
  private _providerConfigLoadId = 0;
  private _selectedProviderWasConfigured = false;
  private _isSaving = false;

  constructor() {
    this.syncConfigService.syncSettingsForm$
      .pipe(first(), takeUntilDestroyed(this._destroyRef))
      .subscribe((v) => {
        const configuredProviderId = toSyncProviderId(v.syncProvider);
        const formProviderId =
          configuredProviderId && OFFERED_SYNC_PROVIDER_IDS.includes(configuredProviderId)
            ? configuredProviderId
            : OFFERED_SYNC_PROVIDER_IDS[0];
        this._initialProviderId = formProviderId;
        this._selectedProviderWasConfigured =
          v.isEnabled && configuredProviderId === formProviderId;
        if (v.isEnabled) {
          this.isWasEnabled.set(true);
        }
        this.updateTmpCfg({
          ...v,
          syncProvider: formProviderId,
          isEnabled: true,
          _isInitialSetup: !v.isEnabled,
          _activeProviderId: this._initialProviderId,
        });
      });
  }

  ngAfterViewInit(): void {
    setTimeout(() => {
      const syncProviderControl = this.form.get('syncProvider');
      if (!syncProviderControl) {
        SyncLog.warn('syncProvider form control not found');
        return;
      }

      syncProviderControl.valueChanges
        .pipe(takeUntilDestroyed(this._destroyRef))
        .subscribe((newProvider: SyncProviderId | null) => {
          if (!newProvider) {
            return;
          }
          const providerId = toSyncProviderId(newProvider);
          if (!providerId) {
            return;
          }
          this._providerConfigLoad = this._loadProviderConfig(providerId);
        });
    }, 0);
  }

  private async _loadProviderConfig(providerId: SyncProviderId): Promise<void> {
    const loadId = ++this._providerConfigLoadId;
    this._selectedProviderWasConfigured = false;

    Object.assign(this._tmpUpdatedCfg, {
      syncProvider: providerId,
      encryptKey: '',
      isEncryptionEnabled: false,
    });

    const provider = await this._providerManager.getProviderById(providerId);
    const privateCfg = provider ? await provider.privateCfg.load() : null;
    const globalCfg = await firstValueFrom(this._globalConfigService.sync$);

    if (loadId !== this._providerConfigLoadId) {
      return;
    }

    this._selectedProviderWasConfigured = privateCfg !== null;
    const encryptionCfg = privateCfg as {
      encryptKey?: string;
      isEncryptionEnabled?: boolean;
    } | null;
    const encryptKey = encryptionCfg?.encryptKey ?? '';

    Object.assign(this._tmpUpdatedCfg, {
      encryptKey,
      isEncryptionEnabled: encryptionCfg?.isEncryptionEnabled ?? !!encryptKey,
      syncProvider: providerId,
      isEnabled: this._tmpUpdatedCfg.isEnabled,
      syncInterval: globalCfg.syncInterval ?? this._tmpUpdatedCfg.syncInterval,
      isManualSyncOnly:
        globalCfg.isManualSyncOnly ?? this._tmpUpdatedCfg.isManualSyncOnly,
      isCompressionEnabled:
        globalCfg.isCompressionEnabled ?? this._tmpUpdatedCfg.isCompressionEnabled,
    });
  }

  private async _waitForCurrentProviderConfig(): Promise<void> {
    let pendingLoad: Promise<void>;
    do {
      pendingLoad = this._providerConfigLoad;
      await pendingLoad;
    } while (pendingLoad !== this._providerConfigLoad);
  }

  close(): void {
    this._matDialogRef.close();
  }

  ngOnDestroy(): void {
    this._matDialog.closeAll();
  }

  async save(): Promise<void> {
    if (this._isSaving) {
      return;
    }
    this._isSaving = true;
    try {
      await this._save();
    } finally {
      this._isSaving = false;
    }
  }

  private async _save(): Promise<void> {
    if (!this.form.valid) {
      this.form.markAllAsTouched();
      SyncLog.err('Sync form validation failed', this.form.errors);
      return;
    }

    await this._waitForCurrentProviderConfig();

    this._tmpUpdatedCfg = {
      ...this._tmpUpdatedCfg,
      ...this.form.value,
    };

    const isInitialSetup = this._tmpUpdatedCfg._isInitialSetup;
    const configToSave = {
      ...this._tmpUpdatedCfg,
      isEnabled: this._tmpUpdatedCfg.isEnabled || !this.isWasEnabled(),
    };
    delete configToSave._isInitialSetup;
    delete configToSave._activeProviderId;

    const providerId = toSyncProviderId(this._tmpUpdatedCfg.syncProvider);
    const isProviderSetup =
      isInitialSetup ||
      (providerId !== this._initialProviderId && !this._selectedProviderWasConfigured);
    let selectedProvider: Awaited<ReturnType<SyncProviderManager['getProviderById']>> =
      undefined;
    if (providerId && this._tmpUpdatedCfg.isEnabled) {
      await this.syncWrapperService.configuredAuthForSyncProviderIfNecessary(providerId);

      selectedProvider = await this._providerManager.getProviderById(providerId);
      if (selectedProvider?.getAuthHelper && !(await selectedProvider.isReady())) {
        return;
      }
    }

    if (providerId) {
      selectedProvider ??= await this._providerManager.getProviderById(providerId);
      const privateCfg = selectedProvider?.privateCfg
        ? await selectedProvider.privateCfg.load()
        : null;
      const encryptionCfg = privateCfg as {
        encryptKey?: string;
        isEncryptionEnabled?: boolean;
      } | null;
      const encryptKey = encryptionCfg?.encryptKey ?? '';
      configToSave.encryptKey = encryptKey;
      configToSave.isEncryptionEnabled =
        encryptionCfg?.isEncryptionEnabled ?? !!encryptKey;
    }

    if (
      isProviderSetup &&
      providerId &&
      isFileBasedProviderId(providerId) &&
      !configToSave.isEncryptionEnabled
    ) {
      const encryptKey = await this._collectFileBasedSetupEncryptionKey();
      if (encryptKey) {
        configToSave.encryptKey = encryptKey;
        configToSave.isEncryptionEnabled = true;
      }
    }

    await this.syncConfigService.updateSettingsFromForm(configToSave as SyncConfig, true);
    this._matDialogRef.close();

    if (isOnline()) {
      this.syncWrapperService.sync(true);
    }
  }

  private async _collectFileBasedSetupEncryptionKey(): Promise<string | null> {
    const { DialogEnableEncryptionComponent } =
      await import('../dialog-enable-encryption/dialog-enable-encryption.component');
    const dialogRef = this._matDialog.open(DialogEnableEncryptionComponent, {
      autoFocus: DIALOG_AUTO_FOCUS_TYPING,
      width: '450px',
      disableClose: true,
      data: {
        providerType: 'file-based',
        initialSetup: true,
        collectPasswordOnly: true,
      },
    });
    const result = await firstValueFrom(dialogRef.afterClosed());
    return result?.success && result.password ? result.password : null;
  }

  updateTmpCfg(cfg: SyncFormModel): void {
    Object.assign(this._tmpUpdatedCfg, cfg);
  }

  async reauth(): Promise<void> {
    const providerId = toSyncProviderId(this._tmpUpdatedCfg.syncProvider);
    if (!providerId) {
      return;
    }
    try {
      const result =
        await this.syncWrapperService.configuredAuthForSyncProviderIfNecessary(
          providerId,
          true,
        );
      if (result.wasConfigured) {
        this._snackService.open({
          type: 'SUCCESS',
          msg: T.F.SYNC.FORM.REAUTH_SUCCESS,
        });
      }
    } catch (e) {
      SyncLog.err('Re-auth failed', { name: _redactErrorName(e) });
      this._snackService.open({
        type: 'ERROR',
        msg: T.F.SYNC.S.INCOMPLETE_CFG,
      });
    }
  }

  forceOverwrite(): void {
    if (!this._syncLocalStateService.confirmOverwriteOfUndecryptableRemoteOps()) {
      return;
    }
    this.syncWrapperService.forceUpload();
  }
}

const _redactErrorName = (e: unknown): string =>
  e instanceof Error ? e.name : 'UnknownError';
