import { inject, Injectable } from '@angular/core';
import { createEffect } from '@ngrx/effects';
import { filter, mapTo } from 'rxjs/operators';
import { setSelectedTask } from '../../../features/tasks/store/task.actions';
import { NavigationStart, Router } from '@angular/router';

@Injectable()
export class LayoutEffects {
  private router = inject(Router);

  // Deselect task on navigation start - parent task button will re-select after navigation
  unselectTaskOnNavigation$ = createEffect(() =>
    this.router.events.pipe(
      filter((event): event is NavigationStart => event instanceof NavigationStart),
      mapTo(setSelectedTask({ id: null })),
    ),
  );
}
