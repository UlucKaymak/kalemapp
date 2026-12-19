import type { AppBuildInfo, UpdateChannel } from '@shared/types';

/**
 * Feature flags controlling branch/channel-specific capabilities.
 * On `main`, experimental / beta-only features default to off
 * and are enabled dynamically for Beta users.
 */
export const INK_OVERLAY_ENABLED = false;
export const BOTTOM_PANEL_ENABLED = false;
export const BUTTONS_ENABLED = false;

function isBetaChannel(
  updateChannel?: UpdateChannel | null,
  buildInfo?: Pick<AppBuildInfo, 'defaultChannel' | 'version'> | null
): boolean {
  if (updateChannel === 'beta') return true;
  if (buildInfo?.defaultChannel === 'beta') return true;
  if (buildInfo?.version && /-beta/i.test(buildInfo.version)) return true;
  return false;
}

export function isInkOverlayEnabled(
  updateChannel?: UpdateChannel | null,
  buildInfo?: Pick<AppBuildInfo, 'defaultChannel' | 'version'> | null
): boolean {
  if (INK_OVERLAY_ENABLED) return true;
  return isBetaChannel(updateChannel, buildInfo);
}

export function isButtonsEnabled(
  updateChannel?: UpdateChannel | null,
  buildInfo?: Pick<AppBuildInfo, 'defaultChannel' | 'version'> | null
): boolean {
  if (BUTTONS_ENABLED) return true;
  return isBetaChannel(updateChannel, buildInfo);
}
