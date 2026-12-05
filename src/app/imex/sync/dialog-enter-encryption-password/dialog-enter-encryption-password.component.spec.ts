import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialogRef } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { DialogEnterEncryptionPasswordComponent } from './dialog-enter-encryption-password.component';
import { SyncConfigService } from '../sync-config.service';
import { SnackService } from '../../../core/snack/snack.service';

describe('DialogEnterEncryptionPasswordComponent', () => {
  let component: DialogEnterEncryptionPasswordComponent;
  let fixture: ComponentFixture<DialogEnterEncryptionPasswordComponent>;
  let mockDialogRef: jasmine.SpyObj<MatDialogRef<DialogEnterEncryptionPasswordComponent>>;
  let mockSyncConfigService: jasmine.SpyObj<SyncConfigService>;
  let mockSnackService: jasmine.SpyObj<SnackService>;

  beforeEach(async () => {
    mockDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    mockSyncConfigService = jasmine.createSpyObj('SyncConfigService', [
      'updateEncryptionPassword',
    ]);
    mockSnackService = jasmine.createSpyObj('SnackService', ['open']);

    await TestBed.configureTestingModule({
      imports: [
        DialogEnterEncryptionPasswordComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot(),
      ],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: SyncConfigService, useValue: mockSyncConfigService },
        { provide: SnackService, useValue: mockSnackService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DialogEnterEncryptionPasswordComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should save password and close dialog when saveAndSync succeeds', async () => {
    component.passwordVal = 'password123';
    mockSyncConfigService.updateEncryptionPassword.and.resolveTo();

    await component.saveAndSync();

    expect(mockSyncConfigService.updateEncryptionPassword).toHaveBeenCalledWith(
      'password123',
    );
    expect(mockDialogRef.close).toHaveBeenCalledWith({ password: 'password123' });
    expect(component.isLoading()).toBe(false);
  });

  it('should reset loading and show error when saveAndSync fails', async () => {
    component.passwordVal = 'password123';
    mockSyncConfigService.updateEncryptionPassword.and.returnValue(
      Promise.reject(new Error('fail')),
    );

    await component.saveAndSync();

    expect(component.isLoading()).toBe(false);
    expect(mockSnackService.open).toHaveBeenCalled();
    expect(mockDialogRef.close).not.toHaveBeenCalled();
  });

  it('should close with empty object on cancel', () => {
    component.cancel();
    expect(mockDialogRef.close).toHaveBeenCalledWith({});
  });
});
