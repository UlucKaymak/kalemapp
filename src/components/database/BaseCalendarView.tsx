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
import { AppIcon, getNoteFallbackIcon } from '@/components/common/AppIcon';
import { BaseInlineTitleEditor } from './BaseInlineTitleEditor';
import { BADGE_STYLES, BasePropertyCell, getOptionColors } from './BasePropertyCell';
import {
  BaseRecordContextMenu,
  type BaseRecordContextMenuTarget,
} from './BaseRecordContextMenu';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { resolveTableColumnOrder } from '@shared/baseEngine';
import { buildCellTextGrid, copyGridToClipboard } from '@shared/tableClipboard';
import { useDismissable } from '@/hooks/useDismissable';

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

const TR_WEEKDAYS_MON = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const EN_WEEKDAYS_MON = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TR_WEEKDAYS_SUN = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const EN_WEEKDAYS_SUN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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
  onOpenRecordSidePeek?: (noteId: string) => void;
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
  onOpenRecordSidePeek,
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
  const startWeekOnSunday = Boolean(view.calendarStartWeekOnSunday);
  const showWeekends = view.calendarShowWeekends !== false;
  const rawWeekdays = startWeekOnSunday
    ? isEn
      ? EN_WEEKDAYS_SUN
      : TR_WEEKDAYS_SUN
    : isEn
      ? EN_WEEKDAYS_MON
      : TR_WEEKDAYS_MON;
  const weekdays = useMemo(() => {
    if (showWeekends) return rawWeekdays;
    return rawWeekdays.filter((_, idx) =>
      startWeekOnSunday ? idx !== 0 && idx !== 6 : idx !== 5 && idx !== 6
    );
  }, [rawWeekdays, showWeekends, startWeekOnSunday]);
  const [unscheduledOpen, setUnscheduledOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});
  const settingsRef = useRef<HTMLDivElement | null>(null);
  useDismissable(settingsOpen, () => setSettingsOpen(false), settingsRef);

  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dropDateStr, setDropDateStr] = useState<string | null>(null);
  const [creatingRange, setCreatingRange] = useState<{
    anchor: string;
    current: string;
  } | null>(null);
  const creatingRangeRef = useRef<{ anchor: string; current: string } | null>(null);
  creatingRangeRef.current = creatingRange;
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
    const startOffset = startWeekOnSunday
      ? firstDayOfMonth.getDay()
      : (firstDayOfMonth.getDay() + 6) % 7;
    const cells: { dateStr: string; dayNum: number; inCurrentMonth: boolean; isWeekend: boolean }[] = [];

    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(calYear, calMonth - 1, prevMonthDays - i);
      const dow = d.getDay();
      cells.push({
        dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        dayNum: d.getDate(),
        inCurrentMonth: false,
        isWeekend: dow === 0 || dow === 6,
      });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(calYear, calMonth, day);
      const dow = d.getDay();
      cells.push({
        dateStr: `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        dayNum: day,
        inCurrentMonth: true,
        isWeekend: dow === 0 || dow === 6,
      });
    }
    const totalNeeded = cells.length <= 35 ? 35 : 42;
    let nextDay = 1;
    while (cells.length < totalNeeded) {
      const d = new Date(calYear, calMonth + 1, nextDay);
      const dow = d.getDay();
      cells.push({
        dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        dayNum: d.getDate(),
        inCurrentMonth: false,
        isWeekend: dow === 0 || dow === 6,
      });
      nextDay += 1;
    }
    return showWeekends ? cells : cells.filter((c) => !c.isWeekend);
  }, [calYear, calMonth, startWeekOnSunday, showWeekends]);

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

  const { byDate, unscheduledRecords } = useMemo(() => {
    const map = new Map<
      string,
      { note: NoteSummary; start: string; end: string; spanDays: number }[]
    >();
    const unscheduled: NoteSummary[] = [];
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
        unscheduled.push(rec);
      }
    }
    return { byDate: map, unscheduledRecords: unscheduled };
  }, [records, activeDateKey, activeDateProp?.type]);

  const orderedColumns = useMemo(
    () =>
      resolveTableColumnOrder(
        base.properties,
        view.hiddenProperties,
        view.columnOrder
      ),
    [base.properties, view.hiddenProperties, view.columnOrder]
  );

  const handleCopyCalendarRecord = (rec: NoteSummary) => {
    const grid = buildCellTextGrid(
      [rec],
      orderedColumns,
      base,
      [],
      allNotes || records
    );
    void copyGridToClipboard(grid);
  };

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
      const dow = focusDate.getDay();
      return [
        {
          dateStr: toIsoDate(focusDate),
          dayNum: focusDate.getDate(),
          inCurrentMonth: focusDate.getMonth() === calMonth,
          isWeekend: dow === 0 || dow === 6,
        },
      ];
    }
    if (calendarMode === 'week') {
      const start = new Date(focusDate);
      const dayOfWeek = startWeekOnSunday
        ? start.getDay()
        : (start.getDay() + 6) % 7;
      start.setDate(start.getDate() - dayOfWeek);
      const weekCells = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const dow = d.getDay();
        return {
          dateStr: toIsoDate(d),
          dayNum: d.getDate(),
          inCurrentMonth: d.getMonth() === calMonth,
          isWeekend: dow === 0 || dow === 6,
        };
      });
      return showWeekends ? weekCells : weekCells.filter((c) => !c.isWeekend);
    }
    return calendarDays;
  }, [calendarMode, focusDate, calMonth, calendarDays, startWeekOnSunday, showWeekends]);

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
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* AppFlowy-style Month / Week / Day mode switcher */}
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
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Unscheduled items drawer toggle */}
            {unscheduledRecords.length > 0 && (
              <button
                type="button"
                onClick={() => setUnscheduledOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] transition cursor-pointer outline-none ${
                  unscheduledOpen
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'border-[var(--vsc-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)]'
                }`}
                title={
                  isEn
                    ? 'Show unscheduled items (drag onto any day to schedule)'
                    : 'Tarihsiz kayıtları göster (planlamak için bir güne sürükleyin)'
                }
              >
                <CalendarClock size={12} />
                <span>
                  {isEn
                    ? `No date (${unscheduledRecords.length})`
                    : `Tarihsiz (${unscheduledRecords.length})`}
                </span>
              </button>
            )}

            {/* Calendar layout settings popover */}
            {!readOnly && (
              <div ref={settingsRef} className="relative">
                <button
                  type="button"
                  onClick={() => setSettingsOpen((v) => !v)}
                  className={`p-1 rounded border transition cursor-pointer outline-none ${
                    settingsOpen
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-transparent hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                  title={isEn ? 'Calendar settings' : 'Takvim ayarları'}
                >
                  <SlidersHorizontal size={13} />
                </button>
                {settingsOpen && (
                  <div
                    style={{ boxShadow: 'var(--shadow-lg)' }}
                    className="absolute right-0 top-full mt-1.5 z-50 w-56 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">
                        {isEn ? 'Start week on' : 'Hafta başlangıcı'}
                      </span>
                      <div className="inline-flex rounded border border-[var(--vsc-border)] p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeView({ calendarStartWeekOnSunday: false })
                          }
                          className={`px-1.5 py-0.5 rounded-[3px] cursor-pointer ${
                            !startWeekOnSunday
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {isEn ? 'Mon' : 'Pzt'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeView({ calendarStartWeekOnSunday: true })
                          }
                          className={`px-1.5 py-0.5 rounded-[3px] cursor-pointer ${
                            startWeekOnSunday
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {isEn ? 'Sun' : 'Paz'}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onChangeView({ calendarShowWeekends: !showWeekends })
                      }
                      className="w-full flex items-center justify-between gap-2 py-0.5 text-left cursor-pointer outline-none"
                    >
                      <span className="text-[var(--text-secondary)]">
                        {isEn ? 'Show weekends' : 'Hafta sonlarını göster'}
                      </span>
                      <span
                        className={`inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          showWeekends
                            ? 'bg-[var(--accent)]'
                            : 'bg-[var(--vsc-border-strong)]'
                        }`}
                      >
                        <span
                          className={`h-3 w-3 rounded-full bg-white shadow-xs transition-transform ${
                            showWeekends ? 'translate-x-3' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>

                    {dateProps.length > 1 && (
                      <div className="pt-1.5 border-t border-[var(--vsc-border)] space-y-1">
                        <label className="block text-[11px] text-[var(--text-muted)]">
                          {isEn ? 'Date property' : 'Tarih özelliği'}
                        </label>
                        <select
                          value={activeDateKey}
                          onChange={(e) =>
                            onChangeView({ dateProperty: e.target.value })
                          }
                          className="w-full px-2 py-1 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                        >
                          {dateProps.map((dp) => (
                            <option key={dp.key} value={dp.key}>
                              {dp.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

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

        <div className="flex flex-col md:flex-row">
          <div className="flex-1 min-w-0">
            {/* Weekday Headers */}
            {calendarMode !== 'day' && (
              <div
                className={`grid ${
                  showWeekends ? 'grid-cols-7' : 'grid-cols-5'
                } border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/35`}
              >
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
                calendarMode === 'day'
                  ? 'grid grid-cols-1'
                  : showWeekends
                    ? 'grid grid-cols-7'
                    : 'grid grid-cols-5'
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
                  const hasCalDrag =
                    Boolean(draggedNoteId) ||
                    e.dataTransfer.types.includes('text/kalem-cal-item');
                  if (!canMutateDate || !hasCalDrag) return;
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
                  {(() => {
                    const maxVisible = calendarMode === 'month' && !expandedDays[cell.dateStr] ? 4 : dayItems.length;
                    const visibleDayItems = dayItems.slice(0, maxVisible);
                    const hiddenCount = dayItems.length - visibleDayItems.length;
                    const colsPerRow = showWeekends ? 7 : 5;
                    return (
                      <>
                        {visibleDayItems.map(({ note: item, start, end, spanDays }) => {
                    const c = getEventColors(item);
                    const isEditingItem = canRenameRecord && activeEditingId === item.id;
                    const isMultiDay = spanDays > 1;
                    const isRangeStart = cell.dateStr === start;
                    const isRangeEnd = cell.dateStr === end;
                    const isWeekStart = calendarMode !== 'day' && cellIdx % colsPerRow === 0;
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
                                fallback={getNoteFallbackIcon(item)}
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
                        {hiddenCount > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedDays((prev) => ({
                                ...prev,
                                [cell.dateStr]: true,
                              }));
                            }}
                            className="w-full text-left px-1.5 py-0.5 rounded text-[10.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                          >
                            {isEn ? `+${hiddenCount} more` : `+${hiddenCount} daha`}
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
          </div>

          {/* AppFlowy-style Unscheduled ("No date") Side Drawer */}
          {unscheduledOpen && unscheduledRecords.length > 0 && (
            <div className="w-full md:w-60 shrink-0 border-t md:border-t-0 md:border-l border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 flex flex-col max-h-[560px]">
              <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--vsc-border)] text-xs">
                <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <CalendarClock size={12.5} className="text-[var(--accent)]" />
                  <span>
                    {isEn
                      ? `Unscheduled (${unscheduledRecords.length})`
                      : `Tarihsiz (${unscheduledRecords.length})`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setUnscheduledOpen(false)}
                  className="p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                >
                  <X size={12} />
                </button>
              </div>
              <div className="p-2 space-y-1.5 overflow-y-auto flex-1">
                {unscheduledRecords.map((rec) => {
                  const c = getEventColors(rec);
                  return (
                    <div
                      key={rec.id}
                      draggable={canMutateDate}
                      onDragStart={(e) => {
                        if (!canMutateDate) return;
                        setDraggedNoteId(rec.id);
                        e.dataTransfer.setData('text/kalem-cal-item', rec.id);
                        e.dataTransfer.setData('text/plain', rec.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => {
                        setDraggedNoteId(null);
                        setDropDateStr(null);
                      }}
                      onClick={(e) => onOpenRecord(rec.id, e)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setRecordMenuTarget({
                          record: rec,
                          x: e.clientX,
                          y: e.clientY,
                        });
                      }}
                      className={`group/unsched flex items-center justify-between gap-1.5 px-2 py-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] hover:border-[var(--accent)]/60 transition text-[11.5px] ${
                        canMutateDate ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: c.dot }}
                        />
                        <AppIcon
                          icon={rec.icon}
                          fallback={getNoteFallbackIcon(rec)}
                          size={11}
                          className="text-[var(--text-muted)] shrink-0"
                        />
                        <span className="truncate text-[var(--text-primary)] font-medium">
                          {stripInlineLinksToPlainText(rec.title)}
                        </span>
                      </div>
                      {canMutateDate && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onUpdateNoteFrontmatter(rec.id, {
                              [activeDateKey]: todayStr,
                            });
                          }}
                          className="opacity-0 group-hover/unsched:opacity-100 px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] text-[10px] font-medium shrink-0 cursor-pointer outline-none transition"
                          title={isEn ? 'Schedule for today' : 'Bugüne planla'}
                        >
                          {isEn ? 'Today' : 'Bugün'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <BaseRecordContextMenu
        target={recordMenuTarget}
        isMembersBase={base.systemKind === 'members'}
        readOnly={readOnly}
        onClose={() => setRecordMenuTarget(null)}
        onOpenSidePeek={(id) =>
          onOpenRecordSidePeek
            ? onOpenRecordSidePeek(id)
            : onOpenRecord(id, { altKey: true } as React.MouseEvent)
        }
        onOpenFullPage={(id) =>
          onOpenRecordFull ? onOpenRecordFull(id) : workspaceOpenNote(id)
        }
        onRename={canRenameRecord ? (id) => setEditingId(id) : undefined}
        onCopyRow={handleCopyCalendarRecord}
      />
    </>
  );
};
