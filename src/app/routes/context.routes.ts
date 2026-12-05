import { Routes } from '@angular/router';
import { HistoryComponent } from '../features/history/history.component';
import { ProjectTaskPageComponent } from '../pages/project-task-page/project-task-page.component';

const SHARED_CONTEXT_ROUTES: Routes = [
  {
    path: 'history',
    component: HistoryComponent,
    data: { page: 'history' },
  },
  // legacy routes: both old pages now redirect to the unified History view
  {
    path: 'worklog',
    component: HistoryComponent,
    data: { page: 'history' },
  },
  {
    path: 'quick-history',
    component: HistoryComponent,
    data: { page: 'history' },
  },
];

export const TAG_CHILD_ROUTES: Routes = [...SHARED_CONTEXT_ROUTES];

export const PROJECT_CHILD_ROUTES: Routes = [
  {
    path: 'tasks',
    component: ProjectTaskPageComponent,
    data: { page: 'project-tasks' },
  },
  ...SHARED_CONTEXT_ROUTES,
];
