import { inject, Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';

@Injectable({
  providedIn: 'root',
})
export class BrowserTitleService {
  private _titleService = inject(Title);
  private readonly _baseTitle = 'd todo';

  constructor() {
    this._titleService.setTitle(this._baseTitle);
  }
}
