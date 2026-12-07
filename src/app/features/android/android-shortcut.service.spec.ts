import { resolveHomeScreenShortcutTarget } from './android-shortcut.service';
import { WorkContext, WorkContextType } from '../work-context/work-context.model';
import { TODAY_TAG } from '../tag/tag.const';
import { INBOX_PROJECT } from '../project/project.const';
import { T } from '../../t.const';

describe('resolveHomeScreenShortcutTarget', () => {
  const translate = (key: string): string => key;

  const makeWorkContext = (overrides: Partial<WorkContext> = {}): WorkContext =>
    ({
      id: 'proj-1',
      title: 'Violin',
      type: WorkContextType.PROJECT,
      theme: { primary: '#4caf50' },
      ...overrides,
    }) as WorkContext;

  it('resolves a project task list route with project title and theme color', () => {
    const target = resolveHomeScreenShortcutTarget(
      '/project/proj-1/tasks?foo=1',
      makeWorkContext({ icon: '🎻' }),
      '小提琴',
      translate,
    );

    expect(target).toEqual({
      id: 'project:proj-1:tasks',
      label: '小提琴',
      route: '/project/proj-1/tasks',
      colorHex: '#4caf50',
      glyph: '🎻',
    });
  });

  it('resolves Today tag with sun glyph', () => {
    const target = resolveHomeScreenShortcutTarget(
      `/tag/${TODAY_TAG.id}/tasks`,
      makeWorkContext({ id: TODAY_TAG.id, type: WorkContextType.TAG, title: 'Today' }),
      '今天',
      translate,
    );

    expect(target?.id).toBe(`tag:${TODAY_TAG.id}:tasks`);
    expect(target?.label).toBe('今天');
    expect(target?.glyph).toBe('☀');
  });

  it('resolves Inbox project with check glyph', () => {
    const target = resolveHomeScreenShortcutTarget(
      `/project/${INBOX_PROJECT.id}/tasks`,
      makeWorkContext({ id: INBOX_PROJECT.id, title: 'Inbox' }),
      '任务',
      translate,
    );

    expect(target?.id).toBe(`project:${INBOX_PROJECT.id}:tasks`);
    expect(target?.glyph).toBe('✓');
  });

  it('resolves standalone sections such as planner and habits', () => {
    const planner = resolveHomeScreenShortcutTarget('/planner', null, null, translate);
    expect(planner).toEqual({
      id: 'section:planner',
      label: T.MH.PLANNER,
      route: '/planner',
      colorHex: '#3f51b5',
      glyph: '📅',
    });

    const habits = resolveHomeScreenShortcutTarget('/habits', null, null, translate);
    expect(habits?.route).toBe('/habits');
    expect(habits?.label).toBe(T.MH.HABITS);
  });

  it('returns null for non-pinnable routes such as config', () => {
    expect(
      resolveHomeScreenShortcutTarget(
        '/config#sync',
        makeWorkContext(),
        'Violin',
        translate,
      ),
    ).toBeNull();
  });
});
