import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BaseConfig, BasePropertyDef, BaseViewConfig } from '@shared/types';
import { resolveSubItemConfig } from '@shared/baseEngine';
import { useDismissable } from '@/hooks/useDismissable';
import { useI18n } from '@/lib/i18n';
import { ListTree, Plus } from 'lucide-react';

interface BaseSubItemsTriggerProps {
  base: BaseConfig;
  allBases: BaseConfig[];
  view: BaseViewConfig;
  onUpdateBase: (nextBase: BaseConfig) => void;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
}

export const BaseSubItemsTrigger: React.FC<BaseSubItemsTriggerProps> = ({
  base,
  allBases,
  view,
  onUpdateBase,
  onChangeView,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => setOpen(false), []);
  useDismissable(open, close, panelRef);

  const subConfig = useMemo(
    () => resolveSubItemConfig(base, view, allBases),
    [base, view, allBases]
  );

  const width = 276;

  useEffect(() => {
    if (!open || !btnRef.current) return;
    const update = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const left = Math.min(
        Math.max(10, rect.right - width),
        window.innerWidth - width - 10
      );
      const top = Math.min(rect.bottom + 6, window.innerHeight - 260);
      setCoords({ top: Math.max(10, top), left });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open]);

  const handleToggleEnabled = () => {
    if (subConfig.enabled) {
      onChangeView({ subItemProperty: '' });
      return;
    }
    if (subConfig.availableProps.length > 0) {
      onChangeView({ subItemProperty: subConfig.availableProps[0].key });
      return;
    }
    handleCreateSubItemProperties();
  };

  const handleCreateSubItemProperties = () => {
    const existingKeys = new Set(base.properties.map((p) => p.key));
    const parentKey = existingKeys.has('parent_task')
      ? `parent_item_${Date.now().toString().slice(-3)}`
      : 'parent_task';
    const subKey = existingKeys.has('sub_task')
      ? `sub_items_${Date.now().toString().slice(-3)}`
      : 'sub_task';

    const parentProp: BasePropertyDef = {
      key: parentKey,
      label: isEn ? 'Parent item' : 'Üst öğe',
      type: 'relation',
      relationTarget: base.id,
      multiRelation: true,
      pairedRelationKey: subKey,
    };
    const subProp: BasePropertyDef = {
      key: subKey,
      label: isEn ? 'Sub-items' : 'Alt öğeler',
      type: 'relation',
      relationTarget: base.id,
      multiRelation: true,
      pairedRelationKey: parentKey,
    };

    const nextViews = base.views.map((v) =>
      v.id === view.id ? { ...v, subItemProperty: parentKey } : v
    );
    onUpdateBase({
      ...base,
      properties: [...base.properties, parentProp, subProp],
      views: nextViews,
    });
    onChangeView({ subItemProperty: parentKey });
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((curr) => !curr)}
        title={isEn ? 'Configure hierarchical sub-items' : 'Hiyerarşik alt öğeleri ayarla'}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer transition outline-none ${
          subConfig.enabled
            ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)]'
        }`}
      >
        <ListTree size={12} />
        <span>{isEn ? 'Sub-items' : 'Alt öğeler'}</span>
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              top: coords.top,
              left: coords.left,
              width,
              boxShadow: 'var(--shadow-lg)',
            }}
            className="fixed z-[130] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3 text-xs select-none notion-font-sans space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <ListTree size={13} className="text-[var(--accent)]" />
                <span>{isEn ? 'Sub-items' : 'Alt öğeler'}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={subConfig.enabled}
                onClick={handleToggleEnabled}
                className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors cursor-pointer outline-none ${
                  subConfig.enabled
                    ? 'bg-[var(--accent)]'
                    : 'bg-[var(--vsc-border-strong)]'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform ${
                    subConfig.enabled ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              {isEn
                ? 'Display parent and child records as an expandable hierarchy in table view.'
                : 'Üst ve alt kayıtları tablo görünümünde açılıp kapanabilir hiyerarşi olarak gösterir.'}
            </p>

            {subConfig.availableProps.length > 0 ? (
              <div className="space-y-1.5 pt-1 border-t border-[var(--vsc-border)]/70">
                <label className="block text-[10.5px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  {isEn ? 'Hierarchy Relation' : 'Hiyerarşi İlişkisi'}
                </label>
                <select
                  value={subConfig.enabled ? subConfig.primaryKey || '' : ''}
                  onChange={(e) => {
                    const nextKey = e.target.value;
                    onChangeView({ subItemProperty: nextKey });
                  }}
                  className="w-full rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
                >
                  <option value="">{isEn ? 'Off (Flat table)' : 'Kapalı (Düz tablo)'}</option>
                  {subConfig.availableProps.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>

                {subConfig.enabled && subConfig.parentKey && subConfig.childrenKey && (
                  <div className="text-[10.5px] text-[var(--text-muted)] px-0.5">
                    {isEn
                      ? `Paired: ${
                          base.properties.find((p) => p.key === subConfig.parentKey)?.label ||
                          subConfig.parentKey
                        } ↔ ${
                          base.properties.find((p) => p.key === subConfig.childrenKey)?.label ||
                          subConfig.childrenKey
                        }`
                      : `Eşleşti: ${
                          base.properties.find((p) => p.key === subConfig.parentKey)?.label ||
                          subConfig.parentKey
                        } ↔ ${
                          base.properties.find((p) => p.key === subConfig.childrenKey)?.label ||
                          subConfig.childrenKey
                        }`}
                  </div>
                )}
              </div>
            ) : (
              <div className="pt-1 border-t border-[var(--vsc-border)]/70">
                <button
                  type="button"
                  onClick={handleCreateSubItemProperties}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                >
                  <Plus size={12} />
                  <span>
                    {isEn ? 'Enable & create sub-item properties' : 'Alt öğe özelliklerini oluştur ve aç'}
                  </span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};
