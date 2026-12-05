import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import {
  DialogEnableEncryptionComponent,
  EnableEncryptionDialogData,
  EnableEncryptionResult,
} from './dialog-enable-encryption.component';
import { FileBasedEncryptionService } from '../file-based-encryption.service';
import { SnackService } from '../../../core/snack/snack.service';
import { SyncProviderManager } from '../../../op-log/sync-providers/provider-manager.service';
import { SyncWrapperService } from '../sync-wrapper.service';
import { GlobalConfigService } from '../../../features/config/global-config.service';
import { SyncProviderId } from '../../../op-log/sync-providers/provider.const';

describe('DialogEnableEncryptionComponent', () => {
  let component: DialogEnableEncryptionComponent;
  let fixture: ComponentFixture<DialogEnableEncryptionComponent>;
  let mockDialogRef: jasmine.SpyObj<
    MatDialogRef<DialogEnableEncryptionComponent, EnableEncryptionResult>
  >;
  let mockFileBasedEncryptionService: jasmine.SpyObj<FileBasedEncryptionService>;
  let mockSnackService: jasmine.SpyObj<SnackService>;
  let mockProviderManager: jasmine.SpyObj<SyncProviderManager>;
  let mockSyncWrapperService: jasmine.SpyObj<SyncWrapperService>;
  let mockGlobalConfigService: jasmine.SpyObj<GlobalConfigService>;

  const createComponent = (
    dialogData: EnableEncryptionDialogData | null = null,
  ): void => {
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: dialogData });
    TestBed.compileComponents();
    fixture = TestBed.createComponent(DialogEnableEncryptionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    mockDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    mockFileBasedEncryptionService = jasmine.createSpyObj('FileBasedEncryptionService', [
      'enableEncryption',
    ]);
    mockSnackService = jasmine.createSpyObj('SnackService', ['open']);
    mockProviderManager = jasmine.createSpyObj('SyncProviderManager', [
      'getActiveProvider',
    ]);
    mockProviderManager.getActiveProvider.and.returnValue({
      id: SyncProviderId.Dropbox,
    } as any);
    mockSyncWrapperService = jasmine.createSpyObj('SyncWrapperService', [
      'runWithSyncBlocked',
    ]);
    mockSyncWrapperService.runWithSyncBlocked.and.callFake(
      async <T>(operation: () => Promise<T>): Promise<T> => operation(),
    );
    mockGlobalConfigService = jasmine.createSpyObj('GlobalConfigService', [
      'updateSection',
    ]);

    await TestBed.configureTestingModule({
      imports: [
        DialogEnableEncryptionComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot(),
      ],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        {
          provide: FileBasedEncryptionService,
          useValue: mockFileBasedEncryptionService,
        },
        { provide: SnackService, useValue: mockSnackService },
        { provide: SyncProviderManager, useValue: mockProviderManager },
        { provide: SyncWrapperService, useValue: mockSyncWrapperService },
        { provide: GlobalConfigService, useValue: mockGlobalConfigService },
        { provide: MAT_DIALOG_DATA, useValue: null },
      ],
    });
  });

  describe('password validation', () => {
    beforeEach(() => {
      createComponent({ initialSetup: true, providerType: 'file-based' });
    });

    it('should be invalid when password is empty', () => {
      component.password = '';
      component.confirmPassword = '';
      expect(component.isPasswordValid).toBe(false);
    });

    it('should be valid when password is 8+ characters and matches confirmation', () => {
      component.password = 'password123';
      component.confirmPassword = 'password123';
      expect(component.isPasswordValid).toBe(true);
    });
  });

  describe('preconditions (initialSetup=false)', () => {
    it('should set canProceed=false when no active provider', () => {
      mockProviderManager.getActiveProvider.and.returnValue(null);
      createComponent({ initialSetup: false, providerType: 'file-based' });

      expect(component.canProceed()).toBe(false);
      expect(component.errorReason()).toBeTruthy();
    });

    it('should set canProceed=true when provider is Dropbox', () => {
      mockProviderManager.getActiveProvider.and.returnValue({
        id: SyncProviderId.Dropbox,
      } as any);
      createComponent({ initialSetup: false, providerType: 'file-based' });

      expect(component.canProceed()).toBe(true);
    });
  });

  describe('confirm() with file-based provider', () => {
    beforeEach(() => {
      createComponent({ initialSetup: true, providerType: 'file-based' });
    });

    it('should call file-based encryption wrapped in runWithSyncBlocked', async () => {
      component.password = 'password123';
      component.confirmPassword = 'password123';
      mockFileBasedEncryptionService.enableEncryption.and.resolveTo();

      await component.confirm();

      expect(mockSyncWrapperService.runWithSyncBlocked).toHaveBeenCalled();
      expect(mockFileBasedEncryptionService.enableEncryption).toHaveBeenCalledWith(
        'password123',
      );
      expect(mockSnackService.open).toHaveBeenCalledWith(
        jasmine.objectContaining({ type: 'SUCCESS' }),
      );
      expect(mockDialogRef.close).toHaveBeenCalledWith({ success: true });
    });

    it('should show error snack and stay open on failure', async () => {
      component.password = 'password123';
      component.confirmPassword = 'password123';
      mockFileBasedEncryptionService.enableEncryption.and.rejectWith(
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

  describe('collectPasswordOnly mode', () => {
    beforeEach(() => {
      createComponent({
        initialSetup: true,
        providerType: 'file-based',
        collectPasswordOnly: true,
      });
    });

    it('returns the entered password and calls no encryption service', async () => {
      component.password = 'password123';
      component.confirmPassword = 'password123';

      await component.confirm();

      expect(mockDialogRef.close).toHaveBeenCalledWith({
        success: true,
        password: 'password123',
      });
      expect(mockFileBasedEncryptionService.enableEncryption).not.toHaveBeenCalled();
    });

    it('does nothing when the password is invalid', async () => {
      component.password = 'short';
      component.confirmPassword = 'short';

      await component.confirm();

      expect(mockDialogRef.close).not.toHaveBeenCalled();
    });
  });

  describe('initialSetup secondary action', () => {
    const secondaryButton = (): HTMLButtonElement =>
      fixture.debugElement.queryAll(By.css('mat-dialog-actions button'))[0]
        .nativeElement as HTMLButtonElement;

    it('file-based: secondary action skips via cancel()', () => {
      createComponent({
        initialSetup: true,
        providerType: 'file-based',
        collectPasswordOnly: true,
      });
      spyOn(component, 'cancel').and.callThrough();

      secondaryButton().click();

      expect(component.cancel).toHaveBeenCalledTimes(1);
      expect(mockDialogRef.close).toHaveBeenCalledWith({ success: false });
    });
  });
});
