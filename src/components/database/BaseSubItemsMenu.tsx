import React, { useMemo } from 'react';
import type { BaseConfig, BasePropertyDef, BaseViewConfig } from '@shared/types';
import { resolveSubItemConfig } from '@shared/baseEngine';
import { useI18n } from '@/lib/i18n';
import { ListTree } from 'lucide-react';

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

  const subConfig = useMemo(
    () => resolveSubItemConfig(base, view, allBases),
    [base, view, allBases]
  );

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

  return (
    <button
      type="button"
      aria-pressed={subConfig.enabled}
      onClick={handleToggleEnabled}
      title={
        subConfig.enabled
          ? isEn
            ? 'Turn off sub-items'
            : 'Alt öğeleri kapat'
          : isEn
            ? 'Turn on sub-items'
            : 'Alt öğeleri aç'
      }
      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer transition outline-none ${
        subConfig.enabled
          ? 'text-[var(--accent)] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] font-medium'
          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)]'
      }`}
    >
      <ListTree size={12} />
      <span>{isEn ? 'Sub-items' : 'Alt öğeler'}</span>
    </button>
  );
};
