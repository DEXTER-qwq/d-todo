import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { T } from '../../../t.const';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { SyncConfigService } from '../sync-config.service';
import { SnackService } from '../../../core/snack/snack.service';
import { SyncLog } from '../../../core/log';

export interface EnterEncryptionPasswordResult {
  password?: string;
  forceOverwrite?: boolean;
}

@Component({
  selector: 'dialog-enter-encryption-password',
  templateUrl: './dialog-enter-encryption-password.component.html',
  styleUrls: ['./dialog-enter-encryption-password.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatDialogTitle,
    MatDialogContent,
    MatFormField,
    MatLabel,
    MatInput,
    FormsModule,
    MatDialogActions,
    MatButton,
    MatIcon,
    TranslatePipe,
  ],
})
export class DialogEnterEncryptionPasswordComponent {
  private _syncConfigService = inject(SyncConfigService);
  private _snackService = inject(SnackService);
  private _matDialogRef =
    inject<
      MatDialogRef<DialogEnterEncryptionPasswordComponent, EnterEncryptionPasswordResult>
    >(MatDialogRef);

  T: typeof T = T;
  passwordVal: string = '';
  isLoading = signal(false);

  async saveAndSync(): Promise<void> {
    if (!this.passwordVal || this.isLoading()) {
      return;
    }
    this.isLoading.set(true);
    try {
      await this._syncConfigService.updateEncryptionPassword(this.passwordVal);
      const pw = this.passwordVal;
      this.passwordVal = '';
      this._matDialogRef.close({ password: pw });
    } catch (error) {
      SyncLog.err('Failed to save encryption password', error);
      this._snackService.open({
        type: 'ERROR',
        msg: T.F.SYNC.S.PERSIST_FAILED,
      });
    } finally {
      this.isLoading.set(false);
    }
  }

  cancel(): void {
    if (this.isLoading()) {
      return;
    }
    this._matDialogRef.close({});
  }
}
