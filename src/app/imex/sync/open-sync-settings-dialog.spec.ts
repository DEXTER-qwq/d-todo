import { MatDialog } from '@angular/material/dialog';
import { SyncConfig } from '../../features/config/global-config.model';
import { SyncProviderId } from '../../op-log/sync-providers/provider.const';
import { DialogSyncCfgComponent } from './dialog-sync-cfg/dialog-sync-cfg.component';
import { openSyncSettingsDialog } from './open-sync-settings-dialog';

describe('openSyncSettingsDialog', () => {
  let matDialog: jasmine.SpyObj<MatDialog>;

  beforeEach(() => {
    matDialog = jasmine.createSpyObj('MatDialog', ['open']);
  });

  it('opens the sync configuration dialog when sync is off or unconfigured', async () => {
    for (const sync of [
      undefined,
      { isEnabled: false, syncProvider: SyncProviderId.Dropbox },
      { isEnabled: true, syncProvider: null },
    ]) {
      matDialog.open.calls.reset();
      await openSyncSettingsDialog(matDialog, sync as SyncConfig | undefined);
      expect(matDialog.open).toHaveBeenCalledWith(DialogSyncCfgComponent);
    }
  });

  it('opens the sync configuration dialog once sync is set up', async () => {
    const sync = { isEnabled: true, syncProvider: SyncProviderId.Dropbox };
    await openSyncSettingsDialog(matDialog, sync as SyncConfig);
    expect(matDialog.open).toHaveBeenCalledWith(DialogSyncCfgComponent);
  });
});
