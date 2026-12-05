import {
  Component,
  EnvironmentProviders,
  NO_ERRORS_SCHEMA,
  Provider,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { NavigationEnd, provideRouter, Router, RouterLink } from '@angular/router';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { TranslateModule, TranslatePipe, TranslateService } from '@ngx-translate/core';

import { PageTitleComponent } from './page-title.component';
import { NAV_SECTION_ICON } from '../../magic-side-nav/nav-section-icons.const';
import { WorkContextService } from '../../../features/work-context/work-context.service';
import {
  WorkContext,
  WorkContextType,
} from '../../../features/work-context/work-context.model';
import { T } from '../../../t.const';

@Component({
  standalone: true,
  imports: [PageTitleComponent],
  styleUrls: ['../main-header.component.scss'],
  template: `<div class="wrapper"><page-title></page-title></div>`,
})
class TitleHostComponent {}

describe('PageTitleComponent', () => {
  let routerEvents$: Subject<NavigationEnd>;
  let routerStub: { events: Subject<NavigationEnd>; url: string };
  let typeAndId$: BehaviorSubject<{ activeId: string; activeType: WorkContextType }>;
  let activeWorkContext$: BehaviorSubject<WorkContext>;
  let langChange$: Subject<unknown>;
  let translateInstant: (key: string) => string;

  const wc = (o: Partial<WorkContext> & { color?: string | null }): WorkContext =>
    o as WorkContext;

  const setupComponent = (initialUrl: string): PageTitleComponent => {
    routerStub.url = initialUrl;
    return TestBed.createComponent(PageTitleComponent).componentInstance;
  };

  const stubProviders = (
    opts: { realTranslate?: boolean; realRouter?: boolean } = {},
  ): (Provider | EnvironmentProviders)[] => [
    ...(opts.realRouter
      ? [provideRouter([])]
      : [{ provide: Router, useValue: routerStub }]),
    {
      provide: WorkContextService,
      useValue: {
        activeWorkContextTitle$: of('Today'),
        activeWorkContextTypeAndId$: typeAndId$,
        activeWorkContext$,
      },
    },
    ...(opts.realTranslate
      ? []
      : [
          {
            provide: TranslateService,
            useValue: {
              instant: (key: string) => translateInstant(key),
              onLangChange: langChange$,
            },
          },
        ]),
  ];

  beforeEach(async () => {
    routerEvents$ = new Subject<NavigationEnd>();
    langChange$ = new Subject<unknown>();
    translateInstant = (key) => key;
    routerStub = { events: routerEvents$, url: '/' };
    typeAndId$ = new BehaviorSubject<{ activeId: string; activeType: WorkContextType }>({
      activeId: 'TODAY',
      activeType: WorkContextType.TAG,
    });
    activeWorkContext$ = new BehaviorSubject<WorkContext>(
      wc({
        id: 'TODAY',
        title: 'Today',
        type: WorkContextType.TAG,
        icon: 'wb_sunny',
        theme: { primary: '#abcdef' } as WorkContext['theme'],
      }),
    );

    await TestBed.configureTestingModule({ providers: stubProviders() })
      .overrideComponent(PageTitleComponent, {
        set: { imports: [], template: '' },
      })
      .compileComponents();
  });

  describe('displayTitle()', () => {
    const cases: Array<[string, string]> = [
      ['/planner', T.MH.PLANNER],
      ['/habits', T.MH.HABITS],
      ['/search', T.MH.SEARCH],
      ['/scheduled-list', T.WW.RECURRING_TASKS],
      ['/config', T.PS.GLOBAL_SETTINGS],
    ];

    cases.forEach(([url, expectedKey]) => {
      it(`returns "${expectedKey}" for ${url}`, () => {
        const c = setupComponent(url);
        expect(c.displayTitle()).toBe(expectedKey);
      });
    });

    it('falls through to activeWorkContextTitle for non-special routes', () => {
      const c = setupComponent('/active/tasks');
      expect(c.displayTitle()).toBe('Today');
    });

    it('matches /config?tab=2 (URL with query params)', () => {
      const c = setupComponent('/config?tab=2');
      expect(c.displayTitle()).toBe(T.PS.GLOBAL_SETTINGS);
    });

    it('updates on navigation', () => {
      const c = setupComponent('/active/tasks');
      expect(c.displayTitle()).toBe('Today');

      routerEvents$.next(new NavigationEnd(1, '/planner', '/planner'));
      expect(c.displayTitle()).toBe(T.MH.PLANNER);

      routerEvents$.next(new NavigationEnd(2, '/config', '/config'));
      expect(c.displayTitle()).toBe(T.PS.GLOBAL_SETTINGS);
    });

    it('re-translates the section title when the language changes', () => {
      const c = setupComponent('/config');
      expect(c.displayTitle()).toBe(T.PS.GLOBAL_SETTINGS);

      translateInstant = (key) => `de:${key}`;
      langChange$.next({ lang: 'de' });
      expect(c.displayTitle()).toBe(`de:${T.PS.GLOBAL_SETTINGS}`);
    });
  });

  describe('isSpecialSection()', () => {
    it('is true for /config', () => {
      const c = setupComponent('/config');
      expect(c.isSpecialSection()).toBe(true);
    });

    it('is false for /active/tasks', () => {
      const c = setupComponent('/active/tasks');
      expect(c.isSpecialSection()).toBe(false);
    });
  });

  describe('context icon', () => {
    it('uses the tag icon and tag color when set', () => {
      activeWorkContext$.next(
        wc({
          id: 't1',
          title: 'Tag',
          type: WorkContextType.TAG,
          icon: 'star',
          color: '#ff0000',
          theme: { primary: '#00ff00' } as WorkContext['theme'],
        }),
      );
      const c = setupComponent('/tag/t1/tasks');
      expect(c.contextIcon()).toBe('star');
      expect(c.contextIconColor()).toBe('#ff0000');
      expect(c.isContextEmojiIcon()).toBe(false);
    });

    it('falls back to the theme primary for a tag without its own color', () => {
      activeWorkContext$.next(
        wc({
          id: 't2',
          title: 'Tag',
          type: WorkContextType.TAG,
          icon: null,
          color: null,
          theme: { primary: '#00ff00' } as WorkContext['theme'],
        }),
      );
      const c = setupComponent('/tag/t2/tasks');
      expect(c.contextIcon()).toBe('label');
      expect(c.contextIconColor()).toBe('#00ff00');
    });

    it('uses the project default icon and theme primary', () => {
      activeWorkContext$.next(
        wc({
          id: 'p1',
          title: 'Project',
          type: WorkContextType.PROJECT,
          icon: null,
          theme: { primary: '#123456' } as WorkContext['theme'],
        }),
      );
      const c = setupComponent('/project/p1/tasks');
      expect(c.contextIcon()).toBe('list_alt');
      expect(c.contextIconColor()).toBe('#123456');
    });

    it('detects an emoji icon', () => {
      activeWorkContext$.next(
        wc({
          id: 'p2',
          title: 'Project',
          type: WorkContextType.PROJECT,
          icon: '🚀',
          theme: { primary: '#123456' } as WorkContext['theme'],
        }),
      );
      const c = setupComponent('/project/p2/tasks');
      expect(c.contextIcon()).toBe('🚀');
      expect(c.isContextEmojiIcon()).toBe(true);
    });
  });

  describe('sectionIcon()', () => {
    const cases: Array<[string, string]> = [
      ['/planner', NAV_SECTION_ICON.PLANNER],
      ['/habits', NAV_SECTION_ICON.HABITS],
      ['/search', NAV_SECTION_ICON.SEARCH],
      ['/scheduled-list', NAV_SECTION_ICON.RECURRING_TASKS],
      ['/config', NAV_SECTION_ICON.SETTINGS],
      ['/archived-projects', NAV_SECTION_ICON.ARCHIVED_PROJECTS],
    ];

    cases.forEach(([url, expectedIcon]) => {
      it(`returns "${expectedIcon}" for ${url}`, () => {
        expect(setupComponent(url).sectionIcon()).toBe(expectedIcon);
      });
    });

    it('is unset on a work context route, which shows the context icon', () => {
      expect(setupComponent('/tag/TODAY/tasks').sectionIcon()).toBeUndefined();
    });
  });

  const configureRender = async (): Promise<void> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), TitleHostComponent],
      providers: stubProviders({ realTranslate: true }),
    })
      .overrideComponent(PageTitleComponent, {
        set: {
          imports: [TranslatePipe, MatIcon],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
  };

  describe('clicking the title', () => {
    let navigateSpy: jasmine.Spy;
    let title: HTMLElement;
    let tooltip: MatTooltip;

    const renderTitle = async (url: string): Promise<void> => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [TranslateModule.forRoot()],
        providers: stubProviders({ realTranslate: true, realRouter: true }),
      })
        .overrideComponent(PageTitleComponent, {
          set: {
            imports: [TranslatePipe, MatIcon, RouterLink, MatTooltip],
            schemas: [NO_ERRORS_SCHEMA],
          },
        })
        .compileComponents();
      const router = TestBed.inject(Router);
      spyOnProperty(router, 'url', 'get').and.returnValue(url);
      navigateSpy = spyOn(router, 'navigateByUrl').and.resolveTo(true);
      const fixture = TestBed.createComponent(PageTitleComponent);
      fixture.detectChanges();
      const titleDe = fixture.debugElement.query(By.css('.page-title'));
      title = titleDe.nativeElement as HTMLElement;
      tooltip = titleDe.injector.get(MatTooltip);
    };

    const navigatedTo = (): string[] =>
      navigateSpy.calls.allArgs().map(([tree]) => String(tree));

    it('links to the task list', async () => {
      await renderTitle('/active/tasks');
      title.click();
      expect(navigatedTo()).toEqual(['/active/tasks']);
      expect(title.getAttribute('tabindex')).toBe('0');
      expect(tooltip.message).toBe(T.MH.GO_TO_TASK_LIST);
    });
  });

  describe('how the title yields', () => {
    let host: HTMLElement;

    const render = async (url: string): Promise<void> => {
      await configureRender();
      routerStub.url = url;
      const fixture = TestBed.createComponent(TitleHostComponent);
      host = fixture.nativeElement as HTMLElement;
      document.body.appendChild(host);
      fixture.detectChanges();
    };

    afterEach(() => host?.remove());

    const withFloor = async (url: string, floor = '60px'): Promise<void> => {
      await render(url);
      (host.querySelector('.wrapper') as HTMLElement).style.setProperty(
        '--header-title-text-min',
        floor,
      );
    };

    const minWidthOf = (sel: string): number =>
      parseFloat(getComputedStyle(host.querySelector(sel) as HTMLElement).minWidth) || 0;

    it('floors the title box and not the text inside it', async () => {
      await withFloor('/active/tasks');

      expect(minWidthOf('.page-title-text')).toBe(0);
      expect(minWidthOf('.page-title')).toBeGreaterThanOrEqual(60);
      expect(
        getComputedStyle(host.querySelector('.page-title') as HTMLElement).flexShrink,
      ).toBe('999');
    });

    it('adds the icon to the floor where one is rendered', async () => {
      await withFloor('/active/tasks');
      const icon = host.querySelector('.page-title-icon') as HTMLElement | null;
      expect(icon).toBeTruthy();

      const iconWidth = parseFloat(getComputedStyle(icon!).width);
      expect(minWidthOf('.page-title')).toBeGreaterThanOrEqual(60 + iconWidth);
    });

    it('adds the section icon to the floor on a special section', async () => {
      await withFloor('/config');
      const icon = host.querySelector('.page-title-icon') as HTMLElement | null;
      expect(icon?.textContent?.trim()).toBe(NAV_SECTION_ICON.SETTINGS);

      const iconWidth = parseFloat(getComputedStyle(icon!).width);
      expect(minWidthOf('.page-title')).toBeGreaterThanOrEqual(60 + iconWidth);
    });
  });
});
