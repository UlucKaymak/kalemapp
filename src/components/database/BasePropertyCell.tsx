import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseOption,
  BasePropertyDef,
  BaseStatusGroup,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  evaluateFormula,
  formatNumberValue,
  toStringList,
} from '@shared/baseEngine';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useDismissable } from '@/hooks/useDismissable';
import {
  Check,
  ExternalLink,
  Link2,
  Paperclip,
  Plus,
  Sigma,
  X,
} from 'lucide-react';

export const BADGE_STYLES: Record<string, { bg: string; fg: string; dot: string }> = {
  terracotta: { bg: 'var(--pill-orange-bg)', fg: 'var(--pill-orange-fg)', dot: 'var(--pill-orange-fg)' },
  sage: { bg: 'var(--pill-green-bg)', fg: 'var(--pill-green-fg)', dot: 'var(--pill-green-fg)' },
  ochre: { bg: 'var(--pill-yellow-bg)', fg: 'var(--pill-yellow-fg)', dot: 'var(--pill-yellow-fg)' },
  slate: { bg: 'var(--pill-gray-bg)', fg: 'var(--pill-gray-fg)', dot: 'var(--pill-gray-fg)' },
  blue: { bg: 'var(--pill-blue-bg)', fg: 'var(--pill-blue-fg)', dot: 'var(--pill-blue-fg)' },
  plum: { bg: 'var(--pill-purple-bg)', fg: 'var(--pill-purple-fg)', dot: 'var(--pill-purple-fg)' },
  crimson: { bg: 'var(--pill-red-bg)', fg: 'var(--pill-red-fg)', dot: 'var(--pill-red-fg)' },
};

const STATUS_GROUPS: {
  id: BaseStatusGroup;
  label: string;
  defaultColor: string;
}[] = [
  { id: 'not_started', label: 'Not started', defaultColor: 'slate' },
  { id: 'in_progress', label: 'In progress', defaultColor: 'blue' },
  { id: 'finished', label: 'Finished', defaultColor: 'sage' },
];

function inferStatusGroup(opt: BaseOption): BaseStatusGroup {
  if (opt.group) return opt.group;
  const v = opt.value.toLowerCase();
  if (
    v.includes('done') ||
    v.includes('finish') ||
    v.includes('complete') ||
    v.includes('tamam') ||
    v.includes('bitti')
  ) {
    return 'finished';
  }
  if (
    v.includes('progress') ||
    v.includes('devam') ||
    v.includes('implement') ||
    v.includes('review') ||
    v.includes('revize') ||
    v.includes('polish') ||
    v.includes('inceleme') ||
    v.includes('yapıl') ||
    v.includes('continuous')
  ) {
    return 'in_progress';
  }
  return 'not_started';
}

const DEFAULT_STATUS_OPTIONS: BaseOption[] = [
  { value: 'Not started', color: 'slate', group: 'not_started' },
  { value: 'In progress', color: 'blue', group: 'in_progress' },
  { value: 'Finished', color: 'sage', group: 'finished' },
];

const COLOR_CYCLE = ['terracotta', 'blue', 'sage', 'ochre', 'plum', 'crimson', 'slate'];

export function getOptionColors(
  options: BaseOption[] | undefined,
  value: string
): { bg: string; fg: string; dot: string } {
  const found = options?.find((o) => o.value === value);
  if (found && BADGE_STYLES[found.color]) return BADGE_STYLES[found.color];
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) | 0;
  const key = COLOR_CYCLE[Math.abs(hash) % COLOR_CYCLE.length];
  return BADGE_STYLES[key];
}

interface FloatingPopoverProps {
  anchorEl: HTMLElement | null;
  width?: number;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Renders Notion-style floating cell menus in a portal at exact viewport
 * coordinates so they NEVER get clipped by table scroll containers.
 */
const FloatingPopover: React.FC<FloatingPopoverProps> = ({
  anchorEl,
  width = 216,
  onClose,
  children,
}) => {
  const popRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useDismissable(true, onClose, popRef);

  useEffect(() => {
    if (!anchorEl) return;
    const update = () => {
      const rect = anchorEl.getBoundingClientRect();
      const estimatedHeight = 270;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow < estimatedHeight && rect.top > estimatedHeight
          ? rect.top - estimatedHeight - 4
          : rect.bottom + 4;
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 12);
      setCoords({ top: Math.max(8, top), left });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchorEl, width]);

  if (!coords) return null;

  return createPortal(
    <div
      ref={popRef}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        top: coords.top,
        left: coords.left,
        width,
        boxShadow: 'var(--shadow-lg)',
      }}
      className="fixed z-[120] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs select-none notion-font-sans"
    >
      {children}
    </div>,
    document.body
  );
};

/** Clean monochrome bordered pill matching the right-click menu aesthetic */
const TagPill: React.FC<{
  label: string;
  dotColor?: string;
  onRemove?: () => void;
}> = ({ label, dotColor, onRemove }) => (
  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)] text-[11.5px] font-medium whitespace-nowrap leading-tight">
    {dotColor && (
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: dotColor }}
      />
    )}
    <span>{label}</span>
    {onRemove && (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        className="opacity-55 hover:opacity-100 cursor-pointer outline-none -mr-0.5"
        title="Kaldır"
      >
        <X size={10} />
      </button>
    )}
  </span>
);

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
  const [draftInput, setDraftInput] = useState('');
  const [newStatusGroup, setNewStatusGroup] = useState<BaseStatusGroup>('in_progress');
  const [editingNumber, setEditingNumber] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);

  const triggerRef = useRef<HTMLElement | null>(null);
  const closePopover = useCallback(() => {
    setPopoverOpen(false);
    setDraftInput('');
  }, []);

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
        <Sigma size={11} className="text-[var(--text-muted)] shrink-0" />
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
          className="w-24 bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] rounded px-1.5 py-0.5 text-xs font-mono-code text-[var(--text-primary)] outline-none"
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
        className="text-left min-w-[48px] min-h-[22px] font-mono-code text-[12px] text-[var(--text-primary)] hover:bg-[var(--notion-hover)] px-1.5 py-0.5 rounded cursor-pointer transition outline-none"
      >
        {rawVal !== undefined && rawVal !== null && rawVal !== '' ? (
          formatNumberValue(Number(rawVal), prop.numberFormat || 'plain')
        ) : (
          <span className="text-[var(--text-muted)]">—</span>
        )}
      </button>
    );
  }

  // ---------- SELECT / STATUS / PRIORITY ----------
  if (prop.type === 'select' || prop.type === 'status' || prop.type === 'priority') {
    const isStatus = prop.type === 'status';
    const effectiveOptions =
      isStatus && (!prop.options || prop.options.length === 0)
        ? DEFAULT_STATUS_OPTIONS
        : prop.options || [];
    const val = String(rawVal || '');
    const colors = val ? getOptionColors(effectiveOptions, val) : null;

    if (compact) {
      if (!val) return null;
      return <TagPill label={val} dotColor={colors?.dot} />;
    }

    const q = draftInput.trim().toLowerCase();
    const filteredOptions = effectiveOptions.filter(
      (o) => !q || o.value.toLowerCase().includes(q)
    );
    const exactExists = effectiveOptions.some(
      (o) => o.value.toLowerCase() === q
    );

    const selectOption = (opt: BaseOption) => {
      const patch: Partial<NoteFrontmatter> = {
        [prop.key]: opt.value,
      };
      if (isStatus) {
        patch.done = inferStatusGroup(opt) === 'finished';
      }
      onUpdate(patch);
      closePopover();
    };

    const createNewOption = () => {
      const newVal = draftInput.trim();
      if (!newVal || !onAddOption) return;
      const groupMeta = STATUS_GROUPS.find((g) => g.id === newStatusGroup);
      const color = isStatus
        ? groupMeta?.defaultColor || 'blue'
        : COLOR_CYCLE[effectiveOptions.length % COLOR_CYCLE.length];
      const newOpt: BaseOption = isStatus
        ? { value: newVal, color, group: newStatusGroup }
        : { value: newVal, color };
      onAddOption(prop.key, newOpt);
      selectOption(newOpt);
    };

    return (
      <div onClick={(e) => e.stopPropagation()}>
        <button
          ref={(el) => {
            triggerRef.current = el;
          }}
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          className="inline-flex items-center cursor-pointer transition outline-none focus:outline-none rounded-md hover:opacity-85"
        >
          {val ? (
            <TagPill label={val} dotColor={colors?.dot} />
          ) : (
            <span className="px-1.5 py-0.5 text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--notion-hover)] rounded-md">
              Seç...
            </span>
          )}
        </button>

        {popoverOpen && (
          <FloatingPopover anchorEl={triggerRef.current} width={224} onClose={closePopover}>
            <div className="px-2 py-1.5 border-b border-[var(--vsc-border)] mb-1">
              <input
                autoFocus
                type="text"
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && draftInput.trim()) {
                    const match = filteredOptions[0];
                    if (match && match.value.toLowerCase() === q) {
                      selectOption(match);
                    } else {
                      createNewOption();
                    }
                  }
                }}
                placeholder="Ara veya oluştur..."
                className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>

            <div className="max-h-60 overflow-y-auto space-y-0.5">
              {isStatus ? (
                STATUS_GROUPS.map((grp) => {
                  const grpOpts = filteredOptions.filter(
                    (o) => inferStatusGroup(o) === grp.id
                  );
                  if (grpOpts.length === 0) return null;
                  return (
                    <div key={grp.id} className="pb-1 last:pb-0">
                      <div className="px-2.5 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {grp.label}
                      </div>
                      <div className="space-y-0.5">
                        {grpOpts.map((opt) => {
                          const c = BADGE_STYLES[opt.color] || BADGE_STYLES.slate;
                          const isSelected = opt.value === val;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => selectOption(opt)}
                              className={`w-full text-left px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2 cursor-pointer transition outline-none ${
                                isSelected
                                  ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                                  : 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                              }`}
                            >
                              <span className="flex items-center gap-2 truncate">
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: c.dot }}
                                />
                                <span className="truncate">{opt.value}</span>
                              </span>
                              {isSelected && (
                                <Check size={12} className="text-[var(--text-secondary)] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              ) : (
                filteredOptions.map((opt) => {
                  const c = BADGE_STYLES[opt.color] || BADGE_STYLES.slate;
                  const isSelected = opt.value === val;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => selectOption(opt)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2 cursor-pointer transition outline-none ${
                        isSelected
                          ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                          : 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: c.dot }}
                        />
                        <span className="truncate">{opt.value}</span>
                      </span>
                      {isSelected && (
                        <Check size={12} className="text-[var(--text-secondary)] shrink-0" />
                      )}
                    </button>
                  );
                })
              )}

              {q && !exactExists && onAddOption && (
                <div className="pt-1 border-t border-[var(--vsc-border)] space-y-1">
                  {isStatus && (
                    <div className="px-2 flex items-center gap-1">
                      {STATUS_GROUPS.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setNewStatusGroup(g.id)}
                          className={`flex-1 py-0.5 rounded text-[10px] border cursor-pointer outline-none ${
                            newStatusGroup === g.id
                              ? 'border-[var(--vsc-border-strong)] bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={createNewOption}
                    className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer outline-none"
                  >
                    <Plus size={12} />
                    <span>&ldquo;{draftInput.trim()}&rdquo; oluştur</span>
                  </button>
                </div>
              )}

              {val && (
                <>
                  <div className="my-1 border-t border-[var(--vsc-border)]" />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdate({ [prop.key]: null });
                      closePopover();
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                  >
                    Temizle
                  </button>
                </>
              )}
            </div>
          </FloatingPopover>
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
              <TagPill
                key={item}
                label={prop.type === 'tags' ? `#${item}` : item}
                dotColor={prop.type === 'tags' ? undefined : c.dot}
              />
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

    const q = draftInput.trim().toLowerCase();
    const filteredOptions = (prop.options || []).filter(
      (o) => !q || o.value.toLowerCase().includes(q)
    );
    const exactExists = (prop.options || []).some(
      (o) => o.value.toLowerCase() === q
    );

    return (
      <div onClick={(e) => e.stopPropagation()}>
        <button
          ref={(el) => {
            triggerRef.current = el;
          }}
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          className="flex items-center flex-wrap gap-1 min-h-[24px] text-left rounded-md px-0.5 py-0.5 hover:opacity-90 cursor-pointer outline-none focus:outline-none"
        >
          {selected.length === 0 ? (
            <span className="text-[11.5px] text-[var(--text-muted)] px-1.5 py-0.5 hover:bg-[var(--notion-hover)] rounded-md">
              —
            </span>
          ) : (
            selected.map((item) => {
              const c = getOptionColors(prop.options, item);
              return (
                <TagPill
                  key={item}
                  label={prop.type === 'tags' ? `#${item}` : item}
                  dotColor={prop.type === 'tags' ? undefined : c.dot}
                />
              );
            })
          )}
        </button>

        {popoverOpen && (
          <FloatingPopover anchorEl={triggerRef.current} width={228} onClose={closePopover}>
            {selected.length > 0 && (
              <div className="px-2 pt-1.5 pb-1.5 flex flex-wrap gap-1 border-b border-[var(--vsc-border)]">
                {selected.map((item) => {
                  const c = getOptionColors(prop.options, item);
                  return (
                    <TagPill
                      key={item}
                      label={prop.type === 'tags' ? `#${item}` : item}
                      dotColor={prop.type === 'tags' ? undefined : c.dot}
                      onRemove={() => toggleItem(item)}
                    />
                  );
                })}
              </div>
            )}

            <div className="px-2 py-1.5 border-b border-[var(--vsc-border)] mb-1">
              <input
                autoFocus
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
                  }
                }}
                placeholder="Ara veya oluştur..."
                className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>

            <div className="max-h-48 overflow-y-auto space-y-0.5">
              {filteredOptions.map((opt) => {
                const active = selected.includes(opt.value);
                const c = BADGE_STYLES[opt.color] || BADGE_STYLES.slate;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleItem(opt.value)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] flex items-center justify-between gap-2 cursor-pointer outline-none ${
                      active ? 'bg-[var(--vsc-hover)] font-medium' : ''
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate text-[var(--text-primary)]">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: c.dot }}
                      />
                      <span className="truncate">{opt.value}</span>
                    </span>
                    {active && (
                      <Check size={12} className="text-[var(--text-secondary)] shrink-0" />
                    )}
                  </button>
                );
              })}

              {q && !exactExists && (
                <button
                  type="button"
                  onClick={() => {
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
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer outline-none"
                >
                  <Plus size={12} />
                  <span>&ldquo;{draftInput.trim()}&rdquo; oluştur</span>
                </button>
              )}
            </div>
          </FloatingPopover>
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
          <Link2 size={10} className="text-[var(--text-muted)]" />
          <span className="truncate max-w-[120px]">
            {resolved?.title || linkedVal}
          </span>
        </span>
      );
    }

    const q = draftInput.trim().toLowerCase();
    const filteredCandidates = candidates.filter(
      (c) => !q || c.title.toLowerCase().includes(q)
    );

    return (
      <div onClick={(e) => e.stopPropagation()}>
        <div
          ref={(el) => {
            triggerRef.current = el;
          }}
          className="flex items-center gap-1"
        >
          {linkedVal ? (
            <>
              <button
                type="button"
                onClick={() => {
                  if (resolved && onOpenNote) onOpenNote(resolved.id);
                  else setPopoverOpen((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--notion-hover)] hover:bg-[var(--vsc-subtle)] text-[11.5px] text-[var(--text-primary)] transition cursor-pointer max-w-[170px] outline-none"
              >
                <span>{resolved?.icon || '↗'}</span>
                <span className="truncate">{resolved?.title || linkedVal}</span>
              </button>
              <button
                type="button"
                onClick={() => setPopoverOpen((v) => !v)}
                className="p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--notion-hover)] cursor-pointer outline-none"
                title="Bağlantıyı değiştir"
              >
                <Plus size={11} />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setPopoverOpen((v) => !v)}
              className="text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--notion-hover)] px-1.5 py-0.5 rounded cursor-pointer outline-none"
            >
              Bağla...
            </button>
          )}
        </div>

        {popoverOpen && (
          <FloatingPopover anchorEl={triggerRef.current} width={250} onClose={closePopover}>
            <div className="px-2.5 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70">
              <input
                autoFocus
                type="text"
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                placeholder="Sayfa ara..."
                className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
            <div className="p-1.5 max-h-52 overflow-y-auto space-y-0.5">
              {filteredCandidates.map((cand) => {
                const isSelected =
                  cand.name.toLowerCase() === linkedVal.toLowerCase() ||
                  cand.title.toLowerCase() === linkedVal.toLowerCase();
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      onUpdate({ [prop.key]: cand.name });
                      closePopover();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md text-xs text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] flex items-center justify-between gap-2 cursor-pointer outline-none"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span>{cand.icon || '📄'}</span>
                      <span className="truncate">{cand.title}</span>
                    </span>
                    {isSelected && <Check size={12} className="shrink-0" />}
                  </button>
                );
              })}
              {linkedVal && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: null });
                    closePopover();
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md text-[11px] text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer mt-1 outline-none"
                >
                  Bağlantıyı Kaldır
                </button>
              )}
            </div>
          </FloatingPopover>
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
          <span className="w-4 h-4 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-primary)] text-[9px] font-bold flex items-center justify-center">
            {matchedMember?.icon || initials}
          </span>
          <span>{display}</span>
        </span>
      );
    }

    return (
      <div onClick={(e) => e.stopPropagation()}>
        <button
          ref={(el) => {
            triggerRef.current = el;
          }}
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-[var(--notion-hover)] cursor-pointer transition min-h-[24px] outline-none focus:outline-none"
        >
          {display ? (
            <>
              <span className="w-5 h-5 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-primary)] text-[10px] font-bold flex items-center justify-center shrink-0">
                {matchedMember?.icon || initials}
              </span>
              <span className="text-xs text-[var(--text-primary)]">{display}</span>
            </>
          ) : (
            <span className="text-[11.5px] text-[var(--text-muted)]">@kişi...</span>
          )}
        </button>

        {popoverOpen && (
          <FloatingPopover anchorEl={triggerRef.current} width={225} onClose={closePopover}>
            <div className="px-2.5 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70">
              <input
                autoFocus
                type="text"
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && draftInput.trim()) {
                    onUpdate({ [prop.key]: draftInput.trim() });
                    closePopover();
                  }
                }}
                placeholder="Üye ara veya isim yaz..."
                className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
            <div className="p-1.5 max-h-48 overflow-y-auto space-y-0.5">
              {members.map((m) => {
                const isSelected = m.name.toLowerCase() === display.toLowerCase();
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onUpdate({ [prop.key]: m.name });
                      closePopover();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md text-xs text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] flex items-center gap-2 cursor-pointer outline-none"
                  >
                    <span className="w-5 h-5 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-primary)] text-[10px] font-bold flex items-center justify-center shrink-0">
                      {m.icon || m.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{m.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        @{m.handle}
                      </div>
                    </div>
                    {isSelected && <Check size={12} className="shrink-0" />}
                  </button>
                );
              })}
              {display && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: null });
                    closePopover();
                  }}
                  className="w-full text-left px-2 py-1 rounded-md text-[11px] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  Temizle
                </button>
              )}
            </div>
          </FloatingPopover>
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
          className="inline-flex items-center gap-1 text-[11px] text-[var(--text-primary)] hover:underline truncate max-w-[140px]"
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
      <div
        className="flex items-center gap-1.5 max-w-[170px]"
        onClick={(e) => e.stopPropagation()}
      >
        <a
          href={val}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs text-[var(--text-primary)] underline decoration-[var(--vsc-border-strong)] hover:decoration-[var(--text-primary)] truncate"
        >
          <ExternalLink size={11} className="shrink-0" />
          <span className="truncate">{val.replace(/^https?:\/\//, '')}</span>
        </a>
        <button
          type="button"
          onClick={() => setEditingUrl(true)}
          className="text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 outline-none"
          title="Düzenle"
        >
          ✎
        </button>
      </div>
    );
  }

  // ---------- FILES ----------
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
      <div
        className="flex items-center flex-wrap gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        {files.map((f) => (
          <span
            key={f}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--notion-hover)] text-[11px] text-[var(--text-secondary)]"
          >
            <button
              type="button"
              onClick={() => openAsset(f)}
              className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer outline-none"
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
              className="opacity-60 hover:opacity-100 cursor-pointer outline-none"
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
          className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1 cursor-pointer outline-none"
          title="Yerel dosya ekle (_assets/)"
        >
          + Dosya
        </button>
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
