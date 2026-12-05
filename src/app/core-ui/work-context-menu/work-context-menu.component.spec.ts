import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatMenuTrigger } from '@angular/material/menu';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { WorkContextMenuComponent } from './work-context-menu.component';
import { WorkContextService } from '../../features/work-context/work-context.service';
import { ProjectService } from '../../features/project/project.service';
import { TagService } from '../../features/tag/tag.service';
import { MagicNavConfigService } from '../magic-side-nav/magic-nav-config.service';
import { TranslateModule } from '@ngx-translate/core';
import { WorkContextType } from '../../features/work-context/work-context.model';
import { DialogConfirmComponent } from '../../ui/dialog-confirm/dialog-confirm.component';
import { DialogPromptComponent } from '../../ui/dialog-prompt/dialog-prompt.component';

@Component({
  standalone: true,
  imports: [WorkContextMenuComponent, MatMenuTrigger],
  template: `
    <button [matMenuTriggerFor]="workContextMenu.menu()">open</button>
    <work-context-menu
      #workContextMenu
      [contextId]="contextId()"
      [contextType]="contextType()"
    ></work-context-menu>
  `,
})
class HostComponent {
  readonly trigger = viewChild.required(MatMenuTrigger);
  readonly workContextMenu = viewChild.required(WorkContextMenuComponent);
  readonly contextId = signal('project-123');
  readonly contextType = signal(WorkContextType.PROJECT);
}

describe('WorkContextMenuComponent', () => {
  let component: WorkContextMenuComponent;
  let host: HostComponent;
  let fixture: ComponentFixture<HostComponent>;
  let mockProjectService: jasmine.SpyObj<ProjectService>;
  let mockTagService: jasmine.SpyObj<TagService>;
  let mockWorkContextService: { activeWorkContextId: string | undefined };
  let mockMatDialog: jasmine.SpyObj<MatDialog>;
  let confirmResult$: any;
  let promptResult$: any;
  let router: Router;

  beforeEach(() => {
    mockProjectService = jasmine.createSpyObj('ProjectService', [
      'getByIdOnce$',
      'update',
      'remove',
    ]);
    mockProjectService.getByIdOnce$.and.returnValue(
      of({ id: 'project-123', title: 'Demo project' } as any),
    );
    mockWorkContextService = { activeWorkContextId: undefined };
    mockTagService = jasmine.createSpyObj('TagService', [
      'getTagById$',
      'updateTag',
      'removeTag',
    ]);
    mockTagService.getTagById$.and.returnValue(
      of({ id: 'tag-1', title: 'Demo tag' } as any),
    );

    mockMatDialog = jasmine.createSpyObj('MatDialog', ['open']);
    confirmResult$ = of(true);
    promptResult$ = of(undefined);
    mockMatDialog.open.and.callFake((componentOrTemplateRef) => {
      if (componentOrTemplateRef === DialogPromptComponent) {
        return { afterClosed: () => promptResult$ } as MatDialogRef<unknown>;
      }
      if (componentOrTemplateRef === DialogConfirmComponent) {
        return { afterClosed: () => confirmResult$ } as MatDialogRef<unknown>;
      }
      return { afterClosed: () => of(undefined) } as MatDialogRef<unknown>;
    });

    TestBed.configureTestingModule({
      imports: [HostComponent, NoopAnimationsModule, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ProjectService, useValue: mockProjectService },
        { provide: WorkContextService, useValue: mockWorkContextService },
        { provide: MatDialog, useValue: mockMatDialog },
        { provide: TagService, useValue: mockTagService },
        {
          provide: MagicNavConfigService,
          useValue: { createProjectFolderInline: jasmine.createSpy() },
        },
      ],
    });

    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    component = host.workContextMenu();
    component.contextId = host.contextId();
    component.contextTypeSet = host.contextType();
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
  });

  describe('rename()', () => {
    it('updates the project title once when a different title is entered', async () => {
      promptResult$ = of('  New project  ');
      await component.rename();
      expect(mockProjectService.update).toHaveBeenCalledOnceWith('project-123', {
        title: 'New project',
      });
    });

    it('does not update the project when the title is unchanged', async () => {
      promptResult$ = of('Demo project');
      await component.rename();
      expect(mockProjectService.update).not.toHaveBeenCalled();
    });

    it('does not update the project when the prompt is empty or cancelled', async () => {
      promptResult$ = of('   ');
      await component.rename();
      promptResult$ = of(undefined);
      await component.rename();
      expect(mockProjectService.update).not.toHaveBeenCalled();
    });

    it('does nothing when the project cannot be found', async () => {
      mockProjectService.getByIdOnce$.and.returnValue(of(undefined as any));
      promptResult$ = of('New project');
      await component.rename();
      expect(mockMatDialog.open).not.toHaveBeenCalled();
      expect(mockProjectService.update).not.toHaveBeenCalled();
    });

    it('updates the tag title once when a different title is entered', async () => {
      component.contextId = 'tag-1';
      component.contextTypeSet = WorkContextType.TAG;
      promptResult$ = of('New tag');
      await component.rename();
      expect(mockTagService.updateTag).toHaveBeenCalledOnceWith('tag-1', {
        title: 'New tag',
      });
      expect(mockProjectService.update).not.toHaveBeenCalled();
    });

    it('does not update the tag when the title is unchanged or the prompt is cancelled', async () => {
      component.contextId = 'tag-1';
      component.contextTypeSet = WorkContextType.TAG;
      promptResult$ = of('Demo tag');
      await component.rename();
      promptResult$ = of(undefined);
      await component.rename();
      expect(mockTagService.updateTag).not.toHaveBeenCalled();
    });

    it('does nothing and does not throw when the tag cannot be found', async () => {
      component.contextId = 'missing-tag';
      component.contextTypeSet = WorkContextType.TAG;
      mockTagService.getTagById$.and.returnValue(of(undefined as any));
      promptResult$ = of('New tag');
      await expectAsync(component.rename()).toBeResolved();
      expect(mockMatDialog.open).not.toHaveBeenCalled();
      expect(mockTagService.updateTag).not.toHaveBeenCalled();
    });
  });
});
