import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BaseConfig,
  BaseOption,
  BasePropertyDef,
  BaseViewConfig,
  GoogleCalendarSyncMeta,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import { executeGoogleCalendarTwoWaySync } from '@shared/googleCalendarSync';
import { stripInlineLinksToPlainText } from '@shared/frontmatter';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { resolveMemberByRef } from '@/lib/memberUtils';
import { getVaultClient } from '@/lib/vaultClient';
import { AppIcon } from '@/components/common/AppIcon';
import { BaseDropdownSelect } from './BaseDropdownSelect';
import { BaseInlineTitleEditor } from './BaseInlineTitleEditor';
import { BADGE_STYLES, BasePropertyCell, getOptionColors } from './BasePropertyCell';
import { GoogleCalendarSyncPopover } from './GoogleCalendarSyncPopover';
import {
  BaseRecordContextMenu,
  type BaseRecordContextMenuTarget,
} from './BaseRecordContextMenu';
import {
  Calendar,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
} from 'lucide-react';

const TR_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const TR_WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const EN_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function hasCalendarPropValue(rec: NoteSummary, prop: BasePropertyDef): boolean {
  if (prop.type === 'checkbox') return true;
  if (prop.type === 'tags') return rec.tags.length > 0;
  if (
    prop.type === 'created_time' ||
    prop.type === 'last_edited_time' ||
    prop.type === 'id' ||
    prop.type === 'formula' ||
    prop.type === 'rollup' ||
    prop.type === 'button'
  ) {
    return true;
  }
  const raw = rec.frontmatter[prop.key];
  if (raw === undefined || raw === null || raw === '') return false;
  if (Array.isArray(raw)) return raw.length > 0;
  return true;
}

export interface BaseCalendarViewProps {
  base: BaseConfig;
  view: BaseViewConfig;
  allNotes?: NoteSummary[];
  records: NoteSummary[];
  visibleProps?: BasePropertyDef[];
  calYear: number;
  calMonth: number;
  onChangeMonth: (year: number, month: number) => void;
  inline?: boolean;
  readOnly?: boolean;
  canRenameRecord?: boolean;
  editingRecordId?: string | null;
  onEditingRecordChange?: (noteId: string | null) => void;
  onOpenRecord: (noteId: string, e?: React.MouseEvent) => void;
  onOpenRecordFull?: (noteId: string) => void;
  onRenameRecord?: (noteId: string, newTitle: string) => Promise<void>;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateRecord: (
    overrides?: Partial<NoteFrontmatter>,
    customTitle?: string
  ) => Promise<void>;
  onAddOption?: (propKey: string, option: BaseOption) => void;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
  onUpdateBaseConfig?: (config: BaseConfig) => Promise<void>;
}

export const BaseCalendarView: React.FC<BaseCalendarViewProps> = ({
  base,
  view,
  allNotes,
  records,
  visibleProps = [],
  calYear,
  calMonth,
  onChangeMonth,
  inline = false,
  readOnly = false,
  canRenameRecord = false,
  editingRecordId,
  onEditingRecordChange,
  onOpenRecord,
  onOpenRecordFull,
  onRenameRecord,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onAddOption,
  onChangeView,
}) => {
  const { onOpenNote: workspaceOpenNote, members, currentUserHandle } =
    useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const months = isEn ? EN_MONTHS : TR_MONTHS;
  const weekdays = isEn ? EN_WEEKDAYS : TR_WEEKDAYS;

  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dropDateStr, setDropDateStr] = useState<string | null>(null);
  const [creatingRange, setCreatingRange] = useState<{
    anchor: string;
    current: string;
  } | null>(null);
  const creatingRangeRef = useRef<{ anchor: string; current: string } | null>(null);
  creatingRangeRef.current = creatingRange;
  const [showUnscheduled, setShowUnscheduled] = useState(false);
  const [showGcalPopover, setShowGcalPopover] = useState(false);
  const [autoSyncing, setAutoSyncing] = useState(false);
  const [localSyncMeta, setLocalSyncMeta] = useState<GoogleCalendarSyncMeta>({});
  const autoSyncedBaseRef = useRef<string | null>(null);
  const [recordMenuTarget, setRecordMenuTarget] =
    useState<BaseRecordContextMenuTarget | null>(null);
  const [internalEditingId, setInternalEditingId] = useState<string | null>(null);
  const calendarMode: 'month' | 'week' | 'day' = view.calendarMode || 'month';
  const [focusDate, setFocusDate] = useState<Date>(() => new Date());

  const activeEditingId =
    editingRecordId !== undefined ? editingRecordId : internalEditingId;
  const setEditingId = (nextId: string | null) => {
    if (onEditingRecordChange) onEditingRecordChange(nextId);
    else setInternalEditingId(nextId);
  };

  const dateProps = useMemo(
    () => base.properties.filter((p) => p.type === 'date' || p.type === 'created_time'),
    [base.properties]
  );
  const activeDateProp = useMemo(
    () =>
      dateProps.find((p) => p.key === view.dateProperty) ||
      dateProps[0] ||
      null,
    [dateProps, view.dateProperty]
  );
  const activeDateKey = activeDateProp?.key || view.dateProperty || 'dueDate';
  const canMutateDate = !readOnly && activeDateProp?.type !== 'created_time';

  useEffect(() => {
    if (inline) return;
    const gcalApi = getVaultClient().googleCalendar;
    if (!gcalApi) return;

    let cancelled = false;

    (async () => {
      try {
        const meta = await gcalApi.getSyncMeta(base.id);
        if (cancelled) return;
        setLocalSyncMeta(meta);

        if (
          readOnly ||
          !meta.enabled ||
          !meta.autoSync ||
          !meta.calendarId
        ) {
          return;
        }
        const syncKey = `${base.id}::${meta.calendarId}`;
        if (autoSyncedBaseRef.current === syncKey) return;

        const status = await gcalApi.getStatus();
        if (!status.connected || cancelled) return;

        autoSyncedBaseRef.current = syncKey;
        setAutoSyncing(true);

        const cleanHandle = (currentUserHandle || '').trim();
        const member = cleanHandle ? resolveMemberByRef(members, cleanHandle) : null;
        const currentUser = cleanHandle
          ? {
              handle: member?.handle || cleanHandle,
              aliases: member
                ? [member.id, member.name, member.handle, member.noteId || ''].filter(Boolean)
                : [],
            }
          : undefined;

        const result = await executeGoogleCalendarTwoWaySync({
          base,
          notes: records,
          syncConfig: {
            enabled: true,
            calendarId: meta.calendarId,
            calendarName: meta.calendarName,
            dateProperty: meta.dateProperty || activeDateKey,
            eventIdProperty: 'google_event_id',
            autoSync: meta.autoSync,
          },
          lastSyncedAt: meta.lastSyncedAt,
          onlyMyTasks: Boolean(meta.onlyMyTasks && currentUser),
          assigneeProperty: meta.assigneeProperty || 'assignee',
          currentUser,
          syncDirection: meta.syncDirection || 'push',
          listEvents: (p) => gcalApi.listEvents(p),
          createEvent: (p) => gcalApi.createEvent(p),
          updateEvent: (p) => gcalApi.updateEvent(p),
          createNote: async (title, frontmatter) => {
            await onCreateRecord(frontmatter, title);
          },
          updateNoteFrontmatter: (noteId, patch) =>
            onUpdateNoteFrontmatter(noteId, patch),
        });
        if (!cancelled) {
          const updated = await gcalApi.setSyncMeta(base.id, {
            lastSyncedAt: result.syncedAt,
          });
          setLocalSyncMeta(updated);
        }
      } catch {
        // Silent fail on background auto-sync; user can inspect via manual popover
      } finally {
        if (!cancelled) setAutoSyncing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    base,
    inline,
    readOnly,
    records,
    activeDateKey,
    members,
    currentUserHandle,
    onCreateRecord,
    onUpdateNoteFrontmatter,
  ]);

  const colorSourceProp = useMemo(
    () =>
      base.properties.find((p) => p.type === 'status') ||
      base.properties.find((p) => p.type === 'priority') ||
      base.properties.find((p) => p.type === 'select') ||
      null,
    [base.properties]
  );

  const getEventColors = (item: NoteSummary) => {
    if (colorSourceProp) {
      const val = String(item.frontmatter[colorSourceProp.key] || '').trim();
      if (val) return getOptionColors(colorSourceProp.options, val);
    }
    return BADGE_STYLES.terracotta;
  };

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(calYear, calMonth, 1);
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const cells: { dateStr: string; dayNum: number; inCurrentMonth: boolean }[] = [];

    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(calYear, calMonth - 1, prevMonthDays - i);
      cells.push({
        dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        dayNum: d.getDate(),
        inCurrentMonth: false,
      });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({
        dateStr: `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        dayNum: day,
        inCurrentMonth: true,
      });
    }
    const totalNeeded = cells.length <= 35 ? 35 : 42;
    let nextDay = 1;
    while (cells.length < totalNeeded) {
      const d = new Date(calYear, calMonth + 1, nextDay);
      cells.push({
        dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        dayNum: d.getDate(),
        inCurrentMonth: false,
      });
      nextDay += 1;
    }
    return cells;
  }, [calYear, calMonth]);

  const parseDateRange = (
    raw: string
  ): { start: string; end: string; spanDays: number } | null => {
    const trimmed = raw.trim();
    const rangeMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/);
    if (rangeMatch) {
      const a = rangeMatch[1];
      const b = rangeMatch[2];
      const start = a <= b ? a : b;
      const end = a <= b ? b : a;
      const startMs = Date.parse(`${start}T00:00:00Z`);
      const endMs = Date.parse(`${end}T00:00:00Z`);
      const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
      return { start, end, spanDays };
    }
    const iso = trimmed.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      return { start: iso, end: iso, spanDays: 1 };
    }
    return null;
  };

  const addDaysIso = (iso: string, delta: number): string => {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + delta));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  };

  const { byDate, unscheduled } = useMemo(() => {
    const map = new Map<
      string,
      { note: NoteSummary; start: string; end: string; spanDays: number }[]
    >();
    const noDate: NoteSummary[] = [];
    for (const rec of records) {
      const rawVal =
        activeDateProp?.type === 'created_time'
          ? String(rec.frontmatter.created || new Date(rec.createdAt).toISOString())
          : String(rec.frontmatter[activeDateKey] || '');
      const parsed = parseDateRange(rawVal);
      if (parsed) {
        const count = Math.min(366, parsed.spanDays);
        for (let i = 0; i < count; i += 1) {
          const dayIso = addDaysIso(parsed.start, i);
          const list = map.get(dayIso) || [];
          list.push({ note: rec, ...parsed });
          map.set(dayIso, list);
        }
      } else {
        noDate.push(rec);
      }
    }
    return { byDate: map, unscheduled: noDate };
  }, [records, activeDateKey, activeDateProp?.type]);

  useEffect(() => {
    if (!creatingRange) return;
    const handlePointerUp = () => {
      const curr = creatingRangeRef.current;
      setCreatingRange(null);
      if (!curr) return;
      const start = curr.anchor <= curr.current ? curr.anchor : curr.current;
      const end = curr.anchor <= curr.current ? curr.current : curr.anchor;
      const value = start === end ? start : `${start}..${end}`;
      void onCreateRecord({ [activeDateKey]: value });
    };
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [creatingRange !== null, activeDateKey, onCreateRecord]);

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const toIsoDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const displayedDays = useMemo(() => {
    if (calendarMode === 'day') {
      return [
        {
          dateStr: toIsoDate(focusDate),
          dayNum: focusDate.getDate(),
          inCurrentMonth: focusDate.getMonth() === calMonth,
        },
      ];
    }
    if (calendarMode === 'week') {
      const start = new Date(focusDate);
      const dayOfWeek = (start.getDay() + 6) % 7; // Mon=0..Sun=6
      start.setDate(start.getDate() - dayOfWeek);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return {
          dateStr: toIsoDate(d),
          dayNum: d.getDate(),
          inCurrentMonth: d.getMonth() === calMonth,
        };
      });
    }
    return calendarDays;
  }, [calendarMode, focusDate, calMonth, calendarDays]);

  const stepCalendar = (dir: -1 | 1) => {
    if (calendarMode === 'month') {
      if (dir === -1) {
        if (calMonth === 0) onChangeMonth(calYear - 1, 11);
        else onChangeMonth(calYear, calMonth - 1);
      } else {
        if (calMonth === 11) onChangeMonth(calYear + 1, 0);
        else onChangeMonth(calYear, calMonth + 1);
      }
      return;
    }
    const next = new Date(focusDate);
    next.setDate(next.getDate() + (calendarMode === 'week' ? 7 * dir : dir));
    setFocusDate(next);
    if (next.getFullYear() !== calYear || next.getMonth() !== calMonth) {
      onChangeMonth(next.getFullYear(), next.getMonth());
    }
  };

  return (
    <>
      <div className="rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] overflow-hidden">
        {/* Calendar Header */}
        <div
          className={`flex items-center justify-between gap-2 flex-wrap ${
            inline ? 'px-3 py-2' : 'px-4 py-3'
          } border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60`}
        >
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3
              className={`${
                inline ? 'text-sm' : 'text-lg'
              } font-bold text-[var(--text-primary)]`}
            >
              {calendarMode === 'day'
                ? `${focusDate.getDate()} ${months[focusDate.getMonth()]} ${focusDate.getFullYear()}`
                : `${months[calMonth]} ${calYear}`}
            </h3>
            <button
              type="button"
              onClick={() => {
                const t = new Date();
                setFocusDate(t);
                onChangeMonth(t.getFullYear(), t.getMonth());
              }}
              className="text-xs px-2 py-0.5 rounded border border-[var(--vsc-border)] hover:border-[var(--accent)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none transition"
            >
              {isEn ? 'Today' : 'Bugün'}
            </button>

            <div className="inline-flex items-center rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] p-0.5 text-[11px]">
              {(
                [
                  { id: 'month', label: isEn ? 'Month' : 'Ay' },
                  { id: 'week', label: isEn ? 'Week' : 'Hafta' },
                  { id: 'day', label: isEn ? 'Day' : 'Gün' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeView({ calendarMode: m.id })}
                  className={`px-2 py-0.5 rounded-[3px] transition cursor-pointer outline-none ${
                    calendarMode === m.id
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {dateProps.length > 1 && (
              <BaseDropdownSelect
                value={activeDateKey}
                prefix={isEn ? 'Date' : 'Tarih'}
                icon={<Calendar size={11} />}
                options={dateProps.map((dp) => ({ value: dp.key, label: dp.label }))}
                onChange={(nextKey) => onChangeView({ dateProperty: nextKey })}
                triggerClassName="border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] py-0.5 text-[11.5px]"
              />
            )}

            {unscheduled.length > 0 && (
              <button
                type="button"
                onClick={() => setShowUnscheduled((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11.5px] transition cursor-pointer outline-none ${
                  showUnscheduled
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'border-[var(--vsc-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title={
                  isEn
                    ? 'View items without a date (drag onto any day to schedule)'
                    : 'Tarihi olmayan kayıtları göster (planlamak için güne sürükle)'
                }
              >
                <CalendarOff size={11} />
                <span>
                  {isEn
                    ? `No date (${unscheduled.length})`
                    : `Tarihsiz (${unscheduled.length})`}
                </span>
              </button>
            )}

            {!inline && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowGcalPopover((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11.5px] transition cursor-pointer outline-none ${
                    localSyncMeta.enabled
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500 font-medium'
                      : 'border-[var(--vsc-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={
                    isEn
                      ? 'Two-way Google Calendar Sync'
                      : 'İki Yönlü Google Calendar Senkronizasyonu'
                  }
                >
                  <RefreshCw
                    size={11}
                    className={autoSyncing ? 'animate-spin' : ''}
                  />
                  <span>
                    {localSyncMeta.enabled
                      ? localSyncMeta.calendarName || 'Google Calendar'
                      : 'Google Calendar'}
                  </span>
                </button>
                {showGcalPopover && (
                  <div className="absolute left-0 top-full mt-1.5 z-50">
                    <GoogleCalendarSyncPopover
                      base={base}
                      records={records}
                      dateProps={dateProps}
                      activeDateKey={activeDateKey}
                      readOnly={readOnly}
                      onCreateRecord={onCreateRecord}
                      onUpdateNoteFrontmatter={onUpdateNoteFrontmatter}
                      onSyncMetaChanged={(meta) => setLocalSyncMeta(meta)}
                      onClose={() => setShowGcalPopover(false)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepCalendar(-1)}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
              title={isEn ? 'Previous' : 'Önceki'}
            >
              <ChevronLeft size={inline ? 14 : 16} />
            </button>
            <button
              type="button"
              onClick={() => stepCalendar(1)}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
              title={isEn ? 'Next' : 'Sonraki'}
            >
              <ChevronRight size={inline ? 14 : 16} />
            </button>
          </div>
        </div>

        {/* Unscheduled ("No Date") Draggable Tray */}
        {showUnscheduled && unscheduled.length > 0 && (
          <div className="px-3 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/35 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span>
                {canMutateDate
                  ? isEn
                    ? 'Drag any item onto a calendar day to set its date:'
                    : 'Tarih atamak için herhangi bir öğeyi takvimdeki bir güne sürükleyin:'
                  : isEn
                    ? 'Items without a date:'
                    : 'Tarihi olmayan öğeler:'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {unscheduled.map((item) => {
                const c = getEventColors(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    draggable={canMutateDate}
                    onDragStart={(e) => {
                      if (!canMutateDate) return;
                      setDraggedNoteId(item.id);
                      e.dataTransfer.setData('text/kalem-cal-item', item.id);
                      e.dataTransfer.setData('text/plain', item.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDraggedNoteId(null);
                      setDropDateStr(null);
                    }}
                    onClick={(e) => onOpenRecord(item.id, e)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setRecordMenuTarget({ record: item, x: e.clientX, y: e.clientY });
                    }}
                    style={{ backgroundColor: c.bg, color: c.fg }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium max-w-[200px] hover:brightness-95 transition ${
                      canMutateDate ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                    } outline-none`}
                  >
                    <AppIcon
                      icon={item.icon}
                      fallback="file-text"
                      size={10}
                      className="opacity-75 shrink-0"
                    />
                    <span className="truncate">
                      {stripInlineLinksToPlainText(item.title)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Weekday Headers */}
        {calendarMode !== 'day' && (
          <div className="grid grid-cols-7 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/35">
            {weekdays.map((day) => (
              <div
                key={day}
                className={`${
                  inline ? 'py-1.5 px-2 text-[10.5px]' : 'py-2 px-3 text-[11px]'
                } font-semibold uppercase tracking-wider text-[var(--text-muted)] text-center`}
              >
                {day}
              </div>
            ))}
          </div>
        )}

        {/* Calendar Grid */}
        <div
          className={`${
            calendarMode === 'day' ? 'grid grid-cols-1' : 'grid grid-cols-7'
          } ${creatingRange ? 'select-none' : ''}`}
        >
          {displayedDays.map((cell, cellIdx) => {
            const dayItems = byDate.get(cell.dateStr) || [];
            const isToday = cell.dateStr === todayStr;
            const isDropTarget = dropDateStr === cell.dateStr;
            const rangeStart = creatingRange
              ? creatingRange.anchor <= creatingRange.current
                ? creatingRange.anchor
                : creatingRange.current
              : null;
            const rangeEnd = creatingRange
              ? creatingRange.anchor <= creatingRange.current
                ? creatingRange.current
                : creatingRange.anchor
              : null;
            const inCreatingRange =
              Boolean(rangeStart && rangeEnd) &&
              cell.dateStr >= rangeStart! &&
              cell.dateStr <= rangeEnd!;
            const creatingSpanDays =
              rangeStart && rangeEnd
                ? Math.max(
                    1,
                    Math.round(
                      (Date.parse(`${rangeEnd}T00:00:00Z`) -
                        Date.parse(`${rangeStart}T00:00:00Z`)) /
                        86400000
                    ) + 1
                  )
                : 0;

            return (
              <div
                key={cell.dateStr}
                onPointerEnter={() => {
                  if (!creatingRange) return;
                  setCreatingRange((prev) =>
                    prev ? { ...prev, current: cell.dateStr } : prev
                  );
                }}
                onDragOver={(e) => {
                  if (!canMutateDate || !draggedNoteId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropDateStr !== cell.dateStr) setDropDateStr(cell.dateStr);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                  if (dropDateStr === cell.dateStr) setDropDateStr(null);
                }}
                onDrop={async (e) => {
                  if (!canMutateDate) return;
                  e.preventDefault();
                  const noteId =
                    draggedNoteId ||
                    e.dataTransfer.getData('text/kalem-cal-item') ||
                    e.dataTransfer.getData('text/plain');
                  setDraggedNoteId(null);
                  setDropDateStr(null);
                  if (!noteId) return;
                  const existingNote = records.find((r) => r.id === noteId);
                  const existingRange = existingNote
                    ? parseDateRange(String(existingNote.frontmatter[activeDateKey] || ''))
                    : null;
                  const nextVal =
                    existingRange && existingRange.spanDays > 1
                      ? `${cell.dateStr}..${addDaysIso(cell.dateStr, existingRange.spanDays - 1)}`
                      : cell.dateStr;
                  await onUpdateNoteFrontmatter(noteId, {
                    [activeDateKey]: nextVal,
                  });
                }}
                className={`${
                  inline ? 'min-h-[78px] p-1.5' : 'min-h-[108px] p-2'
                } border-b border-r border-[var(--vsc-border)]/70 flex flex-col group/day transition-colors ${
                  isDropTarget || inCreatingRange
                    ? 'bg-[var(--accent-soft)]/60 ring-1 ring-inset ring-[var(--accent)]'
                    : cell.inCurrentMonth
                      ? 'bg-[var(--vsc-elevated)]'
                      : 'bg-[var(--vsc-sidebar-bg)]/40 opacity-55'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1">
                    <span
                      className={`${
                        inline ? 'text-[11px] w-5 h-5' : 'text-xs w-6 h-6'
                      } font-medium rounded-full flex items-center justify-center ${
                        isToday
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-bold'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {inCreatingRange && cell.dateStr === rangeEnd && creatingSpanDays > 1 && (
                      <span className="px-1 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[9.5px] font-semibold leading-none">
                        {creatingSpanDays}
                        {isEn ? 'd' : 'g'}
                      </span>
                    )}
                  </div>
                  {canMutateDate && (
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setCreatingRange({
                          anchor: cell.dateStr,
                          current: cell.dateStr,
                        });
                      }}
                      className="opacity-0 group-hover/day:opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer outline-none transition"
                      title={
                        isEn
                          ? `Click or drag to add (${cell.dateStr})`
                          : `Tıklayın veya sürükleyerek ekleyin (${cell.dateStr})`
                      }
                    >
                      <Plus size={12} />
                    </button>
                  )}
                </div>

                <div className="space-y-1 flex-1 min-w-0">
                  {dayItems.map(({ note: item, start, end, spanDays }) => {
                    const c = getEventColors(item);
                    const isEditingItem = canRenameRecord && activeEditingId === item.id;
                    const isMultiDay = spanDays > 1;
                    const isRangeStart = cell.dateStr === start;
                    const isRangeEnd = cell.dateStr === end;
                    const isWeekStart = calendarMode !== 'day' && cellIdx % 7 === 0;
                    const showLabel = !isMultiDay || isRangeStart || isWeekStart;
                    const rangeRadiusClass = !isMultiDay
                      ? 'rounded'
                      : isRangeStart && isRangeEnd
                        ? 'rounded'
                        : isRangeStart
                          ? 'rounded-l rounded-r-none'
                          : isRangeEnd
                            ? 'rounded-r rounded-l-none'
                            : 'rounded-none';
                    if (isEditingItem) {
                      return (
                        <div key={item.id} className="w-full">
                          <BaseInlineTitleEditor
                            initialTitle={item.title}
                            placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                            className="w-full min-w-0 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] text-[11px] font-medium text-[var(--text-primary)] outline-none"
                            onCommit={async (nextTitle) => {
                              setEditingId(null);
                              await onRenameRecord?.(item.id, nextTitle);
                            }}
                            onCancel={() => setEditingId(null)}
                          />
                        </div>
                      );
                    }
                    const cardProps = showLabel
                      ? visibleProps.filter(
                          (p) =>
                            p.key !== activeDateKey && hasCalendarPropValue(item, p)
                        )
                      : [];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-inline-base-record-id={item.id}
                        data-inline-base-record-kind="chip"
                        draggable={canMutateDate && !creatingRange}
                        onDragStart={(e) => {
                          if (!canMutateDate || creatingRange) return;
                          setDraggedNoteId(item.id);
                          e.dataTransfer.setData('text/kalem-cal-item', item.id);
                          e.dataTransfer.setData('text/plain', item.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDraggedNoteId(null);
                          setDropDateStr(null);
                        }}
                        onClick={(e) => onOpenRecord(item.id, e)}
                        onDoubleClick={(e) => {
                          if (!canRenameRecord) return;
                          e.stopPropagation();
                          setEditingId(item.id);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setRecordMenuTarget({
                            record: item,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        style={{ backgroundColor: c.bg, color: c.fg }}
                        className={`w-full text-left px-1.5 py-0.5 ${rangeRadiusClass} text-[11px] font-medium hover:brightness-95 transition flex flex-col gap-0.5 outline-none ${
                          canMutateDate ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                        } ${draggedNoteId === item.id ? 'opacity-45' : ''} ${
                          recordMenuTarget?.record.id === item.id
                            ? 'ring-1 ring-[var(--accent)]'
                            : ''
                        }`}
                        title={
                          isMultiDay
                            ? `${stripInlineLinksToPlainText(item.title)} (${start} → ${end})`
                            : stripInlineLinksToPlainText(item.title)
                        }
                      >
                        {showLabel ? (
                          <>
                            <div className="w-full min-w-0 flex items-center gap-1">
                              <AppIcon
                                icon={item.icon}
                                fallback="file-text"
                                size={10.5}
                                className="opacity-75 shrink-0"
                              />
                              <span className="truncate flex-1">
                                {stripInlineLinksToPlainText(item.title)}
                              </span>
                              {isMultiDay && isRangeStart && (
                                <span className="text-[9.5px] opacity-75 shrink-0 font-mono-code">
                                  {spanDays}
                                  {isEn ? 'd' : 'g'}
                                </span>
                              )}
                            </div>
                            {cardProps.length > 0 && (
                              <div
                                className="w-full flex flex-wrap items-center gap-1 pt-0.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {cardProps.map((prop) => (
                                  <BasePropertyCell
                                    key={prop.key}
                                    note={item}
                                    prop={prop}
                                    allNotes={allNotes || records}
                                    compact
                                    suppressContextMenu
                                    hideInlineEditButton
                                    onUpdate={(patch) =>
                                      onUpdateNoteFrontmatter(item.id, patch)
                                    }
                                    onAddOption={onAddOption}
                                  />
                                ))}
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="opacity-0 select-none text-[11px]">&nbsp;</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <BaseRecordContextMenu
        target={recordMenuTarget}
        isMembersBase={base.systemKind === 'members'}
        readOnly={readOnly}
        onClose={() => setRecordMenuTarget(null)}
        onOpenSidePeek={(id) => onOpenRecord(id)}
        onOpenFullPage={(id) =>
          onOpenRecordFull ? onOpenRecordFull(id) : workspaceOpenNote(id)
        }
        onRename={canRenameRecord ? (id) => setEditingId(id) : undefined}
      />
    </>
  );
};
