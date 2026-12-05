import { T } from '../../../t.const';
import { Task } from '../task.model';

type DeleteConfirmTask = Pick<Task, 'title' | 'issueType'>;

export const isTaskDeleteConfirmRequired = (
  _task: DeleteConfirmTask,
  isConfirmBeforeDelete: boolean,
  _isNoLongerListed = false,
): boolean => isConfirmBeforeDelete;

export const getTaskDeleteConfirmData = (
  task: DeleteConfirmTask,
  title: string = task.title,
  _isNoLongerListed = false,
): {
  okTxt: string;
  message: string;
  isFocusConfirm: boolean;
  translateParams: { title: string };
} => ({
  okTxt: T.F.TASK.D_CONFIRM_DELETE.OK,
  message: T.F.TASK.D_CONFIRM_DELETE.MSG,
  isFocusConfirm: true,
  translateParams: { title },
});
