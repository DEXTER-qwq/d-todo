import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { SnackService } from '../../core/snack/snack.service';
import { download } from '../../util/download';
import {
  BACKUP_FILENAME_PREFIX,
  getBackupTimestamp,
} from '../../../../electron/shared-with-frontend/get-backup-timestamp';
import { T } from '../../t.const';
import { TODAY_TAG } from '../../features/tag/tag.const';
import { MatIcon } from '@angular/material/icon';
import { MatButton } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { AppDataComplete } from '../../op-log/model/model-config';
import { BackupService } from '../../op-log/backup/backup.service';
import { LocalDraftService } from '../../core/draft/local-draft.service';
import { IS_NATIVE_PLATFORM } from '../../util/is-native-platform';
import { Log } from '../../core/log';
import {
  BackupRepairFailedError,
  DataValidationFailedError,
} from '../../op-log/core/errors/sync-errors';
import { alertDialog } from '../../util/native-dialogs';

@Component({
  selector: 'file-imex',
  templateUrl: './file-imex.component.html',
  styleUrls: ['./file-imex.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIcon, MatButton, TranslatePipe],
})
export class FileImexComponent {
  private _snackService = inject(SnackService);
  private _router = inject(Router);
  private _backupService = inject(BackupService);
  private _localDraftService = inject(LocalDraftService);

  readonly fileInputRef = viewChild<ElementRef>('fileInput');
  T: typeof T = T;
  readonly IS_NATIVE_PLATFORM = IS_NATIVE_PLATFORM;

  // NOTE: after promise done the file is NOT yet read
  async handleFileInput(ev: Event): Promise<void> {
    const files = (ev.target as HTMLInputElement).files;
    const file = files?.item(0);

    if (!file) {
      // No file selected or selection cancelled
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const textData = reader.result as string;
      await this._processAndImportData(textData);

      const fileInputRef = this.fileInputRef();
      if (!fileInputRef) {
        throw new Error('No file input Ref element');
      }

      // clear input
      fileInputRef.nativeElement.value = '';
      fileInputRef.nativeElement.type = 'text';
      fileInputRef.nativeElement.type = 'file';
    };
    reader.readAsText(file);
  }

  private async _processAndImportData(dataString: string): Promise<void> {
    let data: AppDataComplete | undefined;
    let oldData: unknown; // For V1 legacy data format check

    try {
      data = oldData = JSON.parse(dataString);
    } catch (e) {
      this._snackService.open({ type: 'ERROR', msg: T.FILE_IMEX.S_ERR_INVALID_DATA });
      return; // Exit if JSON parsing fails
    }

    if (!data || !oldData) {
      this._snackService.open({ type: 'ERROR', msg: T.FILE_IMEX.S_ERR_INVALID_DATA });
      return; // Exit if data is falsy
    }

    const v1Data = oldData as { config?: unknown; tasks?: unknown };
    if (v1Data.config && Array.isArray(v1Data.tasks)) {
      alertDialog('V1 Data. Migration not supported any more.');
      return;
    }

    try {
      await this._backupService.importCompleteBackup(
        data as AppDataComplete,
        false,
        true,
        true,
      );

      // The notes were just replaced wholesale, so every draft's
      // baseContent refers to content that no longer exists.
      this._localDraftService.deleteAllDrafts();

      await this._router.navigate([`tag/${TODAY_TAG.id}/tasks`]);
    } catch (e) {
      Log.err('Import process failed', e);

      if (e instanceof BackupRepairFailedError) {
        this._snackService.open({
          type: 'ERROR',
          msg: T.FILE_IMEX.S_ERR_IMPORT_UNREPAIRABLE,
        });
      } else if (e instanceof DataValidationFailedError) {
        this._snackService.open({
          type: 'ERROR',
          msg: `Import failed: ${e.message}`,
          isSkipTranslate: true,
        });
      } else {
        this._snackService.open({
          type: 'ERROR',
          msg: T.FILE_IMEX.S_ERR_IMPORT_FAILED,
        });
      }
    }
  }

  async downloadBackup(): Promise<void> {
    const data = await this._backupService.loadCompleteBackup(true);
    const fileName = `${BACKUP_FILENAME_PREFIX}_${getBackupTimestamp()}.json`;
    const result = await download(fileName, JSON.stringify(data));
    if (IS_NATIVE_PLATFORM && !result.wasCanceled) {
      this._snackService.open({
        type: 'SUCCESS',
        msg: result.path
          ? `Backup saved to: ${result.path}`
          : T.FILE_IMEX.S_BACKUP_DOWNLOADED,
      });
    }
  }
}
