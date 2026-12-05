import { SyncProviderId } from './provider.const';
import { SyncProviderBase } from './provider.interface';
import { DROPBOX_APP_KEY } from '../../imex/sync/dropbox/dropbox.const';
import { environment } from '../../../environments/environment';

let _providersPromise: Promise<SyncProviderBase<SyncProviderId>[]> | null = null;

/**
 * Lazily loads and instantiates sync providers (Dropbox-only).
 * Kept lazy so the Dropbox provider module stays out of the initial bundle.
 */
export const loadSyncProviders = (): Promise<SyncProviderBase<SyncProviderId>[]> => {
  if (!_providersPromise) {
    _providersPromise = _createProviders().catch((err) => {
      _providersPromise = null;
      throw err;
    });
  }
  return _providersPromise;
};

const _createProviders = async (): Promise<SyncProviderBase<SyncProviderId>[]> => {
  const { createDropboxProvider } = await import('./file-based/dropbox/dropbox');

  return [
    createDropboxProvider({
      appKey: DROPBOX_APP_KEY,
      basePath: environment.production ? `/` : `/DEV/`,
    }) as SyncProviderBase<SyncProviderId>,
  ];
};
