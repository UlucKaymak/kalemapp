import React, { useEffect, useMemo, useState } from 'react';
import type {
  AccentColorPreset,
  AppearanceMode,
  CanvasSummary,
  DatabaseConfig,
  NoteSummary,
  ThemeMode,
  ThemeStyleId,
} from '@shared/types';
import { THEME_STYLES } from '@/lib/themeEngine';
import type { NoteTemplate } from '@/lib/noteTemplates';
import type { ActionButtonConfig } from '@/lib/actionButtons';
import { getActionSummaryLabel } from '@/lib/actionButtons';
import { useI18n } from '@/lib/i18n';
import { AppIcon, getNoteFallbackIcon } from '@/components/common/AppIcon';
import { stripInlineLinksToPlainText } from '@shared/frontmatter';
import {
  buildNoteSearchIndex,
  normalizeTurkishSearchText,
  queryNoteSearchIndex,
} from '@/lib/searchEngine';
import {
  Columns2,
  Database,
  FilePlus,
  FolderSync,
  Globe,
  LayoutDashboard,
  Monitor,
  Moon,
  Network,
  Palette,
  PanelBottom,
  PenTool,
  Search,
  Settings,
  Star,
  Sparkles,
  Sun,
  CornerDownLeft,
  MousePointerClick,
} from 'lucide-react';

interface CommandPaletteProps {
  open: boolean;
  initialMode?: 'files' | 'commands';
  notes: NoteSummary[];
  favoriteNoteIds?: string[];
  canvases?: CanvasSummary[];
  databases: DatabaseConfig[];
  templates?: NoteTemplate[];
  actionButtons?: ActionButtonConfig[];
  onRunActionButton?: (button: ActionButtonConfig) => void;
  onOpenButtonsPanel?: () => void;
  theme: ThemeMode;
  appearanceMode?: AppearanceMode;
  themeStyle?: ThemeStyleId;
  accentPreset?: AccentColorPreset;
  showStatusBar?: boolean;
  bottomPanelOpen?: boolean;
  isDrawActive?: boolean;
  onClose: () => void;
  onSelectNote: (noteId: string) => void;
  onSelectCanvas?: (canvasId: string) => void;
  onSelectDatabase: (dbId: string) => void;
  onCreateNoteWithTitle: (title: string) => void;
  onCreateNoteFromTemplate?: (templateId: string) => void;
  onOpenTemplateSettings?: () => void;
  onCreateCanvas?: () => void;
  onCreateDatabase: () => void;
  onOpenGraph: () => void;
  onOpenSettings?: () => void;
  onToggleSplit?: () => void;
  onToggleTheme: () => void;
  onSelectAppearanceMode?: (mode: AppearanceMode) => void;
  onSelectThemeStyle?: (style: ThemeStyleId) => void;
  onSelectAccentPreset?: (preset: AccentColorPreset) => void;
  onToggleStatusBar?: () => void;
  onToggleBottomPanel?: () => void;
  onToggleDraw?: () => void;
  onSwitchVault: () => void;
}

interface PaletteItem {
  id: string;
  kind: 'note' | 'database' | 'action';
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  initialMode = 'files',
  notes,
  favoriteNoteIds = [],
  canvases = [],
  databases,
  templates = [],
  actionButtons = [],
  onRunActionButton,
  onOpenButtonsPanel,
  theme,
  appearanceMode,
  themeStyle,
  accentPreset,
  showStatusBar = false,
  bottomPanelOpen = false,
  isDrawActive = false,
  onClose,
  onSelectNote,
  onSelectCanvas,
  onSelectDatabase,
  onCreateNoteWithTitle,
  onCreateNoteFromTemplate,
  onOpenTemplateSettings,
  onCreateCanvas,
  onCreateDatabase,
  onOpenGraph,
  onOpenSettings,
  onToggleSplit,
  onToggleTheme,
  onSelectAppearanceMode,
  onSelectThemeStyle,
  onSelectAccentPreset,
  onToggleStatusBar,
  onToggleBottomPanel,
  onToggleDraw,
  onSwitchVault,
}) => {
  const { t, locale, setLocaleSetting } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery(initialMode === 'commands' ? '> ' : '');
      setSelectedIndex(0);
    }
  }, [open, initialMode]);

  const noteSearchIndex = useMemo(() => buildNoteSearchIndex(notes), [notes]);

  const items = useMemo<PaletteItem[]>(() => {
    const trimmed = query.trim();
    const isCommandMode = trimmed.startsWith('>');
    const q = (isCommandMode ? trimmed.slice(1).trim() : trimmed).toLowerCase();
    const normQ = normalizeTurkishSearchText(q);
    const list: PaletteItem[] = [];

    if (!isCommandMode) {
      // Bases
      for (const db of databases) {
        if (
          !q ||
          normalizeTurkishSearchText(db.name).includes(normQ) ||
          'base bases veritabani database kanban tablo table galeri gallery'.includes(normQ)
        ) {
          list.push({
            id: `db:${db.id}`,
            kind: 'database',
            title: db.name,
            subtitle: t('palette.baseViews', { count: db.views?.length || 1 }),
            icon: <AppIcon icon={db.icon} fallback="database" size={14} />,
            run: () => {
              onSelectDatabase(db.id);
              onClose();
            },
          });
        }
      }

      // Canvases (.canvas)
      for (const c of canvases) {
        if (
          !q ||
          normalizeTurkishSearchText(c.name).includes(normQ) ||
          normalizeTurkishSearchText(c.folder).includes(normQ) ||
          'canvas pano tahta whiteboard diyagram'.includes(normQ)
        ) {
          list.push({
            id: `canvas:${c.id}`,
            kind: 'database',
            title: c.name,
            subtitle:
              locale === 'en'
                ? `Canvas · ${c.nodeCount} ${c.nodeCount === 1 ? 'card' : 'cards'} · ${c.edgeCount} ${c.edgeCount === 1 ? 'link' : 'links'}`
                : `Canvas · ${c.nodeCount} kart · ${c.edgeCount} bağ`,
            icon: <LayoutDashboard size={14} className="text-[var(--accent)]" />,
            run: () => {
              onSelectCanvas?.(c.id);
              onClose();
            },
          });
        }
      }

      // Notes (MiniSearch fuzzy + relevance-ranked search)
      const matchedNotes = q
        ? queryNoteSearchIndex(noteSearchIndex, notes, q)
        : notes;
      for (const note of matchedNotes) {
        list.push({
          id: `note:${note.id}`,
          kind: 'note',
          title: stripInlineLinksToPlainText(note.title),
          subtitle: `${note.folder || t('palette.rootVault')}${
            note.tags.length
              ? ` · ${note.tags
                  .slice(0, 3)
                  .map((tg) => `#${stripInlineLinksToPlainText(tg)}`)
                  .join(' ')}`
              : ''
          }`,
          icon: <AppIcon icon={note.icon} fallback={getNoteFallbackIcon(note)} size={14} />,
          run: () => {
            onSelectNote(note.id);
            onClose();
          },
        });
      }

      // Quick Create Note if query is typed
      if (q) {
        list.push({
          id: 'action:create-from-query',
          kind: 'action',
          title: t('palette.createNoteTitle', { query: trimmed }),
          subtitle: t('palette.createNoteSub'),
          icon: <FilePlus size={14} className="text-[var(--accent)]" />,
          run: () => {
            onCreateNoteWithTitle(trimmed);
            onClose();
          },
        });
      }
    }

    // Global Actions (shown in Command Mode `>` or when searching in Quick Open)
    const actions: PaletteItem[] = [
      ...(onToggleDraw
        ? [
            {
              id: 'action:toggle-pen-mode',
              kind: 'action' as const,
              title: isDrawActive
                ? locale === 'en'
                  ? 'Exit Pen Mode (⇧⌘D)'
                  : 'Kalem Modundan Çık (⇧⌘D)'
                : locale === 'en'
                  ? 'Toggle Pen Mode — Draw Anywhere (⇧⌘D)'
                  : 'Kalem Modunu Aç — Her Yerde Çiz (⇧⌘D)',
              subtitle:
                locale === 'en'
                  ? 'Pen, highlighter, object eraser, and stylus pressure across Notes, Bases, Graph, and Canvas'
                  : 'Notlar, Base, Graph ve Canvas üstünde kalem, fosforlu, silgi ve stylus basıncı',
              icon: <PenTool size={14} className="text-[var(--accent)]" />,
              run: () => {
                onClose();
                onToggleDraw();
              },
            },
          ]
        : []),
      ...(onCreateNoteFromTemplate
        ? templates.map((tpl) => ({
            id: `action:template:${tpl.id}`,
            kind: 'action' as const,
            title:
              locale === 'en'
                ? `New Note from Template: ${tpl.name}`
                : `Şablondan Yeni Not: ${tpl.name}`,
            subtitle:
              tpl.description ||
              (locale === 'en'
                ? `Pattern: ${tpl.titlePattern}`
                : `Başlık: ${tpl.titlePattern}`),
            icon: (
              <AppIcon
                icon={tpl.icon}
                fallback="file-text"
                size={14}
                className="text-[var(--accent)]"
              />
            ),
            run: () => {
              onClose();
              onCreateNoteFromTemplate(tpl.id);
            },
          }))
        : []),
      ...(onRunActionButton
        ? actionButtons.map((btn) => ({
            id: `action:button:${btn.id}`,
            kind: 'action' as const,
            title:
              locale === 'en'
                ? `Button: ${btn.name}`
                : `Buton: ${btn.name}`,
            subtitle:
              btn.description ||
              btn.actions.map((a) => getActionSummaryLabel(a, locale)).join(' · ') ||
              (locale === 'en' ? 'Run action button' : 'Aksiyon butonunu çalıştır'),
            icon: <MousePointerClick size={14} className="text-[var(--accent)]" />,
            run: () => {
              onClose();
              onRunActionButton(btn);
            },
          }))
        : []),
      ...(onOpenButtonsPanel
        ? [
            {
              id: 'action:open-buttons',
              kind: 'action' as const,
              title:
                locale === 'en'
                  ? 'View: Open Buttons Panel'
                  : 'Görünüm: Butonlar Panelini Aç',
              subtitle:
                locale === 'en'
                  ? 'Manage and run custom multi-action buttons'
                  : 'Özel çoklu aksiyon butonlarını yönet ve çalıştır',
              icon: <MousePointerClick size={14} className="text-[var(--accent)]" />,
              run: () => {
                onClose();
                onOpenButtonsPanel();
              },
            },
          ]
        : []),
      ...(onOpenTemplateSettings
        ? [
            {
              id: 'action:manage-templates',
              kind: 'action' as const,
              title:
                locale === 'en'
                  ? 'Settings: Note Templates'
                  : 'Ayarlar: Not Şablonlarını Yönet',
              subtitle:
                locale === 'en'
                  ? 'Configure weekly meetings, quick notes, reminders, created timestamps, and native properties'
                  : 'Haftalık toplantı, anlık not, hatırlatma, tarih formatı ve native özellikleri düzenle',
              icon: <Settings size={14} className="text-[var(--accent)]" />,
              run: () => {
                onClose();
                onOpenTemplateSettings();
              },
            },
          ]
        : []),
      ...favoriteNoteIds
        .map((id) => notes.find((n) => n.id === id))
        .filter((n): n is NoteSummary => Boolean(n))
        .map((fn) => ({
          id: `action:favorite:${fn.id}`,
          kind: 'action' as const,
          title:
            locale === 'en'
              ? `Favorite: ${stripInlineLinksToPlainText(fn.title)}`
              : `Favori: ${stripInlineLinksToPlainText(fn.title)}`,
          subtitle: fn.path,
          icon: <Star size={14} fill="currentColor" className="text-[var(--accent)]" />,
          run: () => {
            onSelectNote(fn.id);
            onClose();
          },
        })),
      {
        id: 'action:graph',
        kind: 'action',
        title: t('palette.openGraph'),
        subtitle: t('palette.openGraphSub'),
        icon: <Network size={14} className="text-[var(--accent)]" />,
        run: () => {
          onOpenGraph();
          onClose();
        },
      },
      ...(onCreateCanvas
        ? [
            {
              id: 'action:new-canvas',
              kind: 'action' as const,
              title: locale === 'en' ? 'Create New Canvas' : 'Yeni Canvas Oluştur',
              subtitle:
                locale === 'en'
                  ? 'Infinite visual board (.canvas) with cards, sticky notes, shapes, and embedded notes'
                  : 'Kartlar, yapışkan notlar, şekiller ve gömülü notlarla sonsuz Canvas (.canvas)',
              icon: <LayoutDashboard size={14} className="text-[var(--accent)]" />,
              run: () => {
                onClose();
                onCreateCanvas();
              },
            },
          ]
        : []),
      {
        id: 'action:new-db',
        kind: 'action',
        title: t('palette.newBase'),
        subtitle: t('palette.newBaseSub'),
        icon: <Database size={14} className="text-[var(--sage)]" />,
        run: () => {
          onClose();
          onCreateDatabase();
        },
      },
      {
        id: 'action:theme',
        kind: 'action',
        title: theme === 'dark' ? t('palette.switchLight') : t('palette.switchDark'),
        subtitle: t('palette.switchThemeSub'),
        icon: theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />,
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'action:language',
        kind: 'action',
        title: locale === 'tr' ? t('palette.switchLangToEn') : t('palette.switchLangToTr'),
        subtitle: t('palette.switchLangSub'),
        icon: <Globe size={14} className="text-[var(--accent)]" />,
        run: () => {
          setLocaleSetting(locale === 'tr' ? 'en' : 'tr');
          onClose();
        },
      },
      {
        id: 'action:vault',
        kind: 'action',
        title: t('palette.switchVault'),
        subtitle: t('palette.switchVaultSub'),
        icon: <FolderSync size={14} />,
        run: () => {
          onClose();
          onSwitchVault();
        },
      },
      ...(onToggleStatusBar
        ? [
            {
              id: 'action:status-bar',
              kind: 'action' as const,
              title: showStatusBar ? t('menu.hideStatusBar') : t('menu.showStatusBar'),
              subtitle: t('palette.statusBarSub'),
              icon: <PanelBottom size={14} />,
              run: () => {
                onToggleStatusBar();
                onClose();
              },
            },
          ]
        : []),
      ...(onToggleBottomPanel
        ? [
            {
              id: 'action:bottom-panel',
              kind: 'action' as const,
              title: bottomPanelOpen ? t('menu.hideBottomPanel') : t('menu.showBottomPanel'),
              subtitle: t('palette.bottomPanelSub'),
              icon: <PanelBottom size={14} />,
              run: () => {
                onToggleBottomPanel();
                onClose();
              },
            },
          ]
        : []),
      ...(onToggleSplit
        ? [
            {
              id: 'action:split-editor',
              kind: 'action' as const,
              title: t('palette.splitTitle'),
              subtitle: t('palette.splitSub'),
              icon: <Columns2 size={14} />,
              run: () => {
                onToggleSplit();
                onClose();
              },
            },
          ]
        : []),
      ...(onOpenSettings
        ? [
            {
              id: 'action:settings',
              kind: 'action' as const,
              title: t('palette.settingsTitle'),
              subtitle: t('palette.settingsSub'),
              icon: <Settings size={14} />,
              run: () => {
                onOpenSettings();
                onClose();
              },
            },
          ]
        : []),
      ...(onSelectAccentPreset && accentPreset !== 'system'
        ? [
            {
              id: 'action:accent-system',
              kind: 'action' as const,
              title: t('palette.accentSystemTitle'),
              subtitle: t('palette.accentSystemSub'),
              icon: <Sparkles size={14} className="text-[var(--accent)]" />,
              run: () => {
                onSelectAccentPreset('system');
                onClose();
              },
            },
          ]
        : []),
      ...(onSelectAppearanceMode && appearanceMode !== 'system'
        ? [
            {
              id: 'action:appearance:system',
              kind: 'action' as const,
              title: `${t('settings.appearance.title')}: ${t('common.system')}`,
              subtitle: t('settings.appearance.desc'),
              icon: <Monitor size={14} />,
              run: () => {
                onSelectAppearanceMode('system');
                onClose();
              },
            },
          ]
        : []),
      ...(onSelectThemeStyle && (isCommandMode || q)
        ? THEME_STYLES.map((st) => ({
            id: `action:style:${st.id}`,
            kind: 'action' as const,
            title: `${t('settings.themes.title')}: ${st.name[locale]}${
              st.id === themeStyle ? ` (${t('common.active')})` : ''
            }`,
            subtitle: st.description[locale],
            icon: <Palette size={14} />,
            run: () => {
              onSelectThemeStyle(st.id);
              onClose();
            },
          }))
        : []),
    ];

    if (isCommandMode || q) {
      for (const act of actions) {
        if (
          !q ||
          normalizeTurkishSearchText(`${act.title} ${act.subtitle}`).includes(normQ)
        ) {
          list.push(act);
        }
      }
    }

    return list.slice(0, 18);
  }, [
    query,
    notes,
    noteSearchIndex,
    canvases,
    databases,
    templates,
    actionButtons,
    onRunActionButton,
    onOpenButtonsPanel,
    isDrawActive,
    onSelectCanvas,
    onCreateCanvas,
    onCreateNoteFromTemplate,
    onOpenTemplateSettings,
    onToggleDraw,
    theme,
    appearanceMode,
    themeStyle,
    accentPreset,
    showStatusBar,
    bottomPanelOpen,
    onClose,
    onSelectNote,
    onSelectDatabase,
    onCreateNoteWithTitle,
    onCreateDatabase,
    onOpenGraph,
    onOpenSettings,
    onToggleSplit,
    onToggleTheme,
    onSelectAppearanceMode,
    onSelectThemeStyle,
    onSelectAccentPreset,
    onToggleStatusBar,
    t,
    locale,
    setLocaleSetting,
    onToggleBottomPanel,
    onSwitchVault,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) setSelectedIndex((i) => (i + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) setSelectedIndex((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[selectedIndex]?.run();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[13vh] bg-black/45 backdrop-blur-[2px] px-4"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-xl rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow-lg)' }}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)]">
          <Search size={17} className="text-[var(--accent)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('palette.placeholder')}
            className="flex-1 bg-transparent border-none outline-none text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          <kbd className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2 space-y-0.5">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              {t('palette.noResults')}
            </div>
          ) : (
            items.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.run}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-left transition cursor-pointer ${
                    active
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span className="w-7 h-7 rounded-md bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                    {item.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {item.subtitle}
                    </div>
                  </div>
                  {active && (
                    <CornerDownLeft size={13} className="text-[var(--accent)] shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/60 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>{locale === 'en' ? '↑↓ navigate · Enter open' : '↑↓ gezin · Enter aç'}</span>
          <span>{locale === 'en' ? 'Kalemlique Command Palette' : 'Kalemlique Hızlı Komut Paleti'}</span>
        </div>
      </div>
    </div>
  );
};
