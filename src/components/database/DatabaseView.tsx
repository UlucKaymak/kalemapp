import React, { useMemo, useState } from 'react';
import type {
  DatabaseConfig,
  DatabaseViewType,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Columns3,
  ExternalLink,
  Plus,
  Search,
  Table2,
  ArrowUpDown,
} from 'lucide-react';

interface DatabaseViewProps {
  database: DatabaseConfig;
  notes: NoteSummary[];
  onOpenNote: (noteId: string) => void;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateRecord: (
    folder: string,
    title: string,
    frontmatter: NoteFrontmatter
  ) => Promise<void>;
  onUpdateDatabaseConfig: (config: DatabaseConfig) => Promise<void>;
}

const BADGE_STYLES: Record<string, { bg: string; fg: string }> = {
  terracotta: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
  sage: { bg: 'var(--sage-soft)', fg: 'var(--sage)' },
  ochre: { bg: 'var(--ochre-soft)', fg: 'var(--ochre)' },
  slate: { bg: 'var(--slate-soft)', fg: 'var(--slate)' },
  plum: { bg: 'var(--plum-soft)', fg: 'var(--plum)' },
  crimson: { bg: 'var(--crimson-soft)', fg: 'var(--crimson)' },
};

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

const TR_WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

export const DatabaseView: React.FC<DatabaseViewProps> = ({
  database,
  notes,
  onOpenNote,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onUpdateDatabaseConfig,
}) => {
  const [view, setView] = useState<DatabaseViewType>(database.defaultView || 'kanban');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'title' | 'status' | 'priority' | 'dueDate'>('dueDate');
  const [sortAsc, setSortAsc] = useState(true);
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());

  const statusProp = useMemo(
    () =>
      database.properties.find((p) => p.key === database.groupBy) ||
      database.properties.find((p) => p.type === 'status') || {
        key: 'status',
        label: 'Durum',
        type: 'status' as const,
        options: [
          { value: 'Planlandı', color: 'slate' },
          { value: 'Devam Ediyor', color: 'terracotta' },
          { value: 'İncelemede', color: 'ochre' },
          { value: 'Tamamlandı', color: 'sage' },
        ],
      },
    [database]
  );

  const priorityProp = useMemo(
    () =>
      database.properties.find((p) => p.type === 'priority') || {
        key: 'priority',
        label: 'Öncelik',
        type: 'priority' as const,
        options: [
          { value: 'Yüksek', color: 'crimson' },
          { value: 'Orta', color: 'ochre' },
          { value: 'Düşük', color: 'sage' },
        ],
      },
    [database]
  );

  const records = useMemo(() => {
    const q = search.trim().toLowerCase();
    const inDb = notes.filter((n) => n.folder === database.id);
    const filtered = q
      ? inDb.filter((n) => {
          const hay = `${n.title} ${n.excerpt} ${String(n.frontmatter.status || '')} ${String(n.frontmatter.assignee || '')} ${n.tags.join(' ')}`.toLowerCase();
          return hay.includes(q);
        })
      : inDb;

    return [...filtered].sort((a, b) => {
      let va = '';
      let vb = '';
      if (sortBy === 'title') {
        va = a.title;
        vb = b.title;
      } else {
        va = String(a.frontmatter[sortBy] || '');
        vb = String(b.frontmatter[sortBy] || '');
      }
      const cmp = va.localeCompare(vb, 'tr');
      return sortAsc ? cmp : -cmp;
    });
  }, [notes, database.id, search, sortBy, sortAsc]);

  const getOptionColor = (
    options: { value: string; color: string }[] | undefined,
    value: string
  ) => {
    const found = options?.find((o) => o.value === value);
    return BADGE_STYLES[found?.color || 'slate'] || BADGE_STYLES.slate;
  };

  const handleSwitchView = (nextView: DatabaseViewType) => {
    setView(nextView);
    if (nextView !== database.defaultView) {
      onUpdateDatabaseConfig({ ...database, defaultView: nextView });
    }
  };

  const handleQuickAdd = async (overrides: Partial<NoteFrontmatter> = {}) => {
    const today = new Date().toISOString().slice(0, 10);
    await onCreateRecord(database.id, 'Yeni Görev', {
      icon: '📝',
      status: statusProp.options?.[0]?.value || 'Planlandı',
      priority: 'Orta',
      dueDate: today,
      done: false,
      ...overrides,
    });
  };

  const toggleSort = (col: 'title' | 'status' | 'priority' | 'dueDate') => {
    if (sortBy === col) setSortAsc((v) => !v);
    else {
      setSortBy(col);
      setSortAsc(true);
    }
  };

  // Calendar Grid Builder (Monday-first week for Turkey)
  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(calYear, calMonth, 1);
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    // Convert JS Sunday=0..Saturday=6 to Monday=0..Sunday=6
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

    const cells: { dateStr: string; dayNum: number; inCurrentMonth: boolean }[] = [];

    // Leading days from previous month
    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(calYear, calMonth - 1, prevMonthDays - i);
      cells.push({
        dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        dayNum: d.getDate(),
        inCurrentMonth: false,
      });
    }

    // Current month
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({
        dateStr: `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        dayNum: day,
        inCurrentMonth: true,
      });
    }

    // Trailing days to complete 35 or 42 cells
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

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--bg-canvas)]">
      {/* Database Header */}
      <div className="px-8 pt-7 pb-4 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3">
            <span className="text-4xl leading-none mt-0.5">{database.icon}</span>
            <div>
              <h1 className="font-serif-display text-3xl sm:text-4xl leading-tight text-[var(--text-primary)]">
                {database.name}
              </h1>
              {database.description && (
                <p className="text-xs text-[var(--text-muted)] mt-1 max-w-2xl">
                  {database.description}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleQuickAdd()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition cursor-pointer shadow-xs"
          >
            <Plus size={14} />
            Yeni Kayıt (.md)
          </button>
        </div>

        {/* View Switcher + Search */}
        <div className="mt-5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1 bg-[var(--bg-sidebar)] p-1 rounded-xl border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => handleSwitchView('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                view === 'table'
                  ? 'bg-[var(--bg-elevated)] text-[var(--accent)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Table2 size={14} />
              Tablo
            </button>
            <button
              type="button"
              onClick={() => handleSwitchView('kanban')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                view === 'kanban'
                  ? 'bg-[var(--bg-elevated)] text-[var(--accent)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Columns3 size={14} />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => handleSwitchView('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                view === 'calendar'
                  ? 'bg-[var(--bg-elevated)] text-[var(--accent)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <CalendarIcon size={14} />
              Takvim
            </button>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-[var(--text-muted)]">
              {records.length} kayıt
            </span>
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Veritabanında filtrele..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] w-52"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Active Database View Content */}
      <div className="flex-1 overflow-auto p-6 sm:p-8">
        {/* ---------- TABLE VIEW ---------- */}
        {view === 'table' && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/70 text-[var(--text-muted)]">
                  <th className="py-2.5 px-3 w-10 text-center">✓</th>
                  <th className="py-2.5 px-3 min-w-[220px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('title')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Başlık
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[140px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Durum
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[110px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('priority')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Öncelik
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[135px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('dueDate')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Hedef Tarih
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 min-w-[120px] font-semibold">Sorumlu</th>
                  <th className="py-2.5 px-3 min-w-[160px] font-semibold">Etiketler</th>
                </tr>
              </thead>
              <tbody>
                {records.map((rec) => {
                  const statusVal = String(rec.frontmatter.status || 'Planlandı');
                  const prioVal = String(rec.frontmatter.priority || 'Orta');
                  const statusColors = getOptionColor(statusProp.options, statusVal);
                  const prioColors = getOptionColor(priorityProp.options, prioVal);

                  return (
                    <tr
                      key={rec.id}
                      className="border-b border-[var(--border-subtle)]/70 hover:bg-[var(--bg-hover)] transition group"
                    >
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(rec.frontmatter.done)}
                          onChange={(e) =>
                            onUpdateNoteFrontmatter(rec.id, {
                              done: e.target.checked,
                              status: e.target.checked ? 'Tamamlandı' : statusVal,
                            })
                          }
                          className="accent-[var(--accent)] w-4 h-4 cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => onOpenNote(rec.id)}
                          className="flex items-center gap-2 font-medium text-[var(--text-primary)] hover:text-[var(--accent)] cursor-pointer text-left"
                        >
                          <span>{rec.icon || '📄'}</span>
                          <span
                            className={
                              rec.frontmatter.done
                                ? 'line-through opacity-60'
                                : ''
                            }
                          >
                            {rec.title}
                          </span>
                          <ExternalLink
                            size={11}
                            className="opacity-0 group-hover:opacity-60 shrink-0"
                          />
                        </button>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={statusVal}
                          onChange={(e) =>
                            onUpdateNoteFrontmatter(rec.id, {
                              status: e.target.value,
                              done: e.target.value === 'Tamamlandı',
                            })
                          }
                          style={{
                            backgroundColor: statusColors.bg,
                            color: statusColors.fg,
                          }}
                          className="rounded-full px-2.5 py-1 font-semibold outline-none border-none cursor-pointer"
                        >
                          {(statusProp.options || []).map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.value}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={prioVal}
                          onChange={(e) =>
                            onUpdateNoteFrontmatter(rec.id, {
                              priority: e.target.value,
                            })
                          }
                          style={{
                            backgroundColor: prioColors.bg,
                            color: prioColors.fg,
                          }}
                          className="rounded-full px-2.5 py-1 font-semibold outline-none border-none cursor-pointer"
                        >
                          {(priorityProp.options || []).map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.value}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="date"
                          value={String(rec.frontmatter.dueDate || '')}
                          onChange={(e) =>
                            onUpdateNoteFrontmatter(rec.id, {
                              dueDate: e.target.value,
                            })
                          }
                          className="bg-transparent text-[var(--text-secondary)] outline-none focus:text-[var(--text-primary)] cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          defaultValue={String(rec.frontmatter.assignee || '')}
                          onBlur={(e) => {
                            if (e.target.value !== String(rec.frontmatter.assignee || '')) {
                              onUpdateNoteFrontmatter(rec.id, {
                                assignee: e.target.value,
                              });
                            }
                          }}
                          placeholder="—"
                          className="bg-transparent text-[var(--text-secondary)] outline-none focus:text-[var(--text-primary)] w-24"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1">
                          {rec.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[10px]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {records.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-12 text-center text-xs text-[var(--text-muted)]"
                    >
                      Henüz kayıt yok. Sağ üstteki &ldquo;Yeni Kayıt&rdquo; düğmesine tıkla.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ---------- KANBAN VIEW ---------- */}
        {view === 'kanban' && (
          <div className="flex gap-4 items-start overflow-x-auto pb-4 min-h-full">
            {(statusProp.options || []).map((col) => {
              const colCards = records.filter(
                (r) => String(r.frontmatter[statusProp.key] || statusProp.options?.[0]?.value) === col.value
              );
              const colColors = BADGE_STYLES[col.color] || BADGE_STYLES.slate;
              const isDropTarget = dragOverColumn === col.value;

              return (
                <div
                  key={col.value}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverColumn(col.value);
                  }}
                  onDragLeave={() => {
                    if (dragOverColumn === col.value) setDragOverColumn(null);
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setDragOverColumn(null);
                    const noteId = e.dataTransfer.getData('text/plain') || draggedNoteId;
                    setDraggedNoteId(null);
                    if (noteId) {
                      await onUpdateNoteFrontmatter(noteId, {
                        [statusProp.key]: col.value,
                        done: col.value === 'Tamamlandı',
                      });
                    }
                  }}
                  className={`w-[285px] shrink-0 rounded-2xl border p-3 transition ${
                    isDropTarget
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/70'
                  }`}
                >
                  {/* Column Header */}
                  <div className="flex items-center justify-between px-1 mb-3">
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                      style={{ backgroundColor: colColors.bg, color: colColors.fg }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: colColors.fg }}
                      />
                      {col.value}
                    </span>
                    <span className="text-xs font-mono-code text-[var(--text-muted)]">
                      {colCards.length}
                    </span>
                  </div>

                  {/* Cards */}
                  <div className="space-y-2.5">
                    {colCards.map((card) => {
                      const prio = String(card.frontmatter.priority || '');
                      const prioStyle = getOptionColor(priorityProp.options, prio);
                      return (
                        <div
                          key={card.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedNoteId(card.id);
                            e.dataTransfer.setData('text/plain', card.id);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => {
                            setDraggedNoteId(null);
                            setDragOverColumn(null);
                          }}
                          onClick={() => onOpenNote(card.id)}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 hover:border-[var(--accent)] transition cursor-pointer group"
                          style={{ boxShadow: 'var(--shadow-sm)' }}
                        >
                          <div className="flex items-start gap-2 mb-1.5">
                            <span className="text-base leading-none mt-0.5">
                              {card.icon || '📄'}
                            </span>
                            <div className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition leading-snug">
                              {card.title}
                            </div>
                          </div>

                          {card.excerpt && (
                            <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 mb-3 leading-relaxed">
                              {card.excerpt}
                            </p>
                          )}

                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              {prio && (
                                <span
                                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                                  style={{
                                    backgroundColor: prioStyle.bg,
                                    color: prioStyle.fg,
                                  }}
                                >
                                  {prio}
                                </span>
                              )}
                              {card.frontmatter.dueDate && (
                                <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                                  {String(card.frontmatter.dueDate)}
                                </span>
                              )}
                            </div>

                            {card.frontmatter.assignee && (
                              <span className="text-[10px] px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                                {String(card.frontmatter.assignee)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Quick Add in Column */}
                  <button
                    type="button"
                    onClick={() =>
                      handleQuickAdd({
                        [statusProp.key]: col.value,
                        done: col.value === 'Tamamlandı',
                      })
                    }
                    className="mt-2.5 w-full py-1.5 px-2.5 rounded-xl text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Plus size={13} />
                    Kart ekle
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* ---------- CALENDAR VIEW ---------- */}
        {view === 'calendar' && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden">
            {/* Month Navigation */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/60">
              <div className="flex items-center gap-3">
                <h3 className="font-serif-display text-2xl text-[var(--text-primary)]">
                  {TR_MONTHS[calMonth]} {calYear}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    const t = new Date();
                    setCalYear(t.getFullYear());
                    setCalMonth(t.getMonth());
                  }}
                  className="text-xs px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent)] text-[var(--text-secondary)] cursor-pointer"
                >
                  Bugün
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalMonth(11);
                      setCalYear((y) => y - 1);
                    } else {
                      setCalMonth((m) => m - 1);
                    }
                  }}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalMonth(0);
                      setCalYear((y) => y + 1);
                    } else {
                      setCalMonth((m) => m + 1);
                    }
                  }}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            {/* Weekday Headers */}
            <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/35">
              {TR_WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="py-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] text-center"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* Calendar Grid Cells */}
            <div className="grid grid-cols-7">
              {calendarDays.map((cell) => {
                const dayItems = records.filter(
                  (r) => String(r.frontmatter[database.dateProperty || 'dueDate'] || '') === cell.dateStr
                );
                const isToday = cell.dateStr === todayStr;

                return (
                  <div
                    key={cell.dateStr}
                    className={`min-h-[112px] p-2 border-b border-r border-[var(--border-subtle)]/70 flex flex-col group ${
                      cell.inCurrentMonth
                        ? 'bg-[var(--bg-elevated)]'
                        : 'bg-[var(--bg-sidebar)]/40 opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span
                        className={`text-xs font-medium w-6 h-6 rounded-full flex items-center justify-center ${
                          isToday
                            ? 'bg-[var(--accent)] text-white font-bold'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickAdd({
                            [database.dateProperty || 'dueDate']: cell.dateStr,
                          })
                        }
                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--accent)] transition cursor-pointer"
                        title={`${cell.dateStr} için yeni kayıt ekle`}
                      >
                        <Plus size={12} />
                      </button>
                    </div>

                    <div className="space-y-1 flex-1">
                      {dayItems.map((item) => {
                        const st = String(item.frontmatter.status || 'Planlandı');
                        const stColor = getOptionColor(statusProp.options, st);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onOpenNote(item.id)}
                            style={{
                              backgroundColor: stColor.bg,
                              color: stColor.fg,
                            }}
                            className="w-full text-left px-2 py-1 rounded-md text-[11px] font-medium truncate hover:brightness-95 transition cursor-pointer flex items-center gap-1"
                          >
                            <span>{item.icon || '📄'}</span>
                            <span className="truncate">{item.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
