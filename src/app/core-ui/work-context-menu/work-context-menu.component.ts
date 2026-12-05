import {
  ChangeDetectionStrategy,
  Component,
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
import { first } from 'rxjs/operators';
import { WorkContextService } from '../../features/work-context/work-context.service';
import { Router } from '@angular/router';
import { MagicNavConfigService } from '../magic-side-nav/magic-nav-config.service';
import { ProjectService } from '../../features/project/project.service';
import { DialogPromptComponent } from '../../ui/dialog-prompt/dialog-prompt.component';
import { MatMenu, MatMenuContent, MatMenuItem } from '@angular/material/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { MatIcon } from '@angular/material/icon';
import { INBOX_PROJECT } from '../../features/project/project.const';
import { firstValueFrom } from 'rxjs';
import { DIALOG_AUTO_FOCUS_TYPING } from '../../util/dialog-auto-focus';

@Component({
  selector: 'work-context-menu',
  templateUrl: './work-context-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatMenu, MatMenuContent, MatMenuItem, TranslatePipe, MatIcon],
  // Renders only a <mat-menu>, which draws into the overlay: the host must not
  // take part in layout (e.g. take a flex gap).
  styles: [':host { display: contents; }'],
  standalone: true,
})
export class WorkContextMenuComponent {
  private _matDialog = inject(MatDialog);
  private _tagService = inject(TagService);
  private _projectService = inject(ProjectService);
  private _workContextService = inject(WorkContextService);
  private _router = inject(Router);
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

  // TODO: Skipped for migration because:
  //  Accessor inputs cannot be migrated as they are too complex.
  @Input('contextType') set contextTypeSet(v: WorkContextType) {
    this.isForProject = v === WorkContextType.PROJECT;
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

  protected readonly INBOX_PROJECT = INBOX_PROJECT;
}
