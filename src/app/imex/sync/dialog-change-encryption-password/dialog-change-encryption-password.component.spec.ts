import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialogRef } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import {
  DialogChangeEncryptionPasswordComponent,
  ChangeEncryptionPasswordResult,
} from './dialog-change-encryption-password.component';
import { SnackService } from '../../../core/snack/snack.service';
import { FileBasedEncryptionService } from '../file-based-encryption.service';
import { SyncWrapperService } from '../sync-wrapper.service';
import { SyncLocalStateService } from '../../../op-log/sync/sync-local-state.service';

describe('DialogChangeEncryptionPasswordComponent', () => {
  let component: DialogChangeEncryptionPasswordComponent;
  let fixture: ComponentFixture<DialogChangeEncryptionPasswordComponent>;
  let mockDialogRef: jasmine.SpyObj<
    MatDialogRef<DialogChangeEncryptionPasswordComponent, ChangeEncryptionPasswordResult>
  >;
  let mockFileBasedEncryptionService: jasmine.SpyObj<FileBasedEncryptionService>;
  let mockSnackService: jasmine.SpyObj<SnackService>;
  let mockSyncWrapperService: jasmine.SpyObj<SyncWrapperService>;
  let mockSyncLocalStateService: jasmine.SpyObj<SyncLocalStateService>;

  beforeEach(async () => {
    mockDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    mockSyncLocalStateService = jasmine.createSpyObj('SyncLocalStateService', [
      'hasNothingWorthUploading',
      'warnNothingWorthUploading',
      'confirmOverwriteOfUndecryptableRemoteOps',
    ]);
    mockFileBasedEncryptionService = jasmine.createSpyObj('FileBasedEncryptionService', [
      'changePassword',
      'disableEncryption',
    ]);
    mockSnackService = jasmine.createSpyObj('SnackService', ['open']);
    mockSyncWrapperService = jasmine.createSpyObj('SyncWrapperService', [
      'runWithSyncBlocked',
    ]);
    mockSyncWrapperService.runWithSyncBlocked.and.callFake(
      async <T>(operation: () => Promise<T>): Promise<T> => operation(),
    );

    await TestBed.configureTestingModule({
      imports: [
        DialogChangeEncryptionPasswordComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot(),
      ],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: SyncLocalStateService, useValue: mockSyncLocalStateService },
        {
          provide: FileBasedEncryptionService,
          useValue: mockFileBasedEncryptionService,
        },
        { provide: SnackService, useValue: mockSnackService },
        {
          provide: SyncWrapperService,
          useValue: mockSyncWrapperService,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DialogChangeEncryptionPasswordComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('validation', () => {
    it('should be invalid when password is empty', () => {
      component.newPassword = '';
      component.confirmPassword = '';
      expect(component.isValid).toBe(false);
    });

    it('should be invalid when password is less than 8 characters', () => {
      component.newPassword = '1234567';
      component.confirmPassword = '1234567';
      expect(component.isValid).toBe(false);
    });

    it('should be invalid when passwords do not match', () => {
      component.newPassword = 'password123';
      component.confirmPassword = 'password456';
      expect(component.passwordsMatch).toBe(false);
      expect(component.isValid).toBe(false);
    });

    it('should be valid when password is 8+ characters and passwords match', () => {
      component.newPassword = 'password123';
      component.confirmPassword = 'password123';
      expect(component.passwordsMatch).toBe(true);
      expect(component.isValid).toBe(true);
    });
  });

  describe('confirm', () => {
    it('should do nothing if form is invalid', async () => {
      component.newPassword = 'short';
      component.confirmPassword = 'short';

      await component.confirm();

      expect(mockFileBasedEncryptionService.changePassword).not.toHaveBeenCalled();
      expect(mockDialogRef.close).not.toHaveBeenCalled();
    });

    it('should do nothing if already loading', async () => {
      component.newPassword = 'password123';
      component.confirmPassword = 'password123';
      component.isLoading.set(true);

      await component.confirm();

      expect(mockFileBasedEncryptionService.changePassword).not.toHaveBeenCalled();
    });

    it('should change password via file-based encryption service and close dialog on success', async () => {
      component.newPassword = 'password123';
      component.confirmPassword = 'password123';
      mockFileBasedEncryptionService.changePassword.and.resolveTo();

      await component.confirm();

      expect(mockSyncWrapperService.runWithSyncBlocked).toHaveBeenCalled();
      expect(mockFileBasedEncryptionService.changePassword).toHaveBeenCalledWith(
        'password123',
      );
      expect(mockSnackService.open).toHaveBeenCalledWith(
        jasmine.objectContaining({ type: 'SUCCESS' }),
      );
      expect(mockDialogRef.close).toHaveBeenCalledWith({ success: true });
    });

    it('should show error snack and reset loading on failure', async () => {
      component.newPassword = 'password123';
      component.confirmPassword = 'password123';
      mockFileBasedEncryptionService.changePassword.and.rejectWith(
        new Error('Network error'),
      );

      await component.confirm();

      expect(mockSnackService.open).toHaveBeenCalledWith(
        jasmine.objectContaining({
          type: 'ERROR',
          translateParams: { message: 'Network error' },
        }),
      );
      expect(component.isLoading()).toBe(false);
      expect(mockDialogRef.close).not.toHaveBeenCalled();
    });
  });

  describe('cancel', () => {
    it('should close dialog with success: false', () => {
      component.cancel();

      expect(mockDialogRef.close).toHaveBeenCalledWith({ success: false });
    });
  });

  describe('removeEncryption', () => {
    it('disables file-based encryption while sync is blocked and closes', async () => {
      mockFileBasedEncryptionService.disableEncryption.and.resolveTo();

      await component.removeEncryption();

      expect(mockSyncWrapperService.runWithSyncBlocked).toHaveBeenCalled();
      expect(mockFileBasedEncryptionService.disableEncryption).toHaveBeenCalled();
      expect(mockDialogRef.close).toHaveBeenCalledWith({
        success: true,
        encryptionRemoved: true,
      });
    });

    it('keeps the dialog open and reports the error when disabling fails', async () => {
      mockFileBasedEncryptionService.disableEncryption.and.rejectWith(
        new Error('disable failed'),
      );

      await component.removeEncryption();

      expect(mockDialogRef.close).not.toHaveBeenCalled();
      expect(component.isRemovingEncryption()).toBe(false);
      expect(mockSnackService.open).toHaveBeenCalledWith(
        jasmine.objectContaining({
          type: 'ERROR',
          translateParams: { message: 'disable failed' },
        }),
      );
    });
  });
});
