import React, { useCallback, useRef, useState } from 'react';
import type { NoteFrontmatter } from '@shared/types';
import { useDismissable } from '@/hooks/useDismissable';
import {
  Calendar,
  CheckSquare,
  CircleDot,
  Flag,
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
  { value: 'Planlandı', bg: 'var(--slate-soft)', fg: 'var(--slate)' },
  { value: 'Devam Ediyor', bg: 'var(--accent-soft)', fg: 'var(--accent)' },
  { value: 'İncelemede', bg: 'var(--ochre-soft)', fg: 'var(--ochre)' },
  { value: 'Tamamlandı', bg: 'var(--sage-soft)', fg: 'var(--sage)' },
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
    { key: 'status', label: 'Durum', defaultVal: 'Planlandı', exists: hasStatus },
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

  const activeStatusStyle =
    STATUS_OPTIONS.find((o) => o.value === String(frontmatter.status)) ||
    STATUS_OPTIONS[0];
  const activePriorityStyle =
    PRIORITY_OPTIONS.find((o) => o.value === String(frontmatter.priority)) ||
    PRIORITY_OPTIONS[1];

  return (
    <div className="mb-6 pb-3 border-b border-[var(--vsc-border)]/70 text-[13px] space-y-0.5">
      {/* Status Row */}
      {hasStatus && (
        <div className="group flex items-center min-h-[32px] rounded px-1 -mx-1 hover:bg-[var(--notion-hover)] transition">
          <div className="w-36 shrink-0 flex items-center gap-2 text-[var(--text-muted)] px-1.5">
            <CircleDot size={14} />
            <span>Durum</span>
          </div>
          <div className="flex-1 flex items-center gap-2 px-1.5">
            <select
              value={String(frontmatter.status || 'Planlandı')}
              onChange={(e) => updateKey('status', e.target.value)}
              className="rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)] px-2 py-0.5 text-xs font-medium outline-none cursor-pointer"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => removeKey('status')}
            className="opacity-0 group-hover:opacity-60 hover:!opacity-100 p-1 text-[var(--text-muted)] cursor-pointer"
            title="Özelliği kaldır"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Priority Row */}
      {hasPriority && (
        <div className="group flex items-center min-h-[32px] rounded px-1 -mx-1 hover:bg-[var(--notion-hover)] transition">
          <div className="w-36 shrink-0 flex items-center gap-2 text-[var(--text-muted)] px-1.5">
            <Flag size={14} />
            <span>Öncelik</span>
          </div>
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
          </div>
          <button
            type="button"
            onClick={() => removeKey('priority')}
            className="opacity-0 group-hover:opacity-60 hover:!opacity-100 p-1 text-[var(--text-muted)] cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Due Date Row */}
      {hasDueDate && (
        <div className="group flex items-center min-h-[32px] rounded px-1 -mx-1 hover:bg-[var(--notion-hover)] transition">
          <div className="w-36 shrink-0 flex items-center gap-2 text-[var(--text-muted)] px-1.5">
            <Calendar size={14} />
            <span>Hedef Tarih</span>
          </div>
          <div className="flex-1 px-1.5">
            <input
              type="date"
              value={String(frontmatter.dueDate || '')}
              onChange={(e) => updateKey('dueDate', e.target.value)}
              className="bg-transparent text-[13px] text-[var(--text-primary)] outline-none cursor-pointer"
            />
          </div>
          <button
            type="button"
            onClick={() => removeKey('dueDate')}
            className="opacity-0 group-hover:opacity-60 hover:!opacity-100 p-1 text-[var(--text-muted)] cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Assignee Row */}
      {hasAssignee && (
        <div className="group flex items-center min-h-[32px] rounded px-1 -mx-1 hover:bg-[var(--notion-hover)] transition">
          <div className="w-36 shrink-0 flex items-center gap-2 text-[var(--text-muted)] px-1.5">
            <User size={14} />
            <span>Sorumlu</span>
          </div>
          <div className="flex-1 px-1.5">
            <input
              type="text"
              value={String(frontmatter.assignee || '')}
              onChange={(e) => updateKey('assignee', e.target.value)}
              placeholder="Boş"
              className="w-full bg-transparent text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
            />
          </div>
          <button
            type="button"
            onClick={() => removeKey('assignee')}
            className="opacity-0 group-hover:opacity-60 hover:!opacity-100 p-1 text-[var(--text-muted)] cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Done Row */}
      {hasDone && (
        <div className="group flex items-center min-h-[32px] rounded px-1 -mx-1 hover:bg-[var(--notion-hover)] transition">
          <div className="w-36 shrink-0 flex items-center gap-2 text-[var(--text-muted)] px-1.5">
            <CheckSquare size={14} />
            <span>Tamamlandı</span>
          </div>
          <div className="flex-1 px-1.5">
            <input
              type="checkbox"
              checked={Boolean(frontmatter.done)}
              onChange={(e) => updateKey('done', e.target.checked)}
              className="accent-[var(--accent)] w-4 h-4 cursor-pointer align-middle"
            />
          </div>
          <button
            type="button"
            onClick={() => removeKey('done')}
            className="opacity-0 group-hover:opacity-60 hover:!opacity-100 p-1 text-[var(--text-muted)] cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Tags Row (Only rendered when added or present in frontmatter) */}
      {showTagsRow && (
        <div className="group flex items-center min-h-[32px] rounded px-1 -mx-1 hover:bg-[var(--notion-hover)] transition">
          <div className="w-36 shrink-0 flex items-center gap-2 text-[var(--text-muted)] px-1.5">
            <Tag size={14} />
            <span>Etiketler</span>
          </div>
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
          </div>
          <button
            type="button"
            onClick={() => {
              setAddingTag(false);
              removeKey('tags');
            }}
            className="opacity-0 group-hover:opacity-60 hover:!opacity-100 p-1 text-[var(--text-muted)] cursor-pointer"
            title="Etiketleri kaldır"
          >
            <X size={12} />
          </button>
        </div>
      )}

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
