import React, { useCallback, useMemo, useRef, useState } from 'react';
import type {
  BaseOption,
  BasePropertyDef,
  NoteDocument,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useDismissable } from '@/hooks/useDismissable';
import {
  BasePropertyCell,
  PropertyTypeIcon,
} from '@/components/database/BasePropertyCell';
import {
  BasePropertiesTrigger,
  reorderBaseProperties,
} from '@/components/database/BasePropertiesMenu';
import { GripVertical, Hash, Plus, X } from 'lucide-react';

interface PropertiesBarProps {
  note: NoteDocument;
  frontmatter: NoteFrontmatter;
  forceShowAddMenu?: boolean;
  onCloseForceAddMenu?: () => void;
  onChange: (next: NoteFrontmatter) => void;
  onSelectTag?: (tag: string) => void;
}

const STANDALONE_PROP_DEFS: Record<string, BasePropertyDef> = {
  status: {
    key: 'status',
    label: 'Durum',
    type: 'status',
    options: [
      { value: 'Not started', color: 'slate', group: 'not_started' },
      { value: 'In progress', color: 'blue', group: 'in_progress' },
      { value: 'Finished', color: 'sage', group: 'finished' },
    ],
  },
  priority: {
    key: 'priority',
    label: 'Öncelik',
    type: 'priority',
    options: [
      { value: 'High', color: 'crimson' },
      { value: 'Medium', color: 'ochre' },
      { value: 'Low', color: 'sage' },
      { value: 'OnHold', color: 'plum' },
    ],
  },
  dueDate: {
    key: 'dueDate',
    label: 'Hedef Tarih',
    type: 'date',
  },
  assignee: {
    key: 'assignee',
    label: 'Sorumlu',
    type: 'person',
  },
  done: {
    key: 'done',
    label: 'Tamamlandı',
    type: 'checkbox',
  },
  tags: {
    key: 'tags',
    label: 'Etiketler',
    type: 'tags',
  },
};

const STANDALONE_ORDER = ['status', 'priority', 'dueDate', 'assignee', 'done', 'tags'] as const;

export const PropertiesBar: React.FC<PropertiesBarProps> = ({
  note,
  frontmatter,
  forceShowAddMenu = false,
  onCloseForceAddMenu,
  onChange,
  onSelectTag,
}) => {
  const {
    bases,
    notes,
    onPeekNote,
    onOpenNote,
    onUpdateBaseConfig,
  } = useWorkspace();

  const [newTag, setNewTag] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const addMenuContainerRef = useRef<HTMLDivElement | null>(null);

  const ownerBase = useMemo(
    () => (note.folder ? bases.find((b) => b.id === note.folder) || null : null),
    [bases, note.folder]
  );

  // Live NoteSummary view of current page with latest unsaved frontmatter
  const liveNoteSummary = useMemo<NoteSummary>(() => {
    const tagsList = Array.isArray(frontmatter.tags)
      ? frontmatter.tags.map(String)
      : typeof frontmatter.tags === 'string'
        ? frontmatter.tags
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : note.tags;
    return {
      ...note,
      frontmatter,
      tags: tagsList,
    };
  }, [note, frontmatter]);

  const hasTagsProp =
    frontmatter.tags !== undefined &&
    frontmatter.tags !== null &&
    (Array.isArray(frontmatter.tags)
      ? frontmatter.tags.length > 0
      : String(frontmatter.tags).trim() !== '');

  const tags = liveNoteSummary.tags;

  const patchFrontmatter = (patch: Partial<NoteFrontmatter>) => {
    const next: NoteFrontmatter = { ...frontmatter };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined) {
        delete next[k];
      } else {
        next[k] = v;
      }
    }
    onChange(next);
  };

  const removeKey = (key: string) => {
    const next = { ...frontmatter };
    delete next[key];
    onChange(next);
  };

  const reorderStandaloneKey = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const keys = Object.keys(frontmatter);
    const fromIdx = keys.indexOf(fromKey);
    const toIdx = keys.indexOf(toKey);
    if (fromIdx === -1 || toIdx === -1) return;
    keys.splice(fromIdx, 1);
    keys.splice(toIdx, 0, fromKey);
    const next: NoteFrontmatter = {};
    for (const k of keys) next[k] = frontmatter[k];
    onChange(next);
  };

  const handleAddOption = (propKey: string, option: BaseOption) => {
    if (!ownerBase) return;
    const nextProps = ownerBase.properties.map((p) => {
      if (p.key !== propKey) return p;
      const existing = p.options || [];
      if (existing.some((o) => o.value === option.value)) return p;
      return { ...p, options: [...existing, option] };
    });
    void onUpdateBaseConfig({ ...ownerBase, properties: nextProps });
  };

  const handleUpdateOptions = (propKey: string, nextOptions: BaseOption[]) => {
    if (!ownerBase) return;
    const nextProps = ownerBase.properties.map((p) =>
      p.key === propKey ? { ...p, options: nextOptions } : p
    );
    void onUpdateBaseConfig({ ...ownerBase, properties: nextProps });
  };

  const addTag = () => {
    const cleaned = newTag.replace(/^#/, '').trim().toLowerCase();
    if (!cleaned) {
      setAddingTag(false);
      return;
    }
    if (!tags.includes(cleaned)) {
      patchFrontmatter({ tags: [...tags, cleaned] });
    }
    setNewTag('');
    setAddingTag(false);
  };

  const removeTag = (tagToRemove: string) => {
    const remaining = tags.filter((t) => t !== tagToRemove);
    if (remaining.length === 0) removeKey('tags');
    else patchFrontmatter({ tags: remaining });
  };

  const isMenuOpen = showAddMenu || forceShowAddMenu;
  const closeMenu = useCallback(() => {
    setShowAddMenu(false);
    onCloseForceAddMenu?.();
  }, [onCloseForceAddMenu]);

  useDismissable(isMenuOpen, closeMenu, addMenuContainerRef);

  // ---------- MODE 1: PAGE BELONGS TO A BASE (100% Unified with Base Table!) ----------
  if (ownerBase) {
    const baseProps = ownerBase.properties;
    const defaultView = ownerBase.views[0];

    return (
      <div className="mb-6 pb-3 border-b border-[var(--vsc-border)]/70 text-[13px] space-y-0.5">
        {baseProps.map((prop) => {
          const isOver = overKey === prop.key && dragKey && dragKey !== prop.key;
          return (
            <div
              key={prop.key}
              draggable
              onDragStart={(e) => {
                setDragKey(prop.key);
                e.dataTransfer.setData('text/plain', prop.key);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (!dragKey || dragKey === prop.key) return;
                e.preventDefault();
                setOverKey(prop.key);
              }}
              onDragLeave={() => {
                setOverKey((curr) => (curr === prop.key ? null : curr));
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = dragKey || e.dataTransfer.getData('text/plain');
                setDragKey(null);
                setOverKey(null);
                if (from && from !== prop.key) {
                  void onUpdateBaseConfig({
                    ...ownerBase,
                    properties: reorderBaseProperties(ownerBase.properties, from, prop.key),
                  });
                }
              }}
              onDragEnd={() => {
                setDragKey(null);
                setOverKey(null);
              }}
              className={`group/row flex items-center min-h-[32px] rounded-md px-1 -mx-1 hover:bg-[var(--notion-hover)] transition ${
                dragKey === prop.key ? 'opacity-45' : ''
              } ${
                isOver
                  ? 'border-t-2 border-[var(--text-primary)]'
                  : 'border-t-2 border-transparent'
              }`}
            >
              <div
                className="w-40 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] px-1 cursor-grab active:cursor-grabbing select-none"
                title="Sırayı değiştirmek için sürükle"
              >
                <GripVertical
                  size={12}
                  className="opacity-0 group-hover/row:opacity-60 shrink-0 -ml-0.5"
                />
                <PropertyTypeIcon type={prop.type} size={13} />
                <span className="truncate text-[12.5px]">{prop.label}</span>
              </div>

              <div className="flex-1 min-w-0 px-1.5 py-0.5">
                <BasePropertyCell
                  note={liveNoteSummary}
                  prop={prop}
                  allNotes={notes}
                  onUpdate={patchFrontmatter}
                  onAddOption={handleAddOption}
                  onUpdateOptions={handleUpdateOptions}
                  onOpenNote={(id) => onPeekNote(id)}
                />
              </div>
            </div>
          );
        })}

        {/* Add new Base property directly from inside the page */}
        {defaultView && (
          <div className="pt-1 flex items-center gap-1">
            <BasePropertiesTrigger
              base={ownerBase}
              allBases={bases}
              view={defaultView}
              addOnly
              onUpdateBase={(nextBase) => void onUpdateBaseConfig(nextBase)}
              onChangeView={(patch) => {
                const nextViews = ownerBase.views.map((v) =>
                  v.id === defaultView.id ? { ...v, ...patch } : v
                );
                void onUpdateBaseConfig({ ...ownerBase, views: nextViews });
              }}
            />
            <span className="text-[11.5px] text-[var(--text-muted)] select-none">
              Özellik ekle
            </span>
          </div>
        )}
      </div>
    );
  }

  // ---------- MODE 2: STANDALONE PAGE (Same Unified BasePropertyCell Visuals!) ----------
  const isPropVisible = (k: string) => {
    if (k === 'tags') return hasTagsProp || addingTag;
    return frontmatter[k] !== undefined && frontmatter[k] !== null;
  };

  const orderedVisibleKeys = [
    ...Object.keys(frontmatter).filter(
      (k) => k in STANDALONE_PROP_DEFS && isPropVisible(k)
    ),
    ...STANDALONE_ORDER.filter((k) => isPropVisible(k) && !(k in frontmatter)),
  ];

  const availableToAdd = [
    { key: 'tags', label: 'Etiketler', defaultVal: [] as string[] },
    { key: 'status', label: 'Durum', defaultVal: 'Not started' },
    { key: 'priority', label: 'Öncelik', defaultVal: 'Medium' },
    { key: 'dueDate', label: 'Hedef Tarih', defaultVal: new Date().toISOString().slice(0, 10) },
    { key: 'assignee', label: 'Sorumlu', defaultVal: '' },
    { key: 'done', label: 'Tamamlandı', defaultVal: false },
  ].filter((item) => !isPropVisible(item.key));

  // Clean page rule: if no properties and add menu isn't open, render nothing
  if (orderedVisibleKeys.length === 0 && !isMenuOpen) {
    return null;
  }

  return (
    <div className="mb-6 pb-3 border-b border-[var(--vsc-border)]/70 text-[13px] space-y-0.5">
      {orderedVisibleKeys.map((propKey) => {
        const prop = STANDALONE_PROP_DEFS[propKey];
        if (!prop) return null;
        const isOver = overKey === propKey && dragKey && dragKey !== propKey;

        return (
          <div
            key={propKey}
            draggable
            onDragStart={(e) => {
              setDragKey(propKey);
              e.dataTransfer.setData('text/plain', propKey);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (!dragKey || dragKey === propKey) return;
              e.preventDefault();
              setOverKey(propKey);
            }}
            onDragLeave={() => {
              setOverKey((curr) => (curr === propKey ? null : curr));
            }}
            onDrop={(e) => {
              e.preventDefault();
              const from = dragKey || e.dataTransfer.getData('text/plain');
              setDragKey(null);
              setOverKey(null);
              if (from && from !== propKey) {
                reorderStandaloneKey(from, propKey);
              }
            }}
            onDragEnd={() => {
              setDragKey(null);
              setOverKey(null);
            }}
            className={`group/row flex items-center min-h-[32px] rounded-md px-1 -mx-1 hover:bg-[var(--notion-hover)] transition ${
              dragKey === propKey ? 'opacity-45' : ''
            } ${
              isOver
                ? 'border-t-2 border-[var(--text-primary)]'
                : 'border-t-2 border-transparent'
            }`}
          >
            <div
              className="w-40 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] px-1 cursor-grab active:cursor-grabbing select-none"
              title="Sırayı değiştirmek için sürükle"
            >
              <GripVertical
                size={12}
                className="opacity-0 group-hover/row:opacity-60 shrink-0 -ml-0.5"
              />
              <PropertyTypeIcon type={prop.type} size={13} />
              <span className="truncate text-[12.5px]">{prop.label}</span>
            </div>

            {propKey === 'tags' ? (
              <div className="flex-1 flex items-center flex-wrap gap-1.5 px-1.5 py-1">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-[var(--pill-gray-bg)] text-[var(--pill-gray-fg)] text-[11.5px] font-medium"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTag?.(tag)}
                      className="flex items-center gap-0.5 cursor-pointer hover:underline outline-none"
                    >
                      <Hash size={10} className="opacity-70" />
                      {tag}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      className="opacity-60 hover:opacity-100 cursor-pointer outline-none"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                {addingTag ? (
                  <input
                    autoFocus
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onBlur={addTag}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addTag();
                      if (e.key === 'Escape') {
                        setAddingTag(false);
                        setNewTag('');
                      }
                    }}
                    placeholder="etiket..."
                    className="w-24 px-1.5 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] outline-none text-xs text-[var(--text-primary)]"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingTag(true)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <Plus size={12} />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex-1 min-w-0 px-1.5 py-0.5">
                <BasePropertyCell
                  note={liveNoteSummary}
                  prop={prop}
                  allNotes={notes}
                  onUpdate={patchFrontmatter}
                  onOpenNote={(id) => onOpenNote(id)}
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (propKey === 'tags') setAddingTag(false);
                removeKey(propKey);
              }}
              className="opacity-0 group-hover/row:opacity-60 hover:!opacity-100 p-1 text-[var(--text-muted)] cursor-pointer outline-none"
              title="Özelliği kaldır"
            >
              <X size={12} />
            </button>
          </div>
        );
      })}

      {/* Standalone "+ Özellik ekle" row */}
      {availableToAdd.length > 0 && (
        <div ref={addMenuContainerRef} className="relative pt-1">
          <button
            type="button"
            onClick={() => {
              if (isMenuOpen) closeMenu();
              else setShowAddMenu(true);
            }}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] transition cursor-pointer outline-none"
          >
            <Plus size={13} />
            Özellik ekle
          </button>
          {isMenuOpen && (
            <div
              className="absolute left-0 top-8 z-30 w-44 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1"
              style={{ boxShadow: 'var(--shadow-lg)' }}
            >
              {availableToAdd.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.key === 'tags') {
                      setAddingTag(true);
                    } else {
                      patchFrontmatter({ [item.key]: item.defaultVal });
                    }
                    closeMenu();
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
