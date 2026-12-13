import React, { useMemo, useState } from 'react';
import type {
  BaseOption,
  BasePropertyDef,
  NoteDocument,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  parsePageCustomProps,
  serializePageCustomProps,
} from '@shared/frontmatter';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  BasePropertyCell,
  PropertyTypeIcon,
} from '@/components/database/BasePropertyCell';
import { reorderBaseProperties } from '@/components/database/BasePropertiesMenu';
import { AddPropertyPopover } from '@/components/database/AddPropertyPopover';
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
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const ownerBase = useMemo(
    () => (note.folder ? bases.find((b) => b.id === note.folder) || null : null),
    [bases, note.folder]
  );

  const customPageProps = useMemo(
    () => parsePageCustomProps(frontmatter),
    [frontmatter]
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
    const next: NoteFrontmatter = { ...frontmatter };
    delete next[key];
    const nextCustom = customPageProps.filter((p) => p.key !== key);
    const serialized = serializePageCustomProps(nextCustom);
    if (serialized) next._props = serialized;
    else delete next._props;
    onChange(next);
  };

  const handleStandaloneAddOption = (propKey: string, option: BaseOption) => {
    const baseDef =
      customPageProps.find((p) => p.key === propKey) ||
      STANDALONE_PROP_DEFS[propKey];
    if (!baseDef) return;
    const existing = baseDef.options || [];
    if (existing.some((o) => o.value === option.value)) return;
    const updatedDef: BasePropertyDef = {
      ...baseDef,
      options: [...existing, option],
    };
    const nextCustom = customPageProps.some((p) => p.key === propKey)
      ? customPageProps.map((p) => (p.key === propKey ? updatedDef : p))
      : [...customPageProps, updatedDef];
    const serialized = serializePageCustomProps(nextCustom);
    patchFrontmatter({ _props: serialized });
  };

  const handleStandaloneUpdateOptions = (
    propKey: string,
    nextOptions: BaseOption[]
  ) => {
    const baseDef =
      customPageProps.find((p) => p.key === propKey) ||
      STANDALONE_PROP_DEFS[propKey];
    if (!baseDef) return;
    const updatedDef: BasePropertyDef = { ...baseDef, options: nextOptions };
    const nextCustom = customPageProps.some((p) => p.key === propKey)
      ? customPageProps.map((p) => (p.key === propKey ? updatedDef : p))
      : [...customPageProps, updatedDef];
    const serialized = serializePageCustomProps(nextCustom);
    patchFrontmatter({ _props: serialized });
  };

  const handleCreateStandaloneProperty = (prop: BasePropertyDef) => {
    const nextCustom = [...customPageProps.filter((p) => p.key !== prop.key), prop];
    const serialized = serializePageCustomProps(nextCustom);
    const patch: Partial<NoteFrontmatter> = { _props: serialized };

    if (prop.type === 'status') {
      patch[prop.key] = 'Not started';
    } else if (prop.type === 'checkbox') {
      patch[prop.key] = false;
    } else if (prop.type === 'date') {
      patch[prop.key] = new Date().toISOString().slice(0, 10);
    } else if (prop.type === 'created_time') {
      patch[prop.key] = new Date(note.createdAt).toISOString().slice(0, 10);
    } else if (prop.type === 'created_by' || prop.type === 'last_edited_by') {
      patch[prop.key] = 'Sen';
    } else if (prop.type === 'id') {
      const prefix = (prop.idPrefix || 'KLM').toUpperCase();
      let hash = 0;
      for (let i = 0; i < note.id.length; i++) hash = (hash * 31 + note.id.charCodeAt(i)) | 0;
      patch[prop.key] = `${prefix}-${(Math.abs(hash) % 900) + 100}`;
    } else if (prop.type === 'tags') {
      setAddingTag(true);
    }

    patchFrontmatter(patch);
  };

  const reorderStandaloneKey = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    // Reorder custom defs if both are in customPageProps
    const customKeys = customPageProps.map((p) => p.key);
    if (customKeys.includes(fromKey) && customKeys.includes(toKey)) {
      const nextCustom = reorderBaseProperties(customPageProps, fromKey, toKey);
      const serialized = serializePageCustomProps(nextCustom);
      patchFrontmatter({ _props: serialized });
      return;
    }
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

  // ---------- MODE 1: PAGE BELONGS TO A BASE (100% Unified with Base Table!) ----------
  if (ownerBase) {
    const baseProps = ownerBase.properties;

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
                title={prop.description || 'Sırayı değiştirmek için sürükle'}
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

        {/* Notion-style "+ Özellik ekle" panel directly inside the Base page */}
        <div className="pt-1">
          <AddPropertyPopover
            existingKeys={ownerBase.properties.map((p) => p.key)}
            forceOpen={forceShowAddMenu}
            onCloseForceOpen={onCloseForceAddMenu}
            onCreateProperty={(newProp) => {
              void onUpdateBaseConfig({
                ...ownerBase,
                properties: [...ownerBase.properties, newProp],
              });
            }}
          />
        </div>
      </div>
    );
  }

  // ---------- MODE 2: STANDALONE PAGE (Full 22 Notion Property Types!) ----------
  const isPropVisible = (k: string) => {
    if (k === 'tags') return hasTagsProp || addingTag;
    return frontmatter[k] !== undefined && frontmatter[k] !== null;
  };

  const standalonePropMap = new Map<string, BasePropertyDef>();
  for (const [k, def] of Object.entries(STANDALONE_PROP_DEFS)) {
    standalonePropMap.set(k, def);
  }
  for (const def of customPageProps) {
    standalonePropMap.set(def.key, def);
  }

  const orderedVisibleKeys: string[] = [];
  const seen = new Set<string>();
  const pushKey = (k: string) => {
    if (seen.has(k) || !standalonePropMap.has(k)) return;
    seen.add(k);
    orderedVisibleKeys.push(k);
  };

  // Preserve frontmatter order for existing standard properties
  for (const k of Object.keys(frontmatter)) {
    if (k === '_props') continue;
    if (k in STANDALONE_PROP_DEFS && isPropVisible(k)) pushKey(k);
  }
  for (const k of STANDALONE_ORDER) {
    if (isPropVisible(k)) pushKey(k);
  }
  // Always show user-added custom page properties (even while empty)
  for (const def of customPageProps) {
    pushKey(def.key);
  }

  // Clean page rule: if no properties and add menu isn't forced open, render nothing
  if (orderedVisibleKeys.length === 0 && !forceShowAddMenu) {
    return null;
  }

  return (
    <div className="mb-6 pb-3 border-b border-[var(--vsc-border)]/70 text-[13px] space-y-0.5">
      {orderedVisibleKeys.map((propKey) => {
        const prop = standalonePropMap.get(propKey);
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
                  onAddOption={handleStandaloneAddOption}
                  onUpdateOptions={handleStandaloneUpdateOptions}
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

      {/* Standalone Notion-style "+ Özellik ekle" panel */}
      <div className="pt-1">
        <AddPropertyPopover
          existingKeys={[
            ...orderedVisibleKeys,
            ...customPageProps.map((p) => p.key),
          ]}
          forceOpen={forceShowAddMenu}
          onCloseForceOpen={onCloseForceAddMenu}
          onCreateProperty={handleCreateStandaloneProperty}
        />
      </div>
    </div>
  );
};
