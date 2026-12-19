import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { stripInlineLinksToPlainText } from '@shared/frontmatter';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  getWikilinkChoices,
  type WikilinkChoice,
} from '@/components/editor/WikilinkPopup';
import {
  getMentionChoices,
  type MentionChoice,
} from '@/components/editor/MentionPopup';
import { AppIcon } from './AppIcon';
import { Calendar, PlusCircle } from 'lucide-react';

export interface ActiveInlineLinkTrigger {
  type: 'wikilink' | 'mention';
  query: string;
  replaceStart: number;
  replaceEnd: number;
}

export type InlineLinkSelectionResult = {
  nextValue: string;
  nextCursor: number;
  insertedToken: string;
};

export function detectInlineLinkTrigger(
  value: string,
  cursorPos: number | null
): ActiveInlineLinkTrigger | null {
  const pos = cursorPos ?? value.length;
  if (pos < 0 || pos > value.length) return null;
  const before = value.slice(0, pos);

  // 1. Check [[wikilink
  const wikiMatch = before.match(/\[\[([^\[\]\n]*)$/);
  if (wikiMatch) {
    const query = wikiMatch[1];
    const replaceStart = pos - wikiMatch[0].length;
    let replaceEnd = pos;
    const after = value.slice(pos, pos + 2);
    if (after === ']]') replaceEnd = pos + 2;
    else if (after.startsWith(']')) replaceEnd = pos + 1;
    return {
      type: 'wikilink',
      query,
      replaceStart,
      replaceEnd,
    };
  }

  // 2. Check @mention (supports empty query right after @ or multi-word query without leading space)
  const mentionMatch = before.match(
    /(?:^|[\s([{"'“‘,:;])@([^\s@\[\]\n][^@\[\]\n]{0,38})?$/
  );
  if (mentionMatch) {
    const query = mentionMatch[1] ?? '';
    const replaceStart = pos - query.length - 1;
    return {
      type: 'mention',
      query,
      replaceStart,
      replaceEnd: pos,
    };
  }

  return null;
}

export function formatInlineLinkToken(
  choice:
    | { source: 'wikilink'; item: WikilinkChoice }
    | { source: 'mention'; item: MentionChoice }
): string {
  if (choice.source === 'wikilink') {
    const { item } = choice;
    if (item.isHeading) {
      const headingRef = item.target
        ? `${item.target}#${item.heading || ''}`
        : `#${item.heading || item.label}`;
      return item.alias ? `[[${headingRef}|${item.alias}]]` : `[[${headingRef}]]`;
    }
    const fullTarget = item.heading ? `${item.target}#${item.heading}` : item.target;
    if (item.alias) {
      return `[[${fullTarget}|${item.alias}]]`;
    }
    if (item.isBase) {
      return `[[${fullTarget}|${item.label}]]`;
    }
    return `[[${fullTarget}]]`;
  }

  const { item } = choice;
  if (item.kind === 'page') {
    return `[[${item.id}]]`;
  }
  if (item.kind === 'base') {
    return `[[${item.id}|${item.label}]]`;
  }
  if (item.kind === 'member') {
    return `@[${item.label}](member:${item.id})`;
  }
  return `@[${item.id}](date:${item.id})`;
}

interface UseInlineLinkAutocompleteOptions {
  value: string;
  onChange: (nextValue: string) => void;
  inputRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  disabled?: boolean;
  /** Optional hook called immediately after a choice is inserted (e.g., auto-add tag). */
  onAfterInsert?: (result: InlineLinkSelectionResult) => void;
  /** Whether to append a trailing space after inserting a token (default true, false for single-tag inputs). */
  appendSpace?: boolean;
}

export function useInlineLinkAutocomplete({
  value,
  onChange,
  inputRef,
  disabled = false,
  onAfterInsert,
  appendSpace = true,
}: UseInlineLinkAutocompleteOptions) {
  const { notes, bases, members, canvases = [] } = useWorkspace();
  const { locale } = useI18n();

  const [trigger, setTrigger] = useState<ActiveInlineLinkTrigger | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const pickingRef = useRef(false);

  const choices = useMemo(() => {
    if (!trigger) return [];
    if (trigger.type === 'wikilink') {
      return getWikilinkChoices(
        notes,
        bases,
        trigger.query,
        locale,
        [],
        members,
        canvases
      ).map((item) => ({ source: 'wikilink' as const, item }));
    }
    return getMentionChoices(members, bases, trigger.query, locale, notes).map(
      (item) => ({ source: 'mention' as const, item })
    );
  }, [trigger, notes, bases, members, canvases, locale]);

  useEffect(() => {
    if (selectedIndex >= choices.length) {
      setSelectedIndex(0);
    }
  }, [choices.length, selectedIndex]);

  const updateAnchorRect = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    setAnchorRect(el.getBoundingClientRect());
  }, [inputRef]);

  useEffect(() => {
    if (!trigger) return;
    updateAnchorRect();
    window.addEventListener('scroll', updateAnchorRect, true);
    window.addEventListener('resize', updateAnchorRect);
    return () => {
      window.removeEventListener('scroll', updateAnchorRect, true);
      window.removeEventListener('resize', updateAnchorRect);
    };
  }, [trigger, updateAnchorRect]);

  const syncFromInput = useCallback(
    (nextVal: string, cursor: number | null) => {
      if (disabled) {
        setTrigger(null);
        return;
      }
      const detected = detectInlineLinkTrigger(nextVal, cursor);
      setTrigger(detected);
      if (detected) {
        setSelectedIndex(0);
        const el = inputRef.current;
        if (el) setAnchorRect(el.getBoundingClientRect());
      }
    },
    [disabled, inputRef]
  );

  const dismiss = useCallback(() => {
    setTrigger(null);
    setSelectedIndex(0);
  }, []);

  const applyChoice = useCallback(
    (
      choice:
        | { source: 'wikilink'; item: WikilinkChoice }
        | { source: 'mention'; item: MentionChoice }
    ) => {
      if (!trigger) return;
      pickingRef.current = true;
      const token = formatInlineLinkToken(choice);
      const before = value.slice(0, trigger.replaceStart);
      const after = value.slice(trigger.replaceEnd);
      const needsSpace =
        appendSpace && !(after.length > 0 && /^\s/.test(after));
      const inserted = needsSpace ? `${token} ` : token;
      const nextValue = `${before}${inserted}${after}`;
      const nextCursor = before.length + inserted.length;

      onChange(nextValue);
      setTrigger(null);
      setSelectedIndex(0);

      const result: InlineLinkSelectionResult = {
        nextValue,
        nextCursor,
        insertedToken: token,
      };
      onAfterInsert?.(result);

      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el && document.activeElement === el) {
          try {
            el.setSelectionRange(nextCursor, nextCursor);
          } catch {
            // ignore on unsupported input types
          }
        }
        pickingRef.current = false;
      });
    },
    [trigger, value, appendSpace, onChange, onAfterInsert, inputRef]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent): boolean => {
      if (!trigger) return false;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (choices.length > 0) {
          setSelectedIndex((i) => (i + 1) % choices.length);
        }
        return true;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (choices.length > 0) {
          setSelectedIndex((i) => (i - 1 + choices.length) % choices.length);
        }
        return true;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
        return true;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && choices.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        const chosen = choices[selectedIndex] || choices[0];
        if (chosen) applyChoice(chosen);
        return true;
      }
      return false;
    },
    [trigger, choices, selectedIndex, dismiss, applyChoice]
  );

  const isMenuOpen = Boolean(trigger && anchorRect);

  return {
    trigger,
    choices,
    selectedIndex,
    setSelectedIndex,
    anchorRect,
    isMenuOpen,
    pickingRef,
    syncFromInput,
    dismiss,
    applyChoice,
    handleKeyDown,
  };
}

interface InlineLinkAutocompleteMenuProps {
  trigger: ActiveInlineLinkTrigger | null;
  choices: (
    | { source: 'wikilink'; item: WikilinkChoice }
    | { source: 'mention'; item: MentionChoice }
  )[];
  selectedIndex: number;
  anchorRect: DOMRect | null;
  onSelect: (
    choice:
      | { source: 'wikilink'; item: WikilinkChoice }
      | { source: 'mention'; item: MentionChoice }
  ) => void;
  onHoverIndex: (index: number) => void;
}

export const InlineLinkAutocompleteMenu: React.FC<
  InlineLinkAutocompleteMenuProps
> = ({
  trigger,
  choices,
  selectedIndex,
  anchorRect,
  onSelect,
  onHoverIndex,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  if (!trigger || !anchorRect) return null;

  const width = 330;
  const maxHeight = 310;
  const spaceBelow = window.innerHeight - anchorRect.bottom - 12;
  const top =
    spaceBelow >= 170 || spaceBelow >= anchorRect.top
      ? Math.min(anchorRect.bottom + 6, window.innerHeight - 120)
      : Math.max(10, anchorRect.top - Math.min(maxHeight, anchorRect.top - 16) - 6);
  const left = Math.min(
    Math.max(10, anchorRect.left),
    window.innerWidth - width - 12
  );

  return createPortal(
    <div
      style={{
        top,
        left,
        width,
        maxHeight,
        boxShadow: 'var(--shadow-lg)',
      }}
      onMouseDown={(e) => {
        // Keep focus on the input so onBlur does not prematurely commit/close before onClick
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => e.stopPropagation()}
      className="fixed z-[210] overflow-y-auto rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs select-none"
    >
      <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between gap-2">
        <span className="truncate">
          {trigger.type === 'wikilink'
            ? isEn
              ? 'Link Page or Base'
              : 'Sayfa veya Base Bağla'
            : isEn
              ? 'Page, Member, Base, Date'
              : 'Sayfa, Üye, Base, Tarih'}
        </span>
        <span className="font-mono-code text-[var(--accent)] truncate max-w-[110px]">
          {trigger.type === 'wikilink'
            ? `[[${trigger.query}]]`
            : `@${trigger.query}`}
        </span>
      </div>

      {choices.length === 0 ? (
        <div className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'No matching results found.' : 'Eşleşen sonuç bulunamadı.'}
        </div>
      ) : (
        choices.map((entry, idx) => {
          const isActive = idx === selectedIndex;
          const isWiki = entry.source === 'wikilink';
          const key = isWiki
            ? `w:${entry.item.target}:${idx}`
            : `m:${entry.item.kind}:${entry.item.id}:${idx}`;
          const label = stripInlineLinksToPlainText(entry.item.label);
          const subtitle = entry.item.subtitle;

          return (
            <button
              key={key}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSelect(entry);
              }}
              onMouseEnter={() => onHoverIndex(idx)}
              className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-[4px] text-left transition cursor-pointer outline-none ${
                isActive
                  ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
              }`}
            >
              <span className="w-6 h-6 rounded-md bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] flex items-center justify-center text-xs shrink-0">
                {isWiki ? (
                  entry.item.isNew ? (
                    <PlusCircle size={12} className="text-[var(--accent)]" />
                  ) : (
                    <AppIcon
                      icon={entry.item.icon}
                      fallback={
                        entry.item.isBase
                          ? 'database'
                          : entry.item.isCanvas
                            ? 'layers'
                            : entry.item.isEmpty
                              ? 'file-empty'
                              : 'file-text'
                      }
                      size={12}
                      className="text-[var(--text-secondary)]"
                    />
                  )
                ) : entry.item.kind === 'date' ? (
                  <Calendar size={12} className="text-[var(--text-secondary)]" />
                ) : (
                  <AppIcon
                    icon={entry.item.icon}
                    fallback={
                      entry.item.kind === 'base'
                        ? 'database'
                        : entry.item.kind === 'page'
                          ? 'file-text'
                          : 'user'
                    }
                    size={12}
                    className="text-[var(--text-secondary)]"
                  />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                  {label}
                </div>
                <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                  {subtitle}
                </div>
              </div>
            </button>
          );
        })
      )}
    </div>,
    document.body
  );
};

export interface InlineLinkInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: string;
  onChangeValue: (nextValue: string) => void;
  appendSpace?: boolean;
  onAfterInsert?: (result: InlineLinkSelectionResult) => void;
}

export const InlineLinkInput: React.FC<InlineLinkInputProps> = ({
  value,
  onChangeValue,
  appendSpace = true,
  onAfterInsert,
  onKeyDown,
  onBlur,
  onSelect,
  disabled,
  readOnly,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const autocomplete = useInlineLinkAutocomplete({
    value,
    onChange: onChangeValue,
    inputRef,
    disabled: Boolean(disabled || readOnly),
    appendSpace,
    onAfterInsert,
  });

  return (
    <>
      <input
        {...rest}
        ref={inputRef}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        onChange={(e) => {
          const next = e.target.value;
          onChangeValue(next);
          autocomplete.syncFromInput(next, e.target.selectionStart);
        }}
        onSelect={(e) => {
          autocomplete.syncFromInput(
            e.currentTarget.value,
            e.currentTarget.selectionStart
          );
          onSelect?.(e);
        }}
        onKeyDown={(e) => {
          if (autocomplete.handleKeyDown(e)) return;
          onKeyDown?.(e);
        }}
        onBlur={(e) => {
          if (autocomplete.pickingRef.current) return;
          autocomplete.dismiss();
          onBlur?.(e);
        }}
      />
      <InlineLinkAutocompleteMenu
        trigger={autocomplete.trigger}
        choices={autocomplete.choices}
        selectedIndex={autocomplete.selectedIndex}
        anchorRect={autocomplete.anchorRect}
        onSelect={autocomplete.applyChoice}
        onHoverIndex={autocomplete.setSelectedIndex}
      />
    </>
  );
};

export interface InlineLinkTextareaProps
  extends Omit<
    React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    'onChange' | 'value'
  > {
  value: string;
  onChangeValue: (nextValue: string) => void;
  appendSpace?: boolean;
  onAfterInsert?: (result: InlineLinkSelectionResult) => void;
}

export const InlineLinkTextarea: React.FC<InlineLinkTextareaProps> = ({
  value,
  onChangeValue,
  appendSpace = true,
  onAfterInsert,
  onKeyDown,
  onBlur,
  onSelect,
  disabled,
  readOnly,
  ...rest
}) => {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const autocomplete = useInlineLinkAutocomplete({
    value,
    onChange: onChangeValue,
    inputRef,
    disabled: Boolean(disabled || readOnly),
    appendSpace,
    onAfterInsert,
  });

  return (
    <>
      <textarea
        {...rest}
        ref={inputRef}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        onChange={(e) => {
          const next = e.target.value;
          onChangeValue(next);
          autocomplete.syncFromInput(next, e.target.selectionStart);
        }}
        onSelect={(e) => {
          autocomplete.syncFromInput(
            e.currentTarget.value,
            e.currentTarget.selectionStart
          );
          onSelect?.(e);
        }}
        onKeyDown={(e) => {
          if (autocomplete.handleKeyDown(e)) return;
          onKeyDown?.(e);
        }}
        onBlur={(e) => {
          if (autocomplete.pickingRef.current) return;
          autocomplete.dismiss();
          onBlur?.(e);
        }}
      />
      <InlineLinkAutocompleteMenu
        trigger={autocomplete.trigger}
        choices={autocomplete.choices}
        selectedIndex={autocomplete.selectedIndex}
        anchorRect={autocomplete.anchorRect}
        onSelect={autocomplete.applyChoice}
        onHoverIndex={autocomplete.setSelectedIndex}
      />
    </>
  );
};

