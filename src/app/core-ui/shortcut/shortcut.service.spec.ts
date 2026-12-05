import { TestBed } from '@angular/core/testing';
import { ShortcutService } from './shortcut.service';
import { GlobalConfigService } from '../../features/config/global-config.service';
import { Router } from '@angular/router';
import { LayoutService } from '../layout/layout.service';
import { MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { TaskService } from '../../features/tasks/task.service';
import { WorkContextService } from '../../features/work-context/work-context.service';
import { ActivatedRoute } from '@angular/router';
import { UiHelperService } from '../../features/ui-helper/ui-helper.service';
import { SyncWrapperService } from '../../imex/sync/sync-wrapper.service';
import { TaskShortcutService } from '../../features/tasks/task-shortcut.service';
import { DialogConfirmComponent } from '../../ui/dialog-confirm/dialog-confirm.component';
import { DialogFullscreenMarkdownComponent } from '../../ui/dialog-fullscreen-markdown/dialog-fullscreen-markdown.component';
import { OverlayContainer } from '@angular/cdk/overlay';
import { signal } from '@angular/core';
import { of, Subject } from 'rxjs';

describe('ShortcutService', () => {
  let service: ShortcutService;
  let mockTaskShortcutService: any;
  let mockRouter: any;
  let mockConfigService: any;
  let mockMatDialog: any;
  let mockLayoutService: any;

  beforeEach(() => {
    mockMatDialog = {
      openDialogs: [],
      open: jasmine.createSpy('open'),
    };
    mockTaskShortcutService = {
      handleTaskShortcuts: jasmine
        .createSpy('handleTaskShortcuts')
        .and.returnValue(false),
      handleTogglePlayFallback: jasmine
        .createSpy('handleTogglePlayFallback')
        .and.returnValue(false),
    };
    mockRouter = {
      navigate: jasmine.createSpy('navigate'),
      url: '/',
    };
    mockLayoutService = {
      isNavOpen: signal(false),
      showAddTaskBar: jasmine.createSpy('showAddTaskBar'),
    };
    mockConfigService = {
      cfg: signal({
        keyboard: {
          goToScheduledView: 'Shift+S',
          showSearchBar: 'Shift+F',
          showHelp: '?',
        },
      }),
      appFeatures: signal({
        isSearchEnabled: true,
      }),
    };

    TestBed.configureTestingModule({
      providers: [
        ShortcutService,
        { provide: TaskShortcutService, useValue: mockTaskShortcutService },
        { provide: Router, useValue: mockRouter },
        { provide: GlobalConfigService, useValue: mockConfigService },
        { provide: LayoutService, useValue: mockLayoutService },
        { provide: MatDialog, useValue: mockMatDialog },
        { provide: TaskService, useValue: { currentTaskId: signal(null) } },
        { provide: WorkContextService, useValue: { activeWorkContext$: signal({}) } },
        { provide: ActivatedRoute, useValue: { queryParams: of({}) } },
        { provide: UiHelperService, useValue: {} },
        { provide: SyncWrapperService, useValue: {} },
        {
          provide: OverlayContainer,
          useValue: {
            getContainerElement: () => ({
              querySelector: () => null,
              children: [],
            }),
          },
        },
      ],
    });

    service = TestBed.inject(ShortcutService);
  });

  describe('handleKeyDown', () => {
    it('should NOT navigate to schedule if TaskShortcutService handled Shift+S', () => {
      mockTaskShortcutService.handleTaskShortcuts.and.returnValue(true);
      const ev = new KeyboardEvent('keydown', {
        code: 'KeyS',
        shiftKey: true,
      });
      Object.defineProperty(ev, 'target', { value: document.body });

      service.handleKeyDown(ev);

      expect(mockTaskShortcutService.handleTaskShortcuts).toHaveBeenCalledWith(ev);
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('should navigate to planner when Shift+L is pressed and planner is enabled', () => {
      mockConfigService.cfg.set({ keyboard: { goToPlanner: 'Shift+L' } });
      mockConfigService.appFeatures.set({ isPlannerEnabled: true });

      const ev = new KeyboardEvent('keydown', { code: 'KeyL', shiftKey: true });
      Object.defineProperty(ev, 'target', { value: document.body });

      service.handleKeyDown(ev);

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/planner']);
    });

    it('should NOT navigate to planner when planner is disabled', () => {
      mockConfigService.cfg.set({ keyboard: { goToPlanner: 'Shift+L' } });
      mockConfigService.appFeatures.set({ isPlannerEnabled: false });

      const ev = new KeyboardEvent('keydown', { code: 'KeyL', shiftKey: true });
      Object.defineProperty(ev, 'target', { value: document.body });

      service.handleKeyDown(ev);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('should navigate to search when Shift+F is pressed and search is enabled', () => {
      mockConfigService.appFeatures.set({
        isFocusModeEnabled: true,
        isSchedulerEnabled: true,
        isSearchEnabled: true,
      });

      mockTaskShortcutService.handleTaskShortcuts.and.returnValue(false);
      const ev = new KeyboardEvent('keydown', {
        code: 'KeyF',
        shiftKey: true,
      });
      Object.defineProperty(ev, 'target', { value: document.body });

      service.handleKeyDown(ev);

      expect(mockTaskShortcutService.handleTaskShortcuts).toHaveBeenCalledWith(ev);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/search']);
    });

    it('should NOT navigate to search when search is disabled', () => {
      mockConfigService.appFeatures.set({
        isFocusModeEnabled: true,
        isSchedulerEnabled: true,
        isSearchEnabled: false,
      });

      const ev = new KeyboardEvent('keydown', {
        code: 'KeyF',
        shiftKey: true,
      });
      Object.defineProperty(ev, 'target', { value: document.body });

      service.handleKeyDown(ev);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('should open the shortcut cheat sheet on "?"', async () => {
      const ev = new KeyboardEvent('keydown', {
        key: '?',
        code: 'Slash',
        shiftKey: true,
      });
      Object.defineProperty(ev, 'target', { value: document.body });

      await service.handleKeyDown(ev);

      expect(mockMatDialog.open).toHaveBeenCalled();
    });

    it('should NOT open the shortcut cheat sheet when a modifier is held', async () => {
      const ev = new KeyboardEvent('keydown', {
        key: '?',
        code: 'Slash',
        shiftKey: true,
        metaKey: true,
      });
      Object.defineProperty(ev, 'target', { value: document.body });

      await service.handleKeyDown(ev);

      expect(mockMatDialog.open).not.toHaveBeenCalled();
    });

    it('should open the shortcut cheat sheet for "?" produced via AltGr', async () => {
      const ev = new KeyboardEvent('keydown', {
        key: '?',
        code: 'Digit3',
        ctrlKey: true,
        altKey: true,
      });
      Object.defineProperty(ev, 'target', { value: document.body });

      await service.handleKeyDown(ev);

      expect(mockMatDialog.open).toHaveBeenCalled();
    });

    it('should NOT open the shortcut cheat sheet when showHelp is unbound', async () => {
      mockConfigService.cfg.set({
        keyboard: { goToScheduledView: 'Shift+S', showHelp: null },
      });
      const ev = new KeyboardEvent('keydown', {
        key: '?',
        code: 'Slash',
        shiftKey: true,
      });
      Object.defineProperty(ev, 'target', { value: document.body });

      await service.handleKeyDown(ev);

      expect(mockMatDialog.open).not.toHaveBeenCalled();
    });

    it('should open the shortcut cheat sheet for a custom showHelp combo', async () => {
      mockConfigService.cfg.set({
        keyboard: { goToScheduledView: 'Shift+S', showHelp: 'Ctrl+K' },
      });
      const ev = new KeyboardEvent('keydown', {
        key: 'k',
        code: 'KeyK',
        ctrlKey: true,
      });
      Object.defineProperty(ev, 'target', { value: document.body });

      await service.handleKeyDown(ev);

      expect(mockMatDialog.open).toHaveBeenCalled();
    });

    it('should only open one cheat sheet for rapid repeated presses', async () => {
      mockMatDialog.open.and.callFake(() => {
        mockMatDialog.openDialogs.push({});
        return { afterClosed: () => of(undefined) };
      });
      const createEv = (): KeyboardEvent => {
        const ev = new KeyboardEvent('keydown', {
          key: '?',
          code: 'Slash',
          shiftKey: true,
        });
        Object.defineProperty(ev, 'target', { value: document.body });
        return ev;
      };

      await Promise.all([
        service.handleKeyDown(createEv()),
        service.handleKeyDown(createEv()),
        service.handleKeyDown(createEv()),
      ]);

      expect(mockMatDialog.open).toHaveBeenCalledTimes(1);
    });
  });

  describe('desktop add-task command while editing fullscreen markdown', () => {
    let editor: DialogFullscreenMarkdownComponent;
    let editorRef: jasmine.SpyObj<MatDialogRef<DialogFullscreenMarkdownComponent>>;

    const showAddTaskBar = (): Promise<void> =>
      service['_showAddTaskBarFromDesktopCommand']();

    beforeEach(() => {
      editor = Object.create(
        DialogFullscreenMarkdownComponent.prototype,
      ) as DialogFullscreenMarkdownComponent;
      editor.data = { content: 'Saved note' };
      Object.defineProperty(editor, '_initialContent', { value: 'Saved note' });
      editor.isDiscardConfirmOpen = false;
      editorRef = jasmine.createSpyObj('MatDialogRef', [
        'close',
        'afterClosed',
        'getState',
      ]);
      editorRef.componentInstance = editor;
      editorRef.getState.and.returnValue(MatDialogState.OPEN);
      editorRef.afterClosed.and.returnValue(of(undefined));
      editor._matDialogRef = editorRef;
      mockMatDialog.openDialogs = [editorRef];
      mockMatDialog.open.and.returnValue({ afterClosed: () => of(true) });
    });

    it('closes an unchanged existing note before opening the add-task bar without prompting', async () => {
      await showAddTaskBar();

      expect(editorRef.close).toHaveBeenCalledWith('Saved note');
      expect(mockMatDialog.open).not.toHaveBeenCalled();
      expect(mockLayoutService.showAddTaskBar).toHaveBeenCalledTimes(1);
    });

    it('saves edited task notes through the normal dialog result', async () => {
      editor.data = { content: 'Edited task notes', taskId: 'task-id' };

      await showAddTaskBar();

      expect(mockMatDialog.open).toHaveBeenCalledWith(DialogConfirmComponent, {
        data: {
          message: 'F.NOTE.D_FULLSCREEN.CONFIRM_SAVE_BEFORE_OPENING_NEW_TASK',
          okTxt: 'G.SAVE',
          cancelTxt: 'G.DISCARD',
          isFocusConfirm: true,
        },
      });
      expect(editorRef.close).toHaveBeenCalledOnceWith('Edited task notes');
      expect(mockLayoutService.showAddTaskBar).toHaveBeenCalledTimes(1);
      expect(editor.isDiscardConfirmOpen).toBe(false);
    });

    it('saves a cleared note through the normal delete result', async () => {
      editor.data.content = '';

      await showAddTaskBar();

      expect(mockMatDialog.open).toHaveBeenCalledTimes(1);
      expect(editorRef.close).toHaveBeenCalledOnceWith({ action: 'DELETE' });
      expect(mockLayoutService.showAddTaskBar).toHaveBeenCalledTimes(1);
    });

    it('prompts for whitespace-only changes instead of silently discarding them', async () => {
      editor.data.content = '  ';

      await showAddTaskBar();

      expect(mockMatDialog.open).toHaveBeenCalledTimes(1);
      expect(editorRef.close).toHaveBeenCalledOnceWith('  ');
    });

    it('discards edited notes with an explicit result and no second prompt', async () => {
      editor.data.content = 'Edited note';
      mockMatDialog.open.and.returnValue({ afterClosed: () => of(false) });

      await showAddTaskBar();

      expect(mockMatDialog.open).toHaveBeenCalledTimes(1);
      expect(editorRef.close).toHaveBeenCalledOnceWith({ action: 'DISCARD' });
      expect(mockLayoutService.showAddTaskBar).toHaveBeenCalledTimes(1);
    });

    it('keeps the editor open on cancellation and permits retrying', async () => {
      editor.data.content = 'Edited note';
      mockMatDialog.open.and.returnValue({ afterClosed: () => of(undefined) });

      await showAddTaskBar();

      expect(editorRef.close).not.toHaveBeenCalled();
      expect(mockLayoutService.showAddTaskBar).not.toHaveBeenCalled();
      expect(editor.isDiscardConfirmOpen).toBe(false);

      mockMatDialog.open.and.returnValue({ afterClosed: () => of(true) });
      await showAddTaskBar();

      expect(editorRef.close).toHaveBeenCalledOnceWith('Edited note');
      expect(mockLayoutService.showAddTaskBar).toHaveBeenCalledTimes(1);
    });

    it('coalesces repeated commands through confirmation and the editor exit animation', async () => {
      editor.data.content = 'Edited note';
      const confirmationClosed$ = new Subject<boolean>();
      const editorClosed$ = new Subject<void>();
      mockMatDialog.open.and.returnValue({
        afterClosed: () => confirmationClosed$,
      });
      editorRef.afterClosed.and.returnValue(editorClosed$);

      const handoff = showAddTaskBar();
      await showAddTaskBar();

      expect(mockMatDialog.open).toHaveBeenCalledTimes(1);
      expect(editor.isDiscardConfirmOpen).toBe(true);
      expect(editorRef.close).not.toHaveBeenCalled();
      expect(mockLayoutService.showAddTaskBar).not.toHaveBeenCalled();

      confirmationClosed$.next(true);
      await Promise.resolve();
      mockMatDialog.openDialogs = [];
      await showAddTaskBar();

      expect(editorRef.close).toHaveBeenCalledTimes(1);
      expect(mockLayoutService.showAddTaskBar).not.toHaveBeenCalled();

      editorClosed$.next();
      await handoff;

      expect(mockLayoutService.showAddTaskBar).toHaveBeenCalledTimes(1);
      await showAddTaskBar();
      expect(mockLayoutService.showAddTaskBar).toHaveBeenCalledTimes(2);
    });

    it('subscribes to closure before requesting it, even for synchronous closure', async () => {
      const editorClosed$ = new Subject<void>();
      editorRef.afterClosed.and.returnValue(editorClosed$);
      editorRef.close.and.callFake(() => {
        editorClosed$.next();
        editorClosed$.complete();
      });

      await showAddTaskBar();

      expect(mockLayoutService.showAddTaskBar).toHaveBeenCalledTimes(1);
    });

    it('does not interrupt an existing discard confirmation', async () => {
      editor.isDiscardConfirmOpen = true;

      await showAddTaskBar();

      expect(mockMatDialog.open).not.toHaveBeenCalled();
      expect(editorRef.close).not.toHaveBeenCalled();
      expect(mockLayoutService.showAddTaskBar).not.toHaveBeenCalled();
      expect(editor.isDiscardConfirmOpen).toBe(true);
    });

    it('does not close an editor already in its exit animation', async () => {
      editorRef.getState.and.returnValue(MatDialogState.CLOSING);

      await showAddTaskBar();

      expect(editorRef.close).not.toHaveBeenCalled();
      expect(mockMatDialog.open).not.toHaveBeenCalled();
    });

    it('does not save again if the editor was closed while awaiting confirmation', async () => {
      editor.data.content = 'Edited note';
      const confirmationClosed$ = new Subject<boolean>();
      mockMatDialog.open.and.returnValue({
        afterClosed: () => confirmationClosed$,
      });
      const handoff = showAddTaskBar();

      editorRef.getState.and.returnValue(MatDialogState.CLOSED);
      confirmationClosed$.next(true);
      await handoff;

      expect(editorRef.close).not.toHaveBeenCalled();
      expect(mockLayoutService.showAddTaskBar).not.toHaveBeenCalled();
      expect(editor.isDiscardConfirmOpen).toBe(false);
    });

    it('opens the add-task bar normally when no fullscreen editor is open', async () => {
      mockMatDialog.openDialogs = [];

      await showAddTaskBar();

      expect(mockMatDialog.open).not.toHaveBeenCalled();
      expect(mockLayoutService.showAddTaskBar).toHaveBeenCalledTimes(1);
    });
  });
});
