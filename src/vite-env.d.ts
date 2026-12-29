/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_TARGET?: 'artifact';
  readonly VITE_APP_REPO?: string;
  readonly VITE_INBOX_PR?: string;
  readonly VITE_MOVED_TO?: string;
}
