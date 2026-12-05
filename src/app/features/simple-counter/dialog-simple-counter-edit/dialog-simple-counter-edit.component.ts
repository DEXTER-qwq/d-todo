import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { T } from '../../../t.const';
import {
  SimpleCounterCfgFields,
  SimpleCounterCopy,
  SimpleCounterType,
} from '../simple-counter.model';
import { SimpleCounterService } from '../simple-counter.service';
import { DateService } from 'src/app/core/date/date.service';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { InputDurationDirective } from '../../../ui/duration/input-duration.directive';
import { MatIcon } from '@angular/material/icon';
import { MatButton } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { getSimpleCounterStreakDuration } from '../get-simple-counter-streak-duration';
import { MsToStringPipe } from '../../../ui/duration/ms-to-string.pipe';
import { MatDialog } from '@angular/material/dialog';
import { DialogSimpleCounterEditSettingsComponent } from '../dialog-simple-counter-edit-settings/dialog-simple-counter-edit-settings.component';
import { DateTimeFormatService } from 'src/app/core/date-time-format/date-time-format.service';
import { dateStrToUtcDate } from '../../../util/date-str-to-utc-date';

@Component({
  selector: 'dialog-simple-counter-edit',
  templateUrl: './dialog-simple-counter-edit.component.html',
  styleUrls: ['./dialog-simple-counter-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    MatDialogTitle,
    MatDialogContent,
    MatFormFieldModule,
    MatInputModule,
    InputDurationDirective,
    MatIcon,
    MatDialogActions,
    MatButton,
    TranslatePipe,
    MsToStringPipe,
  ],
})
export class DialogSimpleCounterEditComponent {
  private readonly _dialogRef = inject(MatDialogRef<DialogSimpleCounterEditComponent>);
  private readonly _matDialog = inject(MatDialog);
  private readonly _counterService = inject(SimpleCounterService);
  private readonly _dateService = inject(DateService);
  private readonly _dateTimeFormatService = inject(DateTimeFormatService);

  readonly dialogData = inject<{
    simpleCounter: SimpleCounterCopy;
    selectedDate?: string;
  }>(MAT_DIALOG_DATA);
  readonly T = T;
  readonly SimpleCounterType = SimpleCounterType;
  readonly todayStr = this._dateService.todayStr();
  private readonly _settingsKeys: (keyof SimpleCounterCfgFields)[] = [
    'title',
    'isEnabled',
    'icon',
    'type',
    'isTrackStreaks',
    'streakMinValue',
    'streakMode',
    'streakWeekDays',
    'streakWeeklyFrequency',
    'countdownDuration',
  ];

  readonly countInput = viewChild<ElementRef<HTMLInputElement>>('countInput');

  // State
  readonly localCounter = signal<SimpleCounterCopy>({
    ...this.dialogData.simpleCounter,
    countOnDay: { ...this.dialogData.simpleCounter.countOnDay },
    streakWeekDays: this.dialogData.simpleCounter.streakWeekDays
      ? { ...this.dialogData.simpleCounter.streakWeekDays }
      : undefined,
  });

  selectedDateStr = signal(this.dialogData.selectedDate || this.todayStr);

  // Computed values
  readonly selectedValue = computed(() => {
    const counter = this.localCounter();
    const date = this.selectedDateStr();
    return counter.countOnDay?.[date] || 0;
  });

  readonly currentStreak = computed(() =>
    getSimpleCounterStreakDuration(
      this.localCounter(),
      this._dateService.getStartOfNextDayDiffMs(),
    ),
  );

  updateValue(value: number): void {
    const date = this.selectedDateStr();
    // counts and durations can never be negative; clamp invalid/empty input to 0
    const safeValue = Math.max(0, value || 0);
    // A type="number" field still accepts typed/pasted negatives, and the
    // one-way [ngModel] binding won't repaint the field when the clamped value
    // equals the previously bound value (e.g. editing from 0) — so reset the
    // element directly to reject a negative visibly.
    const inputEl = this.countInput()?.nativeElement;
    if (inputEl && value < 0) {
      inputEl.value = String(safeValue);
    }
    this.localCounter.update((counter) => ({
      ...counter,
      countOnDay: {
        ...counter.countOnDay,
        [date]: safeValue,
      },
    }));
  }

  openSettingsDialog(): void {
    this._matDialog
      .open(DialogSimpleCounterEditSettingsComponent, {
        data: { simpleCounter: this.localCounter() },
        restoreFocus: true,
        width: '600px',
      })
      .afterClosed()
      .subscribe((settings?: Partial<SimpleCounterCopy>) => {
        if (!settings || Object.keys(settings).length === 0) {
          return;
        }
        this.localCounter.update((counter) => ({
          ...counter,
          ...settings,
        }));
        Object.assign(this.dialogData.simpleCounter, settings);
      });
  }

  save(): void {
    const localData = this.localCounter();
    const originalData = this.dialogData.simpleCounter;
    const settingsChanges = this._getSettingsChanges(originalData, localData);

    // Only save changed values
    Object.entries(localData.countOnDay || {}).forEach(([date, value]) => {
      const originalValue = originalData.countOnDay?.[date] || 0;
      if (value !== originalValue) {
        this._counterService.setCounterForDate(originalData.id, date, value);
      }
    });

    if (Object.keys(settingsChanges).length > 0) {
      this._counterService.updateSimpleCounter(originalData.id, settingsChanges);
    }

    this.close();
  }

  close(): void {
    this._dialogRef.close();
  }

  formatSelectedDate(): string {
    const date = this.selectedDateStr();
    if (date === this.todayStr) return 'Today';

    return dateStrToUtcDate(date).toLocaleDateString(
      this._dateTimeFormatService.currentLocale(),
      {
        day: 'numeric',
        month: 'numeric',
      },
    );
  }

  private _getSettingsChanges(
    original: SimpleCounterCopy,
    updated: SimpleCounterCopy,
  ): Partial<SimpleCounterCopy> {
    const changes: Partial<SimpleCounterCopy> = {};
    this._settingsKeys.forEach((key) => {
      if (!this._isFieldEqual(key, original[key], updated[key])) {
        (changes as any)[key] = updated[key];
      }
    });

    return changes;
  }

  private _isFieldEqual(
    key: keyof SimpleCounterCfgFields,
    originalValue: SimpleCounterCopy[keyof SimpleCounterCfgFields],
    updatedValue: SimpleCounterCopy[keyof SimpleCounterCfgFields],
  ): boolean {
    if (key === 'streakWeekDays') {
      const o = originalValue as Record<number, boolean> | undefined;
      const u = updatedValue as Record<number, boolean> | undefined;
      const allKeys = new Set([
        ...(o ? Object.keys(o) : []),
        ...(u ? Object.keys(u) : []),
      ]);
      for (const day of allKeys) {
        if (Boolean(o?.[day as any]) !== Boolean(u?.[day as any])) {
          return false;
        }
      }
      return true;
    }
    return originalValue === updatedValue;
  }
}
