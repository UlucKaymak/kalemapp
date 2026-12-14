/// <reference types="vite/client" />
import type { EmbeddedBuildMeta, KalemAPI } from '@shared/types';

declare global {
  const __KALEM_BUILD_INFO__: EmbeddedBuildMeta | undefined;
  interface Window {
    kalem?: KalemAPI;
    /** @deprecated Legacy alias kept for backwards compatibility */
    terracota?: KalemAPI;
  }
}

export {};
