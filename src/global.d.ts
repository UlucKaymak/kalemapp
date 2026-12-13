import type { KalemAPI } from '@shared/types';

declare global {
  interface Window {
    kalem?: KalemAPI;
    /** @deprecated Legacy alias kept for backwards compatibility */
    terracota?: KalemAPI;
  }
}

export {};
