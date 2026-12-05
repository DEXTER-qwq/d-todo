import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { DateService } from 'src/app/core/date/date.service';
import { DateTimeFormatService } from 'src/app/core/date-time-format/date-time-format.service';
import { SimpleCounterService } from '../simple-counter.service';
import { EMPTY_SIMPLE_COUNTER } from '../simple-counter.const';
import { SimpleCounterCopy } from '../simple-counter.model';
import { DialogSimpleCounterEditComponent } from './dialog-simple-counter-edit.component';

describe('DialogSimpleCounterEditComponent', () => {
  const label = (y: number, m: number, d: number): string =>
    new Date(y, m - 1, d).toLocaleDateString('en-US', {
      month: 'numeric',
      day: 'numeric',
    });

  const createComponent = (
    simpleCounter: SimpleCounterCopy,
    selectedDate?: string,
  ): DialogSimpleCounterEditComponent => {
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { simpleCounter, selectedDate } },
        { provide: MatDialogRef, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: SimpleCounterService, useValue: {} },
        { provide: DateService, useValue: { todayStr: () => '2026-01-07' } },
        {
          provide: DateTimeFormatService,
          useValue: { currentLocale: () => 'en-US' },
        },
      ],
    });
    return TestBed.runInInjectionContext(() => new DialogSimpleCounterEditComponent());
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 7, 12));
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    TestBed.resetTestingModule();
  });

  it('should format the selected date as its local day', () => {
    const component = createComponent(
      { ...EMPTY_SIMPLE_COUNTER, countOnDay: {} },
      '2026-01-05',
    );

    expect(component.formatSelectedDate()).toBe(label(2026, 1, 5));
  });
});
