import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  signal,
  inject,
  viewChild,
} from '@angular/core';
import {
  MatButtonToggle,
  MatButtonToggleChange,
  MatButtonToggleGroup,
} from '@angular/material/button-toggle';
import { MatIcon } from '@angular/material/icon';
import { GlobalThemeService } from '../global-theme.service';
import {
  CustomTheme,
  CustomThemeRef,
  CustomThemeService,
  getRequiredThemeMode,
} from '../custom-theme.service';
import { ThemeStorageService } from '../theme-storage.service';
import { SnackService } from '../../snack/snack.service';
import { T } from '../../../t.const';
import { TranslatePipe } from '@ngx-translate/core';
import { Log } from '../../log';

const refToValue = (ref: CustomThemeRef): string => `${ref.kind}:${ref.id}`;

const valueToRef = (value: string): CustomThemeRef => {
  const idx = value.indexOf(':');
  if (idx <= 0) return { kind: 'builtin', id: 'default' };
  const kind = value.slice(0, idx);
  const id = value.slice(idx + 1);
  if (kind === 'user') return { kind: 'user', id };
  return { kind: 'builtin', id };
};

@Component({
  selector: 'theme-selector',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonToggleGroup, MatButtonToggle, MatIcon, TranslatePipe],
  template: `
    <div class="theme-selector-container">
      <h3 class="appearance-title">{{ T.GCF.MISC.APPEARANCE | translate }}</h3>

      <div class="dark-mode-select">
        <span class="setting-label">{{ T.GCF.MISC.DARK_MODE | translate }}</span>
        <mat-button-toggle-group
          class="dark-mode-toggle"
          name="darkMode"
          [attr.aria-label]="T.GCF.MISC.DARK_MODE_ARIA_LABEL | translate"
          [value]="globalThemeService.darkMode()"
          [disabled]="activeRequiredMode() !== undefined"
          [hideSingleSelectionIndicator]="true"
          (change)="updateDarkMode($event)"
        >
          <mat-button-toggle
            value="system"
            [class.is-selected]="globalThemeService.darkMode() === 'system'"
          >
            <span class="dark-mode-toggle__content">
              <mat-icon>computer</mat-icon>
              <span class="dark-mode-toggle__label">
                {{ T.GCF.MISC.DARK_MODE_SYSTEM | translate }}
              </span>
            </span>
          </mat-button-toggle>
          <mat-button-toggle
            value="dark"
            [class.is-selected]="globalThemeService.darkMode() === 'dark'"
          >
            <span class="dark-mode-toggle__content">
              <mat-icon>dark_mode</mat-icon>
              <span class="dark-mode-toggle__label">
                {{ T.GCF.MISC.DARK_MODE_DARK | translate }}
              </span>
            </span>
          </mat-button-toggle>
          <mat-button-toggle
            value="light"
            [class.is-selected]="globalThemeService.darkMode() === 'light'"
          >
            <span class="dark-mode-toggle__content">
              <mat-icon>light_mode</mat-icon>
              <span class="dark-mode-toggle__label">
                {{ T.GCF.MISC.DARK_MODE_LIGHT | translate }}
              </span>
            </span>
          </mat-button-toggle>
        </mat-button-toggle-group>
      </div>
    </div>
  `,
  styles: [
    `
      .theme-selector-container {
        container-type: inline-size;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--s2);
        padding: var(--s2);
        container-type: inline-size;
      }

      .dark-mode-select {
        display: grid;
        grid-template-columns: minmax(120px, 1fr) minmax(0, 3fr);
        align-items: center;
        gap: var(--s2);
      }

      /* The theme picker is a block: its label sits above the current value so
         the expandable list isn't squeezed into the value column. */
      .theme-select {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: var(--s);
      }

      .appearance-title {
        margin: 0;
        font-size: var(--font-size-lg);
        font-weight: var(--font-weight-semibold);
      }

      .setting-label {
        font-size: var(--font-size-md);
      }

      .theme-select__body {
        display: flex;
        flex-direction: column;
        gap: var(--s);
        min-width: 0;
      }

      .theme-current {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--s);
        width: 100%;
        min-height: var(--bar-height-small);
        padding: 0 var(--s);
        border: 1px solid var(--input-border-color);
        border-radius: var(--input-border-radius);
        background: var(--input-bg);
        color: var(--text-color);
        font: inherit;
        font-size: var(--font-size-md);
        text-align: start;
        cursor: pointer;

        &:hover {
          background: var(--input-bg-hover);
        }

        &:focus-visible {
          outline: var(--focus-ring-width) solid var(--focus-ring-color);
          outline-offset: -2px;
        }

        mat-icon {
          flex: 0 0 auto;
          font-size: 20px;
          width: 20px;
          height: 20px;
        }
      }

      .theme-current__name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .theme-options {
        display: flex;
        flex-wrap: wrap;
        gap: var(--s);
        max-height: 240px;
        overflow-y: auto;
        padding: 2px;
      }

      .theme-option {
        display: flex;
        align-items: center;
        border: 1px solid var(--input-border-color);
        border-radius: var(--input-border-radius);
        background: var(--input-bg);

        &.is-active {
          border-color: var(--c-primary);
          background: var(--state-selected);
        }
      }

      .theme-option__select {
        display: flex;
        align-items: center;
        gap: var(--s-half);
        padding: var(--s) var(--s2);
        border: 0;
        background: transparent;
        color: var(--text-color);
        font: inherit;
        font-size: var(--font-size-md);
        text-align: start;
        cursor: pointer;

        &:focus-visible {
          outline: var(--focus-ring-width) solid var(--focus-ring-color);
          outline-offset: -2px;
        }
      }

      .theme-option.is-active .theme-option__name {
        font-weight: var(--font-weight-semibold);
      }

      .theme-option__select mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
        color: var(--c-primary);
      }

      .theme-select__actions {
        display: flex;
        justify-content: flex-end;
      }

      .install-theme-btn {
        --mat-button-outlined-container-height: var(--bar-height-small);
      }

      .dark-mode-toggle {
        display: flex;
        align-items: stretch;
        width: 100%;
        --mat-button-toggle-height: var(--bar-height-small);
        --mat-button-toggle-label-text-size: var(--font-size-md);
        --mat-button-toggle-shape: var(--input-border-radius);

        /*
         * The selected option gets the --state-selected fill, like the active
         * settings tab; the underline below adds the shape cue. Unselected
         * options sit transparent on the card so the tint actually shows —
         * against Material's own group fill (#424242 dark, white light) the
         * same 10% overlay is barely a shade apart.
         *
         * Design-system values rather than Material's defaults for these
         * tokens, which are hardcoded black/white alphas and so ignore the
         * active theme; --state-selected is built from --ink-on-channel and
         * tracks every theme, custom ones included.
         */
        --mat-button-toggle-background-color: transparent;
        --mat-button-toggle-selected-state-background-color: var(--state-selected);
        --mat-button-toggle-selected-state-text-color: var(--text-color);

        /*
         * The disabled variants are a separate, more specific rule in Material,
         * so they need the same treatment or the group flips to an opaque grey
         * block whenever the active theme forces a mode.
         */
        --mat-button-toggle-disabled-state-background-color: transparent;
        --mat-button-toggle-disabled-selected-state-background-color: var(
          --state-selected
        );
      }

      .dark-mode-toggle mat-button-toggle {
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 1 1 0;
        min-width: 0;
      }

      .dark-mode-toggle mat-icon {
        margin-inline-end: var(--s-half);
        font-size: 20px;
        width: 20px;
        height: 20px;
        vertical-align: middle;
      }

      .dark-mode-toggle__content {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        max-width: 100%;
        height: var(--bar-height-small);
        vertical-align: top;
      }

      /*
       * The selected option is marked like the active settings tab: a
       * full-width 2px underline. The fill and icon tint alone are colour-only
       * cues too faint to identify the state; the bar adds the shape cue. It
       * is an inset shadow, so it takes no layout space and is clipped by the
       * group's rounded corners.
       *
       * The tab indicator is plain --brand, which works there because the tab
       * sits on the bare page. Here the bar touches the selected fill and the
       * group border instead, and on the light card --brand lands at 2.6:1
       * against both — under the 3:1 a state indicator needs. Mixing a fifth
       * of --text-color in pushes it away from the surface in either mode
       * (3.4:1 light, 5.3:1 dark) while keeping the tab hue.
       *
       * Keyed off a component-owned class rather than Material's
       * mat-button-toggle-checked state class. Only the icon takes the
       * accent colour: the palette blue sits well under the contrast a label
       * needs, so the label keeps --text-color.
       */
      .dark-mode-toggle mat-button-toggle.is-selected {
        box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--brand) 80%, var(--text-color));
      }

      .dark-mode-toggle mat-button-toggle.is-selected mat-icon {
        color: var(--c-primary);
      }

      .dark-mode-toggle__label {
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .theme-mode-indicator {
        opacity: var(--muted-alpha);
        margin-inline-start: var(--s-half);
      }

      .remove-theme-btn {
        margin-inline-end: var(--s-quarter);
        flex: 0 0 auto;
      }

      /*
       * The query measures this container's content box, not the viewport —
       * roughly viewport minus sidebar minus the card and container padding.
       * Measured floor is 388px: below that the label column sits at its 120px
       * minimum and the toggle group can no longer fit three labelled options.
       * Stack just above it, and give the controls the full width.
       */
      @container (max-width: 400px) {
        .dark-mode-select {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: var(--s);
        }
      }

      @media (max-width: 600px) {
        .dark-mode-select {
          display: flex;
          flex-direction: column;
          align-items: stretch;
          gap: var(--s);
        }

        .dark-mode-toggle {
          width: 100%;
        }
      }
    `,
  ],
})
export class ThemeSelectorComponent {
  readonly globalThemeService = inject(GlobalThemeService);
  readonly customThemeService = inject(CustomThemeService);
  private readonly _themeStorage = inject(ThemeStorageService);
  private readonly _snackService = inject(SnackService);
  readonly T = T;

  readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly activeValue = computed(() => refToValue(this.customThemeService.activeRef()));

  readonly activeThemeName = computed(() => {
    const active = this.activeValue();
    return (
      this.customThemeService.themes().find((t) => this.optionValue(t) === active)
        ?.name ?? ''
    );
  });

  readonly isThemeListOpen = signal(false);

  readonly activeRequiredMode = computed(() =>
    getRequiredThemeMode(this.customThemeService.activeRef()),
  );

  optionValue(theme: CustomTheme): string {
    return refToValue({ kind: theme.kind, id: theme.id });
  }

  updateDarkMode(ev: MatButtonToggleChange): void {
    if (!this.activeRequiredMode() && ev.value) {
      this.globalThemeService.darkMode.set(ev.value);
    }
  }

  async updateCustomTheme(value: string): Promise<void> {
    const ref = valueToRef(value);
    const wasActivated = await this.customThemeService.setActiveTheme(ref);
    if (!wasActivated) return;

    if (ref.kind === 'builtin') {
      const theme = this.customThemeService
        .themes()
        .find((t) => t.kind === 'builtin' && t.id === ref.id);
      if (theme?.requiredMode && theme.requiredMode !== 'system') {
        this.globalThemeService.darkMode.set(theme.requiredMode);
      }
    }
  }

  selectTheme(theme: CustomTheme): void {
    this.isThemeListOpen.set(false);
    void this.updateCustomTheme(this.optionValue(theme));
  }

  openFilePicker(): void {
    this.fileInput()?.nativeElement.click();
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    try {
      const stored = await this._themeStorage.installFromFile(file);
      await this.customThemeService.setActiveTheme({ kind: 'user', id: stored.id });
      // Surface contract warnings (presence-only) as a non-blocking snackbar.
      // SnackService translates `msg` and interpolates `translateParams` —
      // no need to inject TranslateService here.
      const warnings = stored.warnings ?? [];
      if (warnings.length > 0) {
        const head = warnings.slice(0, 5).map((w) => w.token);
        const more = warnings.length > 5 ? ` (+${warnings.length - 5} more)` : '';
        this._snackService.open({
          type: 'CUSTOM',
          msg: T.GCF.MISC.THEME_INSTALLED_WITH_WARNINGS,
          translateParams: { tokens: head.join(', ') + more },
        });
      }
    } catch {
      // Log a coarse signal — the error message originates from validator
      // output that may echo user-controlled CSS bytes, and the filename can
      // be PII. Both are excluded from the (exportable) Log payload.
      Log.err({ stage: 'install-from-file', reason: 'install-failed' });
      this._snackService.open({
        msg: T.GCF.MISC.THEME_INVALID_CSS_FILE,
        type: 'ERROR',
      });
    }
  }

  async removeUserTheme(event: Event, id: string): Promise<void> {
    event.stopPropagation();
    try {
      const wasActive = await this.customThemeService.removeUserTheme(id);
      if (wasActive) {
        this._snackService.open({ msg: T.GCF.MISC.THEME_REMOVED_TOAST });
      }
    } catch (err) {
      Log.err({ themeId: id, reason: 'remove-failed' });
      this._snackService.open({
        msg: T.GCF.MISC.THEME_INVALID_CSS_FILE,
        type: 'ERROR',
      });
    }
  }
}
