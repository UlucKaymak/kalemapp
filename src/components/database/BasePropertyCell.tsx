import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BaseOption,
  BaseOptionGroup,
  BasePropertyDef,
  BasePropertyType,
  BaseStatusGroup,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  computeOptionRenameNotePatches,
  evaluateFormula,
  evaluateRollup,
  formatNumberValue,
  getBaseSourceFolder,
  getNoteRelationRef,
  getRelationTargetCandidates,
  hasNoteNameCollision,
  isStatusOptionFinished,
  noteMatchesBase,
  renameOptionInBaseConfig,
  renameOptionInList,
  resolveRelationFolder,
  resolveRelationTargetNote,
  toStringList,
} from '@shared/baseEngine';
import {
  hasInlineLinks,
  normalizeNoteMatchKey,
  normalizeTagToken,
} from '@shared/frontmatter';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  extractClipboardFiles,
  readImageFromClipboard,
  uploadImageFileToAsset,
} from '@/lib/clipboardImage';
import { useI18n } from '@/lib/i18n';
import {
  getMemberColorStyle,
  getMemberInitials,
  resolveMemberByRef,
} from '@/lib/memberUtils';
import { DatePickerCalendar } from './DatePickerCalendar';
import { ViewportPopover } from './BaseDropdownSelect';
import {
  EditPropertyFooterButton,
  PropertyEditPopover,
} from './PropertyEditPopover';
import { slugifyPropertyKey } from './AddPropertyPopover';
import { AppIcon, getNoteFallbackIcon } from '@/components/common/AppIcon';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import { InlineLinkedText } from '@/components/common/InlineLinkedText';
import { LinkTypeIcon } from '@/components/common/LinkTypeIcon';
import {
  InlineLinkInput,
  InlineLinkTextarea,
} from '@/components/common/InlineLinkAutocomplete';
import {
  AlignLeft,
  ArrowUpRight,
  AtSign,
  Calendar,
  Check,
  CheckSquare,
  ChevronDownCircle,
  CircleUser,
  ClipboardPaste,
  Clock,
  ExternalLink,
  Flag,
  GripVertical,
  Hash,
  IdCard,
  Link2,
  List,
  Loader,
  MapPin,
  MoreHorizontal,
  MousePointerClick,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  Search,
  Sigma,
  SlidersHorizontal,
  Trash2,
  Type,
  Users,
  X,
} from 'lucide-react';

export const PropertyTypeIcon: React.FC<{
  type: BasePropertyType | 'title';
  size?: number;
  className?: string;
}> = ({ type, size = 12, className = 'shrink-0 opacity-70' }) => {
  switch (type) {
    case 'title':
      return <Type size={size} className={className} />;
    case 'text':
      return <AlignLeft size={size} className={className} />;
    case 'number':
      return <Hash size={size} className={className} />;
    case 'select':
      return <ChevronDownCircle size={size} className={className} />;
    case 'multi_select':
      return <List size={size} className={className} />;
    case 'status':
      return <Loader size={size} className={className} />;
    case 'priority':
      return <Flag size={size} className={className} />;
    case 'person':
      return <Users size={size} className={className} />;
    case 'date':
      return <Calendar size={size} className={className} />;
    case 'checkbox':
      return <CheckSquare size={size} className={className} />;
    case 'url':
      return <Link2 size={size} className={className} />;
    case 'email':
      return <AtSign size={size} className={className} />;
    case 'phone':
      return <Phone size={size} className={className} />;
    case 'files':
      return <Paperclip size={size} className={className} />;
    case 'relation':
      return <ArrowUpRight size={size} className={className} />;
    case 'rollup':
      return <Search size={size} className={className} />;
    case 'formula':
      return <Sigma size={size} className={className} />;
    case 'created_time':
      return <Clock size={size} className={className} />;
    case 'created_by':
      return <CircleUser size={size} className={className} />;
    case 'last_edited_time':
      return <Clock size={size} className={className} />;
    case 'last_edited_by':
      return <CircleUser size={size} className={className} />;
    case 'button':
      return <MousePointerClick size={size} className={className} />;
    case 'place':
      return <MapPin size={size} className={className} />;
    case 'id':
      return <IdCard size={size} className={className} />;
    case 'tags':
      return <Hash size={size} className={className} />;
  }
};

const TR_SHORT_MONTHS = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];

const EN_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatHumanDate(
  iso: string,
  isEn = false
): { label: string; isOverdue: boolean; isToday: boolean } {
  const rangeMatch = iso.trim().match(/^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/);
  if (rangeMatch) {
    const start = formatHumanDate(rangeMatch[1], isEn);
    const end = formatHumanDate(rangeMatch[2], isEn);
    if (rangeMatch[1] === rangeMatch[2]) return start;
    return {
      label: `${start.label} → ${end.label}`,
      isOverdue: end.isOverdue,
      isToday: start.isToday || end.isToday,
    };
  }
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return { label: iso, isOverdue: false, isToday: false };
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetMid = new Date(year, month, day).getTime();
  const diffDays = Math.round((targetMid - todayMid) / 86400000);

  if (diffDays === 0) return { label: isEn ? 'Today' : 'Bugün', isOverdue: false, isToday: true };
  if (diffDays === 1) return { label: isEn ? 'Tomorrow' : 'Yarın', isOverdue: false, isToday: false };
  if (diffDays === -1) return { label: isEn ? 'Yesterday' : 'Dün', isOverdue: true, isToday: false };

  const monthStr = (isEn ? EN_SHORT_MONTHS : TR_SHORT_MONTHS)[month] || '';
  const label = isEn
    ? year === now.getFullYear()
      ? `${monthStr} ${day}`
      : `${monthStr} ${day}, ${year}`
    : year === now.getFullYear()
      ? `${day} ${monthStr}`
      : `${day} ${monthStr} ${year}`;
  return { label, isOverdue: diffDays < 0, isToday: false };
}

export const BADGE_STYLES: Record<string, { bg: string; fg: string; dot: string }> = {
  terracotta: { bg: 'var(--pill-orange-bg)', fg: 'var(--pill-orange-fg)', dot: 'var(--pill-orange-dot)' },
  sage: { bg: 'var(--pill-green-bg)', fg: 'var(--pill-green-fg)', dot: 'var(--pill-green-dot)' },
  ochre: { bg: 'var(--pill-yellow-bg)', fg: 'var(--pill-yellow-fg)', dot: 'var(--pill-yellow-dot)' },
  slate: { bg: 'var(--pill-gray-bg)', fg: 'var(--pill-gray-fg)', dot: 'var(--pill-gray-dot)' },
  blue: { bg: 'var(--pill-blue-bg)', fg: 'var(--pill-blue-fg)', dot: 'var(--pill-blue-dot)' },
  plum: { bg: 'var(--pill-purple-bg)', fg: 'var(--pill-purple-fg)', dot: 'var(--pill-purple-dot)' },
  crimson: { bg: 'var(--pill-red-bg)', fg: 'var(--pill-red-fg)', dot: 'var(--pill-red-dot)' },
  brown: { bg: 'var(--pill-brown-bg)', fg: 'var(--pill-brown-fg)', dot: 'var(--pill-brown-dot)' },
  pink: { bg: 'var(--pill-pink-bg)', fg: 'var(--pill-pink-fg)', dot: 'var(--pill-pink-dot)' },
};

const PALETTE_SWATCHES = [
  { key: 'slate', label: 'Gri', enLabel: 'Gray' },
  { key: 'brown', label: 'Kahve', enLabel: 'Brown' },
  { key: 'terracotta', label: 'Turuncu', enLabel: 'Orange' },
  { key: 'ochre', label: 'Sarı', enLabel: 'Yellow' },
  { key: 'sage', label: 'Yeşil', enLabel: 'Green' },
  { key: 'blue', label: 'Mavi', enLabel: 'Blue' },
  { key: 'plum', label: 'Mor', enLabel: 'Purple' },
  { key: 'pink', label: 'Pembe', enLabel: 'Pink' },
  { key: 'crimson', label: 'Kırmızı', enLabel: 'Red' },
];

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
  if (
    opt.group === 'not_started' ||
    opt.group === 'in_progress' ||
    opt.group === 'finished'
  ) {
    return opt.group;
  }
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

const COLOR_CYCLE = ['blue', 'ochre', 'slate', 'crimson', 'plum', 'terracotta', 'sage', 'pink', 'brown'];

export function getOptionColorKey(
  options: BaseOption[] | undefined,
  value: string
): string {
  const clean = value.replace(/^#/, '');
  const found =
    options?.find((o) => o.value === value || o.value === clean) ??
    options?.find(
      (o) => o.value.replace(/^#/, '').toLowerCase() === clean.toLowerCase()
    );
  if (found && BADGE_STYLES[found.color]) return found.color;
  const hashSrc = clean.toLowerCase();
  let hash = 0;
  for (let i = 0; i < hashSrc.length; i++) {
    hash = (hash * 31 + hashSrc.charCodeAt(i)) | 0;
  }
  return COLOR_CYCLE[Math.abs(hash) % COLOR_CYCLE.length];
}

export function getOptionColors(
  options: BaseOption[] | undefined,
  value: string
): { bg: string; fg: string; dot: string } {
  return BADGE_STYLES[getOptionColorKey(options, value)];
}

interface FloatingPopoverProps {
  anchorEl: HTMLElement | null;
  width?: number;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Renders Kalem-style floating cell menus in a viewport-measured portal so they
 * NEVER get clipped by table scroll containers or screen bottom/right edges.
 */
const FloatingPopover: React.FC<FloatingPopoverProps> = ({
  anchorEl,
  width = 216,
  onClose,
  children,
}) => (
  <ViewportPopover
    anchorEl={anchorEl}
    width={width}
    zIndex={130}
    onClose={onClose}
    className="p-1"
  >
    {children}
  </ViewportPopover>
);

/** Expressive semantic pill (Notion-calibrated rounded-full Status pill + crisp tag for Select/Priority) */
export const TagPill: React.FC<{
  label: string;
  colors?: { bg: string; fg: string; dot: string } | null;
  pill?: boolean;
  onRemove?: () => void;
}> = ({ label, colors, pill = false, onRemove }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  return (
    <span
      style={
        colors
          ? { backgroundColor: colors.bg, color: colors.fg }
          : undefined
      }
      className={`inline-flex items-center gap-1.5 max-w-full overflow-hidden text-[12px] font-medium whitespace-nowrap leading-[1.35] ${
        pill ? 'px-2.5 py-[2px] rounded-full' : 'px-2 py-[2px] rounded-[4px]'
      } ${
        colors
          ? ''
          : 'border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)]'
      }`}
    >
      {pill && colors && (
        <span
          className="w-[7px] h-[7px] rounded-full shrink-0"
          style={{ backgroundColor: colors.dot }}
        />
      )}
      {hasInlineLinks(label) ? (
        <InlineLinkedText text={label} iconSize={11} />
      ) : (
        <span className="truncate">{label}</span>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="opacity-60 hover:opacity-100 cursor-pointer outline-none -mr-0.5"
          title={isEn ? 'Remove' : 'Kaldır'}
        >
          <X size={10} />
        </button>
      )}
    </span>
  );
};

const InlineLinkedTextCell: React.FC<{
  value: string;
  wrap?: boolean;
  compact?: boolean;
  onCommit: (nextValue: string | null) => void;
}> = ({ value, wrap = false, compact = false, onCommit }) => {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  if (compact) {
    if (!value) return null;
    return (
      <span className="text-[11.5px] text-[var(--text-secondary)] truncate max-w-[160px] inline-block align-middle">
        <InlineLinkedText text={value} iconSize={11} />
      </span>
    );
  }

  if (!focused && hasInlineLinks(draft)) {
    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          setFocused(true);
        }}
        className={`w-full min-w-[80px] min-h-[24px] px-1 py-0.5 rounded text-xs text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-text transition ${
          wrap ? 'whitespace-pre-wrap break-words leading-snug' : 'truncate'
        }`}
      >
        <InlineLinkedText text={draft} iconSize={12} />
      </div>
    );
  }

  if (wrap) {
    const estRows = Math.min(5, Math.max(1, Math.ceil((draft.length || 1) / 28)));
    return (
      <InlineLinkTextarea
        autoFocus={focused}
        value={draft}
        onChangeValue={setDraft}
        rows={estRows}
        onFocus={() => setFocused(true)}
        onClick={(e) => e.stopPropagation()}
        onBlur={() => {
          setFocused(false);
          if (draft !== value) {
            onCommit(draft || null);
          }
        }}
        placeholder=""
        className="bg-transparent text-xs text-[var(--text-primary)] outline-none w-full min-w-[80px] py-0.5 px-1 rounded focus:bg-[var(--vsc-elevated)] whitespace-pre-wrap break-words resize-none leading-snug"
      />
    );
  }

  return (
    <InlineLinkInput
      autoFocus={focused}
      type="text"
      value={draft}
      onChangeValue={setDraft}
      onFocus={() => setFocused(true)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          setFocused(false);
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        setFocused(false);
        if (draft !== value) {
          onCommit(draft || null);
        }
      }}
      placeholder=""
      className="bg-transparent text-xs text-[var(--text-primary)] outline-none w-full min-w-[80px] min-h-[24px] px-1 rounded focus:bg-[var(--vsc-elevated)]"
    />
  );
};

const OptionEditDrawer: React.FC<{
  option: BaseOption;
  onRename: (newValue: string) => void;
  onRecolor: (color: string) => void;
  onDelete: () => void;
  onClose: () => void;
}> = ({ option, onRename, onRecolor, onDelete, onClose }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [nameDraft, setNameDraft] = useState(option.value);

  useEffect(() => {
    setNameDraft(option.value);
  }, [option.value]);

  const commitRename = () => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== option.value) {
      onRename(trimmed);
    } else {
      setNameDraft(option.value);
      onClose();
    }
  };

  return (
    <div
      className="px-2 py-1.5 mb-1 mx-1 rounded-md bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] space-y-1.5"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1">
        <InlineLinkInput
          autoFocus
          type="text"
          appendSpace={false}
          value={nameDraft}
          onChangeValue={setNameDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              commitRename();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }
          }}
          placeholder={isEn ? 'Option name...' : 'Seçenek adı...'}
          className="flex-1 min-w-0 px-1.5 py-1 rounded border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none"
        />
        <button
          type="button"
          onClick={commitRename}
          disabled={!nameDraft.trim() || nameDraft.trim() === option.value}
          className="p-1 rounded bg-[var(--accent-soft)] text-[var(--accent)] hover:brightness-95 disabled:opacity-35 disabled:cursor-default cursor-pointer outline-none shrink-0"
          title={isEn ? 'Save name' : 'Adı kaydet'}
        >
          <Check size={11} />
        </button>
      </div>

      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 flex-wrap">
          {PALETTE_SWATCHES.map((sw) => (
            <button
              key={sw.key}
              type="button"
              title={isEn ? sw.enLabel : sw.label}
              onClick={() => onRecolor(sw.key)}
              style={{
                backgroundColor: BADGE_STYLES[sw.key].bg,
              }}
              className={`w-4 h-4 rounded-full cursor-pointer border ${
                option.color === sw.key
                  ? 'border-[var(--text-primary)] scale-110'
                  : 'border-transparent hover:scale-110'
              } transition`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={onDelete}
          className="p-1 rounded hover:bg-[var(--crimson-soft)] text-[var(--crimson)] cursor-pointer outline-none"
          title={isEn ? 'Delete option' : 'Seçeneği sil'}
        >
          <Trash2 size={11} />
        </button>
      </div>
    </div>
  );
};

/**
 * Kalem-style Options manager for Property Edit popovers (Column Header, PropertyEditPopover & PropertiesBar):
 * drag-to-reorder options, inline rename (propagates to notes), direct color palette picker, delete, and add.
 */
export const PropertyOptionsEditor: React.FC<{
  prop: BasePropertyDef;
  onRenameOption: (
    oldValue: string,
    newValue: string,
    nextOptions: BaseOption[]
  ) => void;
  onUpdateOptions: (nextOptions: BaseOption[]) => void;
  onUpdateOptionGroups?: (nextGroups: BaseOptionGroup[]) => void;
}> = ({ prop, onRenameOption, onUpdateOptions, onUpdateOptionGroups }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const isStatus = prop.type === 'status';
  const canGroup =
    prop.type === 'status' ||
    prop.type === 'select' ||
    prop.type === 'multi_select';
  const effectiveOptions =
    isStatus && (!prop.options || prop.options.length === 0)
      ? DEFAULT_STATUS_OPTIONS
      : prop.options || [];

  const groups: BaseOptionGroup[] = isStatus
    ? prop.optionGroups && prop.optionGroups.length > 0
      ? prop.optionGroups
      : STATUS_GROUPS.map((g) => ({
          id: g.id,
          label: g.label,
          color: g.defaultColor,
        }))
    : prop.optionGroups || [];

  const [newOptDraft, setNewOptDraft] = useState('');
  const [newGroupDraft, setNewGroupDraft] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [colorPickerIdx, setColorPickerIdx] = useState<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const commitRename = (opt: BaseOption) => {
    const nextDraft =
      prop.type === 'tags' ? normalizeTagToken(renameDraft) : renameDraft;
    const { nextOptions, newValue, renamed } = renameOptionInList(
      effectiveOptions,
      opt.value,
      nextDraft
    );
    setEditingIdx(null);
    if (renamed) {
      onRenameOption(opt.value, newValue, nextOptions);
    }
  };

  const addNewOption = () => {
    const trimmed =
      prop.type === 'tags'
        ? normalizeTagToken(newOptDraft)
        : newOptDraft.trim();
    if (!trimmed) return;
    if (effectiveOptions.some((o) => o.value.toLowerCase() === trimmed.toLowerCase())) {
      setNewOptDraft('');
      return;
    }
    const color =
      prop.type === 'tags'
        ? getOptionColorKey(effectiveOptions, trimmed)
        : COLOR_CYCLE[effectiveOptions.length % COLOR_CYCLE.length];
    const nextOpt: BaseOption = isStatus
      ? { value: trimmed, color, group: 'in_progress' }
      : { value: trimmed, color };
    onUpdateOptions([...effectiveOptions, nextOpt]);
    setNewOptDraft('');
  };

  const setOptionColor = (opt: BaseOption, nextColor: string) => {
    onUpdateOptions(
      effectiveOptions.map((o) =>
        o.value === opt.value ? { ...o, color: nextColor } : o
      )
    );
    setColorPickerIdx(null);
  };

  const reorderOptionByIndex = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0) return;
    const next = [...effectiveOptions];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onUpdateOptions(next);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {isEn ? 'Options' : 'Seçenekler'}
        </span>
        {effectiveOptions.length > 1 && (
          <span className="text-[10px] text-[var(--text-muted)]/75">
            {isEn ? 'Drag to reorder' : 'Sıralamak için sürükle'}
          </span>
        )}
      </div>

      <div className="max-h-64 overflow-y-auto space-y-1 pr-0.5">
        {effectiveOptions.map((opt, idx) => {
          const style = BADGE_STYLES[opt.color] || BADGE_STYLES.slate;
          const isEditing = editingIdx === idx;
          const isColorOpen = colorPickerIdx === idx;
          const isDropTarget = overIdx === idx && dragIdx !== null && dragIdx !== idx;
          return (
            <div key={`${opt.value}-${idx}`} className="space-y-1">
              <div
                draggable={!isEditing}
                onDragStart={(e) => {
                  if (isEditing) {
                    e.preventDefault();
                    return;
                  }
                  setDragIdx(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragOver={(e) => {
                  if (dragIdx === null || dragIdx === idx) return;
                  e.preventDefault();
                  setOverIdx(idx);
                }}
                onDragLeave={() => {
                  setOverIdx((curr) => (curr === idx ? null : curr));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIdx !== null && dragIdx !== idx) {
                    reorderOptionByIndex(dragIdx, idx);
                  }
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md hover:bg-[var(--vsc-hover)]/75 group/optrow transition ${
                  dragIdx === idx ? 'opacity-40' : ''
                } ${
                  isDropTarget
                    ? 'border-t-2 border-t-[var(--accent)]'
                    : 'border-t-2 border-t-transparent'
                }`}
              >
                <span className="text-[var(--text-muted)]/55 group-hover/optrow:text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0">
                  <GripVertical size={11} />
                </span>
                <button
                  type="button"
                  onClick={() => setColorPickerIdx((curr) => (curr === idx ? null : idx))}
                  style={{ backgroundColor: style.dot }}
                  className={`w-2.5 h-2.5 rounded-full shrink-0 cursor-pointer transition hover:scale-125 outline-none ${
                    isColorOpen ? 'ring-2 ring-offset-1 ring-offset-[var(--vsc-elevated)] ring-[var(--accent)]' : ''
                  }`}
                />
                {isEditing ? (
                  <InlineLinkInput
                    autoFocus
                    type="text"
                    appendSpace={false}
                    value={renameDraft}
                    onChangeValue={setRenameDraft}
                    onBlur={() => commitRename(opt)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        commitRename(opt);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingIdx(null);
                      }
                    }}
                    className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setColorPickerIdx(null);
                      setEditingIdx(idx);
                      setRenameDraft(opt.value);
                    }}
                    className="flex-1 min-w-0 overflow-hidden text-left py-0.5 cursor-text outline-none flex items-center"
                  >
                    <TagPill label={opt.value} colors={style} pill={isStatus} />
                  </button>
                )}
                {canGroup && groups.length > 0 && (
                  <select
                    value={opt.group || ''}
                    onChange={(e) => {
                      const nextGroup = e.target.value || undefined;
                      onUpdateOptions(
                        effectiveOptions.map((o) =>
                          o.value === opt.value ? { ...o, group: nextGroup } : o
                        )
                      );
                    }}
                    title={isEn ? 'Assign group' : 'Grup ata'}
                    className="shrink-0 max-w-[104px] px-1.5 py-0.5 rounded-md border border-transparent hover:border-[var(--vsc-border)] bg-transparent hover:bg-[var(--vsc-sidebar-bg)] text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] outline-none cursor-pointer transition"
                  >
                    {!isStatus && (
                      <option value="">{isEn ? 'No group' : 'Grupsuz'}</option>
                    )}
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (colorPickerIdx === idx) setColorPickerIdx(null);
                    onUpdateOptions(
                      effectiveOptions.filter((o) => o.value !== opt.value)
                    );
                  }}
                  className="opacity-0 group-hover/optrow:opacity-70 hover:!opacity-100 p-1 rounded hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none shrink-0 transition"
                >
                  <Trash2 size={11} />
                </button>
              </div>

              {isColorOpen && (
                <div className="flex items-center flex-wrap gap-1.5 px-2 py-1.5 ml-4 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]">
                  {PALETTE_SWATCHES.map((swatch) => {
                    const swStyle = BADGE_STYLES[swatch.key] || BADGE_STYLES.slate;
                    const active = opt.color === swatch.key;
                    return (
                      <button
                        key={swatch.key}
                        type="button"
                        onClick={() => setOptionColor(opt, swatch.key)}
                        style={{ backgroundColor: swStyle.bg, borderColor: swStyle.dot }}
                        className={`w-4 h-4 rounded-full border cursor-pointer transition hover:scale-110 outline-none flex items-center justify-center ${
                          active ? 'ring-1 ring-offset-1 ring-offset-[var(--vsc-sidebar-bg)] ring-[var(--text-primary)]' : ''
                        }`}
                      >
                        {active && <Check size={9} style={{ color: swStyle.fg }} strokeWidth={3} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-1 pt-1">
        <input
          type="text"
          value={newOptDraft}
          onChange={(e) => setNewOptDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              addNewOption();
            }
          }}
          placeholder={isEn ? '+ Add option...' : '+ Seçenek ekle...'}
          className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-transparent hover:bg-[var(--vsc-hover)]/60 focus:border-[var(--accent)]/70 focus:bg-[var(--vsc-editor-bg)] bg-[var(--vsc-sidebar-bg)]/55 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
        />
        {newOptDraft.trim() && (
          <button
            type="button"
            onClick={addNewOption}
            className="p-1 rounded bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer outline-none shrink-0"
          >
            <Plus size={11} />
          </button>
        )}
      </div>

      {canGroup && onUpdateOptionGroups && (
        <div className="pt-1.5 mt-1 border-t border-[var(--vsc-border)]/70 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {isEn ? 'Groups' : 'Gruplar'}
            </span>
            {!isStatus && groups.length === 0 && (
              <button
                type="button"
                onClick={() =>
                  onUpdateOptionGroups([
                    { id: 'not_started', label: isEn ? 'Not started' : 'Başlanmadı', color: 'slate' },
                    { id: 'in_progress', label: isEn ? 'In progress' : 'Devam ediyor', color: 'blue' },
                    { id: 'finished', label: isEn ? 'Done' : 'Tamamlandı', color: 'sage' },
                  ])
                }
                className="text-[10px] text-[var(--accent)] hover:underline cursor-pointer outline-none"
              >
                {isEn ? '+ Status presets' : '+ Durum şablonu'}
              </button>
            )}
          </div>
          {groups.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {groups.map((g) => (
                <span
                  key={g.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--vsc-sidebar-bg)] text-[10.5px] font-medium text-[var(--text-secondary)]"
                >
                  <span>{g.label}</span>
                  {!isStatus && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateOptionGroups(groups.filter((x) => x.id !== g.id));
                        onUpdateOptions(
                          effectiveOptions.map((o) =>
                            o.group === g.id ? { ...o, group: undefined } : o
                          )
                        );
                      }}
                      className="text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none"
                    >
                      <X size={9} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={newGroupDraft}
              onChange={(e) => setNewGroupDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newGroupDraft.trim()) {
                  e.preventDefault();
                  e.stopPropagation();
                  const label = newGroupDraft.trim();
                  const id = label
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '_')
                    .replace(/^_|_$/g, '') || `grp_${Date.now()}`;
                  if (!groups.some((g) => g.id === id || g.label.toLowerCase() === label.toLowerCase())) {
                    onUpdateOptionGroups([...groups, { id, label }]);
                  }
                  setNewGroupDraft('');
                }
              }}
              placeholder={isEn ? '+ Add group...' : '+ Grup ekle...'}
              className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-transparent hover:bg-[var(--vsc-hover)]/60 focus:border-[var(--accent)]/70 focus:bg-[var(--vsc-editor-bg)] bg-[var(--vsc-sidebar-bg)]/55 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
            />
            {newGroupDraft.trim() && (
              <button
                type="button"
                onClick={() => {
                  const label = newGroupDraft.trim();
                  const id = label
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '_')
                    .replace(/^_|_$/g, '') || `grp_${Date.now()}`;
                  if (!groups.some((g) => g.id === id || g.label.toLowerCase() === label.toLowerCase())) {
                    onUpdateOptionGroups([...groups, { id, label }]);
                  }
                  setNewGroupDraft('');
                }}
                className="p-1 rounded bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer outline-none shrink-0"
              >
                <Plus size={11} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface BasePropertyCellProps {
  note: NoteSummary;
  prop: BasePropertyDef;
  allNotes: NoteSummary[];
  compact?: boolean;
  suppressContextMenu?: boolean;
  hideInlineEditButton?: boolean;
  onUpdate: (patch: Partial<NoteFrontmatter>) => void;
  onAddOption?: (propKey: string, option: BaseOption) => void;
  onUpdateOptions?: (propKey: string, nextOptions: BaseOption[]) => void;
  onRenameOption?: (
    propKey: string,
    oldValue: string,
    newValue: string,
    nextOptions: BaseOption[]
  ) => void;
  onEditProperty?: (prop: BasePropertyDef, anchorEl: HTMLElement | null) => void;
  onOpenNote?: (noteId: string, e?: React.MouseEvent) => void;
}

const POPOVER_PROP_TYPES = new Set<BasePropertyType>([
  'select',
  'status',
  'priority',
  'multi_select',
  'tags',
  'relation',
  'person',
  'date',
]);

export const BasePropertyCell: React.FC<BasePropertyCellProps> = ({
  note,
  prop,
  allNotes,
  compact = false,
  suppressContextMenu = false,
  hideInlineEditButton = true,
  onUpdate,
  onAddOption,
  onUpdateOptions,
  onRenameOption,
  onEditProperty,
  onOpenNote,
}) => {
  const {
    bases,
    members,
    pickAssetFile,
    saveAsset,
    openAsset,
    resolveAssetUrl,
    onOpenMembers,
    onOpenMemberPage,
    onCreateRecord,
    onUpdateNoteFrontmatter,
    onUpdateBaseConfig,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [draftInput, setDraftInput] = useState('');
  const [newStatusGroup, setNewStatusGroup] = useState<BaseStatusGroup>('in_progress');
  const [editingNumber, setEditingNumber] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);
  const numberCancelRef = useRef(false);
  const urlCancelRef = useRef(false);
  const [dragOptVal, setDragOptVal] = useState<string | null>(null);
  const [overOptVal, setOverOptVal] = useState<string | null>(null);
  const [overStatusGroup, setOverStatusGroup] = useState<BaseStatusGroup | null>(null);
  const [editingOptVal, setEditingOptVal] = useState<string | null>(null);
  const [localEditPropAnchor, setLocalEditPropAnchor] = useState<{
    el: HTMLElement | null;
    rect?: { top: number; bottom: number; left: number; right: number };
  } | null>(null);

  const triggerRef = useRef<HTMLElement | null>(null);
  const cellWrapperRef = useRef<HTMLDivElement | null>(null);
  const closePopover = useCallback(() => {
    setPopoverOpen(false);
    setDraftInput('');
    setEditingOptVal(null);
    setDragOptVal(null);
    setOverOptVal(null);
    setOverStatusGroup(null);
  }, []);

  const ownerBase = bases.find(
    (b) => noteMatchesBase(note, b) && b.properties.some((p) => p.key === prop.key)
  );
  const canEditProperty = Boolean(onEditProperty || ownerBase);

  const openEditProperty = (
    anchorEl?: HTMLElement | null,
    mouseEvent?: React.MouseEvent
  ) => {
    closePopover();
    const resolvedAnchor = anchorEl || triggerRef.current || cellWrapperRef.current;
    if (onEditProperty) {
      onEditProperty(prop, resolvedAnchor);
      return;
    }
    if (ownerBase) {
      setLocalEditPropAnchor({
        el: resolvedAnchor,
        rect: mouseEvent
          ? {
              top: mouseEvent.clientY,
              bottom: mouseEvent.clientY + 4,
              left: mouseEvent.clientX,
              right: mouseEvent.clientX + 4,
            }
          : undefined,
      });
    }
  };

  const reorderOption = (options: BaseOption[], fromVal: string, toVal: string) => {
    if (!onUpdateOptions || fromVal === toVal) return;
    const fromIdx = options.findIndex((o) => o.value === fromVal);
    const toIdx = options.findIndex((o) => o.value === toVal);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...options];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onUpdateOptions(prop.key, next);
  };

  const moveStatusOption = (
    options: BaseOption[],
    fromVal: string,
    targetGroup: BaseStatusGroup,
    targetVal?: string
  ) => {
    if (!onUpdateOptions) return;
    const fromIdx = options.findIndex((o) => o.value === fromVal);
    if (fromIdx === -1) return;
    const next = [...options];
    const [rawMoved] = next.splice(fromIdx, 1);
    const moved: BaseOption = { ...rawMoved, group: targetGroup };

    if (targetVal && targetVal !== fromVal) {
      const toIdx = next.findIndex((o) => o.value === targetVal);
      if (toIdx !== -1) {
        next.splice(toIdx, 0, moved);
        onUpdateOptions(prop.key, next);
        return;
      }
    }

    // Append after the last item in targetGroup (or at end)
    let insertAt = next.length;
    for (let i = next.length - 1; i >= 0; i--) {
      if (inferStatusGroup(next[i]) === targetGroup) {
        insertAt = i + 1;
        break;
      }
    }
    next.splice(insertAt, 0, moved);
    onUpdateOptions(prop.key, next);
  };

  const recolorOption = (options: BaseOption[], optVal: string, color: string) => {
    if (!onUpdateOptions) return;
    const baseOpts = prop.options || options;
    const matches = (o: BaseOption) =>
      prop.type === 'tags'
        ? o.value.toLowerCase() === optVal.toLowerCase()
        : o.value === optVal;
    const exists = baseOpts.some(matches);
    const next = exists
      ? baseOpts.map((o) => (matches(o) ? { ...o, color } : o))
      : [...baseOpts, { value: optVal, color }];
    onUpdateOptions(prop.key, next);
    setEditingOptVal(null);
  };

  const deleteOption = (options: BaseOption[], optVal: string) => {
    if (!onUpdateOptions) return;
    const baseOpts = prop.options || options;
    onUpdateOptions(
      prop.key,
      baseOpts.filter((o) =>
        prop.type === 'tags'
          ? o.value.toLowerCase() !== optVal.toLowerCase()
          : o.value !== optVal
      )
    );
    setEditingOptVal(null);
  };

  const renameOption = (options: BaseOption[], oldVal: string, newVal: string) => {
    const baseOpts = prop.options || options;
    const cleanedNew = prop.type === 'tags' ? normalizeTagToken(newVal) : newVal;
    const inBase = baseOpts.some((o) =>
      prop.type === 'tags'
        ? o.value.toLowerCase() === oldVal.toLowerCase()
        : o.value === oldVal
    );
    const sourceOpts = inBase
      ? baseOpts
      : [...baseOpts, { value: oldVal, color: getOptionColorKey(baseOpts, oldVal) }];
    const { nextOptions, newValue, renamed } = renameOptionInList(
      sourceOpts,
      oldVal,
      cleanedNew
    );
    setEditingOptVal(null);
    if (!renamed) return;

    if (onRenameOption) {
      onRenameOption(prop.key, oldVal, newValue, nextOptions);
      return;
    }

    const ownerBase = bases.find(
      (b) =>
        noteMatchesBase(note, b) && b.properties.some((p) => p.key === prop.key)
    );
    if (ownerBase) {
      const nextBase = renameOptionInBaseConfig(
        ownerBase,
        prop.key,
        nextOptions,
        oldVal,
        newValue
      );
      void onUpdateBaseConfig(nextBase);
      const affectedNotes = allNotes.filter((n) => noteMatchesBase(n, ownerBase));
      const patches = computeOptionRenameNotePatches(
        affectedNotes,
        prop.key,
        prop.type,
        oldVal,
        newValue
      );
      for (const { noteId, patch } of patches) {
        void onUpdateNoteFrontmatter(noteId, patch);
      }
      return;
    }

    onUpdateOptions?.(prop.key, nextOptions);
    const selfPatches = computeOptionRenameNotePatches(
      [note],
      prop.key,
      prop.type,
      oldVal,
      newValue
    );
    if (selfPatches[0]) {
      onUpdate(selfPatches[0].patch);
    }
  };

  const rawVal = note.frontmatter[prop.key];

  const renderCellBody = (): React.ReactNode => {
  // ---------- CHECKBOX ----------
  if (prop.type === 'checkbox') {
    const checked = Boolean(rawVal);
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={(e) => {
          e.stopPropagation();
          onUpdate({ [prop.key]: !checked });
        }}
        className={`inline-flex items-center justify-center w-4 h-4 rounded-[4.5px] border-[1.5px] transition-all duration-150 cursor-pointer outline-none active:scale-90 align-middle focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--vsc-editor-bg)] ${
          checked
            ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] hover:border-[var(--accent-hover)]'
            : 'bg-transparent border-[var(--vsc-border-strong)] text-transparent hover:border-[var(--text-secondary)] hover:bg-[var(--kalem-hover)]'
        }`}
      >
        <Check
          size={11}
          strokeWidth={3}
          className={`transition-transform duration-150 ${checked ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`}
        />
      </button>
    );
  }

  // ---------- FORMULA ----------
  if (prop.type === 'formula') {
    const computed = evaluateFormula(prop.formulaExpr, note);
    const display =
      typeof computed === 'number'
        ? formatNumberValue(computed, prop.numberFormat || 'plain')
        : String(computed || '—');

    if (
      typeof computed === 'number' &&
      (prop.numberDisplay === 'bar' || prop.numberDisplay === 'ring')
    ) {
      const target = prop.progressTarget && prop.progressTarget > 0 ? prop.progressTarget : 100;
      const ratio = Math.max(0, Math.min(1, computed / target));
      if (prop.numberDisplay === 'bar') {
        return (
          <div
            className="flex items-center gap-2 min-w-0"
            title={isEn ? `Formula: ${prop.formulaExpr || ''}` : `Formül: ${prop.formulaExpr || ''}`}
          >
            <span className="font-mono-code text-[11.5px] text-[var(--text-primary)] shrink-0">
              {display}
            </span>
            <div className="flex-1 h-1.5 rounded-full bg-[var(--vsc-subtle)] overflow-hidden min-w-[40px]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all"
                style={{ width: `${Math.round(ratio * 100)}%` }}
              />
            </div>
          </div>
        );
      }
      const r = 6;
      const circ = 2 * Math.PI * r;
      return (
        <div
          className="inline-flex items-center gap-1.5"
          title={isEn ? `Formula: ${prop.formulaExpr || ''}` : `Formül: ${prop.formulaExpr || ''}`}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" className="-rotate-90 shrink-0">
            <circle cx="8" cy="8" r={r} fill="none" stroke="var(--vsc-subtle)" strokeWidth="2.2" />
            <circle
              cx="8"
              cy="8"
              r={r}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.2"
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - ratio)}
              strokeLinecap="round"
            />
          </svg>
          <span className="font-mono-code text-[12px] text-[var(--text-primary)]">
            {display}
          </span>
        </div>
      );
    }

    return (
      <span
        className="inline-flex items-center gap-1 font-mono-code text-[12px] text-[var(--text-primary)]"
        title={isEn ? `Formula: ${prop.formulaExpr || ''}` : `Formül: ${prop.formulaExpr || ''}`}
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
            const cancelled = numberCancelRef.current;
            numberCancelRef.current = false;
            setEditingNumber(false);
            if (cancelled) return;
            const v = e.target.value.trim();
            onUpdate({ [prop.key]: v === '' ? null : Number(v) });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              numberCancelRef.current = true;
              setEditingNumber(false);
            }
          }}
          className="w-24 bg-[var(--vsc-editor-bg)] border border-[var(--accent)] rounded px-1.5 py-0.5 text-xs font-mono-code text-[var(--text-primary)] outline-none"
        />
      );
    }

    const hasNumber = rawVal !== undefined && rawVal !== null && rawVal !== '';
    const numericVal = hasNumber ? Number(rawVal) : null;
    const formattedVal = hasNumber
      ? formatNumberValue(Number(rawVal), prop.numberFormat || 'plain')
      : '';

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setEditingNumber(true);
        }}
        className="w-full text-left min-w-[48px] min-h-[24px] font-mono-code text-[12px] text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] px-1.5 py-0.5 rounded cursor-pointer transition outline-none"
      >
        {hasNumber &&
        numericVal !== null &&
        Number.isFinite(numericVal) &&
        (prop.numberDisplay === 'bar' || prop.numberDisplay === 'ring') ? (
          (() => {
            const target =
              prop.progressTarget && prop.progressTarget > 0
                ? prop.progressTarget
                : 100;
            const ratio = Math.max(0, Math.min(1, numericVal / target));
            if (prop.numberDisplay === 'bar') {
              return (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="shrink-0 text-[11.5px]">{formattedVal}</span>
                  <div className="flex-1 h-1.5 rounded-full bg-[var(--vsc-subtle)] overflow-hidden min-w-[36px]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all"
                      style={{ width: `${Math.round(ratio * 100)}%` }}
                    />
                  </div>
                </div>
              );
            }
            const r = 6;
            const circ = 2 * Math.PI * r;
            return (
              <div className="inline-flex items-center gap-1.5">
                <svg width="16" height="16" viewBox="0 0 16 16" className="-rotate-90 shrink-0">
                  <circle cx="8" cy="8" r={r} fill="none" stroke="var(--vsc-subtle)" strokeWidth="2.2" />
                  <circle
                    cx="8"
                    cy="8"
                    r={r}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2.2"
                    strokeDasharray={circ}
                    strokeDashoffset={circ * (1 - ratio)}
                    strokeLinecap="round"
                  />
                </svg>
                <span>{formattedVal}</span>
              </div>
            );
          })()
        ) : hasNumber ? (
          formattedVal
        ) : (
          <span className="text-[var(--text-muted)] opacity-0 group-hover/row:opacity-45">
            0
          </span>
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
      return <TagPill label={val} colors={colors} pill={isStatus} />;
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
          className="w-full min-h-[24px] inline-flex items-center cursor-pointer transition outline-none focus:outline-none rounded-md hover:opacity-85 text-left"
        >
          {val ? (
            <TagPill label={val} colors={colors} pill={isStatus} />
          ) : (
            <span className="px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] opacity-0 group-hover/row:opacity-55 hover:!opacity-100 rounded-md">
              {isEn ? 'Select…' : 'Seç…'}
            </span>
          )}
        </button>

        {popoverOpen && (
          <FloatingPopover anchorEl={triggerRef.current} width={236} onClose={closePopover}>
            {/* p_panel-style Compact Search / Create Bar */}
            <div className="px-3 py-1.5 border-b border-[var(--vsc-border)] flex items-center gap-1.5">
              <InlineLinkInput
                autoFocus
                type="text"
                appendSpace={false}
                value={draftInput}
                onChangeValue={setDraftInput}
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
                placeholder={isEn ? 'Search or create...' : 'Ara veya oluştur...'}
                className="flex-1 min-w-[60px] bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {val && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: null });
                    closePopover();
                  }}
                  className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
                  title={isEn ? 'Clear' : 'Temizle'}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="max-h-72 overflow-y-auto py-1">
              {(() => {
                const customGroups = !isStatus ? prop.optionGroups || [] : [];
                const activeGroups = isStatus
                  ? STATUS_GROUPS.map((g) => ({ id: g.id as string, label: g.label }))
                  : customGroups;
                const hasGroups = activeGroups.length > 0;

                const renderOptionRow = (opt: BaseOption) => {
                  const c = BADGE_STYLES[opt.color] || BADGE_STYLES.slate;
                  const isSelected = opt.value === val;
                  return (
                    <div key={opt.value} className="group/opt">
                      <div className="flex items-center hover:bg-[var(--vsc-hover)] transition">
                        <button
                          type="button"
                          onClick={() => selectOption(opt)}
                          className="flex-1 px-3 py-1.5 text-left flex items-center gap-2.5 text-xs text-[var(--text-primary)] cursor-pointer outline-none min-w-0"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: c.dot }}
                          />
                          <span className="truncate flex-1">{opt.value}</span>
                        </button>
                        <div className="flex items-center gap-1 pr-2 shrink-0">
                          {isSelected && (
                            <Check size={12} className="text-[var(--accent)]" />
                          )}
                          {onUpdateOptions && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingOptVal((curr) =>
                                  curr === opt.value ? null : opt.value
                                );
                              }}
                              className="opacity-0 group-hover/opt:opacity-70 hover:!opacity-100 p-0.5 rounded hover:bg-[var(--vsc-subtle)] text-[var(--text-muted)] cursor-pointer outline-none"
                              title={isEn ? 'Edit option' : 'Seçeneği düzenle'}
                            >
                              <MoreHorizontal size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                      {editingOptVal === opt.value && onUpdateOptions && (
                        <div className="px-2 pb-1">
                          <OptionEditDrawer
                            option={opt}
                            onRename={(newVal) =>
                              renameOption(effectiveOptions, opt.value, newVal)
                            }
                            onRecolor={(color) =>
                              recolorOption(effectiveOptions, opt.value, color)
                            }
                            onDelete={() => deleteOption(effectiveOptions, opt.value)}
                            onClose={() => setEditingOptVal(null)}
                          />
                        </div>
                      )}
                    </div>
                  );
                };

                if (hasGroups) {
                  const groupedSections = activeGroups.map((grp) => ({
                    ...grp,
                    opts: filteredOptions.filter((o) =>
                      isStatus ? inferStatusGroup(o) === grp.id : o.group === grp.id
                    ),
                  }));
                  const ungrouped = isStatus
                    ? []
                    : filteredOptions.filter(
                        (o) => !o.group || !activeGroups.some((g) => g.id === o.group)
                      );
                  return (
                    <>
                      {groupedSections.map((sec, idx) => {
                        if (sec.opts.length === 0) return null;
                        return (
                          <div
                            key={sec.id}
                            className={
                              idx > 0 ? 'mt-1 pt-1 border-t border-[var(--vsc-border)]' : ''
                            }
                          >
                            <div className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                              {sec.label}
                            </div>
                            {sec.opts.map(renderOptionRow)}
                          </div>
                        );
                      })}
                      {ungrouped.length > 0 && (
                        <div
                          className={
                            groupedSections.some((s) => s.opts.length > 0)
                              ? 'mt-1 pt-1 border-t border-[var(--vsc-border)]'
                              : ''
                          }
                        >
                          {ungrouped.map(renderOptionRow)}
                        </div>
                      )}
                    </>
                  );
                }

                return filteredOptions.map(renderOptionRow);
              })()}

              {q && !exactExists && onAddOption && (
                <div className="pt-1.5 px-1 border-t border-[var(--vsc-border)] space-y-1.5">
                  {isStatus && (
                    <div className="px-1 flex items-center gap-1">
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
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer outline-none"
                  >
                    <Plus size={12} />
                    <span>{isEn ? 'Create:' : 'Oluştur:'}</span>
                    <TagPill
                      label={draftInput.trim()}
                      colors={BADGE_STYLES[COLOR_CYCLE[effectiveOptions.length % COLOR_CYCLE.length]]}
                      pill={isStatus}
                    />
                  </button>
                </div>
              )}
            </div>
            {canEditProperty && (
              <EditPropertyFooterButton
                onClick={(e) => openEditProperty(triggerRef.current || e.currentTarget)}
              />
            )}
          </FloatingPopover>
        )}
      </div>
    );
  }

  // ---------- MULTI-SELECT & TAGS ----------
  if (prop.type === 'multi_select' || prop.type === 'tags') {
    const isTags = prop.type === 'tags';
    const updateKey = isTags ? 'tags' : prop.key;
    const selected = isTags ? note.tags : toStringList(rawVal);
    const formatItemLabel = (item: string) =>
      isTags ? (hasInlineLinks(item) ? item : `#${item}`) : item;
    const isItemSelected = (val: string) =>
      isTags
        ? selected.some((v) => v.toLowerCase() === val.toLowerCase())
        : selected.includes(val);

    if (compact) {
      if (selected.length === 0) return null;
      return (
        <div className="flex items-center flex-wrap gap-1">
          {selected.slice(0, 3).map((item) => {
            const c = getOptionColors(prop.options, item);
            return (
              <TagPill
                key={item}
                label={formatItemLabel(item)}
                colors={c}
              />
            );
          })}
        </div>
      );
    }

    const toggleItem = (val: string) => {
      const next = isItemSelected(val)
        ? selected.filter((v) =>
            isTags ? v.toLowerCase() !== val.toLowerCase() : v !== val
          )
        : [...selected, val];
      onUpdate({ [updateKey]: next });
    };

    const effectiveMultiOptions: BaseOption[] = (() => {
      const baseOpts = prop.options || [];
      if (!isTags) return baseOpts;
      const merged = [...baseOpts];
      const seen = new Set(baseOpts.map((o) => o.value.toLowerCase()));
      for (const n of allNotes) {
        for (const t of n.tags || []) {
          const clean = normalizeTagToken(t);
          if (!clean) continue;
          const lower = clean.toLowerCase();
          if (!seen.has(lower)) {
            seen.add(lower);
            merged.push({
              value: clean,
              color: getOptionColorKey(baseOpts, clean),
            });
          }
        }
      }
      return merged;
    })();

    const q = (isTags ? draftInput.replace(/^#/, '') : draftInput).trim().toLowerCase();
    const filteredOptions = effectiveMultiOptions.filter(
      (o) => !q || o.value.toLowerCase().includes(q)
    );
    const exactExists = effectiveMultiOptions.some(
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
          className="w-full flex items-center flex-wrap gap-1 min-h-[24px] text-left rounded-md py-0.5 hover:opacity-90 cursor-pointer outline-none focus:outline-none"
        >
          {selected.length === 0 ? (
            <span className="text-[11px] text-[var(--text-muted)] opacity-0 group-hover/row:opacity-55 hover:!opacity-100 px-1 py-0.5 rounded-md">
              {isEn ? 'Select…' : 'Seç…'}
            </span>
          ) : (
            selected.map((item) => {
              const c = getOptionColors(prop.options, item);
              return (
                <TagPill
                  key={item}
                  label={formatItemLabel(item)}
                  colors={c}
                />
              );
            })
          )}
        </button>

        {popoverOpen && (
          <FloatingPopover anchorEl={triggerRef.current} width={236} onClose={closePopover}>
            <div className="px-3 py-1.5 border-b border-[var(--vsc-border)] flex items-center gap-1.5">
              <InlineLinkInput
                autoFocus
                type="text"
                appendSpace={false}
                value={draftInput}
                onChangeValue={setDraftInput}
                onKeyDown={(e) => {
                  if (e.key === 'Backspace' && !draftInput && selected.length > 0) {
                    toggleItem(selected[selected.length - 1]);
                  }
                  if (e.key === 'Enter' && draftInput.trim()) {
                    const clean = isTags
                      ? normalizeTagToken(draftInput)
                      : draftInput.trim();
                    if (!clean) return;
                    if (onAddOption) {
                      const color = isTags
                        ? getOptionColorKey(prop.options, clean)
                        : COLOR_CYCLE[(prop.options?.length || 0) % COLOR_CYCLE.length];
                      onAddOption(prop.key, { value: clean, color });
                    }
                    if (!isItemSelected(clean)) {
                      onUpdate({ [updateKey]: [...selected, clean] });
                    }
                    setDraftInput('');
                  }
                }}
                placeholder={isEn ? 'Search or create...' : 'Ara veya oluştur...'}
                className="flex-1 min-w-[60px] bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {selected.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ [updateKey]: [] });
                  }}
                  className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
                  title={isEn ? 'Clear all' : 'Tümünü temizle'}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="max-h-72 overflow-y-auto py-1">
              {(() => {
                const customGroups =
                  prop.type === 'multi_select' ? prop.optionGroups || [] : [];
                const renderMultiOptRow = (opt: BaseOption) => {
                  const active = isItemSelected(opt.value);
                  const c = BADGE_STYLES[opt.color] || getOptionColors(prop.options, opt.value);
                  return (
                    <div key={opt.value} className="group/opt">
                      <div className="flex items-center hover:bg-[var(--vsc-hover)] transition">
                        <button
                          type="button"
                          onClick={() => toggleItem(opt.value)}
                          className="flex-1 px-3 py-1.5 text-left flex items-center gap-2.5 text-xs text-[var(--text-primary)] cursor-pointer outline-none min-w-0"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: c.dot }}
                          />
                          <span className="truncate flex-1">{formatItemLabel(opt.value)}</span>
                        </button>
                        <div className="flex items-center gap-1 pr-2 shrink-0">
                          {active && <Check size={12} className="text-[var(--accent)]" />}
                          {onUpdateOptions && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingOptVal((curr) =>
                                  curr === opt.value ? null : opt.value
                                );
                              }}
                              className="opacity-0 group-hover/opt:opacity-70 hover:!opacity-100 p-0.5 rounded hover:bg-[var(--vsc-subtle)] text-[var(--text-muted)] cursor-pointer outline-none"
                              title={isEn ? 'Edit option' : 'Seçeneği düzenle'}
                            >
                              <MoreHorizontal size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                      {editingOptVal === opt.value &&
                        onUpdateOptions && (
                          <div className="px-2 pb-1">
                            <OptionEditDrawer
                              option={opt}
                              onRename={(newVal) =>
                                renameOption(prop.options || [], opt.value, newVal)
                              }
                              onRecolor={(color) =>
                                recolorOption(prop.options || [], opt.value, color)
                              }
                              onDelete={() => deleteOption(prop.options || [], opt.value)}
                              onClose={() => setEditingOptVal(null)}
                            />
                          </div>
                        )}
                    </div>
                  );
                };

                if (customGroups.length > 0) {
                  const sections = customGroups.map((g) => ({
                    ...g,
                    opts: filteredOptions.filter((o) => o.group === g.id),
                  }));
                  const ungrouped = filteredOptions.filter(
                    (o) => !o.group || !customGroups.some((g) => g.id === o.group)
                  );
                  return (
                    <>
                      {sections.map((sec, idx) => {
                        if (sec.opts.length === 0) return null;
                        return (
                          <div
                            key={sec.id}
                            className={
                              idx > 0 ? 'mt-1 pt-1 border-t border-[var(--vsc-border)]' : ''
                            }
                          >
                            <div className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                              {sec.label}
                            </div>
                            {sec.opts.map(renderMultiOptRow)}
                          </div>
                        );
                      })}
                      {ungrouped.length > 0 && (
                        <div
                          className={
                            sections.some((s) => s.opts.length > 0)
                              ? 'mt-1 pt-1 border-t border-[var(--vsc-border)]'
                              : ''
                          }
                        >
                          {ungrouped.map(renderMultiOptRow)}
                        </div>
                      )}
                    </>
                  );
                }

                return filteredOptions.map(renderMultiOptRow);
              })()}

              {q && !exactExists && (
                <button
                  type="button"
                  onClick={() => {
                    const clean = isTags
                      ? normalizeTagToken(draftInput)
                      : draftInput.trim();
                    if (!clean) return;
                    if (onAddOption) {
                      const color = isTags
                        ? getOptionColorKey(prop.options, clean)
                        : COLOR_CYCLE[(prop.options?.length || 0) % COLOR_CYCLE.length];
                      onAddOption(prop.key, { value: clean, color });
                    }
                    if (!isItemSelected(clean)) {
                      onUpdate({ [updateKey]: [...selected, clean] });
                    }
                    setDraftInput('');
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer outline-none"
                >
                  <Plus size={12} />
                  <span>{isEn ? 'Create:' : 'Oluştur:'}</span>
                  <TagPill
                    label={isTags ? `#${normalizeTagToken(draftInput)}` : draftInput.trim()}
                    colors={
                      isTags
                        ? getOptionColors(prop.options, normalizeTagToken(draftInput))
                        : BADGE_STYLES[
                            COLOR_CYCLE[(prop.options?.length || 0) % COLOR_CYCLE.length]
                          ]
                    }
                  />
                </button>
              )}
            </div>
            {canEditProperty && (
              <EditPropertyFooterButton
                onClick={(e) => openEditProperty(triggerRef.current || e.currentTarget)}
              />
            )}
          </FloatingPopover>
        )}
      </div>
    );
  }

  // ---------- RELATION (Single & Multi-Relation + Quick Remove + Create in Target) ----------
  if (prop.type === 'relation') {
    const isMulti = Boolean(prop.multiRelation) || Array.isArray(rawVal);
    const linkedList = Array.isArray(rawVal)
      ? rawVal.map((v) => String(v).trim()).filter(Boolean)
      : rawVal
        ? [String(rawVal).trim()].filter(Boolean)
        : [];
    const targetFolder = prop.relationTarget
      ? resolveRelationFolder(prop.relationTarget, bases)
      : '';
    const candidates = getRelationTargetCandidates(
      prop.relationTarget,
      bases,
      allNotes,
      note.id
    );

    const resolveTarget = (val: string) =>
      resolveRelationTargetNote(val, allNotes, targetFolder);

    if (compact) {
      if (linkedList.length === 0) return null;
      return (
        <div className="flex items-center gap-1 flex-wrap">
          {linkedList.map((item) => {
            const res = resolveTarget(item);
            return (
              <span
                key={item}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--kalem-hover)] text-[11px] text-[var(--text-primary)]"
              >
                <Link2 size={10} className="text-[var(--text-muted)]" />
                <span className="truncate max-w-[120px]">
                  {res?.title || item}
                </span>
              </span>
            );
          })}
        </div>
      );
    }

    const q = draftInput.trim().toLowerCase();
    const filteredCandidates = candidates.filter(
      (c) =>
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q)
    );
    const hasExactMatch = Boolean(
      q &&
        candidates.some(
          (c) =>
            c.title.toLowerCase() === q || c.name.toLowerCase() === q
        )
    );

    const removeLinkedItem = (targetVal: string) => {
      const targetKey = normalizeNoteMatchKey(targetVal);
      if (!isMulti) {
        onUpdate({ [prop.key]: null });
        return;
      }
      const next = linkedList.filter(
        (v) => normalizeNoteMatchKey(v) !== targetKey
      );
      onUpdate({ [prop.key]: next.length > 0 ? next : null });
    };

    const toggleCandidate = (cand: NoteSummary) => {
      const candRef = getNoteRelationRef(cand, allNotes);
      const candIdKey = normalizeNoteMatchKey(cand.id);
      const candNameKey = normalizeNoteMatchKey(cand.name);
      const candTitleKey = normalizeNoteMatchKey(cand.title);
      const hasCollision = hasNoteNameCollision(cand, allNotes);
      const matchesCand = (v: string) => {
        const vk = normalizeNoteMatchKey(v);
        if (vk === candIdKey) return true;
        return !hasCollision && (vk === candNameKey || vk === candTitleKey);
      };
      if (!isMulti) {
        const alreadySame = linkedList.length === 1 && matchesCand(linkedList[0]);
        onUpdate({ [prop.key]: alreadySame ? null : candRef });
        closePopover();
        return;
      }
      const exists = linkedList.some(matchesCand);
      const next = exists
        ? linkedList.filter((v) => !matchesCand(v))
        : [...linkedList, candRef];
      onUpdate({ [prop.key]: next.length > 0 ? next : null });
    };

    const createAndLinkCandidate = async () => {
      const cleanTitle = draftInput.trim();
      if (!cleanTitle) return;
      const folder = targetFolder || note.folder || '';
      await onCreateRecord(folder, cleanTitle, { title: cleanTitle });
      if (!isMulti) {
        onUpdate({ [prop.key]: cleanTitle });
        closePopover();
      } else {
        onUpdate({ [prop.key]: [...linkedList, cleanTitle] });
        setDraftInput('');
      }
    };

    return (
      <div onClick={(e) => e.stopPropagation()}>
        <div
          ref={(el) => {
            triggerRef.current = el;
          }}
          className="flex items-center gap-1 flex-wrap"
        >
          {linkedList.length > 0 ? (
            <>
              {linkedList.map((item) => {
                const resolved = resolveTarget(item);
                return (
                  <span
                    key={item}
                    className="group/chip inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-[var(--kalem-hover)] hover:bg-[var(--vsc-subtle)] text-[11.5px] text-[var(--text-primary)] transition max-w-full"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (resolved && onOpenNote) onOpenNote(resolved.id, e);
                        else setPopoverOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 min-w-0 cursor-pointer outline-none"
                    >
                      {resolved?.icon ? (
                        <AppIcon
                          icon={resolved.icon}
                          fallback="file-text"
                          size={11}
                          className="text-[var(--text-muted)]"
                        />
                      ) : (
                        <ArrowUpRight size={11} className="text-[var(--text-muted)] shrink-0" />
                      )}
                      <span className="truncate">{resolved?.title || item}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeLinkedItem(item);
                      }}
                      className="opacity-0 group-hover/chip:opacity-70 hover:!opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
                      title={isEn ? 'Unlink' : 'Bağlantıyı kaldır'}
                    >
                      <X size={9.5} />
                    </button>
                  </span>
                );
              })}
              <button
                type="button"
                onClick={() => setPopoverOpen((v) => !v)}
                className="opacity-0 group-hover/row:opacity-60 hover:!opacity-100 p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none"
                title={
                  isMulti
                    ? isEn
                      ? 'Add / edit relation'
                      : 'İlişki ekle / düzenle'
                    : isEn
                      ? 'Change link'
                      : 'Bağlantıyı değiştir'
                }
              >
                <Plus size={11} />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setPopoverOpen((v) => !v)}
              className="w-full text-left text-[11px] text-[var(--text-muted)] opacity-0 group-hover/row:opacity-55 hover:!opacity-100 px-1 py-0.5 rounded cursor-pointer outline-none min-h-[24px]"
            >
              {isEn ? 'Link…' : 'Bağla…'}
            </button>
          )}
        </div>

        {popoverOpen && (
          <FloatingPopover anchorEl={triggerRef.current} width={264} onClose={closePopover}>
            <div className="px-2.5 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70">
              <input
                autoFocus
                type="text"
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && draftInput.trim()) {
                    if (filteredCandidates.length > 0 && hasExactMatch) {
                      toggleCandidate(filteredCandidates[0]);
                    } else if (!hasExactMatch) {
                      void createAndLinkCandidate();
                    }
                  }
                }}
                placeholder={isEn ? 'Search or create page...' : 'Sayfa ara veya oluştur...'}
                className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
            <div className="p-1.5 max-h-56 overflow-y-auto space-y-0.5">
              {filteredCandidates.map((cand) => {
                const candIdKey = normalizeNoteMatchKey(cand.id);
                const candNameKey = normalizeNoteMatchKey(cand.name);
                const candTitleKey = normalizeNoteMatchKey(cand.title);
                const hasCollision = hasNoteNameCollision(cand, allNotes);
                const isSelected = linkedList.some((v) => {
                  const vk = normalizeNoteMatchKey(v);
                  if (vk === candIdKey) return true;
                  return !hasCollision && (vk === candNameKey || vk === candTitleKey);
                });
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => toggleCandidate(cand)}
                    className="w-full text-left px-2 py-1.5 rounded-md text-xs text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] flex items-center justify-between gap-2 cursor-pointer outline-none"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <AppIcon
                        icon={cand.icon}
                        fallback={getNoteFallbackIcon(cand)}
                        size={12}
                        className="text-[var(--text-muted)]"
                      />
                      <span className="truncate">{cand.title}</span>
                    </span>
                    {isSelected && <Check size={12} className="text-[var(--accent)] shrink-0" />}
                  </button>
                );
              })}
              {draftInput.trim() && !hasExactMatch && (
                <button
                  type="button"
                  onClick={() => void createAndLinkCandidate()}
                  className="w-full text-left px-2 py-1.5 rounded-md text-xs text-[var(--accent)] hover:bg-[var(--vsc-hover)] flex items-center gap-1.5 cursor-pointer outline-none"
                >
                  <Plus size={12} className="shrink-0" />
                  <span className="truncate">
                    {isEn
                      ? `Create "${draftInput.trim()}"`
                      : `"${draftInput.trim()}" oluştur ve bağla`}
                  </span>
                </button>
              )}
              {linkedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: null });
                    closePopover();
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md text-[11px] bg-[var(--crimson-soft)] text-[var(--crimson)] hover:bg-[var(--crimson)]/20 cursor-pointer mt-1 outline-none transition"
                >
                  {isMulti
                    ? isEn
                      ? 'Remove All Links'
                      : 'Tüm Bağlantıları Kaldır'
                    : isEn
                      ? 'Remove Link'
                      : 'Bağlantıyı Kaldır'}
                </button>
              )}
            </div>
            {canEditProperty && (
              <EditPropertyFooterButton
                onClick={(e) => openEditProperty(triggerRef.current || e.currentTarget)}
              />
            )}
          </FloatingPopover>
        )}
      </div>
    );
  }

  // ---------- PERSON (Multi-Person Support Backed by Vault Members!) ----------
  if (prop.type === 'person') {
    const selectedRaw = toStringList(rawVal);
    const resolvedPeople = selectedRaw.map((entry) => {
      const matched = resolveMemberByRef(members, entry);
      const display = matched?.name || entry;
      return {
        raw: entry,
        member: matched,
        display,
        initials: getMemberInitials(display),
        colorStyle: matched ? getMemberColorStyle(matched.color) : null,
      };
    });

    const filteredMembers = members.filter((m) => {
      if (m.status === 'archived') return false;
      const q = draftInput.trim().toLowerCase();
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.handle.toLowerCase().includes(q) ||
        (m.role || '').toLowerCase().includes(q)
      );
    });

    const commitPeopleList = (nextNames: string[]) => {
      if (nextNames.length === 0) {
        onUpdate({ [prop.key]: null });
      } else if (nextNames.length === 1) {
        onUpdate({ [prop.key]: nextNames[0] });
      } else {
        onUpdate({ [prop.key]: nextNames.join(', ') });
      }
    };

    const togglePerson = (personName: string, memberId?: string) => {
      const lower = personName.toLowerCase();
      const existsIdx = resolvedPeople.findIndex(
        (p) =>
          (memberId && p.member?.id === memberId) ||
          p.display.toLowerCase() === lower ||
          p.raw.toLowerCase() === lower
      );
      if (existsIdx >= 0) {
        const next = resolvedPeople
          .filter((_, idx) => idx !== existsIdx)
          .map((p) => p.display);
        commitPeopleList(next);
      } else {
        commitPeopleList([...resolvedPeople.map((p) => p.display), personName]);
      }
    };

    if (compact) {
      if (resolvedPeople.length === 0) return null;
      return (
        <div className="flex items-center gap-1.5 flex-wrap">
          {resolvedPeople.map((p) => (
            <span
              key={p.raw}
              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]"
            >
              <MemberAvatar
                member={p.member}
                fallbackName={p.display}
                resolveAssetUrl={resolveAssetUrl}
                size="xs"
              />
              <span className="truncate max-w-[110px]">{p.display}</span>
            </span>
          ))}
        </div>
      );
    }

    return (
      <div onClick={(e) => e.stopPropagation()}>
        <div
          ref={(el) => {
            triggerRef.current = el;
          }}
          onClick={() => setPopoverOpen((v) => !v)}
          className="w-full flex items-center gap-1.5 flex-wrap rounded-md px-1 py-0.5 hover:bg-[var(--kalem-hover)] cursor-pointer transition min-h-[24px] text-left"
        >
          {resolvedPeople.length > 0 ? (
            resolvedPeople.map((p) => (
              <span
                key={p.raw}
                className="group/pchip inline-flex items-center gap-1.5 pr-1 rounded-full text-xs text-[var(--text-primary)] max-w-full"
              >
                <MemberAvatar
                  member={p.member}
                  fallbackName={p.display}
                  resolveAssetUrl={resolveAssetUrl}
                  size="sm"
                />
                <span className="truncate">{p.display}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePerson(p.display, p.member?.id);
                  }}
                  className="opacity-0 group-hover/pchip:opacity-70 hover:!opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] cursor-pointer outline-none shrink-0"
                  title={isEn ? 'Remove' : 'Kaldır'}
                >
                  <X size={9} />
                </button>
              </span>
            ))
          ) : (
            <span className="text-[11px] text-[var(--text-muted)] opacity-0 group-hover/row:opacity-55 hover:!opacity-100">
              {isEn ? '@person…' : '@kişi…'}
            </span>
          )}
        </div>

        {popoverOpen && (
          <FloatingPopover anchorEl={triggerRef.current} width={245} onClose={closePopover}>
            <div className="px-2.5 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70">
              <input
                autoFocus
                type="text"
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && draftInput.trim()) {
                    togglePerson(draftInput.trim());
                    setDraftInput('');
                  }
                }}
                placeholder={isEn ? 'Search members or type name...' : 'Üye ara veya isim yaz...'}
                className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
            <div className="p-1.5 max-h-52 overflow-y-auto space-y-0.5">
              {filteredMembers.map((m) => {
                const isSelected = resolvedPeople.some(
                  (p) =>
                    p.member?.id === m.id ||
                    p.display.toLowerCase() === m.name.toLowerCase()
                );
                const mStyle = getMemberColorStyle(m.color);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => togglePerson(m.name, m.id)}
                    className="w-full text-left px-2 py-1.5 rounded-md text-xs text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] flex items-center gap-2 cursor-pointer outline-none"
                  >
                    <MemberAvatar
                      member={m}
                      resolveAssetUrl={resolveAssetUrl}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{m.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        @{m.handle}
                        {m.role ? ` · ${m.role}` : ''}
                      </div>
                    </div>
                    {isSelected && <Check size={12} className="text-[var(--accent)] shrink-0" />}
                  </button>
                );
              })}
              {resolvedPeople.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ [prop.key]: null });
                    closePopover();
                  }}
                  className="w-full text-left px-2 py-1 rounded-md text-[11px] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  {isEn ? 'Clear all' : 'Tümünü temizle'}
                </button>
              )}
            </div>
            {canEditProperty && (
              <EditPropertyFooterButton
                onClick={(e) => openEditProperty(triggerRef.current || e.currentTarget)}
              />
            )}
          </FloatingPopover>
        )}
      </div>
    );
  }

  // ---------- DATE ----------
  if (prop.type === 'date') {
    const val = String(rawVal || '');
    const formatted = val ? formatHumanDate(val, isEn) : null;
    const statusProp = ownerBase?.properties.find((p) => p.type === 'status');
    const statusStr = String(
      (statusProp ? note.frontmatter[statusProp.key] : note.frontmatter.status) || ''
    );
    const isFinished =
      Boolean(note.frontmatter.done) ||
      isStatusOptionFinished(statusProp?.options, statusStr);
    const overdue = Boolean(formatted?.isOverdue && !isFinished);

    if (compact) {
      if (!formatted) return null;
      return (
        <span
          className={`text-[11px] font-medium ${
            overdue
              ? 'text-[var(--crimson)]'
              : formatted.isToday
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)]'
          }`}
        >
          {formatted.label}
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
          className="w-full min-h-[24px] inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 hover:bg-[var(--kalem-hover)] cursor-pointer transition outline-none text-left"
        >
          {formatted ? (
            <span
              className={`text-xs ${
                overdue
                  ? 'text-[var(--crimson)] font-medium'
                  : formatted.isToday
                    ? 'text-[var(--text-primary)] font-medium'
                    : 'text-[var(--text-secondary)]'
              }`}
              title={val}
            >
              {formatted.label}
            </span>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)] opacity-0 group-hover/row:opacity-55 hover:!opacity-100">
              {isEn ? 'Date…' : 'Tarih…'}
            </span>
          )}
        </button>

        {popoverOpen && (
          <FloatingPopover anchorEl={triggerRef.current} width={264} onClose={closePopover}>
            <DatePickerCalendar
              value={val}
              onSelect={(iso) => {
                onUpdate({ [prop.key]: iso });
                closePopover();
              }}
            />
            {canEditProperty && (
              <EditPropertyFooterButton
                onClick={(e) => openEditProperty(triggerRef.current || e.currentTarget)}
              />
            )}
          </FloatingPopover>
        )}
      </div>
    );
  }

  // ---------- EMAIL ----------
  if (prop.type === 'email') {
    const val = String(rawVal || '');
    if (compact) {
      if (!val) return null;
      return (
        <a
          href={`mailto:${val}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-[11px] text-[var(--text-primary)] hover:underline truncate max-w-[150px]"
        >
          <AtSign size={10} className="opacity-70 shrink-0" />
          <span className="truncate">{val}</span>
        </a>
      );
    }
    if (editingUrl) {
      return (
        <input
          type="email"
          autoFocus
          defaultValue={val}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            const cancelled = urlCancelRef.current;
            urlCancelRef.current = false;
            setEditingUrl(false);
            if (cancelled) return;
            if (e.target.value.trim() !== val) {
              onUpdate({ [prop.key]: e.target.value.trim() || null });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.preventDefault();
              urlCancelRef.current = true;
              setEditingUrl(false);
            }
          }}
          placeholder={isEn ? 'name@example.com' : 'isim@ornek.com'}
          className="bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)] outline-none w-full min-w-[110px] min-h-[24px] px-1.5 rounded placeholder:text-[var(--text-muted)]"
        />
      );
    }
    if (!val) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEditingUrl(true);
          }}
          className="w-full min-h-[24px] text-left px-1 py-0.5 rounded hover:bg-[var(--kalem-hover)] text-[11px] text-[var(--text-muted)] opacity-0 group-hover/row:opacity-55 hover:!opacity-100 cursor-text outline-none transition"
        >
          {isEn ? 'Add email…' : 'E-posta…'}
        </button>
      );
    }
    return (
      <div
        className="flex items-center gap-1.5 w-full min-w-0"
        onClick={(e) => {
          e.stopPropagation();
          setEditingUrl(true);
        }}
      >
        <a
          href={`mailto:${val}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-xs text-[var(--text-primary)] underline decoration-[var(--vsc-border-strong)] hover:decoration-[var(--text-primary)] truncate"
        >
          <AtSign size={11} className="shrink-0 opacity-70" />
          <span className="truncate">{val}</span>
        </a>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEditingUrl(true);
          }}
          className="opacity-0 group-hover/cell:opacity-70 hover:!opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 outline-none transition"
          title={isEn ? 'Edit' : 'Düzenle'}
        >
          <Pencil size={10.5} />
        </button>
      </div>
    );
  }

  // ---------- PHONE ----------
  if (prop.type === 'phone') {
    const val = String(rawVal || '');
    if (compact) {
      if (!val) return null;
      return (
        <a
          href={`tel:${val}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-[11px] text-[var(--text-primary)] hover:underline truncate"
        >
          <Phone size={10} className="opacity-70 shrink-0" />
          <span>{val}</span>
        </a>
      );
    }
    if (editingUrl) {
      return (
        <input
          type="tel"
          autoFocus
          defaultValue={val}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            const cancelled = urlCancelRef.current;
            urlCancelRef.current = false;
            setEditingUrl(false);
            if (cancelled) return;
            if (e.target.value.trim() !== val) {
              onUpdate({ [prop.key]: e.target.value.trim() || null });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.preventDefault();
              urlCancelRef.current = true;
              setEditingUrl(false);
            }
          }}
          placeholder={isEn ? '+1 555 000 0000' : '+90 5xx xxx xx xx'}
          className="bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)] outline-none w-full min-w-[110px] min-h-[24px] px-1.5 rounded placeholder:text-[var(--text-muted)]"
        />
      );
    }
    if (!val) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEditingUrl(true);
          }}
          className="w-full min-h-[24px] text-left px-1 py-0.5 rounded hover:bg-[var(--kalem-hover)] text-[11px] text-[var(--text-muted)] opacity-0 group-hover/row:opacity-55 hover:!opacity-100 cursor-text outline-none transition"
        >
          {isEn ? 'Add phone…' : 'Telefon…'}
        </button>
      );
    }
    return (
      <div
        className="flex items-center gap-1.5 w-full min-w-0"
        onClick={(e) => {
          e.stopPropagation();
          setEditingUrl(true);
        }}
      >
        <a
          href={`tel:${val}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-xs text-[var(--text-primary)] hover:underline truncate"
        >
          <Phone size={11} className="shrink-0 opacity-70" />
          <span className="truncate">{val}</span>
        </a>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEditingUrl(true);
          }}
          className="opacity-0 group-hover/cell:opacity-70 hover:!opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 outline-none transition"
          title={isEn ? 'Edit' : 'Düzenle'}
        >
          <Pencil size={10.5} />
        </button>
      </div>
    );
  }

  // ---------- PLACE ----------
  if (prop.type === 'place') {
    const val = String(rawVal || '');
    if (compact) {
      if (!val) return null;
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] truncate max-w-[140px]">
          <MapPin size={10} className="opacity-70 shrink-0" />
          <span className="truncate">{val}</span>
        </span>
      );
    }
    if (!editingUrl && !val) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEditingUrl(true);
          }}
          className="w-full min-h-[24px] text-left px-1 py-0.5 rounded hover:bg-[var(--kalem-hover)] text-[11px] text-[var(--text-muted)] opacity-0 group-hover/row:opacity-55 hover:!opacity-100 cursor-text outline-none transition"
        >
          {isEn ? 'Location…' : 'Konum…'}
        </button>
      );
    }
    return (
      <div className="flex items-center gap-1 w-full min-w-0" onClick={(e) => e.stopPropagation()}>
        <MapPin size={11} className="text-[var(--text-muted)] shrink-0" />
        <input
          key={`${note.id}-${prop.key}-${val}`}
          type="text"
          autoFocus={editingUrl}
          defaultValue={val}
          onBlur={(e) => {
            setEditingUrl(false);
            if (e.target.value.trim() !== val) {
              onUpdate({ [prop.key]: e.target.value.trim() || null });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              setEditingUrl(false);
              e.currentTarget.blur();
            }
          }}
          placeholder={isEn ? 'City, address...' : 'Şehir, adres...'}
          className="bg-transparent text-xs text-[var(--text-primary)] outline-none flex-1 min-w-[80px] min-h-[24px] px-1 rounded focus:bg-[var(--vsc-elevated)] placeholder:text-[var(--text-muted)]"
        />
        {val && (
          <a
            href={`https://maps.google.com/?q=${encodeURIComponent(val)}`}
            target="_blank"
            rel="noreferrer"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0 p-0.5"
            title={isEn ? 'Open in maps' : 'Haritada aç'}
          >
            <LinkTypeIcon kind="web" size={10} />
          </a>
        )}
      </div>
    );
  }

  // ---------- ID ----------
  if (prop.type === 'id') {
    const prefix = (prop.idPrefix || 'KLM').toUpperCase();
    let hash = 0;
    for (let i = 0; i < note.id.length; i++) hash = (hash * 31 + note.id.charCodeAt(i)) | 0;
    const autoId = `${prefix}-${(Math.abs(hash) % 900) + 100}`;
    const val = String(rawVal || autoId);
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--kalem-hover)] border border-[var(--vsc-border)] font-mono-code text-[11px] text-[var(--text-secondary)] select-all">
        {val}
      </span>
    );
  }

  // ---------- LAST EDITED TIME ----------
  if (prop.type === 'last_edited_time') {
    const d = new Date(note.updatedAt);
    const label = Number.isFinite(d.getTime())
      ? d.toLocaleString(isEn ? 'en-US' : 'tr-TR', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '—';
    return (
      <span className="text-[11.5px] text-[var(--text-muted)] px-1 select-none">
        {label}
      </span>
    );
  }

  // ---------- CREATED BY / LAST EDITED BY ----------
  if (prop.type === 'created_by' || prop.type === 'last_edited_by') {
    const rawStr = String(rawVal || '').trim();
    const fallbackKey =
      prop.type === 'created_by'
        ? note.frontmatter.created_by ?? note.frontmatter.createdBy
        : note.frontmatter.last_edited_by ??
          note.frontmatter.lastEditedBy ??
          note.frontmatter.created_by ??
          note.frontmatter.createdBy;
    const authorRef = rawStr || (fallbackKey ? String(fallbackKey).trim() : '');
    const matchedMember = resolveMemberByRef(members, authorRef);
    const display = matchedMember?.name || authorRef;

    if (!display) {
      return (
        <span className="text-[11px] text-[var(--text-muted)] px-1 select-none">—</span>
      );
    }

    const colorStyle = matchedMember ? getMemberColorStyle(matchedMember.color) : null;
    const initials = getMemberInitials(display);

    if (matchedMember && (matchedMember.noteId || onOpenMemberPage || onOpenMembers)) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (onOpenMemberPage) {
              void onOpenMemberPage(matchedMember.id, {
                peek: Boolean(e.altKey),
              });
            } else if (matchedMember.noteId && onOpenNote) {
              onOpenNote(matchedMember.noteId, e);
            } else {
              onOpenMembers?.(matchedMember.id);
            }
          }}
          title={`@${matchedMember.handle}${matchedMember.role ? ` · ${matchedMember.role}` : ''}${
            matchedMember.status === 'archived' ? (isEn ? ' (Archived)' : ' (Arşiv)') : ''
          }`}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-1 py-0.5 rounded hover:bg-[var(--kalem-hover)] transition cursor-pointer max-w-full"
        >
          <MemberAvatar
            member={matchedMember}
            resolveAssetUrl={resolveAssetUrl}
            size="xs"
          />
          <span className="truncate">{display}</span>
        </button>
      );
    }

    return (
      <span
        className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] px-1 max-w-full"
        title={matchedMember ? `@${matchedMember.handle}` : display}
      >
        <MemberAvatar
          member={matchedMember}
          fallbackName={display}
          resolveAssetUrl={resolveAssetUrl}
          size="xs"
        />
        <span className="truncate">{display}</span>
      </span>
    );
  }

  // ---------- ROLLUP (Real Kalem Rollup over Relation Properties!) ----------
  if (prop.type === 'rollup') {
    const ownerBase = bases.find((b) => getBaseSourceFolder(b) === note.folder);
    const rollup = evaluateRollup(note, prop, ownerBase, bases, allNotes);

    if (rollup.kind === 'empty') {
      if (compact) return null;
      return (
        <span className="text-[11px] text-[var(--text-muted)]/60 px-1">—</span>
      );
    }

    if (rollup.kind === 'percent' && rollup.numeric !== undefined) {
      const pct = Math.min(100, Math.max(0, rollup.numeric));
      return (
        <div className="inline-flex items-center gap-2 min-w-[78px] px-1">
          <div className="flex-1 h-1.5 rounded-full bg-[var(--vsc-subtle)] overflow-hidden min-w-[38px]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="text-[11px] font-mono-code text-[var(--text-secondary)] shrink-0">
            {rollup.display}
          </span>
        </div>
      );
    }

    if (rollup.kind === 'values' && rollup.values && rollup.values.length > 0) {
      const tp = rollup.targetProp;
      const isPillProp =
        tp &&
        (tp.type === 'status' ||
          tp.type === 'select' ||
          tp.type === 'multi_select' ||
          tp.type === 'priority' ||
          tp.type === 'tags');
      return (
        <div className="flex items-center gap-1 flex-wrap px-0.5">
          {rollup.values.slice(0, compact ? 3 : 6).map((v, idx) =>
            isPillProp ? (
              <TagPill
                key={`${v}-${idx}`}
                label={v}
                colors={getOptionColors(tp.options, v)}
                pill={tp.type === 'status'}
              />
            ) : (
              <span
                key={`${v}-${idx}`}
                className="inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[11px] text-[var(--text-primary)] truncate max-w-[140px]"
              >
                {v}
              </span>
            )
          )}
          {rollup.values.length > (compact ? 3 : 6) && (
            <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
              +{rollup.values.length - (compact ? 3 : 6)}
            </span>
          )}
        </div>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] font-mono-code text-[var(--text-secondary)] px-1">
        <span>{rollup.display}</span>
      </span>
    );
  }

  // ---------- BUTTON ----------
  if (prop.type === 'button') {
    const count = Number(rawVal || 0);
    const btnLabel = prop.buttonLabel || prop.label || (isEn ? 'Run' : 'Çalıştır');
    const action = prop.buttonAction;
    const actionType = action?.type || 'increment';

    const handleButtonClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (actionType === 'toggle_checkbox') {
        const targetKey = action?.targetKey || 'done';
        onUpdate({ [targetKey]: !Boolean(note.frontmatter[targetKey]) });
      } else if (actionType === 'set_property' && action?.targetKey) {
        const patch: Partial<NoteFrontmatter> = {
          [action.targetKey]: action.targetValue ?? '',
        };
        if (action.targetKey === 'status') {
          patch.done = isStatusOptionFinished(undefined, action.targetValue || '');
        }
        onUpdate(patch);
      } else if (actionType === 'open_url' && action?.url) {
        const rawUrl = action.url.trim();
        const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
        window.open(href, '_blank', 'noreferrer');
      } else {
        onUpdate({ [prop.key]: count + 1 });
      }
    };

    const actionTooltip =
      actionType === 'toggle_checkbox'
        ? isEn
          ? `Toggle ${action?.targetKey || 'done'}`
          : `${action?.targetKey || 'done'} değiştir`
        : actionType === 'set_property' && action?.targetKey
          ? isEn
            ? `Set ${action.targetKey} = ${action.targetValue || ''}`
            : `${action.targetKey} = ${action.targetValue || ''} ata`
          : actionType === 'open_url' && action?.url
            ? action.url
            : isEn
              ? 'Click (increments counter)'
              : 'Tıkla (sayacı artırır)';

    return (
      <button
        type="button"
        onClick={handleButtonClick}
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--kalem-hover)] hover:border-[var(--accent)] text-[11.5px] font-medium text-[var(--text-primary)] cursor-pointer transition outline-none"
        title={actionTooltip}
      >
        <MousePointerClick size={11} className="text-[var(--accent)]" />
        <span>{btnLabel}</span>
        {actionType === 'increment' && count > 0 && (
          <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
            · {count}
          </span>
        )}
      </button>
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
          <LinkTypeIcon href={val} size={10} className="shrink-0 opacity-75" />
          {val.replace(/^https?:\/\//, '').split('/')[0]}
        </a>
      );
    }

    if (editingUrl) {
      return (
        <input
          type="url"
          autoFocus
          defaultValue={val}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            const cancelled = urlCancelRef.current;
            urlCancelRef.current = false;
            setEditingUrl(false);
            if (cancelled) return;
            if (e.target.value.trim() !== val) {
              onUpdate({ [prop.key]: e.target.value.trim() || null });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.preventDefault();
              urlCancelRef.current = true;
              setEditingUrl(false);
            }
          }}
          placeholder="https://..."
          className="bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)] outline-none w-full min-w-[110px] min-h-[24px] px-1.5 rounded placeholder:text-[var(--text-muted)]"
        />
      );
    }

    if (!val) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEditingUrl(true);
          }}
          className="w-full min-h-[24px] text-left px-1 py-0.5 rounded hover:bg-[var(--kalem-hover)] text-[11px] text-[var(--text-muted)] opacity-0 group-hover/row:opacity-55 hover:!opacity-100 cursor-text outline-none transition"
        >
          {isEn ? 'Add URL…' : 'URL ekle…'}
        </button>
      );
    }

    return (
      <div
        className="flex items-center gap-1.5 w-full"
        onClick={(e) => {
          e.stopPropagation();
          setEditingUrl(true);
        }}
      >
        <a
          href={val}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`inline-flex items-center gap-1 text-xs text-[var(--text-primary)] underline decoration-[var(--vsc-border-strong)] hover:decoration-[var(--text-primary)] ${
            prop.wrap ? 'break-all whitespace-normal' : 'truncate'
          }`}
        >
          <LinkTypeIcon href={val} size={11} className="shrink-0 opacity-75" />
          <span className={prop.wrap ? 'break-all' : 'truncate'}>
            {val.replace(/^https?:\/\//, '')}
          </span>
        </a>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEditingUrl(true);
          }}
          className="opacity-0 group-hover/cell:opacity-70 hover:!opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 outline-none transition"
          title={isEn ? 'Edit' : 'Düzenle'}
        >
          <Pencil size={10.5} />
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
          {isEn ? `${files.length} file${files.length === 1 ? '' : 's'}` : `${files.length} dosya`}
        </span>
      );
    }

    return (
      <div
        className="flex items-center flex-wrap gap-1 outline-none"
        tabIndex={0}
        onClick={(e) => e.stopPropagation()}
        onPaste={(e) => {
          const pasted = extractClipboardFiles(e.clipboardData, { imagesOnly: true });
          if (pasted.length === 0) return;
          e.preventDefault();
          e.stopPropagation();
          void (async () => {
            const uploaded: string[] = [];
            for (const file of pasted) {
              const saved = await uploadImageFileToAsset(file, saveAsset, 'file');
              uploaded.push(saved.relativePath);
            }
            if (uploaded.length > 0) {
              onUpdate({ [prop.key]: [...files, ...uploaded] });
            }
          })();
        }}
      >
        {files.map((f) => (
          <span
            key={f}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--kalem-hover)] text-[11px] text-[var(--text-secondary)]"
          >
            <button
              type="button"
              onClick={() => openAsset(f)}
              className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer outline-none"
              title={isEn ? `Open file: ${f}` : `Dosyayı aç: ${f}`}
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
          title={isEn ? 'Attach local file (_assets/)' : 'Yerel dosya ekle (_assets/)'}
        >
          {isEn ? '+ File' : '+ Dosya'}
        </button>
        <button
          type="button"
          onClick={async () => {
            const img = await readImageFromClipboard('file');
            if (!img) return;
            const saved = await uploadImageFileToAsset(img, saveAsset, 'file');
            onUpdate({ [prop.key]: [...files, saved.relativePath] });
          }}
          className="inline-flex items-center p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none transition"
          title={isEn ? 'Paste image from clipboard (⌘V)' : 'Panodan görsel yapıştır (⌘V)'}
        >
          <ClipboardPaste size={11} />
        </button>
      </div>
    );
  }

  // ---------- DEFAULT: TEXT ----------
  const val = String(rawVal || '');
  return (
    <InlineLinkedTextCell
      value={val}
      wrap={prop.wrap}
      compact={compact}
      onCommit={(nextVal) => onUpdate({ [prop.key]: nextVal })}
    />
  );
  };

  const cellContent = renderCellBody();
  if (cellContent === null) return null;

  if (compact) {
    return <>{cellContent}</>;
  }

  const showInlineEditBtn =
    !hideInlineEditButton && canEditProperty && !POPOVER_PROP_TYPES.has(prop.type);
  const liveOwnerProp = ownerBase?.properties.find((p) => p.key === prop.key) || prop;

  return (
    <div
      ref={cellWrapperRef}
      onContextMenu={
        canEditProperty && !suppressContextMenu
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              openEditProperty(e.currentTarget, e);
            }
          : undefined
      }
      className="group/cell relative w-full min-w-0 flex items-center gap-1"
    >
      <div className="flex-1 min-w-0">{cellContent}</div>
      {showInlineEditBtn && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openEditProperty(e.currentTarget, e);
          }}
          className="opacity-0 group-hover/cell:opacity-65 hover:!opacity-100 p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition shrink-0 outline-none"
          title={isEn ? 'Edit property' : 'Özelliği düzenle'}
        >
          <SlidersHorizontal size={11} />
        </button>
      )}
      {localEditPropAnchor && ownerBase && (
        <PropertyEditPopover
          prop={liveOwnerProp}
          anchorEl={localEditPropAnchor.el}
          anchorRect={localEditPropAnchor.rect}
          bases={bases}
          ownerBase={ownerBase}
          isBaseProperty
          onUpdate={(updated) => {
            void onUpdateBaseConfig({
              ...ownerBase,
              properties: ownerBase.properties.map((p) =>
                p.key === updated.key ? updated : p
              ),
            });
          }}
          onRenameOption={(oldVal, newVal, nextOptions) => {
            void onUpdateBaseConfig(
              renameOptionInBaseConfig(
                ownerBase,
                liveOwnerProp.key,
                nextOptions,
                oldVal,
                newVal
              )
            );
            const baseNotes = allNotes.filter((n) => noteMatchesBase(n, ownerBase));
            const patches = computeOptionRenameNotePatches(
              baseNotes,
              liveOwnerProp.key,
              liveOwnerProp.type,
              oldVal,
              newVal
            );
            for (const { noteId, patch } of patches) {
              void onUpdateNoteFrontmatter(noteId, patch);
            }
          }}
          onDuplicate={() => {
            const newLabel = isEn
              ? `${liveOwnerProp.label} copy`
              : `${liveOwnerProp.label} kopyası`;
            const newKey = slugifyPropertyKey(
              newLabel,
              ownerBase.properties.map((p) => p.key)
            );
            const copyDef: BasePropertyDef = {
              ...liveOwnerProp,
              key: newKey,
              label: newLabel,
            };
            const idx = ownerBase.properties.findIndex(
              (p) => p.key === liveOwnerProp.key
            );
            const nextProps = [...ownerBase.properties];
            nextProps.splice(idx + 1, 0, copyDef);
            void onUpdateBaseConfig({ ...ownerBase, properties: nextProps });
          }}
          onDelete={() => {
            void onUpdateBaseConfig({
              ...ownerBase,
              properties: ownerBase.properties.filter(
                (p) => p.key !== liveOwnerProp.key
              ),
            });
          }}
          onClose={() => setLocalEditPropAnchor(null)}
        />
      )}
    </div>
  );
};
