import { FormlyFieldConfig } from '@ngx-formly/core';
import { OFFERED_SYNC_PROVIDER_IDS, SYNC_FORM } from './sync-form.const';
import { SyncProviderId } from '../../../op-log/sync-providers/provider.const';

describe('SYNC_FORM Dropbox-only configuration', () => {
  type EncryptionVisibilityModel = {
    syncProvider: SyncProviderId;
    isEncryptionEnabled: boolean;
    _isInitialSetup: boolean;
    _activeProviderId: SyncProviderId | null;
  };

  const findFieldPath = (
    fields: FormlyFieldConfig[],
    className: string,
  ): FormlyFieldConfig[] | undefined => {
    for (const field of fields) {
      if (field.className === className) {
        return [field];
      }
      const childPath = field.fieldGroup
        ? findFieldPath(field.fieldGroup, className)
        : undefined;
      if (childPath) {
        return [field, ...childPath];
      }
    }
    return undefined;
  };

  const isFieldHidden = (
    className: string,
    model: EncryptionVisibilityModel,
  ): boolean => {
    const path = findFieldPath(SYNC_FORM.items as FormlyFieldConfig[], className);
    if (!path) {
      throw new Error(`${className} not found in SYNC_FORM`);
    }

    let field: FormlyFieldConfig = { model };
    for (const fieldConfig of path) {
      field = { ...fieldConfig, model, parent: field };
    }
    if (typeof field.hideExpression !== 'function') {
      throw new Error(`${className} has no hide expression`);
    }

    return field.hideExpression(model, {}, field);
  };

  it('offers only Dropbox as a sync provider', () => {
    expect(OFFERED_SYNC_PROVIDER_IDS).toEqual([SyncProviderId.Dropbox]);
  });

  it('hides the enable-encryption action during initial Dropbox sync setup', () => {
    expect(
      isFieldHidden('e2e-file-based-enable-encryption-btn', {
        syncProvider: SyncProviderId.Dropbox,
        isEncryptionEnabled: false,
        _isInitialSetup: true,
        _activeProviderId: null,
      }),
    ).toBeTrue();
  });

  it('shows the enable-encryption action for an established unencrypted Dropbox provider', () => {
    expect(
      isFieldHidden('e2e-file-based-enable-encryption-btn', {
        syncProvider: SyncProviderId.Dropbox,
        isEncryptionEnabled: false,
        _isInitialSetup: false,
        _activeProviderId: SyncProviderId.Dropbox,
      }),
    ).toBeFalse();
  });

  it('hides active-provider encryption actions during an unsaved switch', () => {
    const switchedFileProvider: EncryptionVisibilityModel = {
      syncProvider: SyncProviderId.Dropbox,
      isEncryptionEnabled: false,
      _isInitialSetup: false,
      _activeProviderId: SyncProviderId.WebDAV,
    };
    expect(
      isFieldHidden('e2e-file-based-enable-encryption-btn', switchedFileProvider),
    ).toBeTrue();
    expect(
      isFieldHidden('encryption-status-box', {
        ...switchedFileProvider,
        isEncryptionEnabled: true,
      }),
    ).toBeTrue();
  });
});
