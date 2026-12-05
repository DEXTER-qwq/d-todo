import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { DialogKeyboardShortcutsComponent } from './dialog-keyboard-shortcuts.component';
import { GlobalConfigService } from '../../../features/config/global-config.service';
import { T } from '../../../t.const';

describe('DialogKeyboardShortcutsComponent', () => {
  const setup = (
    keyboard: Record<string, string | null>,
  ): DialogKeyboardShortcutsComponent => {
    TestBed.configureTestingModule({
      providers: [
        { provide: GlobalConfigService, useValue: { cfg: signal({ keyboard }) } },
      ],
    });
    return TestBed.runInInjectionContext(() => new DialogKeyboardShortcutsComponent());
  };

  it('should use the h3 heading for the task section and skip the info paragraph', () => {
    const rows = setup({ taskEditTitle: 'Enter' }).rows();

    expect(rows).toEqual([
      { heading: T.GCF.KEYBOARD.TASK_SHORTCUTS },
      { label: T.GCF.KEYBOARD.TASK_EDIT_TITLE, combo: 'Enter' },
    ]);
  });

  it('should include the showHelp shortcut', () => {
    const rows = setup({ showHelp: '?' }).rows();

    expect(rows).toContain({ label: T.GCF.KEYBOARD.SHOW_HELP, combo: '?' });
  });
});
