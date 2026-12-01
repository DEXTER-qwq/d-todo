import { inject, Injectable, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { HttpNotOkAPIError } from '../../op-log/core/errors/sync-errors';
import { SyncProviderId } from '../../op-log/sync-exports';
import { SyncProviderManager } from '../../op-log/sync-providers/provider-manager.service';
import { SnackService } from '../../core/snack/snack.service';
import { SyncLog } from '../../core/log';
import { T } from '../../t.const';
import { getErrorTxt } from '../../util/get-error-text';
import { escapeHtml } from '../../util/escape-html';
import { DialogGetAndEnterAuthCodeComponent } from './dialog-get-and-enter-auth-code/dialog-get-and-enter-auth-code.component';
import { TranslateService } from '@ngx-translate/core';

/**
 * The OAuth provider's own error code from a failed token exchange (Dropbox
 * sends `{"error":"invalid_grant","error_description":"…"}`), trimmed to fit a
 * snackbar. `null` when the body is missing or not that shape.
 */
const parseOAuthProviderError = (detail?: string): string | null => {
  if (!detail) {
    return null;
  }
  try {
    const parsed = JSON.parse(detail) as {
      error?: unknown;
      error_description?: unknown;
    };
    if (typeof parsed.error !== 'string') {
      return null;
    }
    const description =
      typeof parsed.error_description === 'string' ? parsed.error_description : '';
    return (description ? `${parsed.error}: ${description}` : parsed.error).slice(0, 160);
  } catch {
    return null;
  }
};

/**
 * OAuth-style provider setup (Dropbox, OneDrive): opens the auth-code dialog,
 * exchanges the code and saves the tokens next to the existing config.
 * SyncWrapperService keeps `configuredAuthForSyncProviderIfNecessary` as the
 * entry point and passes in the re-sync to run afterwards.
 */
@Injectable({
  providedIn: 'root',
})
export class SyncProviderAuthService {
  private _providerManager = inject(SyncProviderManager);
  private _matDialog = inject(MatDialog);
  private _snackService = inject(SnackService);
  private _translateService = inject(TranslateService);

  /**
   * Last failure from the code exchange. Shown inside the (re-opened) login
   * dialog: the snackbar alone is easy to miss when the dialog comes back on
   * top of it, and during setup this text is the only clue to what Dropbox
   * actually rejected.
   */
  private readonly _lastAuthError = signal<string | null>(null);

  /**
   * One auth flow per provider at a time. A second Save (double-tap, or the
   * user retrying while the first code exchange is still in flight) would
   * otherwise open a second login dialog; the first exchange can then succeed
   * behind it and the sync completes while a stale login dialog stays on
   * screen (reported on both Android and macOS).
   */
  private readonly _inFlight = new Map<
    SyncProviderId,
    Promise<{ wasConfigured: boolean }>
  >();

  configureIfNecessary(
    providerId: SyncProviderId,
    force: boolean,
    onConfigured: () => void,
  ): Promise<{ wasConfigured: boolean }> {
    const pending = this._inFlight.get(providerId);
    if (pending) {
      return pending;
    }
    const flow = this._configure(providerId, force, onConfigured).finally(() => {
      this._inFlight.delete(providerId);
    });
    this._inFlight.set(providerId, flow);
    return flow;
  }

  private async _configure(
    providerId: SyncProviderId,
    force: boolean,
    onConfigured: () => void,
  ): Promise<{ wasConfigured: boolean }> {
    const provider = await this._providerManager.getProviderById(providerId);

    if (!provider) {
      return { wasConfigured: false };
    }

    if (!provider.getAuthHelper) {
      return { wasConfigured: false };
    }

    if (!force && (await provider.isReady())) {
      SyncLog.warn('Provider already configured');
      return { wasConfigured: false };
    }

    try {
      const { authUrl, codeVerifier, verifyCodeChallenge } =
        await provider.getAuthHelper();
      if (authUrl && codeVerifier && verifyCodeChallenge) {
        const authCode = await this._matDialog
          .open(DialogGetAndEnterAuthCodeComponent, {
            restoreFocus: true,
            data: {
              providerName: provider.id,
              url: authUrl,
              lastError: this._lastAuthError(),
            },
          })
          .afterClosed()
          .toPromise();
        if (authCode) {
          const r = await verifyCodeChallenge(authCode);
          // Preserve existing config (especially encryptKey) when updating auth
          this._lastAuthError.set(null);
          const existingConfig = await provider.privateCfg.load();
          await this._providerManager.setProviderConfig(provider.id, {
            ...existingConfig,
            ...r,
          });
          // NOTE: exec sync afterward; promise not awaited
          setTimeout(() => {
            onConfigured();
          }, 1000);
          return { wasConfigured: true };
        } else {
          return { wasConfigured: false };
        }
      }
    } catch (error) {
      SyncLog.err(`Failed to configure auth for provider ${providerId}:`, error);
      const httpErr = error instanceof HttpNotOkAPIError ? error : null;
      const httpStatus = httpErr?.response.status;
      const isTokenExchangeError = httpStatus === 400;
      const isAuthServiceUnavailable =
        httpStatus !== undefined && httpStatus >= 500 && httpStatus < 600;
      // Dropbox recommends retaining this response ID for support investigations.
      // https://developers.dropbox.com/error-handling-guide#logging
      const providerRequestId =
        providerId === SyncProviderId.Dropbox
          ? httpErr?.response.headers.get('X-Dropbox-Request-Id')
          : null;
      // A OneDrive token-exchange 400 is almost always a misconfigured
      // Microsoft Entra app registration (typically "Allow public client
      // flows" disabled), not a mistyped/expired code — the authorize step
      // already succeeded. Point the user at the registration fix and surface
      // the Azure error detail (AADSTSxxxxx, carried on the UI-only `.detail`)
      // so it is self-diagnosable.
      // `detail` is already the extracted error code (e.g. "invalid_grant") for
      // JSON bodies; only some providers keep raw JSON in it. Fall back to the
      // extracted text so a code is never lost.
      const detailText = httpErr?.detail?.trim();
      const providerError =
        parseOAuthProviderError(detailText) ??
        (detailText ? detailText.slice(0, 160) : null);
      const setupDiag =
        httpStatus !== undefined
          ? `HTTP ${httpStatus}${providerError ? ` ${providerError}` : ''}`
          : getErrorTxt(error).slice(0, 160);
      this._lastAuthError.set(setupDiag);
      let msg: string;
      let translateParams: { [key: string]: string } | undefined;
      let isSkipTranslate = false;
      if (isTokenExchangeError && providerId === SyncProviderId.OneDrive) {
        // Links the website page built from docs/wiki/2.09-Configure-Sync-Backend.md
        msg = T.F.SYNC.S.ONEDRIVE_AUTH_FAILED;
        translateParams = { error: httpErr?.detail || getErrorTxt(error) };
      } else if (isTokenExchangeError) {
        // The generic text cannot tell a used/expired code from one issued by a
        // different app or a mismatched PKCE verifier; the provider's own code
        // (invalid_grant / invalid_client / invalid_request) does.
        if (providerError) {
          // Codes only (invalid_grant / invalid_client / …) — no tokens or user
          // data — so it is safe to keep in the local log for self-diagnosis.
          SyncLog.err(`Token exchange rejected by ${providerId}: ${providerError}`);
          msg = `${this._translateService.instant(T.F.SYNC.S.INVALID_AUTH_CODE)} [${providerError}]`;
          isSkipTranslate = true;
        } else {
          msg = T.F.SYNC.S.INVALID_AUTH_CODE;
        }
      } else if (isAuthServiceUnavailable) {
        translateParams = { status: String(httpStatus) };
        if (providerRequestId) {
          msg = T.F.SYNC.S.AUTH_SERVICE_UNAVAILABLE_WITH_REFERENCE;
          translateParams.reference = escapeHtml(providerRequestId);
        } else {
          msg = T.F.SYNC.S.AUTH_SERVICE_UNAVAILABLE;
        }
      } else {
        // Not a 400 from the token endpoint: a different HTTP status (401/403
        // for a rejected client, 3xx, …) or a transport/parse failure with no
        // status at all. Neither text is self-describing, so append what we
        // know — during setup this is what distinguishes a wrong app key from
        // no network.
        SyncLog.err(`Auth setup failed for ${providerId}: ${setupDiag}`);
        msg = `${this._translateService.instant(T.F.SYNC.S.AUTH_SETUP_FAILED)} [${setupDiag}]`;
        isSkipTranslate = true;
      }
      this._snackService.open({
        msg,
        translateParams,
        isSkipTranslate,
        type: 'ERROR',
        config: { duration: 0 },
      });
      return { wasConfigured: false };
    }
    return { wasConfigured: false };
  }
}
