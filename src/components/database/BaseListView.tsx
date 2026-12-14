import React, { useMemo, useState } from 'react';
import type {
  BaseConfig,
  BaseOption,
  BasePropertyDef,
  BaseViewConfig,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import { toStringList } from '@shared/baseEngine';
import {
  BasePropertyCell,
  TagPill,
  getOptionColors,
} from './BasePropertyCell';
import { AppIcon } from '@/components/common/AppIcon';
import { useI18n } from '@/lib/i18n';
import { ChevronRight, Plus } from 'lucide-react';

const EMPTY_GROUP_KEY = '__empty__';

interface BaseListViewProps {
  base: BaseConfig;
  allNotes: NoteSummary[];
  view: BaseViewConfig;
  records: NoteSummary[];
  visibleProps: BasePropertyDef[];
  onOpenRecord: (noteId: string, e?: React.MouseEvent) => void;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateRecord: (overrides?: Partial<NoteFrontmatter>) => Promise<void>;
  onAddOption: (propKey: string, option: BaseOption) => void;
  onUpdateBase: (nextBase: BaseConfig) => void;
}

export const BaseListView: React.FC<BaseListViewProps> = ({
  base,
  allNotes,
  view,
  records,
  visibleProps,
  onOpenRecord,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onAddOption,
  onUpdateBase,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const emptyGroupLabel = isEn ? 'Empty' : 'Boş';
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const groupProp = useMemo(() => {
    if (!view.tableGroupBy) return null;
    return base.properties.find((p) => p.key === view.tableGroupBy) || null;
  }, [base.properties, view.tableGroupBy]);

  const groupedSections = useMemo(() => {
    if (!groupProp) return null;
    const order: { value: string; color: string }[] = [];
    const buckets = new Map<string, NoteSummary[]>();

    for (const opt of groupProp.options || []) {
      order.push(opt);
      buckets.set(opt.value, []);
    }

    for (const rec of records) {
      const raw = rec.frontmatter[groupProp.key];
      const vals = Array.isArray(raw)
        ? toStringList(raw)
        : raw !== undefined && raw !== null && String(raw).trim() !== ''
          ? [String(raw)]
          : [EMPTY_GROUP_KEY];
      const primary = vals[0] || EMPTY_GROUP_KEY;
      if (!buckets.has(primary)) {
        order.push({ value: primary, color: 'slate' });
        buckets.set(primary, []);
      }
      buckets.get(primary)!.push(rec);
    }

    return order
      .map((b) => ({ ...b, items: buckets.get(b.value) || [] }))
      .filter((g) => g.items.length > 0);
  }, [groupProp, records]);

  const handleUpdateOptions = (propKey: string, nextOptions: BaseOption[]) => {
    onUpdateBase({
      ...base,
      properties: base.properties.map((p) =>
        p.key === propKey ? { ...p, options: nextOptions } : p
      ),
    });
  };

  // Only render properties that actually have a value on this row (clean Notion List look)
  const hasValue = (rec: NoteSummary, prop: BasePropertyDef) => {
    if (prop.type === 'tags') return rec.tags.length > 0;
    if (prop.type === 'created_time' || prop.type === 'formula') return true;
    const raw = rec.frontmatter[prop.key];
    if (raw === undefined || raw === null || raw === '') return false;
    if (Array.isArray(raw)) return raw.length > 0;
    return true;
  };

  const renderRow = (rec: NoteSummary) => {
    const propsToShow = visibleProps.filter(
      (p) => p.key !== groupProp?.key && hasValue(rec, p)
    );

    return (
      <div
        key={rec.id}
        onClick={(e) => onOpenRecord(rec.id, e)}
        className="group/row w-full flex items-center justify-between gap-4 px-2.5 py-1.5 rounded-md hover:bg-[var(--notion-hover)] transition cursor-pointer border-b border-[var(--vsc-border)]/35 last:border-b-0"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <AppIcon
            icon={rec.icon}
            fallback="file-text"
            size={14}
            className="text-[var(--text-muted)]"
          />
          <span className="text-[13px] font-medium text-[var(--text-primary)] truncate border-b border-transparent group-hover/row:border-[var(--vsc-border-strong)] leading-snug transition-colors">
            {rec.title}
          </span>
        </div>

        <div
          className="flex items-center gap-2 shrink-0 justify-end"
          onClick={(e) => e.stopPropagation()}
        >
          {propsToShow.map((prop) => (
            <div key={prop.key} className="shrink-0">
              <BasePropertyCell
                note={rec}
                prop={prop}
                allNotes={allNotes}
                onUpdate={(patch) => onUpdateNoteFrontmatter(rec.id, patch)}
                onAddOption={onAddOption}
                onUpdateOptions={handleUpdateOptions}
                onOpenNote={(id) => onOpenRecord(id)}
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (groupProp && groupedSections) {
    return (
      <div className="w-full space-y-4">
        {groupedSections.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">
            {isEn ? 'No matching records found.' : 'Eşleşen kayıt bulunamadı.'}
          </div>
        ) : (
          groupedSections.map((grp) => {
            const isCollapsed = collapsedGroups[grp.value] ?? false;
            const isEmpty = grp.value === EMPTY_GROUP_KEY;
            const colors = getOptionColors(groupProp.options, grp.value);
            return (
              <div key={grp.value} className="space-y-1">
                <div className="flex items-center gap-2 py-0.5 select-none">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [grp.value]: !prev[grp.value],
                      }))
                    }
                    className="p-0.5 rounded hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                  >
                    <ChevronRight
                      size={13}
                      className="transition-transform"
                      style={{ transform: isCollapsed ? 'rotate(0deg)' : 'rotate(90deg)' }}
                    />
                  </button>
                  <TagPill
                    label={isEmpty ? emptyGroupLabel : grp.value}
                    colors={isEmpty ? null : colors}
                    pill={groupProp.type === 'status'}
                  />
                  <span className="text-[11.5px] font-mono-code text-[var(--text-muted)]">
                    {grp.items.length}
                  </span>
                </div>

                {!isCollapsed && (
                  <div className="w-full border-t border-[var(--vsc-border)]/60 pt-0.5">
                    {grp.items.map(renderRow)}
                    <button
                      type="button"
                      onClick={() =>
                        onCreateRecord(
                          isEmpty
                            ? {}
                            : {
                                [groupProp.key]:
                                  groupProp.type === 'multi_select'
                                    ? [grp.value]
                                    : grp.value,
                              }
                        )
                      }
                      className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] flex items-center gap-1.5 cursor-pointer outline-none"
                    >
                      <Plus size={12} /> {isEn ? 'New record' : 'Yeni kayıt'}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    );
  }

  return (
    <div className="w-full">
      {records.length === 0 ? (
        <div className="py-8 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'No records in this view.' : 'Bu görünümde kayıt yok.'}
        </div>
      ) : (
        <div className="w-full">{records.map(renderRow)}</div>
      )}

      <button
        type="button"
        onClick={() => onCreateRecord()}
        className="w-full text-left px-2.5 py-1.5 mt-0.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] flex items-center gap-1.5 cursor-pointer outline-none"
      >
        <Plus size={12} /> {isEn ? 'New' : 'Yeni'}
      </button>
    </div>
  );
};
