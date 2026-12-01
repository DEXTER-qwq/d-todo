import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnChanges,
  inject,
  Input,
  viewChild,
} from '@angular/core';
import { WorkContextType } from '../../features/work-context/work-context.model';
import { T } from 'src/app/t.const';
import { TODAY_TAG } from '../../features/tag/tag.const';
import { DialogConfirmComponent } from '../../ui/dialog-confirm/dialog-confirm.component';
import { MatDialog } from '@angular/material/dialog';
import { TagService } from '../../features/tag/tag.service';
import { first, map } from 'rxjs/operators';
import { WorkContextService } from '../../features/work-context/work-context.service';
import { Router } from '@angular/router';
import { MagicNavConfigService } from '../magic-side-nav/magic-nav-config.service';

import {
  ProjectCompletionInfo,
  ProjectService,
} from '../../features/project/project.service';
import { Project } from '../../features/project/project.model';
import {
  getProjectCompletionStats,
  ProjectCompletionStats,
} from '../../features/project/project-completion-stats.util';
import { DialogProjectCompleteComponent } from '../../features/project/dialog-project-complete/dialog-project-complete.component';
import {
  DialogCompleteResolveTasksComponent,
  ResolveUnfinishedTasksChoice,
} from '../../features/project/dialog-complete-resolve-tasks/dialog-complete-resolve-tasks.component';
import { DialogPromptComponent } from '../../ui/dialog-prompt/dialog-prompt.component';
import { MatMenu, MatMenuContent, MatMenuItem } from '@angular/material/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { MatIcon } from '@angular/material/icon';
import { INBOX_PROJECT } from '../../features/project/project.const';
import { SnackService } from '../../core/snack/snack.service';
import { Store } from '@ngrx/store';
import { firstValueFrom, Observable, of } from 'rxjs';
import { AsyncPipe } from '@angular/common';
import { DateService } from '../../core/date/date.service';
import { Log } from '../../core/log';
import { PlainspaceShareService } from '../../features/issue/providers/plainspace/plainspace-share.service';
import { selectIsProjectSharedOnPlainspace } from '../../features/issue/store/issue-provider.selectors';
import { DIALOG_AUTO_FOCUS_TYPING } from '../../util/dialog-auto-focus';

@Component({
  selector: 'work-context-menu',
  templateUrl: './work-context-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatMenu, MatMenuContent, MatMenuItem, TranslatePipe, MatIcon, AsyncPipe],
  // Renders only a <mat-menu>, which draws into the overlay: the host must not
  // take part in layout (e.g. take a flex gap).
  styles: [':host { display: contents; }'],
  standalone: true,
})
export class WorkContextMenuComponent implements OnChanges {
  private _matDialog = inject(MatDialog);
  private _tagService = inject(TagService);
  private _projectService = inject(ProjectService);
  private _workContextService = inject(WorkContextService);
  private _router = inject(Router);
  private _snackService = inject(SnackService);
  private _cd = inject(ChangeDetectorRef);
  private _store = inject(Store);
  private _dateService = inject(DateService);
  private _plainspaceShareService = inject(PlainspaceShareService);
  private _navConfigService = inject(MagicNavConfigService);

  /** For a trigger: `[matMenuTriggerFor]="workContextMenu.menu()"`. */
  readonly menu = viewChild.required(MatMenu);

  // TODO: Skipped for migration because:
  //  This input is used in a control flow expression (e.g. `@if` or `*ngIf`)
  //  and migrating would break narrowing currently.
  @Input() contextId!: string;
  T: typeof T = T;
  TODAY_TAG_ID: string = TODAY_TAG.id as string;
  isForProject: boolean = true;
  isArchived$: Observable<boolean> = of(false);
  isDone$: Observable<boolean> = of(false);
  isSharedOnPlainspace$: Observable<boolean> = of(false);
  inviteUrl$: Observable<string | null> = of(null);

  // TODO: Skipped for migration because:
  //  Accessor inputs cannot be migrated as they are too complex.
  @Input('contextType') set contextTypeSet(v: WorkContextType) {
    this.isForProject = v === WorkContextType.PROJECT;
  }

  // The menu's items are created each time it opens, but this component lives
  // as long as its trigger (e.g. the title bar across context switches), so its
  // state has to follow the inputs. The streams are cold: nothing subscribes
  // until the menu opens.
  ngOnChanges(): void {
    if (this.isForProject) {
      this.isArchived$ = this._projectService
        .getByIdLive$(this.contextId)
        .pipe(map((project) => !!project?.isArchived));
      this.isDone$ = this._projectService
        .getByIdLive$(this.contextId)
        .pipe(map((project) => !!project?.isDone));
      this.isSharedOnPlainspace$ = this._store.select(
        selectIsProjectSharedOnPlainspace(this.contextId),
      );
      this.inviteUrl$ = this._plainspaceShareService.inviteUrl$(this.contextId);
    } else {
      this.isArchived$ = of(false);
      this.isDone$ = of(false);
      this.isSharedOnPlainspace$ = of(false);
      this.inviteUrl$ = of(null);
    }
  }

  createGroup(): void {
    if (!this.isForProject) return;
    this._navConfigService.createProjectFolderInline(null, this.contextId);
  }

  /**
   * Rename via the same card that creates a list, pre-filled with the current
   * name — MS To Do's long-press -> rename. The inline rename in the nav is
   * not reachable on phones (its input sits inside the row's <button>).
   */
  renameProject(): void {
    if (!this.isForProject) return;
    void this._projectService
      .getByIdOnce$(this.contextId)
      .pipe(first())
      .toPromise()
      .then((project) => {
        if (!project) return;
        return import('../../features/project/dialogs/create-project/dialog-create-project.component').then(
          ({ DialogCreateProjectComponent }) => {
            this._matDialog.open(DialogCreateProjectComponent, {
              data: project,
              panelClass: 'create-project-dialog',
              autoFocus: 'input',
              restoreFocus: true,
            });
          },
        );
      });
  }

  async deleteTag(): Promise<void> {
    const tag = await this._tagService
      .getTagById$(this.contextId)
      .pipe(first())
      .toPromise();
    const isConfirmed = await this._matDialog
      .open(DialogConfirmComponent, {
        restoreFocus: true,
        data: {
          message: T.F.TAG.D_DELETE.CONFIRM_MSG,
          translateParams: { tagName: tag.title },
        },
      })
      .afterClosed()
      .toPromise();

    if (isConfirmed) {
      const activeId = this._workContextService.activeWorkContextId;
      if (activeId === this.contextId) {
        await this._router.navigateByUrl('/');
      }
      this._tagService.removeTag(this.contextId);
    }
  }

  async deleteProject(): Promise<void> {
    const project = await this._projectService.getByIdOnce$(this.contextId).toPromise();
    if (!project) {
      return;
    }
    const isConfirmed = await this._matDialog
      .open(DialogConfirmComponent, {
        restoreFocus: true,
        data: {
          message: T.F.PROJECT.D_DELETE.MSG,
          translateParams: { title: project.title },
        },
      })
      .afterClosed()
      .toPromise();

    if (isConfirmed) {
      const activeId = this._workContextService.activeWorkContextId;
      if (activeId === this.contextId) {
        await this._router.navigateByUrl('/');
      }
      this._projectService.remove(project);
    }
  }

  async rename(): Promise<void> {
    if (this.isForProject) {
      const project = await firstValueFrom(
        this._projectService.getByIdOnce$(this.contextId),
      );
      if (!project) {
        return;
      }
      const result = await firstValueFrom(
        this._matDialog
          .open(DialogPromptComponent, {
            autoFocus: DIALOG_AUTO_FOCUS_TYPING,
            restoreFocus: true,
            data: {
              txtValue: project.title,
              placeholder: T.F.PROJECT.D_RENAME.PLACEHOLDER,
            },
          })
          .afterClosed(),
      );

      const trimmed = (result as string | undefined)?.trim();
      if (!trimmed || trimmed === project.title) {
        return;
      }
      this._projectService.update(this.contextId, { title: trimmed });
      return;
    }

    const tag = await firstValueFrom(this._tagService.getTagById$(this.contextId));
    if (!tag) {
      return;
    }
    const result = await firstValueFrom(
      this._matDialog
        .open(DialogPromptComponent, {
          autoFocus: DIALOG_AUTO_FOCUS_TYPING,
          restoreFocus: true,
          data: {
            txtValue: tag.title,
            placeholder: T.F.TAG.D_RENAME.PLACEHOLDER,
          },
        })
        .afterClosed(),
    );

    const trimmed = (result as string | undefined)?.trim();
    if (!trimmed || trimmed === tag.title) {
      return;
    }
    this._tagService.updateTag(this.contextId, { title: trimmed });
  }

  async completeProject(): Promise<void> {
    const project = await firstValueFrom(
      this._projectService.getByIdOnce$(this.contextId),
    );
    if (!project) {
      return;
    }

    const info = await this._getCompletionInfoOrNotify();
    if (!info) {
      return;
    }

    let resolution: ResolveUnfinishedTasksChoice | undefined;
    // Auto-archiving would otherwise bury live, undone work — ask first.
    if (info.unfinishedTasks.length) {
      resolution = await this._promptResolveUnfinishedTasks(
        project.title,
        info.unfinishedTasks.length,
      );
      if (!resolution) {
        return;
      }
    }

    if (!(await this._confirmCompletion(project.title))) {
      return;
    }

    // Resolve unfinished work via the normal per-task actions BEFORE completing,
    // so every downstream effect (issue sync, reminders, repeat-cfg) and
    // per-entity conflict detection fires naturally. Completion itself is then a
    // plain single-entity project flag flip.
    await this._applyResolution(resolution, info);

    // Recompute after resolution so the stats reflect the final task list.
    let statsInfo = info;
    if (resolution) {
      const refreshed = await this._getCompletionInfoOrNotify();
      if (!refreshed) {
        return;
      }
      statsInfo = refreshed;
    }

    const doneOn = this._dateService.getLogicalTodayDate().getTime();
    const stats = getProjectCompletionStats(
      statsInfo.topLevelTasks,
      statsInfo.allTasks,
      doneOn,
    );

    const activeId = this._workContextService.activeWorkContextId;
    this._projectService.complete(this.contextId, doneOn);

    // Navigate away BEFORE opening the celebration: MatDialog's closeOnNavigation
    // (default true) would otherwise dismiss the dialog the moment we leave the
    // now-completed project's route.
    if (activeId === this.contextId) {
      await this._router.navigateByUrl('/');
    }

    this._openCelebrationDialog(project, stats);
  }

  private async _applyResolution(
    resolution: ResolveUnfinishedTasksChoice | undefined,
    info: ProjectCompletionInfo,
  ): Promise<void> {
    if (resolution === 'inbox') {
      await this._projectService.moveTasksToInbox(info.topLevelTasksWithUnfinishedWork);
    } else if (resolution === 'markDone') {
      await this._projectService.markTasksDone(info.unfinishedTasks);
    }
  }

  private _openCelebrationDialog(project: Project, stats: ProjectCompletionStats): void {
    // Fullscreen sizing lives in the .project-complete-fullscreen-dialog
    // panelClass (handles dvh + mobile safe-areas); don't duplicate it here.
    this._matDialog.open(DialogProjectCompleteComponent, {
      restoreFocus: true,
      panelClass: 'project-complete-fullscreen-dialog',
      ariaLabelledBy: 'project-complete-title',
      data: { project, stats },
    });
  }

  private async _getCompletionInfoOrNotify(): Promise<ProjectCompletionInfo | null> {
    try {
      return await this._projectService.getCompletionInfo(this.contextId);
    } catch (err) {
      Log.err(err);
      this._snackService.open({ type: 'ERROR', msg: T.F.PROJECT.COMPLETE.ERROR });
      return null;
    }
  }

  private _promptResolveUnfinishedTasks(
    title: string,
    nr: number,
  ): Promise<ResolveUnfinishedTasksChoice | undefined> {
    return firstValueFrom(
      this._matDialog
        .open(DialogCompleteResolveTasksComponent, {
          restoreFocus: true,
          data: { title, nr },
        })
        .afterClosed(),
    );
  }

  private _confirmCompletion(title: string): Promise<boolean> {
    return firstValueFrom(
      this._matDialog
        .open(DialogConfirmComponent, {
          restoreFocus: true,
          data: {
            title: T.F.PROJECT.COMPLETE.CONFIRM.TITLE,
            titleIcon: 'check_circle',
            message: T.F.PROJECT.COMPLETE.CONFIRM.MSG,
            translateParams: { title },
            okTxt: T.MH.COMPLETE_PROJECT,
          },
        })
        .afterClosed(),
    );
  }

  async restoreProject(): Promise<void> {
    const project = await firstValueFrom(
      this._projectService.getByIdOnce$(this.contextId),
    );
    if (!project) {
      return;
    }
    if (project.isDone) {
      this._projectService.reopen(this.contextId, project);
    } else {
      await this._projectService.unarchive(this.contextId);
    }
  }

  async shareProjectOnPlainspace(): Promise<void> {
    const project = await firstValueFrom(
      this._projectService.getByIdOnce$(this.contextId),
    );
    if (!project) {
      return;
    }
    // Self-contained: prompts for sign-in + space, and surfaces its own
    // success/failure snack. Never rejects, so no try/catch needed here.
    await this._plainspaceShareService.shareProjectOnPlainspace(
      project.id,
      project.title,
    );
  }

  copyPlainspaceInviteUrl(url: string): void {
    // Synchronous from the click (the URL was resolved when the menu opened);
    // surfaces its own copied/failed snack.
    void this._plainspaceShareService.copyInviteUrl(url);
  }

  async duplicateProject(): Promise<void> {
    try {
      await this._projectService.duplicateProject(this.contextId);
      this._snackService.open(T.GLOBAL_SNACK.DUPLICATE_PROJECT_SUCCESS);
    } catch (err) {
      this._snackService.open({
        msg: T.GLOBAL_SNACK.DUPLICATE_PROJECT_ERROR,
        type: 'ERROR',
      });
      Log.err(err);
    }
  }

  protected readonly INBOX_PROJECT = INBOX_PROJECT;
}
