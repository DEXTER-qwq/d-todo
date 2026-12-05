import { hideAddTaskBar, showAddTaskBar } from './layout.actions';
import {
  Action,
  createFeatureSelector,
  createReducer,
  createSelector,
  on,
} from '@ngrx/store';

export const LAYOUT_FEATURE_NAME = 'layout';

export interface LayoutState {
  isShowAddTaskBar: boolean;
  isShowCelebrate: boolean;
}

export const INITIAL_LAYOUT_STATE: LayoutState = {
  isShowAddTaskBar: false,
  isShowCelebrate: false,
};

export const selectLayoutFeatureState =
  createFeatureSelector<LayoutState>(LAYOUT_FEATURE_NAME);

export const selectIsShowAddTaskBar = createSelector(
  selectLayoutFeatureState,
  (state) => state.isShowAddTaskBar,
);

export const selectIsShowCelebrate = createSelector(
  selectLayoutFeatureState,
  (state) => state.isShowCelebrate,
);

const _reducer = createReducer<LayoutState>(
  INITIAL_LAYOUT_STATE,

  on(showAddTaskBar, (state) => ({ ...state, isShowAddTaskBar: true })),

  on(hideAddTaskBar, (state) => ({ ...state, isShowAddTaskBar: false })),
);

export const layoutReducer = (
  state: LayoutState = INITIAL_LAYOUT_STATE,
  action: Action,
): LayoutState => _reducer(state, action);
