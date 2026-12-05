import { T } from '../../../t.const';
import { ConfigFormSection, SyncConfig } from '../global-config.model';
import { SyncProviderId } from '../../../op-log/sync-providers/provider.const';
import { FormlyFieldConfig, FormlyFieldProps } from '@ngx-formly/core';
import {
  closeAllDialogs,
  openDisableEncryptionDialogForFileBased,
  openEnableEncryptionDialogForFileBased,
  openEncryptionPasswordChangeDialogForFileBased,
} from '../../../imex/sync/encryption-password-dialog-opener.service';

/**
 * Stable structural marker on the "Advanced" collapsible so the dialog
 * component can route action-button injection without depending on the
 * (globally shared) translation key in `props.label`.
 */
export interface SyncCollapsibleProps extends FormlyFieldProps {
  syncRole?: 'advanced';
}

const rootSyncProvider = (
  field: FormlyFieldConfig | undefined,
  depth: 1 | 2,
): SyncProviderId | null | undefined => {
  const root = depth === 1 ? field?.parent : field?.parent?.parent;
  return root?.model?.syncProvider;
};

const isSyncProvider = (
  field: FormlyFieldConfig | undefined,
  depth: 1 | 2,
  providerId: SyncProviderId | null,
): boolean => rootSyncProvider(field, depth) === providerId;

const isNotSyncProvider = (
  field: FormlyFieldConfig | undefined,
  depth: 1 | 2,
  providerId: SyncProviderId | null,
): boolean => rootSyncProvider(field, depth) !== providerId;

const hasUnsavedProviderSwitch = (
  field: FormlyFieldConfig | undefined,
  depth: 1 | 2,
): boolean => {
  const root = depth === 1 ? field?.parent : field?.parent?.parent;
  const activeProviderId = root?.model?._activeProviderId;
  return activeProviderId !== undefined && activeProviderId !== root?.model?.syncProvider;
};

/**
 * Sync providers this fork offers (Dropbox-only).
 */
export const OFFERED_SYNC_PROVIDER_IDS: readonly SyncProviderId[] = [
  SyncProviderId.Dropbox,
];

export const SYNC_FORM: ConfigFormSection<SyncConfig> = {
  title: T.F.SYNC.FORM.TITLE,
  key: 'sync',
  items: [
    {
      key: 'isEnabled',
      className: 'tour-isSyncEnabledToggle',
      type: 'checkbox',
      templateOptions: {
        label: T.F.SYNC.FORM.L_ENABLE_SYNCING,
      },
    },

    {
      key: 'syncProvider',
      type: 'select',
      templateOptions: {
        label: T.F.SYNC.FORM.L_SYNC_PROVIDER,
        required: true,
        options: OFFERED_SYNC_PROVIDER_IDS.map((id) => ({ label: id, value: id })),
      },
    },

    // Dropbox provider authentication
    // Note: No key needed - Dropbox credentials stored privately via SyncCredentialStore
    {
      hideExpression: (m, v, field) =>
        isNotSyncProvider(field, 1, SyncProviderId.Dropbox),
      resetOnHide: false,
      fieldGroup: [
        {
          type: 'tpl',
          templateOptions: {
            tag: 'p',
            text: T.F.SYNC.FORM.DROPBOX.INFO_TEXT,
          },
        },
      ],
    },

    // Encryption status box - shown when encryption is enabled for the active provider.
    {
      hideExpression: (m: any, v: any, field?: FormlyFieldConfig) =>
        !(field?.parent?.model?.isEncryptionEnabled ?? false) ||
        hasUnsavedProviderSwitch(field, 1),
      className: 'encryption-status-box',
      fieldGroup: [
        {
          type: 'tpl',
          className: 'tpl',
          templateOptions: {
            tag: 'div',
            class: 'password-set-info',
            text: T.F.SYNC.FORM.PASSWORD_SET_INFO,
          },
        },
        {
          type: 'btn',
          className: 'e2e-change-password-btn',
          templateOptions: {
            text: T.F.SYNC.FORM.BTN_CHANGE_PASSWORD,
            btnType: 'primary',
            btnStyle: 'stroked',
            onClick: async () => {
              await openEncryptionPasswordChangeDialogForFileBased();
            },
          },
        },
        {
          type: 'btn',
          className: 'e2e-disable-encryption-btn',
          templateOptions: {
            text: T.F.SYNC.FORM.BTN_DISABLE_ENCRYPTION,
            btnType: 'primary',
            btnStyle: 'stroked',
            onClick: async (field: FormlyFieldConfig) => {
              const result = await openDisableEncryptionDialogForFileBased();
              if (
                result?.success &&
                result?.encryptionRemoved &&
                field?.parent?.parent?.model
              ) {
                field.parent.parent.model.isEncryptionEnabled = false;
                if (field?.parent?.parent?.model) {
                  field.parent.parent.model.encryptKey = '';
                }
                closeAllDialogs();
              }
            },
          },
        },
      ],
    },

    // COMMON SETTINGS
    {
      type: 'collapsible',
      props: { label: T.G.ADVANCED_CFG, syncRole: 'advanced' } as SyncCollapsibleProps,
      fieldGroup: [
        {
          key: 'syncInterval',
          type: 'duration',
          // Hide when manual sync only is enabled (parent.parent reaches the form root)
          hideExpression: (m, v, field) =>
            field?.parent?.parent?.model?.isManualSyncOnly === true,
          resetOnHide: true,
          templateOptions: {
            required: true,
            isAllowSeconds: true,
            label: T.F.SYNC.FORM.L_SYNC_INTERVAL,
            description: T.G.DURATION_DESCRIPTION,
          },
        },
        {
          key: 'isManualSyncOnly',
          type: 'checkbox',
          hideExpression: (m, v, field) => isSyncProvider(field, 2, null),
          templateOptions: {
            label: T.F.SYNC.FORM.L_MANUAL_SYNC_ONLY,
          },
        },
        {
          key: 'isCompressionEnabled',
          type: 'checkbox',
          templateOptions: {
            label: T.F.SYNC.FORM.L_ENABLE_COMPRESSION,
          },
        },
        {
          // Opt-in split-file ("Surgical") sync for Dropbox.
          key: 'isUseSplitSyncFiles',
          type: 'checkbox',
          hideExpression: (m, v, field) => isSyncProvider(field, 2, null),
          templateOptions: {
            label: T.F.SYNC.FORM.L_USE_SPLIT_SYNC_FILES,
          },
        },
        // Established Dropbox setup can enable encryption here.
        {
          hideExpression: (m: any, v: any, field?: FormlyFieldConfig) =>
            m.isEncryptionEnabled ||
            field?.parent?.parent?.model?._isInitialSetup === true ||
            hasUnsavedProviderSwitch(field, 2),
          type: 'btn',
          className: 'e2e-file-based-enable-encryption-btn',
          templateOptions: {
            text: T.F.SYNC.FORM.FILE_BASED.BTN_ENABLE_ENCRYPTION,
            btnType: 'primary',
            btnStyle: 'stroked',
            onClick: async (field: FormlyFieldConfig) => {
              const result = await openEnableEncryptionDialogForFileBased();
              if (result?.success && field?.model) {
                field.model.isEncryptionEnabled = true;
              }
              return result?.success ? true : false;
            },
          },
        },
      ],
    },
  ],
};
