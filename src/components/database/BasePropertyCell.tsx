import React, { useCallback, useRef, useState } from 'react';
import { useDismissable } from '@/hooks/useDismissable';
import type {
  BaseOption,
  BasePropertyDef,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  evaluateFormula,
  formatNumberValue,
  toStringList,
} from '@shared/baseEngine';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  ExternalLink,
  Link2,
  Paperclip,
  Plus,
  Sigma,
  X,
} from 'lucide-react';

export const BADGE_STYLES: Record<string, { bg: string; fg: string }> = {
  terracotta: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
  sage: { bg: 'var(--sage-soft)', fg: 'var(--sage)' },
  ochre: { bg: 'var(--ochre-soft)', fg: 'var(--ochre)' },
  slate: { bg: 'var(--slate-soft)', fg: 'var(--slate)' },
  plum: { bg: 'var(--plum-soft)', fg: 'var(--plum)' },
  crimson: { bg: 'var(--crimson-soft)', fg: 'var(--crimson)' },
};

const COLOR_CYCLE = ['terracotta', 'sage', 'ochre', 'slate', 'plum', 'crimson'];

export function getOptionColors(
  options: BaseOption[] | undefined,
  value: string
): { bg: string; fg: string } {
  const found = options?.find((o) => o.value === value);
  if (found && BADGE_STYLES[found.color]) return BADGE_STYLES[found.color];
  // Deterministic fallback color by hash
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) | 0;
  const key = COLOR_CYCLE[Math.abs(hash) % COLOR_CYCLE.length];
  return BADGE_STYLES[key];
}

interface BasePropertyCellProps {
  note: NoteSummary;
  prop: BasePropertyDef;
  allNotes: NoteSummary[];
  compact?: boolean;
  onUpdate: (patch: Partial<NoteFrontmatter>) => void;
  onAddOption?: (propKey: string, option: BaseOption) => void;
  onOpenNote?: (noteId: string) => void;
}

export const BasePropertyCell: React.FC<BasePropertyCellProps> = ({
  note,
  prop,
  allNotes,
  compact = false,
  onUpdate,
  onAddOption,
  onOpenNote,
}) => {
  const { members, pickAssetFile, openAsset } = useWorkspace();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const cellPopoverRef = useRef<HTMLDivElement | null>(null);
  const closeCellPopover = useCallback(() => setPopoverOpen(false), []);
  useDismissable(popoverOpen, closeCellPopover, cellPopoverRef);
  const [draftInput, setDraftInput] = useState('');
  const [editingNumber, setEditingNumber] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);

  const rawVal = note.frontmatter[prop.key];

  // ---------- CHECKBOX ----------
  if (prop.type === 'checkbox') {
    return (
      <input
        type="checkbox"
        checked={Boolean(rawVal)}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onUpdate({ [prop.key]: e.target.checked })}
        className="accent-[var(--accent)] w-4 h-4 cursor-pointer align-middle"
      />
    );
  }

  // ---------- FORMULA ----------
  if (prop.type === 'formula') {
    const computed = evaluateFormula(prop.formulaExpr, note);
    const display =
      typeof computed === 'number'
        ? formatNumberValue(computed, prop.numberFormat || 'plain')
        : String(computed || '—');
    return (
      <span
        className="inline-flex items-center gap-1 font-mono-code text-[12px] text-[var(--text-primary)]"
        title={`Formül: ${prop.formulaExpr || ''}`}
      >
        <Sigma size={11} className="text-[var(--accent)] opacity-75 shrink-0" />
        <span>{display}</span>
      </span>
    );
  }

  // ---------- CREATED TIME ----------
  if (prop.type === 'created_time') {
    const val =
      String(note.frontmatter.created || '') ||
      new Date(note.createdAt).toISOString().slice(0, 10);
    return (
      <span className="font-mono-code text-[11.5px] text-[var(--text-muted)]">
        {val}
      </span>
    );
  }

  // ---------- NUMBER ----------
  if (prop.type === 'number') {
    if (compact) {
      if (rawVal === undefined || rawVal === null || rawVal === '') return null;
      return (
        <span className="font-mono-code text-[11.5px] text-[var(--text-secondary)]">
          {formatNumberValue(Number(rawVal), prop.numberFormat || 'plain')}
        </span>
      );
    }

    if (editingNumber) {
      return (
        <input
          autoFocus
          type="number"
          step="any"
          defaultValue={rawVal !== undefined && rawVal !== null ? String(rawVal) : ''}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            setEditingNumber(false);
            const v = e.target.value.trim();
            onUpdate({ [prop.key]: v === '' ? null : Number(v) });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setEditingNumber(false);
          }}
          className="w-24 bg-[var(--vsc-editor-bg)] border border-[var(--accent)] rounded px-1.5 py-0.5 text-xs font-mono-code text-[var(--text-primary)] outline-none"
        />
      );
    }

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setEditingNumber(true);
        }}
        className="text-left min-w-[48px] min-h-[22px] font-mono-code text-[12px] text-[var(--text-primary)] hover:bg-[var(--notion-hover)] px-1.5 py-0.5 rounded cursor-pointer transition"
      >
        {rawVal !== undefined && rawVal !== null && rawVal !== ''
          ? formatNumberValue(Number(rawVal), prop.numberFormat || 'plain')
          : <span className="text-[var(--text-muted)]">—</span>}
      </button>
    );
  }

  // ---------- SELECT / STATUS / PRIORITY ----------
  if (prop.type === 'select' || prop.type === 'status' || prop.type === 'priority') {
    const val = String(rawVal || '');
    const colors = val ? getOptionColors(prop.options, val) : null;

    if (compact) {
      if (!val) return null;
      return (
        <span
          style={colors ? { backgroundColor: colors.bg, color: colors.fg } : undefined}
          className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap"
        >
          {val}
        </span>
      );
    }

    return (
      <div ref={cellPopoverRef} className="relative" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          style={colors ? { backgroundColor: colors.bg, color: colors.fg } : undefined}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11.5px] font-medium cursor-pointer transition whitespace-nowrap ${
            val ? '' : 'text-[var(--text-muted)] hover:bg-[var(--notion-hover)]'
          }`}
        >
          {val || 'Seç...'}
        </button>

        {popoverOpen && (
          <div
            className="absolute left-0 top-7 z-50 w-48 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1.5 space-y-1"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="max-h-44 overflow-y-auto space-y-0.5">
              {(prop.options || []).map((opt) => {
                const c = BADGE_STYLES[opt.color] || BADGE_STYLES.slate;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      const patch: Partial<NoteFrontmatter> = { [prop.key]: opt.value };
                      if (prop.type === 'status') {
                        patch.done = opt.value === 'Tamamlandı';
                      }
                      onUpdate(patch);
                      setPopoverOpen(false);
                    }}
                    className="w-full text-left px-2 py-1 rounded hover:bg-[var(--vsc-hover)] flex items-center justify-between cursor-pointer"
                  >
                    <span
                      style={{ backgroundColor: c.bg, color: c.fg }}
                      className="px-2 py-0.5 rounded text-[11px] font-medium"
                    >
                      {opt.value}
                    </span>
                  </button>
                );
              })}
              {val && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: null });
                    setPopoverOpen(false);
                  }}
                  className="w-full text-left px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                >
                  Temizle
                </button>
              )}
            </div>

            {onAddOption && (
              <div className="pt-1 border-t border-[var(--vsc-border)] flex gap-1">
                <input
                  type="text"
                  value={draftInput}
                  onChange={(e) => setDraftInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && draftInput.trim()) {
                      const newVal = draftInput.trim();
                      const color =
                        COLOR_CYCLE[(prop.options?.length || 0) % COLOR_CYCLE.length];
                      onAddOption(prop.key, { value: newVal, color });
                      onUpdate({ [prop.key]: newVal });
                      setDraftInput('');
                      setPopoverOpen(false);
                    }
                  }}
                  placeholder="Yeni seçenek..."
                  className="flex-1 min-w-0 px-1.5 py-1 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[11px] text-[var(--text-primary)] outline-none"
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ---------- MULTI-SELECT & TAGS ----------
  if (prop.type === 'multi_select' || prop.type === 'tags') {
    const selected = prop.type === 'tags' ? note.tags : toStringList(rawVal);

    if (compact) {
      if (selected.length === 0) return null;
      return (
        <div className="flex items-center flex-wrap gap-1">
          {selected.slice(0, 3).map((item) => {
            const c = getOptionColors(prop.options, item);
            return (
              <span
                key={item}
                style={{ backgroundColor: c.bg, color: c.fg }}
                className="px-1.5 py-0.5 rounded text-[10.5px] font-medium whitespace-nowrap"
              >
                {prop.type === 'tags' ? `#${item}` : item}
              </span>
            );
          })}
        </div>
      );
    }

    const toggleItem = (val: string) => {
      const next = selected.includes(val)
        ? selected.filter((v) => v !== val)
        : [...selected, val];
      onUpdate({ [prop.key]: next });
    };

    return (
      <div ref={cellPopoverRef} className="relative" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          className="flex items-center flex-wrap gap-1 min-h-[24px] w-full text-left rounded px-1 py-0.5 hover:bg-[var(--notion-hover)] cursor-pointer"
        >
          {selected.length === 0 ? (
            <span className="text-[11.5px] text-[var(--text-muted)]">—</span>
          ) : (
            selected.map((item) => {
              const c = getOptionColors(prop.options, item);
              return (
                <span
                  key={item}
                  style={{ backgroundColor: c.bg, color: c.fg }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap"
                >
                  {prop.type === 'tags' ? `#${item}` : item}
                </span>
              );
            })
          )}
        </button>

        {popoverOpen && (
          <div
            className="absolute left-0 top-8 z-50 w-56 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2 space-y-1.5"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="flex flex-wrap gap-1">
              {selected.map((item) => {
                const c = getOptionColors(prop.options, item);
                return (
                  <span
                    key={item}
                    style={{ backgroundColor: c.bg, color: c.fg }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium"
                  >
                    {item}
                    <button
                      type="button"
                      onClick={() => toggleItem(item)}
                      className="opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  </span>
                );
              })}
            </div>

            {prop.options && prop.options.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-0.5 pt-1 border-t border-[var(--vsc-border)]">
                {prop.options.map((opt) => {
                  const active = selected.includes(opt.value);
                  const c = BADGE_STYLES[opt.color] || BADGE_STYLES.slate;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleItem(opt.value)}
                      className={`w-full text-left px-2 py-1 rounded text-xs flex items-center justify-between cursor-pointer ${
                        active ? 'bg-[var(--vsc-active)]' : 'hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: c.bg, color: c.fg }}
                        className="px-2 py-0.5 rounded text-[11px] font-medium"
                      >
                        {opt.value}
                      </span>
                      {active && <span className="text-[11px] text-[var(--accent)]">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="pt-1 border-t border-[var(--vsc-border)] flex gap-1">
              <input
                type="text"
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && draftInput.trim()) {
                    const clean =
                      prop.type === 'tags'
                        ? draftInput.replace(/^#/, '').trim().toLowerCase()
                        : draftInput.trim();
                    if (prop.type === 'multi_select' && onAddOption) {
                      const color =
                        COLOR_CYCLE[(prop.options?.length || 0) % COLOR_CYCLE.length];
                      onAddOption(prop.key, { value: clean, color });
                    }
                    if (!selected.includes(clean)) {
                      onUpdate({ [prop.key]: [...selected, clean] });
                    }
                    setDraftInput('');
                  } else if (e.key === 'Escape') {
                    setPopoverOpen(false);
                  }
                }}
                placeholder="Ekle (Enter)..."
                className="flex-1 min-w-0 px-2 py-1 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[11px] text-[var(--text-primary)] outline-none"
              />
              <button
                type="button"
                onClick={() => setPopoverOpen(false)}
                className="px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] cursor-pointer"
              >
                Tamam
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- RELATION ----------
  if (prop.type === 'relation') {
    const linkedVal = String(rawVal || '');
    const candidates = prop.relationTarget
      ? allNotes.filter(
          (n) => n.folder === prop.relationTarget && n.id !== note.id
        )
      : allNotes.filter((n) => n.id !== note.id);

    const resolved = allNotes.find(
      (n) =>
        n.name.toLowerCase() === linkedVal.toLowerCase() ||
        n.title.toLowerCase() === linkedVal.toLowerCase()
    );

    if (compact) {
      if (!linkedVal) return null;
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--notion-hover)] text-[11px] text-[var(--text-primary)]">
          <Link2 size={10} className="text-[var(--accent)]" />
          <span className="truncate max-w-[120px]">{resolved?.title || linkedVal}</span>
        </span>
      );
    }

    return (
      <div ref={cellPopoverRef} className="relative" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-1">
          {linkedVal ? (
            <>
              <button
                type="button"
                onClick={() => {
                  if (resolved && onOpenNote) onOpenNote(resolved.id);
                  else setPopoverOpen((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--notion-hover)] hover:bg-[var(--accent-soft)] text-[11.5px] text-[var(--text-primary)] hover:text-[var(--accent)] transition cursor-pointer max-w-[160px]"
              >
                <span>{resolved?.icon || '↗'}</span>
                <span className="truncate">{resolved?.title || linkedVal}</span>
              </button>
              <button
                type="button"
                onClick={() => setPopoverOpen((v) => !v)}
                className="p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--notion-hover)] cursor-pointer"
                title="Bağlantıyı değiştir"
              >
                <Plus size={11} />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setPopoverOpen((v) => !v)}
              className="text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--notion-hover)] px-1.5 py-0.5 rounded cursor-pointer"
            >
              Bağla...
            </button>
          )}
        </div>

        {popoverOpen && (
          <div
            className="absolute left-0 top-7 z-50 w-56 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1.5"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] px-2 py-1">
              {prop.relationTarget ? `${prop.relationTarget} Base` : 'Not Bağla'}
            </div>
            <div className="max-h-48 overflow-y-auto space-y-0.5">
              {candidates.map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: cand.name });
                    setPopoverOpen(false);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded text-xs text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{cand.icon || '📄'}</span>
                  <span className="truncate">{cand.title}</span>
                </button>
              ))}
              {linkedVal && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: null });
                    setPopoverOpen(false);
                  }}
                  className="w-full text-left px-2 py-1 rounded text-[11px] text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer mt-1"
                >
                  Bağlantıyı Kaldır
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- PERSON (Backed by Vault Members!) ----------
  if (prop.type === 'person') {
    const val = String(rawVal || '');
    const matchedMember = members.find(
      (m) =>
        m.name.toLowerCase() === val.toLowerCase() ||
        m.handle.toLowerCase() === val.toLowerCase()
    );
    const display = matchedMember?.name || val;
    const initials = display ? display.slice(0, 2).toUpperCase() : '';

    if (compact) {
      if (!display) return null;
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
          <span className="w-4 h-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[9px] font-bold flex items-center justify-center">
            {matchedMember?.icon || initials}
          </span>
          <span>{display}</span>
        </span>
      );
    }

    return (
      <div ref={cellPopoverRef} className="relative" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-[var(--notion-hover)] cursor-pointer transition min-h-[24px]"
        >
          {display ? (
            <>
              <span className="w-5 h-5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold flex items-center justify-center shrink-0">
                {matchedMember?.icon || initials}
              </span>
              <span className="text-xs text-[var(--text-primary)]">{display}</span>
            </>
          ) : (
            <span className="text-[11.5px] text-[var(--text-muted)]">@kişi...</span>
          )}
        </button>

        {popoverOpen && (
          <div
            className="absolute left-0 top-7 z-50 w-52 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1.5 space-y-1"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="max-h-44 overflow-y-auto space-y-0.5">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: m.name });
                    setPopoverOpen(false);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded text-xs text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] flex items-center gap-2 cursor-pointer"
                >
                  <span className="w-5 h-5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold flex items-center justify-center shrink-0">
                    {m.icon || m.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{m.name}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      @{m.handle}
                    </div>
                  </div>
                </button>
              ))}
              {display && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: null });
                    setPopoverOpen(false);
                  }}
                  className="w-full text-left px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                >
                  Temizle
                </button>
              )}
            </div>
            <div className="pt-1 border-t border-[var(--vsc-border)]">
              <input
                type="text"
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && draftInput.trim()) {
                    onUpdate({ [prop.key]: draftInput.trim() });
                    setDraftInput('');
                    setPopoverOpen(false);
                  }
                }}
                placeholder="Özel isim yaz (Enter)..."
                className="w-full px-2 py-1 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[11px] text-[var(--text-primary)] outline-none"
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- DATE ----------
  if (prop.type === 'date') {
    const val = String(rawVal || '');
    if (compact) {
      if (!val) return null;
      return (
        <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
          {val}
        </span>
      );
    }

    return (
      <input
        type="date"
        value={val}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onUpdate({ [prop.key]: e.target.value || null })}
        className="bg-transparent text-xs text-[var(--text-secondary)] focus:text-[var(--text-primary)] outline-none cursor-pointer"
      />
    );
  }

  // ---------- URL ----------
  if (prop.type === 'url') {
    const val = String(rawVal || '');
    if (compact) {
      if (!val) return null;
      return (
        <a
          href={val}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline truncate max-w-[140px]"
        >
          <ExternalLink size={10} />
          {val.replace(/^https?:\/\//, '').split('/')[0]}
        </a>
      );
    }

    if (editingUrl || !val) {
      return (
        <input
          type="url"
          autoFocus={editingUrl}
          defaultValue={val}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            setEditingUrl(false);
            if (e.target.value.trim() !== val) {
              onUpdate({ [prop.key]: e.target.value.trim() || null });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setEditingUrl(false);
          }}
          placeholder="https://..."
          className="bg-transparent text-xs text-[var(--text-primary)] outline-none w-36 placeholder:text-[var(--text-muted)]"
        />
      );
    }

    return (
      <div className="flex items-center gap-1.5 max-w-[170px]" onClick={(e) => e.stopPropagation()}>
        <a
          href={val}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline truncate"
        >
          <ExternalLink size={11} className="shrink-0" />
          <span className="truncate">{val.replace(/^https?:\/\//, '')}</span>
        </a>
        <button
          type="button"
          onClick={() => setEditingUrl(true)}
          className="text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          title="Düzenle"
        >
          ✎
        </button>
      </div>
    );
  }

  // ---------- FILES (Native File Picker + Open!) ----------
  if (prop.type === 'files') {
    const files = toStringList(rawVal);
    if (compact) {
      if (files.length === 0) return null;
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
          <Paperclip size={10} />
          {files.length} dosya
        </span>
      );
    }

    return (
      <div className="flex items-center flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
        {files.map((f) => (
          <span
            key={f}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--notion-hover)] text-[11px] text-[var(--text-secondary)]"
          >
            <button
              type="button"
              onClick={() => openAsset(f)}
              className="inline-flex items-center gap-1 hover:text-[var(--accent)] cursor-pointer"
              title={`Dosyayı aç: ${f}`}
            >
              <Paperclip size={10} />
              <span className="truncate max-w-[110px]">
                {f.split('/').pop() || f}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ [prop.key]: files.filter((x) => x !== f) })}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X size={9} />
            </button>
          </span>
        ))}
        <button
          type="button"
          onClick={async () => {
            const picked = await pickAssetFile({ kind: 'any' });
            if (picked) {
              onUpdate({ [prop.key]: [...files, picked.relativePath] });
            } else {
              setPopoverOpen((v) => !v);
            }
          }}
          className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1 cursor-pointer"
          title="Yerel dosya ekle (_assets/)"
        >
          + Dosya
        </button>
        {popoverOpen && (
          <input
            autoFocus
            type="text"
            value={draftInput}
            onChange={(e) => setDraftInput(e.target.value)}
            onBlur={() => setPopoverOpen(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draftInput.trim()) {
                onUpdate({ [prop.key]: [...files, draftInput.trim()] });
                setDraftInput('');
                setPopoverOpen(false);
              } else if (e.key === 'Escape') {
                setPopoverOpen(false);
              }
            }}
            placeholder="dosya-adi.docx"
            className="w-28 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] text-[11px] outline-none"
          />
        )}
      </div>
    );
  }

  // ---------- DEFAULT: TEXT ----------
  const val = String(rawVal || '');
  if (compact) {
    if (!val) return null;
    return (
      <span className="text-[11.5px] text-[var(--text-secondary)] truncate max-w-[160px]">
        {val}
      </span>
    );
  }

  return (
    <input
      type="text"
      defaultValue={val}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => {
        if (e.target.value !== val) {
          onUpdate({ [prop.key]: e.target.value || null });
        }
      }}
      placeholder="—"
      className="bg-transparent text-xs text-[var(--text-primary)] outline-none w-full min-w-[80px] placeholder:text-[var(--text-muted)]"
    />
  );
};
