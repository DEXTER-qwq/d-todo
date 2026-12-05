import { Injectable, OnDestroy, inject } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import { IS_NATIVE_PLATFORM } from '../../util/is-native-platform';
import { SyncLog } from '../../core/log';
import { PENDING_CAPACITOR_OAUTH_URL } from './pending-capacitor-oauth-url';

type OAuthProvider = 'dropbox' | 'unknown';

export interface OAuthCallbackData {
  code?: string;
  error?: string;
  error_description?: string;
  provider: OAuthProvider;
}

@Injectable({
  providedIn: 'root',
})
export class OAuthCallbackHandlerService implements OnDestroy {
  private _pendingCapacitorOAuthUrl$ = inject(PENDING_CAPACITOR_OAUTH_URL);
  private _authCodeReceived$ = new Subject<OAuthCallbackData>();
  private _urlSub?: Subscription;

  readonly authCodeReceived$ = this._authCodeReceived$.asObservable();

  constructor() {
    if (IS_NATIVE_PLATFORM) {
      this._setupAppUrlListener();
    }
  }

  ngOnDestroy(): void {
    this._urlSub?.unsubscribe();
    this._authCodeReceived$.complete();
  }

  /**
   * Consumes URLs routed from the single native `appUrlOpen` listener in
   * `main.ts` rather than registering a second one. Capacitor delivers a
   * cold-start URL only to the first listener added for the event and then
   * discards it, so a second listener here would never see a launch URL.
   * See `pending-capacitor-oauth-url.ts`.
   */
  private _setupAppUrlListener(): void {
    this._urlSub = this._pendingCapacitorOAuthUrl$.subscribe((url: string) => {
      SyncLog.log('OAuthCallbackHandler: Received URL');

      if (
        url.startsWith('com.super-productivity.app://oauth-callback') ||
        url.startsWith('superproductivity://oauth-callback')
      ) {
        const callbackData = this._parseOAuthCallback(url);

        if (callbackData.code) {
          SyncLog.log('OAuthCallbackHandler: Extracted auth code');
        } else if (callbackData.error) {
          SyncLog.warn(
            'OAuthCallbackHandler: OAuth error',
            callbackData.error,
            callbackData.error_description,
          );
        } else {
          SyncLog.warn('OAuthCallbackHandler: No auth code or error in URL');
        }

        this._authCodeReceived$.next(callbackData);
      }
    });
  }

  private _parseOAuthCallback(url: string): OAuthCallbackData {
    try {
      const urlObj = new URL(url);
      const code = urlObj.searchParams.get('code');
      const error = urlObj.searchParams.get('error');
      const errorDescription = urlObj.searchParams.get('error_description');
      const pathParts = urlObj.pathname.split('/').filter(Boolean);
      const providerFromPath = pathParts[0]?.toLowerCase();
      const providerFromQuery = urlObj.searchParams.get('provider')?.toLowerCase();
      const providerRaw = providerFromPath || providerFromQuery;

      let provider: OAuthProvider;
      if (providerRaw === 'dropbox') {
        provider = 'dropbox';
      } else {
        // eslint-disable-next-line local-rules/no-user-content-in-logs -- grandfathered log baseline (2026-09), not yet triaged
        SyncLog.warn('OAuthCallbackHandler: Unknown provider in callback', providerRaw);
        provider = 'unknown';
      }

      return {
        code: code || undefined,
        error: error || undefined,
        error_description: errorDescription || undefined,
        provider,
      };
    } catch (e) {
      SyncLog.err('OAuthCallbackHandler: Failed to parse URL');
      return {
        error: 'parse_error',
        error_description: 'Failed to parse OAuth callback URL',
        provider: 'unknown',
      };
    }
  }
}
