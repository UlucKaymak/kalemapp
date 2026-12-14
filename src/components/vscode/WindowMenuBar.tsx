import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ResolvedLocale, WindowMenuCommand } from '@shared/types';

export type WindowMenuEntry =
  | { type: 'separator' }
  | {
      type: 'item';
      id: string;
      label: string;
      shortcut?: string;
      action?: string;
      command?: WindowMenuCommand;
    };

export interface WindowMenuGroup {
  id: string;
  label: string;
  items: WindowMenuEntry[];
}

export function buildWindowMenus(
  locale: ResolvedLocale,
  isDev = false
): WindowMenuGroup[] {
  const isEn = locale === 'en';

  return [
    {
      id: 'file',
      label: isEn ? 'File' : 'Dosya',
      items: [
        {
          type: 'item',
          id: 'new-note',
          label: isEn ? 'New Page' : 'Yeni Sayfa',
          shortcut: 'Ctrl+N',
          action: 'new-note',
        },
        {
          type: 'item',
          id: 'new-tab',
          label: isEn ? 'New Tab' : 'Yeni Sekme',
          shortcut: 'Ctrl+T',
          action: 'new-tab',
        },
        {
          type: 'item',
          id: 'reopen-closed-tab',
          label: isEn ? 'Reopen Closed Tab' : 'Kapatılan Sekmeyi Yeniden Aç',
          shortcut: 'Ctrl+Shift+T',
          action: 'reopen-closed-tab',
        },
        {
          type: 'item',
          id: 'copy-page-link',
          label: isEn ? 'Copy Page Link' : 'Sayfa Bağlantısını Kopyala',
          shortcut: 'Ctrl+L',
          action: 'copy-page-link',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'new-base',
          label: isEn ? 'New Base' : 'Yeni Base',
          action: 'new-base',
        },
        {
          type: 'item',
          id: 'new-folder',
          label: isEn ? 'New Folder' : 'Yeni Klasör',
          action: 'new-folder',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'open-file',
          label: isEn ? 'Open File…' : 'Dosya Aç…',
          shortcut: 'Ctrl+O',
          action: 'open-file',
        },
        {
          type: 'item',
          id: 'switch-vault',
          label: isEn ? 'Open Vault Folder…' : 'Vault Klasörü Aç…',
          shortcut: 'Ctrl+Shift+O',
          action: 'switch-vault',
        },
        {
          type: 'item',
          id: 'reveal-vault',
          label: isEn
            ? 'Reveal Vault in File Manager'
            : "Vault'u Dosya Yöneticisinde Göster",
          command: 'reveal-vault',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'close-tab',
          label: isEn ? 'Close Tab' : 'Sekmeyi Kapat',
          shortcut: 'Ctrl+W',
          action: 'close-tab',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'open-settings',
          label: isEn ? 'Settings…' : 'Ayarlar…',
          shortcut: 'Ctrl+,',
          action: 'open-settings',
        },
        {
          type: 'item',
          id: 'exit',
          label: isEn ? 'Exit' : 'Çıkış',
          shortcut: 'Alt+F4',
          command: 'quit',
        },
      ],
    },
    {
      id: 'edit',
      label: isEn ? 'Edit' : 'Düzenle',
      items: [
        {
          type: 'item',
          id: 'undo',
          label: isEn ? 'Undo' : 'Geri Al',
          shortcut: 'Ctrl+Z',
          command: 'undo',
        },
        {
          type: 'item',
          id: 'redo',
          label: isEn ? 'Redo' : 'Yinele',
          shortcut: 'Ctrl+Y',
          command: 'redo',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'cut',
          label: isEn ? 'Cut' : 'Kes',
          shortcut: 'Ctrl+X',
          command: 'cut',
        },
        {
          type: 'item',
          id: 'copy',
          label: isEn ? 'Copy' : 'Kopyala',
          shortcut: 'Ctrl+C',
          command: 'copy',
        },
        {
          type: 'item',
          id: 'paste',
          label: isEn ? 'Paste' : 'Yapıştır',
          shortcut: 'Ctrl+V',
          command: 'paste',
        },
        {
          type: 'item',
          id: 'paste-plain',
          label: isEn ? 'Paste and Match Style' : 'Biçimlendirmeden Yapıştır',
          shortcut: 'Ctrl+Shift+V',
          command: 'paste-plain',
        },
        {
          type: 'item',
          id: 'delete',
          label: isEn ? 'Delete' : 'Sil',
          command: 'delete',
        },
        {
          type: 'item',
          id: 'select-all',
          label: isEn ? 'Select All' : 'Tümünü Seç',
          shortcut: 'Ctrl+A',
          command: 'select-all',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'find-in-vault',
          label: isEn ? 'Find in Vault' : 'Vault İçi Ara',
          shortcut: 'Ctrl+Shift+F',
          action: 'find-in-vault',
        },
      ],
    },
    {
      id: 'view',
      label: isEn ? 'View' : 'Görünüm',
      items: [
        {
          type: 'item',
          id: 'command-palette',
          label: isEn ? 'Command Palette…' : 'Komut Paleti…',
          shortcut: 'Ctrl+Shift+P',
          action: 'command-palette',
        },
        {
          type: 'item',
          id: 'quick-open',
          label: isEn ? 'Quick Open…' : 'Hızlı Aç…',
          shortcut: 'Ctrl+P',
          action: 'quick-open',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'toggle-sidebar',
          label: isEn ? 'Primary Side Bar' : 'Sol Gezgin Paneli',
          shortcut: 'Ctrl+\\',
          action: 'toggle-sidebar',
        },
        {
          type: 'item',
          id: 'toggle-bottom-panel',
          label: isEn
            ? 'Bottom Panel (Problems & Output)'
            : 'Alt Panel (Problems & Output)',
          shortcut: 'Ctrl+J',
          action: 'toggle-bottom-panel',
        },
        {
          type: 'item',
          id: 'toggle-inspector',
          label: isEn ? 'Right Auxiliary Panel' : 'Sağ Yardımcı Panel',
          action: 'toggle-inspector',
        },
        {
          type: 'item',
          id: 'toggle-status-bar',
          label: isEn ? 'Toggle Status Bar' : 'Status Bar Göster / Gizle',
          shortcut: 'Ctrl+Shift+B',
          action: 'toggle-status-bar',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'toggle-split',
          label: isEn ? 'Split Editor Right' : 'Editörü Sağda Böl (Split View)',
          shortcut: 'Ctrl+Alt+\\',
          action: 'toggle-split',
        },
        {
          type: 'item',
          id: 'open-graph',
          label: 'Graph View',
          shortcut: 'Ctrl+G',
          action: 'open-graph',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'toggle-theme',
          label: isEn
            ? 'Toggle Dark / Light Theme'
            : 'Koyu / Açık Tema Değiştir',
          shortcut: 'Ctrl+Shift+L',
          action: 'toggle-theme',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'reset-zoom',
          label: isEn ? 'Actual Size' : 'Gerçek Boyut',
          shortcut: 'Ctrl+0',
          command: 'reset-zoom',
        },
        {
          type: 'item',
          id: 'zoom-in',
          label: isEn ? 'Zoom In' : 'Yakınlaştır',
          shortcut: 'Ctrl+=',
          command: 'zoom-in',
        },
        {
          type: 'item',
          id: 'zoom-out',
          label: isEn ? 'Zoom Out' : 'Uzaklaştır',
          shortcut: 'Ctrl+-',
          command: 'zoom-out',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'toggle-fullscreen',
          label: isEn ? 'Toggle Full Screen' : 'Tam Ekran',
          shortcut: 'F11',
          command: 'toggle-fullscreen',
        },
        ...(isDev
          ? ([
              { type: 'separator' },
              {
                type: 'item',
                id: 'reload',
                label: isEn ? 'Reload' : 'Yeniden Yükle',
                shortcut: 'Ctrl+R',
                command: 'reload',
              },
              {
                type: 'item',
                id: 'toggle-devtools',
                label: isEn ? 'Toggle Developer Tools' : 'Geliştirici Araçları',
                shortcut: 'Ctrl+Shift+I',
                command: 'toggle-devtools',
              },
            ] as WindowMenuEntry[])
          : []),
      ],
    },
    {
      id: 'go',
      label: isEn ? 'Go' : 'Git',
      items: [
        {
          type: 'item',
          id: 'nav-back',
          label: isEn ? 'Back' : 'Geri Git',
          shortcut: 'Ctrl+[',
          action: 'nav-back',
        },
        {
          type: 'item',
          id: 'nav-forward',
          label: isEn ? 'Forward' : 'İleri Git',
          shortcut: 'Ctrl+]',
          action: 'nav-forward',
        },
        {
          type: 'item',
          id: 'go-up-level',
          label: isEn ? 'Go Up One Level' : 'Üst Düzeye Çık',
          shortcut: 'Ctrl+Shift+U',
          action: 'go-up-level',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'go-explorer',
          label: isEn ? 'Explorer' : 'Gezgin (Explorer)',
          action: 'go-explorer',
        },
        {
          type: 'item',
          id: 'go-search',
          label: isEn ? 'Search in Vault' : 'Vault İçi Arama',
          action: 'go-search',
        },
        {
          type: 'item',
          id: 'go-inbox',
          label: isEn ? '@Mentions & Inbox' : '@Mention & Inbox',
          action: 'go-inbox',
        },
        {
          type: 'item',
          id: 'go-tags',
          label: isEn ? 'Tags (#tags)' : 'Etiketler (#tags)',
          action: 'go-tags',
        },
        {
          type: 'item',
          id: 'go-bases',
          label: isEn ? 'Bases' : 'Bases (Tabanlar)',
          action: 'go-bases',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'go-graph',
          label: 'Graph View',
          action: 'open-graph',
        },
        {
          type: 'item',
          id: 'go-settings',
          label: isEn ? 'Settings…' : 'Ayarlar…',
          action: 'open-settings',
        },
      ],
    },
    {
      id: 'window',
      label: isEn ? 'Window' : 'Pencere',
      items: [
        {
          type: 'item',
          id: 'minimize',
          label: isEn ? 'Minimize' : 'Simge Durumuna Küçült',
          command: 'minimize',
        },
        {
          type: 'item',
          id: 'toggle-maximize',
          label: isEn ? 'Maximize / Restore' : 'Büyüt / Geri Yükle',
          command: 'toggle-maximize',
        },
        { type: 'separator' },
        {
          type: 'item',
          id: 'close-window',
          label: isEn ? 'Close' : 'Kapat',
          command: 'close',
        },
      ],
    },
    {
      id: 'help',
      label: isEn ? 'Help' : 'Yardım',
      items: [
        {
          type: 'item',
          id: 'open-shortcuts',
          label: isEn ? 'Keyboard Shortcuts' : 'Klavye Kısayolları',
          action: 'open-shortcuts',
        },
        {
          type: 'item',
          id: 'open-vault-folder',
          label: isEn ? 'Open Vault Folder' : 'Vault Klasörünü Aç',
          command: 'reveal-vault',
        },
      ],
    },
  ];
}

interface WindowMenuBarProps {
  locale: ResolvedLocale;
  onMenuAction: (action: string) => void;
  onWindowCommand: (command: WindowMenuCommand) => void;
}

export const WindowMenuBar: React.FC<WindowMenuBarProps> = ({
  locale,
  onMenuAction,
  onWindowCommand,
}) => {
  const isDev = Boolean(import.meta.env?.DEV);
  const menus = useMemo(() => buildWindowMenus(locale, isDev), [locale, isDev]);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [focusedItemIdx, setFocusedItemIdx] = useState<number>(-1);
  const rootRef = useRef<HTMLDivElement>(null);

  const activeMenuIndex = useMemo(
    () => menus.findIndex((m) => m.id === openMenuId),
    [menus, openMenuId]
  );

  const actionableItems = useMemo(() => {
    if (activeMenuIndex < 0) return [];
    return menus[activeMenuIndex].items.filter(
      (entry): entry is Extract<WindowMenuEntry, { type: 'item' }> =>
        entry.type === 'item'
    );
  }, [menus, activeMenuIndex]);

  const closeMenu = useCallback(() => {
    setOpenMenuId(null);
    setFocusedItemIdx(-1);
  }, []);

  const executeEntry = useCallback(
    (entry: Extract<WindowMenuEntry, { type: 'item' }>) => {
      closeMenu();
      if (entry.action) {
        onMenuAction(entry.action);
      } else if (entry.command) {
        onWindowCommand(entry.command);
      }
    },
    [closeMenu, onMenuAction, onWindowCommand]
  );

  // Close on outside click or window blur
  useEffect(() => {
    if (!openMenuId) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        closeMenu();
      }
    };
    const handleBlur = () => closeMenu();

    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [openMenuId, closeMenu]);

  // Keyboard navigation while a dropdown menu is open
  useEffect(() => {
    if (!openMenuId) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = (activeMenuIndex + 1) % menus.length;
        setOpenMenuId(menus[nextIdx].id);
        setFocusedItemIdx(-1);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx = (activeMenuIndex - 1 + menus.length) % menus.length;
        setOpenMenuId(menus[prevIdx].id);
        setFocusedItemIdx(-1);
        return;
      }
      if (e.key === 'ArrowDown' && actionableItems.length > 0) {
        e.preventDefault();
        setFocusedItemIdx((prev) => (prev + 1) % actionableItems.length);
        return;
      }
      if (e.key === 'ArrowUp' && actionableItems.length > 0) {
        e.preventDefault();
        setFocusedItemIdx((prev) =>
          prev <= 0 ? actionableItems.length - 1 : prev - 1
        );
        return;
      }
      if (e.key === 'Enter' && focusedItemIdx >= 0 && actionableItems[focusedItemIdx]) {
        e.preventDefault();
        executeEntry(actionableItems[focusedItemIdx]);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [openMenuId, activeMenuIndex, menus, actionableItems, focusedItemIdx, closeMenu, executeEntry]);

  return (
    <div
      ref={rootRef}
      role="menubar"
      aria-label={locale === 'en' ? 'Application menu' : 'Uygulama menüsü'}
      className="titlebar-no-drag flex items-center gap-0.5 ml-1"
    >
      {menus.map((menu) => {
        const isOpen = openMenuId === menu.id;
        let itemCursor = -1;

        return (
          <div key={menu.id} className="relative">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpenMenuId((prev) => (prev === menu.id ? null : menu.id));
                setFocusedItemIdx(-1);
              }}
              onMouseEnter={() => {
                if (openMenuId && openMenuId !== menu.id) {
                  setOpenMenuId(menu.id);
                  setFocusedItemIdx(-1);
                }
              }}
              className={`px-2 h-[24px] rounded-[4px] text-[12px] leading-none transition-colors cursor-pointer select-none outline-none ${
                isOpen
                  ? 'bg-[var(--vsc-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
              }`}
            >
              {menu.label}
            </button>

            {isOpen && (
              <div
                role="menu"
                style={{ boxShadow: 'var(--shadow-lg)' }}
                className="absolute left-0 top-[29px] z-50 min-w-[248px] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-[12px] text-[var(--text-primary)]"
              >
                {menu.items.map((entry, idx) => {
                  if (entry.type === 'separator') {
                    return (
                      <div
                        key={`sep-${menu.id}-${idx}`}
                        role="separator"
                        className="my-1 border-t border-[var(--vsc-border)]"
                      />
                    );
                  }
                  itemCursor += 1;
                  const currentItemIdx = itemCursor;
                  const isFocused = focusedItemIdx === currentItemIdx;

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="menuitem"
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setFocusedItemIdx(currentItemIdx)}
                      onClick={() => executeEntry(entry)}
                      className={`w-full flex items-center justify-between gap-6 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer outline-none ${
                        isFocused
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]'
                      }`}
                    >
                      <span className="truncate">{entry.label}</span>
                      {entry.shortcut && (
                        <kbd
                          className={`text-[10.5px] font-mono-code shrink-0 ${
                            isFocused ? 'opacity-90' : 'opacity-60'
                          }`}
                        >
                          {entry.shortcut}
                        </kbd>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
