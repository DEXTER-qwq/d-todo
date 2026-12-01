// Dropbox OAuth app used for the sync consent screen. This fork has its own
// app ("d todo") so Dropbox shows our name/icon (and creates its own app
// folder) instead of the upstream Super Productivity app. The app key is the
// OAuth `client_id` and is public; no app secret is used — the flow is PKCE
// with a manually pasted authorization code (see SyncProviderAuthService).
export const DROPBOX_APP_KEY = 'lcgjvxzwzi10ms9';

// Not used by the current provider (its base path is passed by the factory).
// Kept for reference: the remote root is the app folder Dropbox creates for the
// app above, so it now reads "apps/d todo" rather than "apps/super_productivity".
export const DROPBOX_APP_FOLDER = 'd todo';
