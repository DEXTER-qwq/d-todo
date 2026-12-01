import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';

import { FileImexComponent } from './file-imex.component';
import { SnackService } from '../../core/snack/snack.service';
import { BackupService } from '../../op-log/backup/backup.service';
import { LocalDraftService } from '../../core/draft/local-draft.service';
import { T } from '../../t.const';
import { BackupRepairFailedError } from '../../op-log/core/errors/sync-errors';
import { TODAY_TAG } from '../../features/tag/tag.const';
import { createAppDataCompleteMock } from '../../util/app-data-mock';
import { ImportEncryptionHandlerService } from '../sync/import-encryption-handler.service';
import { PluginService } from '../../plugins/plugin.service';

describe('FileImexComponent', () => {
  let component: FileImexComponent;
  let fixture: ComponentFixture<FileImexComponent>;
  let mockSnackService: jasmine.SpyObj<SnackService>;
  let mockRouter: jasmine.SpyObj<Router>;
  let mockBackupService: jasmine.SpyObj<BackupService>;
  let mockLocalDraftService: jasmine.SpyObj<LocalDraftService>;

  const mockAppData = createAppDataCompleteMock();

  beforeEach(async () => {
    // Alert is already mocked globally, just reset the spy
    if ((window.alert as jasmine.Spy).calls) {
      (window.alert as jasmine.Spy).calls.reset();
    }

    const snackServiceSpy = jasmine.createSpyObj('SnackService', ['open']);
    const routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    const backupServiceSpy = jasmine.createSpyObj('BackupService', [
      'importCompleteBackup',
      'loadCompleteBackup',
    ]);
    backupServiceSpy.loadCompleteBackup.and.returnValue(Promise.resolve(mockAppData));
    const localDraftServiceSpy = jasmine.createSpyObj('LocalDraftService', [
      'deleteAllDrafts',
    ]);
    const matDialogSpy = jasmine.createSpyObj('MatDialog', ['open']);
    const importEncryptionHandlerSpy = jasmine.createSpyObj(
      'ImportEncryptionHandlerService',
      ['checkEncryptionStateChange', 'handleImportEncryptionIfNeeded'],
    );
    importEncryptionHandlerSpy.checkEncryptionStateChange.and.returnValue(
      Promise.resolve({ willChange: false }),
    );
    const pluginServiceSpy = jasmine.createSpyObj('PluginService', [
      'isInitialized',
      'initializePlugins',
      'activatePlugin',
    ]);
    pluginServiceSpy.isInitialized.and.returnValue(true);
    pluginServiceSpy.activatePlugin.and.returnValue(Promise.resolve(null));
    importEncryptionHandlerSpy.handleImportEncryptionIfNeeded.and.returnValue(
      Promise.resolve(null),
    );

    routerSpy.navigate.and.returnValue(Promise.resolve(true));
    backupServiceSpy.importCompleteBackup.and.returnValue(Promise.resolve());
    matDialogSpy.open.and.returnValue({
      afterClosed: jasmine.createSpy().and.returnValue(of(false)),
    } as any);

    await TestBed.configureTestingModule({
      imports: [FileImexComponent, TranslateModule.forRoot()],
      providers: [
        { provide: SnackService, useValue: snackServiceSpy },
        { provide: Router, useValue: routerSpy },
        { provide: BackupService, useValue: backupServiceSpy },
        { provide: LocalDraftService, useValue: localDraftServiceSpy },
        { provide: MatDialog, useValue: matDialogSpy },
        { provide: ImportEncryptionHandlerService, useValue: importEncryptionHandlerSpy },
        { provide: PluginService, useValue: pluginServiceSpy },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FileImexComponent);
    component = fixture.componentInstance;
    mockSnackService = TestBed.inject(SnackService) as jasmine.SpyObj<SnackService>;
    mockRouter = TestBed.inject(Router) as jasmine.SpyObj<Router>;
    mockBackupService = TestBed.inject(BackupService) as jasmine.SpyObj<BackupService>;
    mockLocalDraftService = TestBed.inject(
      LocalDraftService,
    ) as jasmine.SpyObj<LocalDraftService>;
  });

  describe('handleFileInput', () => {
    let mockFileReader: any;
    let mockFile: any;
    let mockEvent: any;
    let mockFileInputElement: any;

    beforeEach(() => {
      mockFileReader = {
        readAsText: jasmine.createSpy(),
        onload: null,
        result: '{"mocked": "data"}',
      };

      spyOn(window as any, 'FileReader').and.returnValue(mockFileReader);

      mockFile = new File(['test content'], 'test.json', { type: 'application/json' });

      mockFileInputElement = {
        value: 'some-file.json',
        nativeElement: {
          value: 'some-file.json',
          type: 'file',
        },
      };

      spyOn(component, 'fileInputRef' as any).and.returnValue(mockFileInputElement);
      spyOn(component, '_processAndImportData' as any).and.returnValue(Promise.resolve());

      mockEvent = {
        target: {
          files: {
            item: jasmine.createSpy().and.returnValue(mockFile),
          },
        },
      };
    });

    it('should process file when file is selected', async () => {
      await component.handleFileInput(mockEvent);

      expect(mockFileReader.readAsText).toHaveBeenCalledWith(mockFile);

      mockFileReader.onload();

      expect(component['_processAndImportData']).toHaveBeenCalledWith(
        '{"mocked": "data"}',
      );
    });

    it('should return early when no file is selected', async () => {
      mockEvent.target.files.item.and.returnValue(null);

      await component.handleFileInput(mockEvent);

      expect(mockFileReader.readAsText).not.toHaveBeenCalled();
      expect(component['_processAndImportData']).not.toHaveBeenCalled();
    });

    it('should set up file reader properly', async () => {
      await component.handleFileInput(mockEvent);

      expect(mockFileReader.readAsText).toHaveBeenCalledWith(mockFile);
      expect(mockFileReader.onload).toBeDefined();
    });
  });

  describe('_processAndImportData', () => {
    it('should process valid JSON data', async () => {
      const validData = JSON.stringify(mockAppData);

      await component['_processAndImportData'](validData);

      expect(mockRouter.navigate).toHaveBeenCalledWith([`tag/${TODAY_TAG.id}/tasks`]);
      // importCompleteBackup is called with:
      // data, isSkipLegacyWarnings=false, isSkipReload=true, isForceConflict=true
      expect(mockBackupService.importCompleteBackup).toHaveBeenCalledWith(
        jasmine.any(Object),
        false,
        true,
        true,
      );
      // The import replaced the notes wholesale, so every draft's
      // baseContent now refers to content that no longer exists.
      expect(mockLocalDraftService.deleteAllDrafts).toHaveBeenCalledTimes(1);
    });

    it('should not clear drafts when the data is invalid and no import happens', async () => {
      await component['_processAndImportData']('{ invalid json');

      expect(mockLocalDraftService.deleteAllDrafts).not.toHaveBeenCalled();
    });

    it('should handle invalid JSON data', async () => {
      const invalidData = '{ invalid json';

      await component['_processAndImportData'](invalidData);

      expect(mockSnackService.open).toHaveBeenCalledWith({
        type: 'ERROR',
        msg: T.FILE_IMEX.S_ERR_INVALID_DATA,
      });
      expect(mockBackupService.importCompleteBackup).not.toHaveBeenCalled();
    });

    it('should handle V1 data format', async () => {
      const v1Data = JSON.stringify({ config: {}, tasks: [] });

      await component['_processAndImportData'](v1Data);

      expect(window.alert).toHaveBeenCalledWith(
        'V1 Data. Migration not supported any more.',
      );
      expect(mockBackupService.importCompleteBackup).not.toHaveBeenCalled();
    });

    it('should handle import errors', async () => {
      const validData = JSON.stringify(mockAppData);
      mockBackupService.importCompleteBackup.and.returnValue(
        Promise.reject(new Error('Import failed')),
      );

      await component['_processAndImportData'](validData);

      expect(mockSnackService.open).toHaveBeenCalledWith({
        type: 'ERROR',
        msg: T.FILE_IMEX.S_ERR_IMPORT_FAILED,
      });
    });

    it('should explain an unrepairable backup instead of the generic error (#8279)', async () => {
      mockBackupService.importCompleteBackup.and.rejectWith(
        new BackupRepairFailedError(),
      );

      await component['_processAndImportData'](JSON.stringify(mockAppData));

      expect(mockSnackService.open).toHaveBeenCalledWith({
        type: 'ERROR',
        msg: T.FILE_IMEX.S_ERR_IMPORT_UNREPAIRABLE,
      });
    });

    it('should handle null or undefined data', async () => {
      await component['_processAndImportData']('null');

      expect(mockSnackService.open).toHaveBeenCalledWith({
        type: 'ERROR',
        msg: T.FILE_IMEX.S_ERR_INVALID_DATA,
      });
    });
  });

  describe('downloadBackup', () => {
    it('should load backup data', async () => {
      await component.downloadBackup();

      expect(mockBackupService.loadCompleteBackup).toHaveBeenCalled();
    });
  });
});
