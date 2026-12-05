import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { BrowserTitleService } from './browser-title.service';

describe('BrowserTitleService', () => {
  let service: BrowserTitleService;
  let titleService: jasmine.SpyObj<Title>;

  beforeEach(() => {
    titleService = jasmine.createSpyObj('Title', ['setTitle']);

    TestBed.configureTestingModule({
      providers: [BrowserTitleService, { provide: Title, useValue: titleService }],
    });

    service = TestBed.inject(BrowserTitleService);
  });

  it('should be created and set the base title', () => {
    expect(service).toBeTruthy();
    expect(titleService.setTitle).toHaveBeenCalledWith('d todo');
  });
});
