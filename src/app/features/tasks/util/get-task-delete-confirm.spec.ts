import { T } from '../../../t.const';
import {
  getTaskDeleteConfirmData,
  isTaskDeleteConfirmRequired,
} from './get-task-delete-confirm';

describe('get-task-delete-confirm', () => {
  const localTask = { title: 'Local', issueType: undefined };

  it('follows the setting for a local task', () => {
    expect(isTaskDeleteConfirmRequired(localTask, true)).toBe(true);
    expect(isTaskDeleteConfirmRequired(localTask, false)).toBe(false);
  });

  it('uses the plain message for a local task', () => {
    expect(getTaskDeleteConfirmData(localTask)).toEqual({
      okTxt: T.F.TASK.D_CONFIRM_DELETE.OK,
      message: T.F.TASK.D_CONFIRM_DELETE.MSG,
      isFocusConfirm: true,
      translateParams: { title: 'Local' },
    });
  });

  it('accepts a display title override (e.g. truncated)', () => {
    expect(getTaskDeleteConfirmData(localTask, 'Lo…').translateParams).toEqual({
      title: 'Lo…',
    });
  });
});
