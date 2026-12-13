import React, { useCallback, useRef, useState } from 'react';
import type { NoteFrontmatter } from '@shared/types';
import { useDismissable } from '@/hooks/useDismissable';
import {
  Calendar,
  CheckSquare,
  CircleDot,
  Flag,
  GripVertical,
  Hash,
  Plus,
  Tag,
  User,
  X,
} from 'lucide-react';

interface PropertiesBarProps {
  frontmatter: NoteFrontmatter;
  forceShowAddMenu?: boolean;
  onCloseForceAddMenu?: () => void;
  onChange: (next: NoteFrontmatter) => void;
  onSelectTag?: (tag: string) => void;
}

const STATUS_OPTIONS = [
  { value: 'Not started', bg: 'var(--pill-gray-bg)', fg: 'var(--pill-gray-fg)' },
  { value: 'In progress', bg: 'var(--pill-blue-bg)', fg: 'var(--pill-blue-fg)' },
  { value: 'Finished', bg: 'var(--pill-green-bg)', fg: 'var(--pill-green-fg)' },
];

const PRIORITY_OPTIONS = [
  { value: 'Yüksek', bg: 'var(--crimson-soft)', fg: 'var(--crimson)' },
  { value: 'Orta', bg: 'var(--ochre-soft)', fg: 'var(--ochre)' },
  { value: 'Düşük', bg: 'var(--sage-soft)', fg: 'var(--sage)' },
];

export const PropertiesBar: React.FC<PropertiesBarProps> = ({
  frontmatter,
  forceShowAddMenu = false,
  onCloseForceAddMenu,
  onChange,
  onSelectTag,
}) => {
  const [newTag, setNewTag] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const addMenuContainerRef = useRef<HTMLDivElement | null>(null);

  const hasTagsProp =
    frontmatter.tags !== undefined &&
    frontmatter.tags !== null &&
    (Array.isArray(frontmatter.tags)
      ? frontmatter.tags.length > 0
      : String(frontmatter.tags).trim() !== '');

  const tags: string[] = Array.isArray(frontmatter.tags)
    ? frontmatter.tags.map(String)
    : typeof frontmatter.tags === 'string'
      ? frontmatter.tags
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const updateKey = (key: string, value: NoteFrontmatter[string]) => {
    onChange({
      ...frontmatter,
      [key]: value,
    });
  };

  const removeKey = (key: string) => {
    const next = { ...frontmatter };
    delete next[key];
    onChange(next);
  };

  const reorderFrontmatterKey = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const keys = Object.keys(frontmatter);
    const fromIdx = keys.indexOf(fromKey);
    const toIdx = keys.indexOf(toKey);
    if (fromIdx === -1 || toIdx === -1) return;
    keys.splice(fromIdx, 1);
    keys.splice(toIdx, 0, fromKey);
    const next: NoteFrontmatter = {};
    for (const k of keys) {
      next[k] = frontmatter[k];
    }
    onChange(next);
  };

  const addTag = () => {
    const cleaned = newTag.replace(/^#/, '').trim().toLowerCase();
    if (!cleaned) {
      setAddingTag(false);
      return;
    }
    if (!tags.includes(cleaned)) {
      updateKey('tags', [...tags, cleaned]);
    }
    setNewTag('');
    setAddingTag(false);
  };

  const removeTag = (tagToRemove: string) => {
    const remaining = tags.filter((t) => t !== tagToRemove);
    if (remaining.length === 0) {
      removeKey('tags');
    } else {
      updateKey('tags', remaining);
    }
  };

  const hasStatus = frontmatter.status !== undefined && frontmatter.status !== null;
  const hasPriority = frontmatter.priority !== undefined && frontmatter.priority !== null;
  const hasDueDate = frontmatter.dueDate !== undefined && frontmatter.dueDate !== null;
  const hasAssignee = frontmatter.assignee !== undefined && frontmatter.assignee !== null;
  const hasDone = frontmatter.done !== undefined && frontmatter.done !== null;
  const showTagsRow = hasTagsProp || addingTag;

  const hasAnyProperty =
    hasStatus || hasPriority || hasDueDate || hasAssignee || hasDone || showTagsRow;

  const isMenuOpen = showAddMenu || forceShowAddMenu;

  const closeMenu = useCallback(() => {
    setShowAddMenu(false);
    onCloseForceAddMenu?.();
  }, [onCloseForceAddMenu]);

  useDismissable(isMenuOpen, closeMenu, addMenuContainerRef);

  const availableToAdd = [
    { key: 'tags', label: 'Etiketler', defaultVal: [] as string[], exists: showTagsRow },
    { key: 'status', label: 'Durum', defaultVal: 'Not started', exists: hasStatus },
    { key: 'priority', label: 'Öncelik', defaultVal: 'Orta', exists: hasPriority },
    {
      key: 'dueDate',
      label: 'Hedef Tarih',
      defaultVal: new Date().toISOString().slice(0, 10),
      exists: hasDueDate,
    },
    { key: 'assignee', label: 'Sorumlu', defaultVal: '', exists: hasAssignee },
    { key: 'done', label: 'Tamamlandı', defaultVal: false, exists: hasDone },
  ].filter((item) => !item.exists);

  // Pure Notion behavior: if a page has no properties and add menu isn't open, render nothing
  if (!hasAnyProperty && !isMenuOpen) {
    return null;
  }

  const KNOWN_PROP_KEYS = ['status', 'priority', 'dueDate', 'assignee', 'done', 'tags'] as const;
  type KnownPropKey = (typeof KNOWN_PROP_KEYS)[number];

  const isPropVisible = (k: KnownPropKey) => {
    if (k === 'status') return hasStatus;
    if (k === 'priority') return hasPriority;
    if (k === 'dueDate') return hasDueDate;
    if (k === 'assignee') return hasAssignee;
    if (k === 'done') return hasDone;
    return showTagsRow;
  };

  // Preserve exact YAML key order so dragging persists cleanly
  const orderedVisibleKeys: KnownPropKey[] = [
    ...(Object.keys(frontmatter).filter((k): k is KnownPropKey =>
      (KNOWN_PROP_KEYS as readonly string[]).includes(k) && isPropVisible(k as KnownPropKey)
    )),
    ...KNOWN_PROP_KEYS.filter(
      (k) => isPropVisible(k) && !(k in frontmatter)
    ),
  ];

  const wrapDraggableRow = (
    propKey: KnownPropKey,
    icon: React.ReactNode,
    label: string,
    content: React.ReactNode,
    onRemove: () => void,
    removeTitle = 'Özelliği kaldır'
  ) => {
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
            reorderFrontmatterKey(from, propKey);
          }
        }}
        onDragEnd={() => {
          setDragKey(null);
          setOverKey(null);
        }}
        className={`group flex items-center min-h-[32px] rounded px-1 -mx-1 hover:bg-[var(--notion-hover)] transition ${
          dragKey === propKey ? 'opacity-45' : ''
        } ${isOver ? 'border-t-2 border-[var(--text-primary)]' : 'border-t-2 border-transparent'}`}
      >
        <div
          className="w-36 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] px-1 cursor-grab active:cursor-grabbing select-none"
          title="Sırayı değiştirmek için sürükle"
        >
          <GripVertical
            size={12}
            className="opacity-0 group-hover:opacity-60 shrink-0 -ml-0.5"
          />
          {icon}
          <span>{label}</span>
        </div>
        {content}
        <button
          type="button"
          onClick={onRemove}
          className="opacity-0 group-hover:opacity-60 hover:!opacity-100 p-1 text-[var(--text-muted)] cursor-pointer"
          title={removeTitle}
        >
          <X size={12} />
        </button>
      </div>
    );
  };

  return (
    <div className="mb-6 pb-3 border-b border-[var(--vsc-border)]/70 text-[13px] space-y-0.5">
      {orderedVisibleKeys.map((propKey) => {
        if (propKey === 'status') {
          return wrapDraggableRow(
            'status',
            <CircleDot size={14} />,
            'Durum',
            <div className="flex-1 flex items-center gap-2 px-1.5">
              <select
                value={String(frontmatter.status || 'Not started')}
                onChange={(e) => updateKey('status', e.target.value)}
                className="rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)] px-2 py-0.5 text-xs font-medium outline-none cursor-pointer"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.value}
                  </option>
                ))}
              </select>
            </div>,
            () => removeKey('status')
          );
        }

        if (propKey === 'priority') {
          return wrapDraggableRow(
            'priority',
            <Flag size={14} />,
            'Öncelik',
            <div className="flex-1 flex items-center gap-2 px-1.5">
              <select
                value={String(frontmatter.priority || 'Orta')}
                onChange={(e) => updateKey('priority', e.target.value)}
                className="rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)] px-2 py-0.5 text-xs font-medium outline-none cursor-pointer"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.value}
                  </option>
                ))}
              </select>
            </div>,
            () => removeKey('priority')
          );
        }

        if (propKey === 'dueDate') {
          return wrapDraggableRow(
            'dueDate',
            <Calendar size={14} />,
            'Hedef Tarih',
            <div className="flex-1 px-1.5">
              <input
                type="date"
                value={String(frontmatter.dueDate || '')}
                onChange={(e) => updateKey('dueDate', e.target.value)}
                className="bg-transparent text-[13px] text-[var(--text-primary)] outline-none cursor-pointer"
              />
            </div>,
            () => removeKey('dueDate')
          );
        }

        if (propKey === 'assignee') {
          return wrapDraggableRow(
            'assignee',
            <User size={14} />,
            'Sorumlu',
            <div className="flex-1 px-1.5">
              <input
                type="text"
                value={String(frontmatter.assignee || '')}
                onChange={(e) => updateKey('assignee', e.target.value)}
                placeholder="Boş"
                className="w-full bg-transparent text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
              />
            </div>,
            () => removeKey('assignee')
          );
        }

        if (propKey === 'done') {
          return wrapDraggableRow(
            'done',
            <CheckSquare size={14} />,
            'Tamamlandı',
            <div className="flex-1 px-1.5">
              <input
                type="checkbox"
                checked={Boolean(frontmatter.done)}
                onChange={(e) => updateKey('done', e.target.checked)}
                className="accent-[var(--accent)] w-4 h-4 cursor-pointer align-middle"
              />
            </div>,
            () => removeKey('done')
          );
        }

        return wrapDraggableRow(
          'tags',
          <Tag size={14} />,
          'Etiketler',
          <div className="flex-1 flex items-center flex-wrap gap-1.5 px-1.5 py-1">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)] text-[11.5px] font-medium"
              >
                <button
                  type="button"
                  onClick={() => onSelectTag?.(tag)}
                  className="flex items-center gap-0.5 cursor-pointer hover:underline outline-none"
                >
                  <Hash size={10} className="text-[var(--text-muted)]" />
                  {tag}
                </button>
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  className="opacity-55 hover:opacity-100 cursor-pointer outline-none"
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
          </div>,
          () => {
            setAddingTag(false);
            removeKey('tags');
          },
          'Etiketleri kaldır'
        );
      })}

      {/* Notion "+ Özellik ekle" row */}
      {availableToAdd.length > 0 && (
        <div ref={addMenuContainerRef} className="relative pt-1">
          <button
            type="button"
            onClick={() => {
              if (isMenuOpen) closeMenu();
              else setShowAddMenu(true);
            }}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] transition cursor-pointer"
          >
            <Plus size={13} />
            Özellik ekle
          </button>
          {isMenuOpen && (
            <div
              className="absolute left-0 top-8 z-30 w-44 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1"
              style={{ boxShadow: 'var(--shadow-md)' }}
            >
              {availableToAdd.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.key === 'tags') {
                      setAddingTag(true);
                    } else {
                      updateKey(item.key, item.defaultVal);
                    }
                    closeMenu();
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded text-xs text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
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
