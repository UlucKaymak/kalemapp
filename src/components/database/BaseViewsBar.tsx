import React, { useCallback, useRef, useState } from 'react';
import type { BaseConfig, BaseViewConfig, BaseViewType } from '@shared/types';
import { useI18n } from '@/lib/i18n';
import { ViewportPopover } from './BaseDropdownSelect';
import {
  Calendar,
  Columns3,
  Copy,
  LayoutGrid,
  List as ListIcon,
  Plus,
  Star,
  Table2,
  Trash2,
} from 'lucide-react';

export const VIEW_TYPE_META: Record<
  BaseViewType,
  { label: string; enLabel: string; icon: React.ComponentType<{ size?: number }> }
> = {
  table: { label: 'Tablo', enLabel: 'Table', icon: Table2 },
  board: { label: 'Pano', enLabel: 'Board', icon: Columns3 },
  gallery: { label: 'Galeri', enLabel: 'Gallery', icon: LayoutGrid },
  list: { label: 'Liste', enLabel: 'List', icon: ListIcon },
  calendar: { label: 'Takvim', enLabel: 'Calendar', icon: Calendar },
};

const VIEW_TYPES: BaseViewType[] = ['table', 'board', 'gallery', 'list', 'calendar'];

interface PortalPopoverProps {
  anchorEl: HTMLElement | null;
  width: number;
  onClose: () => void;
  children: React.ReactNode;
}

const PortalPopover: React.FC<PortalPopoverProps> = ({
  anchorEl,
  width,
  onClose,
  children,
}) => (
  <ViewportPopover
    anchorEl={anchorEl}
    width={width}
    zIndex={135}
    onClose={onClose}
    className="p-2.5"
  >
    {children}
  </ViewportPopover>
);

interface BaseViewsBarProps {
  base: BaseConfig;
  activeViewId: string;
  variant: 'inline' | 'full';
  readOnly?: boolean;
  onSelectView: (viewId: string) => void;
  onUpdateBase: (nextBase: BaseConfig) => void;
}

export const BaseViewsBar: React.FC<BaseViewsBarProps> = ({
  base,
  activeViewId,
  variant,
  readOnly = false,
  onSelectView,
  onUpdateBase,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const viewTypeLabel = (t: BaseViewType) =>
    isEn ? VIEW_TYPE_META[t].enLabel : VIEW_TYPE_META[t].label;

  const [addOpen, setAddOpen] = useState(false);
  const [newViewName, setNewViewName] = useState('');
  const [newViewType, setNewViewType] = useState<BaseViewType>('table');
  const addBtnRef = useRef<HTMLButtonElement | null>(null);

  const [menuViewId, setMenuViewId] = useState<string | null>(null);
  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dragViewId, setDragViewId] = useState<string | null>(null);
  const [overViewId, setOverViewId] = useState<string | null>(null);

  const closeAdd = useCallback(() => {
    setAddOpen(false);
    setNewViewName('');
  }, []);

  const closeViewMenu = useCallback(() => {
    setMenuViewId(null);
    setMenuAnchorEl(null);
    setConfirmDeleteId(null);
  }, []);

  const reorderViews = (fromId: string, toId: string) => {
    if (readOnly || fromId === toId) return;
    const fromIdx = base.views.findIndex((v) => v.id === fromId);
    const toIdx = base.views.findIndex((v) => v.id === toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...base.views];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onUpdateBase({ ...base, views: next });
  };

  const activeView =
    base.views.find((v) => v.id === activeViewId) || base.views[0];
  const menuView = menuViewId
    ? base.views.find((v) => v.id === menuViewId) || null
    : null;

  const openViewMenu = (view: BaseViewConfig, el: HTMLElement) => {
    setAddOpen(false);
    setMenuViewId(view.id);
    setMenuAnchorEl(el);
    setRenameDraft(view.name);
  };

  const handleAddView = (e: React.FormEvent) => {
    e.preventDefault();
    const id = `view-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const name = newViewName.trim() || viewTypeLabel(newViewType);
    const newView: BaseViewConfig = {
      id,
      name,
      type: newViewType,
      groupBy: activeView?.groupBy || base.groupBy,
      dateProperty: activeView?.dateProperty || base.dateProperty,
      filters: [],
      sorts: [],
      hiddenProperties: [],
      calculations: {},
    };
    onUpdateBase({
      ...base,
      activeViewId: id,
      views: [...base.views, newView],
    });
    closeAdd();
  };

  const handleDeleteView = (viewId: string) => {
    if (base.views.length <= 1) return;
    const remaining = base.views.filter((v) => v.id !== viewId);
    const nextActive = activeViewId === viewId ? remaining[0].id : activeViewId;
    onUpdateBase({
      ...base,
      activeViewId: nextActive,
      mainViewId: base.mainViewId === viewId ? undefined : base.mainViewId,
      views: remaining,
    });
    if (menuViewId === viewId) {
      closeViewMenu();
    }
  };

  const handleDuplicateView = (view: BaseViewConfig) => {
    const id = `view-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const copy: BaseViewConfig = {
      ...view,
      id,
      name: isEn ? `${view.name} (Copy)` : `${view.name} (Kopya)`,
      filters: view.filters.map((f) => ({ ...f, id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` })),
      sorts: view.sorts.map((s) => ({ ...s })),
      hiddenProperties: [...view.hiddenProperties],
      calculations: { ...(view.calculations || {}) },
    };
    onUpdateBase({
      ...base,
      activeViewId: id,
      views: [...base.views, copy],
    });
    closeViewMenu();
  };

  const handleRenameCommit = (viewId: string) => {
    const trimmed = renameDraft.trim();
    const target = base.views.find((v) => v.id === viewId);
    if (!target || !trimmed || trimmed === target.name) return;
    onUpdateBase({
      ...base,
      views: base.views.map((v) =>
        v.id === viewId ? { ...v, name: trimmed } : v
      ),
    });
  };

  const handleChangeViewType = (viewId: string, nextType: BaseViewType) => {
    onUpdateBase({
      ...base,
      views: base.views.map((v) =>
        v.id === viewId ? { ...v, type: nextType } : v
      ),
    });
  };

  const isInline = variant === 'inline';

  return (
    <div
      className={`flex items-center overflow-x-auto ${
        isInline ? 'gap-0.5 ml-1.5' : 'gap-0.5'
      }`}
    >
      {base.views.map((v) => {
        const Icon = VIEW_TYPE_META[v.type]?.icon || Table2;
        const isActive = v.id === activeView?.id;

        return (
          <div
            key={v.id}
            draggable={!readOnly && base.views.length > 1}
            onDragStart={(e) => {
              if (readOnly) return;
              setDragViewId(v.id);
              e.dataTransfer.setData('text/kalem-view-id', v.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (readOnly || !dragViewId || dragViewId === v.id) return;
              e.preventDefault();
              setOverViewId(v.id);
            }}
            onDragLeave={() => {
              if (overViewId === v.id) setOverViewId(null);
            }}
            onDrop={(e) => {
              if (readOnly || !dragViewId) return;
              e.preventDefault();
              const fromId = dragViewId;
              setDragViewId(null);
              setOverViewId(null);
              reorderViews(fromId, v.id);
            }}
            onDragEnd={() => {
              setDragViewId(null);
              setOverViewId(null);
            }}
            onMouseDown={(e) => {
              if (isActive && menuViewId === v.id) {
                e.stopPropagation();
              }
            }}
            onClick={(e) => {
              if (isActive) {
                if (!readOnly) {
                  if (menuViewId === v.id) {
                    closeViewMenu();
                  } else {
                    openViewMenu(v, e.currentTarget);
                  }
                }
              } else {
                onSelectView(v.id);
              }
            }}
            onContextMenu={(e) => {
              if (readOnly) return;
              e.preventDefault();
              openViewMenu(v, e.currentTarget);
            }}
            title={
              readOnly
                ? v.name
                : isActive
                  ? isEn
                    ? 'Click or right-click to edit view · Drag to reorder'
                    : 'Görünümü düzenlemek için tıkla veya sağ tıkla · Sıralamak için sürükle'
                  : isEn
                    ? `Switch to ${v.name} view (right-click: options)`
                    : `${v.name} görünümüne geç (sağ tık: seçenekler)`
            }
            className={
              isInline
                ? `group relative inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition cursor-pointer whitespace-nowrap select-none ${
                    isActive
                      ? 'bg-[var(--vsc-elevated)] text-[var(--text-primary)] font-medium shadow-xs border border-[var(--vsc-border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] border border-transparent'
                  } ${dragViewId === v.id ? 'opacity-45' : ''} ${
                    overViewId === v.id ? 'ring-1 ring-[var(--accent)]' : ''
                  }`
                : `group relative flex items-center gap-1.5 px-3 py-2 text-xs font-medium cursor-pointer transition whitespace-nowrap select-none ${
                    isActive
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  } ${dragViewId === v.id ? 'opacity-45' : ''} ${
                    overViewId === v.id ? 'border-l-2 border-l-[var(--accent)]' : ''
                  }`
            }
          >
            <Icon size={isInline ? 11 : 13} />
            <span>{v.name}</span>
            {base.mainViewId === v.id && (
              <Star
                size={isInline ? 9 : 11}
                className="text-[var(--accent)] fill-[var(--accent)] shrink-0"
              />
            )}

            {!isInline && isActive && (
              <span className="absolute bottom-0 left-1 right-1 h-[2px] bg-[var(--text-primary)] rounded-t" />
            )}
          </div>
        );
      })}

      {/* + Add New View Trigger */}
      {!readOnly && (
        <button
          ref={addBtnRef}
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => {
            closeViewMenu();
            setAddOpen((v) => !v);
          }}
          className={`rounded hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition shrink-0 outline-none ${
            isInline ? 'p-1 ml-0.5' : 'p-1.5 ml-1'
          }`}
          title={isEn ? 'Add new view' : 'Yeni görünüm ekle'}
        >
          <Plus size={isInline ? 12 : 14} />
        </button>
      )}

      {/* Add View Popover */}
      {addOpen && (
        <PortalPopover
          anchorEl={addBtnRef.current}
          width={272}
          onClose={closeAdd}
        >
          <form onSubmit={handleAddView} className="space-y-2.5">
            <div className="font-semibold text-[var(--text-primary)] px-0.5">
              {isEn ? 'Add New View' : 'Yeni Görünüm Ekle'}
            </div>

            <input
              autoFocus
              type="text"
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              placeholder={isEn ? 'View name (e.g. Active Sprint)' : 'Görünüm adı (ör. Aktif Sprint)'}
              className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />

            <div className="grid grid-cols-5 gap-1">
              {VIEW_TYPES.map((t) => {
                const Icon = VIEW_TYPE_META[t].icon;
                const selected = newViewType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNewViewType(t)}
                    title={viewTypeLabel(t)}
                    className={`py-2 px-1 rounded-md border flex flex-col items-center gap-1 cursor-pointer transition outline-none ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                        : 'border-[var(--vsc-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                    }`}
                  >
                    <Icon size={13} />
                    <span className="text-[9.5px] leading-none">
                      {viewTypeLabel(t)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={closeAdd}
                className="px-2.5 py-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
              >
                {isEn ? 'Cancel' : 'İptal'}
              </button>
              <button
                type="submit"
                className="px-3 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium cursor-pointer outline-none"
              >
                {isEn ? 'Add' : 'Ekle'}
              </button>
            </div>
          </form>
        </PortalPopover>
      )}

      {/* Active / Right-Clicked View Options Popover */}
      {menuView && menuAnchorEl && (
        <PortalPopover
          anchorEl={menuAnchorEl}
          width={256}
          onClose={closeViewMenu}
        >
          <div className="space-y-2.5">
            <div>
              <div className="text-[10.5px] text-[var(--text-muted)] mb-1 px-0.5">
                {isEn ? 'View Name' : 'Görünüm Adı'}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRenameCommit(menuView.id);
                  closeViewMenu();
                }}
              >
                <input
                  autoFocus
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={() => {
                    if (confirmDeleteId !== menuView.id) {
                      handleRenameCommit(menuView.id);
                    }
                  }}
                  className="w-full px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </form>
            </div>

            <div>
              <div className="text-[10.5px] text-[var(--text-muted)] mb-1 px-0.5">
                {isEn ? 'Layout' : 'Düzen'}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {VIEW_TYPES.map((t) => {
                  const Icon = VIEW_TYPE_META[t].icon;
                  const active = menuView.type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleChangeViewType(menuView.id, t)}
                      title={viewTypeLabel(t)}
                      className={`py-1.5 rounded-md border flex flex-col items-center gap-0.5 cursor-pointer transition outline-none ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                          : 'border-[var(--vsc-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      <Icon size={12} />
                      <span className="text-[9px] leading-none">
                        {viewTypeLabel(t)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[var(--vsc-border)] pt-1.5 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  const isAlreadyMain = base.mainViewId === menuView.id;
                  onUpdateBase({
                    ...base,
                    mainViewId: isAlreadyMain ? undefined : menuView.id,
                  });
                  closeViewMenu();
                }}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                title={
                  isEn
                    ? 'Automatically organize notes into subfolders matching this view’s grouping'
                    : 'Notları bu görünümün gruplamasına göre otomatik alt klasörlere yerleştirir'
                }
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Star
                    size={12}
                    className={
                      base.mainViewId === menuView.id
                        ? 'text-[var(--accent)] fill-[var(--accent)] shrink-0'
                        : 'text-[var(--text-secondary)] shrink-0'
                    }
                  />
                  <span className="truncate">
                    {base.mainViewId === menuView.id
                      ? isEn
                        ? 'Unset Main View'
                        : 'Ana Görünümü Kaldır'
                      : isEn
                        ? 'Set as Main View'
                        : 'Ana Görünüm Yap'}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleDuplicateView(menuView)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
              >
                <Copy size={12} className="text-[var(--text-secondary)]" />
                <span>{isEn ? 'Duplicate View' : 'Görünümü Çoğalt'}</span>
              </button>

              {base.views.length > 1 && (
                confirmDeleteId === menuView.id ? (
                  <div className="flex items-center gap-1 px-1 py-1">
                    <button
                      type="button"
                      onClick={() => handleDeleteView(menuView.id)}
                      className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-md bg-[var(--crimson)] text-white text-[11px] font-medium cursor-pointer outline-none"
                    >
                      <Trash2 size={11} />
                      <span>{isEn ? 'Confirm delete' : 'Silmeyi onayla'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] text-[11px] cursor-pointer outline-none"
                    >
                      {isEn ? 'Cancel' : 'İptal'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(menuView.id)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--crimson-soft)] text-[var(--crimson)] cursor-pointer outline-none"
                  >
                    <Trash2 size={12} />
                    <span>{isEn ? 'Delete View' : 'Görünümü Sil'}</span>
                  </button>
                )
              )}
            </div>
          </div>
        </PortalPopover>
      )}
    </div>
  );
};
