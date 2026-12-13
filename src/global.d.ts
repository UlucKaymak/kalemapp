import type { TerracotaAPI } from '@shared/types';

declare global {
  interface Window {
    terracota?: TerracotaAPI;
  }
}

export {};
