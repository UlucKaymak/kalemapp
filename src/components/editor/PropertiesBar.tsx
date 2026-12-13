import React, { useState } from 'react';
import type { NoteFrontmatter } from '@shared/types';
import {
  Calendar,
  CheckSquare,
  Flag,
  Hash,
  Plus,
  Tag,
  User,
  X,
  CircleDot,
} from 'lucide-react';

interface PropertiesBarProps {
  frontmatter: NoteFrontmatter;
  onChange: (next: NoteFrontmatter) => void;
  onSelectTag?: (tag: string) => void;
}

const STATUS_OPTIONS = ['Planlandı', 'Devam Ediyor', 'İncelemede', 'Tamamlandı'];
const PRIORITY_OPTIONS = ['Yüksek', 'Orta', 'Düşük'];

export const PropertiesBar: React.FC<PropertiesBarProps> = ({
  frontmatter,
  onChange,
  onSelectTag,
}) => {
  const [newTag, setNewTag] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);

  const tags: string[] = Array.isArray(frontmatter.tags)
    ? frontmatter.tags.map(String)
    : typeof frontmatter.tags === 'string'
      ? frontmatter.tags.split(',').map((s) => s.trim()).filter(Boolean)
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
    updateKey(
      'tags',
      tags.filter((t) => t !== tagToRemove)
    );
  };

  const hasStatus = frontmatter.status !== undefined && frontmatter.status !== null;
  const hasPriority = frontmatter.priority !== undefined && frontmatter.priority !== null;
  const hasDueDate = frontmatter.dueDate !== undefined && frontmatter.dueDate !== null;
  const hasAssignee = frontmatter.assignee !== undefined && frontmatter.assignee !== null;
  const hasDone = frontmatter.done !== undefined && frontmatter.done !== null;

  const availableToAdd = [
    { key: 'status', label: 'Durum', defaultVal: 'Planlandı', exists: hasStatus },
    { key: 'priority', label: 'Öncelik', defaultVal: 'Orta', exists: hasPriority },
    {
      key: 'dueDate',
      label: 'Hedef Tarih',
      defaultVal: new Date().toISOString().slice(0, 10),
      exists: hasDueDate,
    },
    { key: 'assignee', label: 'Sorumlu', defaultVal: 'Ben', exists: hasAssignee },
    { key: 'done', label: 'Tamamlandı (Onay)', defaultVal: false, exists: hasDone },
  ].filter((item) => !item.exists);

  return (
    <div className="mb-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-4 py-3 text-xs space-y-2.5">
      {/* Tags Row */}
      <div className="flex items-center flex-wrap gap-2">
        <span className="w-24 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] font-medium">
          <Tag size={13} />
          Etiketler
        </span>
        <div className="flex items-center flex-wrap gap-1.5 flex-1">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] font-medium"
            >
              <button
                type="button"
                onClick={() => onSelectTag?.(tag)}
                className="flex items-center gap-0.5 cursor-pointer hover:underline"
              >
                <Hash size={10} />
                {tag}
              </button>
              <button
                type="button"
                onClick={() => removeTag(tag)}
                className="opacity-60 hover:opacity-100 cursor-pointer"
                title="Etiketi kaldır"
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
              className="w-24 px-2 py-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--accent)] outline-none text-[var(--text-primary)]"
            />
          ) : (
            <button
              type="button"
              onClick={() => setAddingTag(true)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
            >
              <Plus size={11} />
              Etiket
            </button>
          )}
        </div>
      </div>

      {/* Structured frontmatter properties (Notion style) */}
      {(hasStatus || hasPriority || hasDueDate || hasAssignee || hasDone) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)]/70">
          {hasStatus && (
            <div className="flex items-center gap-2 group">
              <span className="w-24 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)]">
                <CircleDot size={13} />
                Durum
              </span>
              <select
                value={String(frontmatter.status || '')}
                onChange={(e) => updateKey('status', e.target.value)}
                className="flex-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => removeKey('status')}
                className="opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-pointer text-[var(--text-muted)]"
                title="Özelliği kaldır"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {hasPriority && (
            <div className="flex items-center gap-2 group">
              <span className="w-24 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)]">
                <Flag size={13} />
                Öncelik
              </span>
              <select
                value={String(frontmatter.priority || '')}
                onChange={(e) => updateKey('priority', e.target.value)}
                className="flex-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => removeKey('priority')}
                className="opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-pointer text-[var(--text-muted)]"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {hasDueDate && (
            <div className="flex items-center gap-2 group">
              <span className="w-24 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)]">
                <Calendar size={13} />
                Tarih
              </span>
              <input
                type="date"
                value={String(frontmatter.dueDate || '')}
                onChange={(e) => updateKey('dueDate', e.target.value)}
                className="flex-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => removeKey('dueDate')}
                className="opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-pointer text-[var(--text-muted)]"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {hasAssignee && (
            <div className="flex items-center gap-2 group">
              <span className="w-24 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)]">
                <User size={13} />
                Sorumlu
              </span>
              <input
                type="text"
                value={String(frontmatter.assignee || '')}
                onChange={(e) => updateKey('assignee', e.target.value)}
                className="flex-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => removeKey('assignee')}
                className="opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-pointer text-[var(--text-muted)]"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {hasDone && (
            <div className="flex items-center gap-2 group">
              <span className="w-24 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)]">
                <CheckSquare size={13} />
                Bitti
              </span>
              <label className="flex items-center gap-2 flex-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(frontmatter.done)}
                  onChange={(e) => updateKey('done', e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4 cursor-pointer"
                />
                <span className="text-[var(--text-secondary)]">
                  {frontmatter.done ? 'Tamamlandı' : 'Devam ediyor'}
                </span>
              </label>
              <button
                type="button"
                onClick={() => removeKey('done')}
                className="opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-pointer text-[var(--text-muted)]"
              >
                <X size={12} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Add Property button */}
      {availableToAdd.length > 0 && (
        <div className="relative pt-1">
          <button
            type="button"
            onClick={() => setShowAddMenu((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] transition cursor-pointer"
          >
            <Plus size={12} />
            Özellik Ekle (YAML Frontmatter)
          </button>
          {showAddMenu && (
            <div
              className="absolute left-0 top-7 z-30 w-48 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1"
              style={{ boxShadow: 'var(--shadow-md)' }}
            >
              {availableToAdd.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    updateKey(item.key, item.defaultVal);
                    setShowAddMenu(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  + {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
