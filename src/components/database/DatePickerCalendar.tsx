import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n';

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

const TR_WEEKDAYS_SHORT = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pa'];
const EN_WEEKDAYS_SHORT = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseIso(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function offsetIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toIsoDate(d.getFullYear(), d.getMonth(), d.getDate());
}

interface DatePickerCalendarProps {
  value: string;
  onSelect: (iso: string | null) => void;
}

export const DatePickerCalendar: React.FC<DatePickerCalendarProps> = ({
  value,
  onSelect,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const months = isEn ? EN_MONTHS : TR_MONTHS;
  const weekdaysShort = isEn ? EN_WEEKDAYS_SHORT : TR_WEEKDAYS_SHORT;
  const parsed = parseIso(value);
  const now = new Date();
  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

  const [viewYear, setViewYear] = useState(parsed?.year ?? now.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsed?.month ?? now.getMonth());
  const [textDraft, setTextDraft] = useState(value);

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const list: { iso: string; day: number; inMonth: boolean }[] = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(viewYear, viewMonth - 1, prevMonthDays - i);
      list.push({
        iso: toIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
        day: d.getDate(),
        inMonth: false,
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      list.push({
        iso: toIsoDate(viewYear, viewMonth, day),
        day,
        inMonth: true,
      });
    }

    const total = list.length <= 35 ? 35 : 42;
    let nextDay = 1;
    while (list.length < total) {
      const d = new Date(viewYear, viewMonth + 1, nextDay);
      list.push({
        iso: toIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
        day: d.getDate(),
        inMonth: false,
      });
      nextDay += 1;
    }

    return list;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    onSelect(todayIso);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textDraft.trim();
    if (!trimmed) {
      onSelect(null);
      return;
    }
    // Support YYYY-MM-DD or DD.MM.YYYY
    const isoMatch = parseIso(trimmed);
    if (isoMatch) {
      onSelect(toIsoDate(isoMatch.year, isoMatch.month, isoMatch.day));
      return;
    }
    const trMatch = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (trMatch) {
      const d = Number(trMatch[1]);
      const m = Number(trMatch[2]) - 1;
      const y = Number(trMatch[3]);
      if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
        onSelect(toIsoDate(y, m, d));
      }
    }
  };

  return (
    <div className="p-2 space-y-2.5 select-none text-xs">
      {/* Top Direct Input */}
      <form onSubmit={handleManualSubmit} className="relative">
        <input
          type="text"
          value={textDraft}
          onChange={(e) => setTextDraft(e.target.value)}
          placeholder={isEn ? 'YYYY-MM-DD or DD.MM.YYYY' : 'GG.AA.YYYY veya YYYY-AA-GG'}
          className="w-full px-2.5 py-1.5 pr-7 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] font-mono-code"
        />
        {textDraft && (
          <button
            type="button"
            onClick={() => {
              setTextDraft('');
              onSelect(null);
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
            title={isEn ? 'Clear date' : 'Tarihi temizle'}
          >
            <X size={11} />
          </button>
        )}
      </form>

      {/* Month Header */}
      <div className="flex items-center justify-between px-0.5">
        <span className="font-semibold text-[12.5px] text-[var(--text-primary)]">
          {months[viewMonth]} {viewYear}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={goToday}
            className="px-1.5 py-0.5 rounded hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
          >
            {isEn ? 'Today' : 'Bugün'}
          </button>
          <button
            type="button"
            onClick={goPrevMonth}
            className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
            title={isEn ? 'Previous month' : 'Önceki ay'}
          >
            <ChevronLeft size={13} />
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
            title={isEn ? 'Next month' : 'Sonraki ay'}
          >
            <ChevronRight size={13} />
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {weekdaysShort.map((wd) => (
          <div
            key={wd}
            className="py-1 text-[10.5px] font-medium text-[var(--text-muted)]"
          >
            {wd}
          </div>
        ))}

        {/* Day Cells */}
        {cells.map((cell) => {
          const isSelected = Boolean(value && cell.iso === value.slice(0, 10));
          const isToday = cell.iso === todayIso;
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => onSelect(cell.iso)}
              className={`h-7 w-full rounded-md text-[11.5px] flex items-center justify-center transition cursor-pointer outline-none ${
                isSelected
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                  : isToday
                    ? 'ring-1 ring-inset ring-[var(--accent)]/70 text-[var(--text-primary)] font-semibold hover:bg-[var(--vsc-hover)]'
                    : cell.inMonth
                      ? 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      : 'text-[var(--text-muted)]/45 hover:bg-[var(--vsc-hover)] hover:text-[var(--text-muted)]'
              }`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      {/* Quick Presets Footer */}
      <div className="pt-1.5 border-t border-[var(--vsc-border)] flex items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onSelect(offsetIso(0))}
            className="px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
          >
            {isEn ? 'Today' : 'Bugün'}
          </button>
          <button
            type="button"
            onClick={() => onSelect(offsetIso(1))}
            className="px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
          >
            {isEn ? 'Tomorrow' : 'Yarın'}
          </button>
          <button
            type="button"
            onClick={() => onSelect(offsetIso(7))}
            className="px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
          >
            {isEn ? '+1 Week' : '+1 Hafta'}
          </button>
        </div>

        {value && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="px-2 py-1 rounded-md hover:bg-[var(--crimson-soft)] text-[11px] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none"
          >
            {isEn ? 'Clear' : 'Temizle'}
          </button>
        )}
      </div>
    </div>
  );
};
