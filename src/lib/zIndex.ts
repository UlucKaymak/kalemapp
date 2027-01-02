/**
 * Centralized UI Layer (z-index) System for Kalemlique.
 *
 * Always use these constants (or the matching `--z-*` CSS custom properties
 * in `src/styles/terracotta.css`) instead of arbitrary z-index numbers.
 *
 * Rule: Any popover/menu/modal that must float above sticky bars or tables
 * should portal to `document.body` (e.g. via `ViewportPopover` or `createPortal`)
 * so it can never be trapped inside a lower parent stacking context.
 */
export const Z_INDEX = {
  /** Normal document flow */
  BASE: 0,
  /** Frozen table cells & subtle inline overlays */
  TABLE_FROZEN: 10,
  /** Sticky table headers (thead) and persistent app chrome (ActivityBar, StatusBar) */
  CHROME: 20,
  TABLE_HEADER: 20,
  /** Sticky page/base headers, view bars, and floating editor block handles */
  STICKY_BAR: 30,
  /** Side peek drawers and floating panels */
  DRAWER: 40,
  /** Anchored popovers, dropdowns, icon/cover pickers, column menus */
  POPOVER: 120,
  /** Floating toolbars, drag previews, nested property editors */
  FLOATING_BAR: 150,
  /** Right-click context menus */
  CONTEXT_MENU: 190,
  /** Dialogs and modals */
  MODAL: 220,
  /** Autocomplete menus that may appear inside modals */
  AUTOCOMPLETE: 250,
  /** Toasts and transient status banners */
  TOAST: 300,
  /** Fullscreen lightboxes and prototype players */
  FULLSCREEN: 500,
} as const;

export type ZIndexLayer = keyof typeof Z_INDEX;
