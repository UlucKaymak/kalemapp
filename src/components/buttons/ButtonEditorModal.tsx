import React, { useMemo, useRef, useState } from 'react';
import type {
  BaseConfig,
  NoteSummary,
  ResolvedLocale,
} from '@shared/types';
import type { NoteTemplate } from '@/lib/noteTemplates';
import { AppIcon } from '@/components/common/AppIcon';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import { useDismissable } from '@/hooks/useDismissable';
import {
  BUTTON_COLOR_OPTIONS,
  collectPropertiesFromBases,
  createActionId,
  createDefaultAction,
  findMatchingNotesInBases,
  getAvailableOutputVars,
  getButtonColorHex,
  PREV_FOLDER_TOKEN,
  PREV_NOTE_TOKEN,
  type ActionButtonConfig,
  type BasePropertyOperator,
  type ButtonAction,
  type ButtonColorId,
} from '@/lib/actionButtons';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Check,
  Copy,
  Database,
  FilePlus,
  FileText,
  FolderPlus,
  PencilLine,
  Plus,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';

interface ButtonEditorModalProps {
  initialButton?: ActionButtonConfig | null;
  presetActionType?: ButtonAction['type'];
  bases: BaseConfig[];
  notes: NoteSummary[];
  folders: string[];
  templates: NoteTemplate[];
  locale: ResolvedLocale;
  onSave: (button: ActionButtonConfig) => void;
  onClose: () => void;
}

const OPERATOR_OPTIONS: {
  value: BasePropertyOperator;
  labelTr: string;
  labelEn: string;
  needsValue: boolean;
}[] = [
  { value: 'equals', labelTr: 'Eşittir (=)', labelEn: 'Equals (=)', needsValue: true },
  { value: 'not_equals', labelTr: 'Eşit değildir (≠)', labelEn: 'Not equals (≠)', needsValue: true },
  { value: 'contains', labelTr: 'İçerir', labelEn: 'Contains', needsValue: true },
  { value: 'is_empty', labelTr: 'Boş', labelEn: 'Is empty', needsValue: false },
  { value: 'is_not_empty', labelTr: 'Boş değil', labelEn: 'Is not empty', needsValue: false },
  { value: 'is_true', labelTr: 'İşaretli (true)', labelEn: 'Checked (true)', needsValue: false },
  { value: 'is_false', labelTr: 'İşaretsiz (false)', labelEn: 'Unchecked (false)', needsValue: false },
];

interface ActionCatalogItem {
  type: ButtonAction['type'];
  category: 'bases' | 'templates' | 'flow';
  titleTr: string;
  titleEn: string;
  descTr: string;
  descEn: string;
  accentBg: string;
  accentText: string;
  icon: React.ReactNode;
}

const ACTION_CATALOG: ActionCatalogItem[] = [
  {
    type: 'delete-base-records',
    category: 'bases',
    titleTr: "Base'den Dosya Sil",
    titleEn: 'Delete Base Files',
    descTr: "Seçili Base'lerdeki eşleşen dosyaları sil",
    descEn: 'Delete matching files in selected Bases',
    accentBg: 'bg-rose-500/15',
    accentText: 'text-rose-400',
    icon: <Trash2 size={14} />,
  },
  {
    type: 'update-base-property',
    category: 'bases',
    titleTr: 'Base Özelliği Güncelle',
    titleEn: 'Update Base Property',
    descTr: 'Eşleşen kayıtların özelliğini değiştir',
    descEn: 'Batch update a property on matching files',
    accentBg: 'bg-amber-500/15',
    accentText: 'text-amber-400',
    icon: <PencilLine size={14} />,
  },
  {
    type: 'open-base',
    category: 'bases',
    titleTr: 'Base Aç',
    titleEn: 'Open Base',
    descTr: 'Seçili Base görünümünü sekmede aç',
    descEn: 'Open a selected Base in a tab',
    accentBg: 'bg-orange-500/15',
    accentText: 'text-orange-400',
    icon: <Database size={14} />,
  },
  {
    type: 'create-folder-with-templates',
    category: 'templates',
    titleTr: 'Yeni Klasör + Template Aç',
    titleEn: 'New Folder + Templates',
    descTr: 'Klasör oluştur ve içine Markdown şablonları aç',
    descEn: 'Create folder and Markdown templates inside',
    accentBg: 'bg-emerald-500/15',
    accentText: 'text-emerald-400',
    icon: <FolderPlus size={14} />,
  },
  {
    type: 'create-note-from-template',
    category: 'templates',
    titleTr: "Template'ten Not Oluştur",
    titleEn: 'Create Note from Template',
    descTr: 'Seçili şablondan yeni Markdown notu aç',
    descEn: 'Create a Markdown note from a template',
    accentBg: 'bg-blue-500/15',
    accentText: 'text-blue-400',
    icon: <FilePlus size={14} />,
  },
  {
    type: 'open-note',
    category: 'flow',
    titleTr: 'Not Aç',
    titleEn: 'Open Note',
    descTr: 'Belirli bir notu sekmede aç',
    descEn: 'Open a specific note in a tab',
    accentBg: 'bg-indigo-500/15',
    accentText: 'text-indigo-400',
    icon: <FileText size={14} />,
  },
  {
    type: 'show-toast',
    category: 'flow',
    titleTr: 'Bildirim Göster',
    titleEn: 'Show Notification',
    descTr: 'Akış sonunda veya ortasında özel mesaj göster',
    descEn: 'Show a custom toast notification',
    accentBg: 'bg-purple-500/15',
    accentText: 'text-purple-400',
    icon: <Bell size={14} />,
  },
];

export const ButtonEditorModal: React.FC<ButtonEditorModalProps> = ({
  initialButton,
  presetActionType,
  bases,
  notes,
  folders,
  templates,
  locale,
  onSave,
  onClose,
}) => {
  const isEn = locale === 'en';

  const [name, setName] = useState<string>(() => {
    if (initialButton) return initialButton.name;
    if (presetActionType === 'delete-base-records') {
      return isEn ? 'Clean Up Base Files' : "Base'den Dosya Temizle";
    }
    if (presetActionType === 'create-folder-with-templates') {
      return isEn ? 'New Folder + Templates' : 'Yeni Klasör + Şablonlar';
    }
    return isEn ? 'New Shortcut Button' : 'Yeni Buton Akışı';
  });
  const [description, setDescription] = useState<string>(
    initialButton?.description ?? ''
  );
  const [icon, setIcon] = useState<string>(initialButton?.icon ?? '⚡');
  const [color, setColor] = useState<ButtonColorId>(
    initialButton?.color ?? 'terracotta'
  );
  const [confirmBeforeRun, setConfirmBeforeRun] = useState<boolean>(
    initialButton?.confirmBeforeRun ?? true
  );
  const [actions, setActions] = useState<ButtonAction[]>(() => {
    if (initialButton) return initialButton.actions;
    if (presetActionType) return [createDefaultAction(presetActionType)];
    return [];
  });
  const [actionSearch, setActionSearch] = useState('');

  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const iconPickerRef = useRef<HTMLDivElement>(null);
  useDismissable(iconPickerOpen, () => setIconPickerOpen(false), iconPickerRef);

  const sortedFolders = useMemo(
    () => [...folders].filter(Boolean).sort((a, b) => a.localeCompare(b)),
    [folders]
  );

  const sortedNotes = useMemo(
    () => [...notes].sort((a, b) => a.title.localeCompare(b.title)),
    [notes]
  );

  const filteredCatalog = useMemo(() => {
    const q = actionSearch.trim().toLowerCase();
    if (!q) return ACTION_CATALOG;
    return ACTION_CATALOG.filter(
      (item) =>
        item.titleTr.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        item.descTr.toLowerCase().includes(q) ||
        item.descEn.toLowerCase().includes(q)
    );
  }, [actionSearch]);

  const updateAction = (index: number, patch: Partial<ButtonAction>) => {
    setActions((prev) =>
      prev.map((act, i) =>
        i === index ? ({ ...act, ...patch } as ButtonAction) : act
      )
    );
  };

  const removeAction = (index: number) => {
    setActions((prev) => prev.filter((_, i) => i !== index));
  };

  const duplicateAction = (index: number) => {
    setActions((prev) => {
      const target = prev[index];
      if (!target) return prev;
      const copy = { ...target, id: createActionId('act') } as ButtonAction;
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const moveAction = (index: number, delta: -1 | 1) => {
    setActions((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const addAction = (type: ButtonAction['type']) => {
    const next = createDefaultAction(type);
    if (type === 'create-note-from-template' && templates[0]) {
      const prevHasFolder = actions.some(
        (a) => a.type === 'create-folder-with-templates'
      );
      (next as Extract<ButtonAction, { type: 'create-note-from-template' }>).templateId =
        templates[0].id;
      if (prevHasFolder) {
        (next as Extract<ButtonAction, { type: 'create-note-from-template' }>).folderOverride =
          PREV_FOLDER_TOKEN;
      }
    } else if (type === 'open-base' && bases[0]) {
      (next as Extract<ButtonAction, { type: 'open-base' }>).baseId = bases[0].id;
    } else if (type === 'open-note' && sortedNotes[0]) {
      (next as Extract<ButtonAction, { type: 'open-note' }>).noteId =
        sortedNotes[0].id;
    }
    setActions((prev) => [...prev, next]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    const saved: ActionButtonConfig = {
      id: initialButton?.id ?? createActionId('btn'),
      name:
        name.trim() || (isEn ? 'Untitled Button' : 'İsimsiz Buton'),
      description: description.trim() || undefined,
      icon: icon.trim() || '⚡',
      color,
      confirmBeforeRun,
      actions,
      createdAt: initialButton?.createdAt ?? now,
      updatedAt: now,
    };
    onSave(saved);
  };

  const colorHex = getButtonColorHex(color);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--vsc-border)] flex items-center justify-between bg-[var(--vsc-editor-bg)]/60">
          <div className="flex items-center gap-2.5">
            <span
              className="w-7 h-7 rounded-md flex items-center justify-center"
              style={{ backgroundColor: `${colorHex}22`, color: colorHex }}
            >
              <Zap size={15} />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {initialButton
                  ? isEn
                    ? 'Edit Shortcut Button'
                    : 'Buton Akışını Düzenle'
                  : isEn
                    ? 'Create Shortcut Button'
                    : 'Yeni Buton Akışı Oluştur'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Identity Row */}
          <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-3 items-start">
            <div className="relative" ref={iconPickerRef}>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                {isEn ? 'Icon' : 'İkon'}
              </label>
              <button
                type="button"
                onClick={() => setIconPickerOpen((v) => !v)}
                className="w-11 h-10 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:border-[var(--accent)] flex items-center justify-center cursor-pointer transition"
                style={{ color: colorHex }}
              >
                <AppIcon icon={icon} size={18} />
              </button>
              {iconPickerOpen && (
                <div className="absolute left-0 top-full mt-1.5 z-50">
                  <IconPickerPopover
                    currentIcon={icon}
                    onSelect={(val) => {
                      setIcon(val);
                      setIconPickerOpen(false);
                    }}
                  />
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Button Name' : 'Buton Adı'}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    isEn ? 'e.g. Weekly Cleanup' : 'örn. Haftalık Sprint Akışı'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Description (optional)' : 'Açıklama (isteğe bağlı)'}
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Short note about what this shortcut does'
                      : 'Bu akışın ne yaptığını kısaca yaz'
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          </div>

          {/* Color & Confirmation */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                {isEn ? 'Color:' : 'Renk:'}
              </span>
              <div className="flex items-center gap-1.5">
                {BUTTON_COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setColor(opt.id)}
                    title={isEn ? opt.labelEn : opt.labelTr}
                    className={`w-5 h-5 rounded-full flex items-center justify-center cursor-pointer transition ${
                      color === opt.id
                        ? 'ring-2 ring-offset-2 ring-offset-[var(--vsc-elevated)] ring-[var(--text-primary)] scale-110'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: opt.hex }}
                  >
                    {color === opt.id && (
                      <Check size={11} className="text-white" strokeWidth={3} />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={confirmBeforeRun}
                onChange={(e) => setConfirmBeforeRun(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>
                {isEn
                  ? 'Ask confirmation before running'
                  : 'Çalıştırmadan önce onay iste'}
              </span>
            </label>
          </div>

          {/* Sequential Shortcuts Pipeline */}
          <div className="space-y-3 pt-2 border-t border-[var(--vsc-border)]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {isEn ? 'Shortcut Flow' : 'Akış Adımları'} ({actions.length})
              </h3>
              {actions.length > 1 && (
                <span className="text-[10.5px] text-[var(--text-muted)]">
                  {isEn
                    ? 'Runs top to bottom'
                    : 'Yukarıdan aşağıya sırayla çalışır'}
                </span>
              )}
            </div>

            {actions.length === 0 && (
              <div className="rounded-xl border border-dashed border-[var(--vsc-border-strong)] p-5 text-center text-xs text-[var(--text-muted)]">
                {isEn
                  ? 'Build your flow by adding steps below — first do this, then do that.'
                  : 'Aşağıdan adımlar ekleyerek akışını kur — önce bu olsun, sonra şu olsun.'}
              </div>
            )}

            <div className="space-y-0">
              {actions.map((action, idx) => (
                <React.Fragment key={action.id}>
                  <ActionCardEditor
                    index={idx}
                    total={actions.length}
                    action={action}
                    previousActions={actions.slice(0, idx)}
                    bases={bases}
                    notes={sortedNotes}
                    folders={sortedFolders}
                    templates={templates}
                    locale={locale}
                    onChange={(patch) => updateAction(idx, patch)}
                    onMove={(delta) => moveAction(idx, delta)}
                    onDuplicate={() => duplicateAction(idx)}
                    onRemove={() => removeAction(idx)}
                  />
                  {idx < actions.length - 1 && (
                    <div className="flex items-center justify-center py-1.5">
                      <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] text-[10px] font-medium text-[var(--text-muted)]">
                        <ArrowDown size={10} className="text-[var(--accent)]" />
                        <span>{isEn ? 'Then' : 'Sonra'}</span>
                      </div>
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>

            {/* Apple Shortcuts-style Action Library */}
            <div className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/45 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Plus size={13} className="text-[var(--accent)]" />
                  {actions.length === 0
                    ? isEn
                      ? 'Add First Step'
                      : 'İlk Adımı Ekle'
                    : isEn
                      ? 'Add Next Step'
                      : 'Sonraki Adımı Ekle'}
                </div>
                <div className="relative w-44">
                  <Search
                    size={11}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                  <input
                    type="text"
                    value={actionSearch}
                    onChange={(e) => setActionSearch(e.target.value)}
                    placeholder={isEn ? 'Search actions...' : 'Aksiyon ara...'}
                    className="w-full pl-7 pr-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[11px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredCatalog.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => addAction(item.type)}
                    className="text-left px-2.5 py-2 rounded-lg border border-[var(--vsc-border)] hover:border-[var(--accent-border)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] transition cursor-pointer flex items-center gap-2.5"
                  >
                    <span
                      className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${item.accentBg} ${item.accentText}`}
                    >
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {isEn ? item.titleEn : item.titleTr}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        {isEn ? item.descEn : item.descTr}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
          >
            {isEn ? 'Cancel' : 'İptal'}
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold cursor-pointer transition"
          >
            {initialButton
              ? isEn
                ? 'Save Changes'
                : 'Değişiklikleri Kaydet'
              : isEn
                ? 'Create Button'
                : 'Butonu Oluştur'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface ActionCardEditorProps {
  index: number;
  total: number;
  action: ButtonAction;
  previousActions: ButtonAction[];
  bases: BaseConfig[];
  notes: NoteSummary[];
  folders: string[];
  templates: NoteTemplate[];
  locale: ResolvedLocale;
  onChange: (patch: Partial<ButtonAction>) => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

const ActionCardEditor: React.FC<ActionCardEditorProps> = ({
  index,
  total,
  action,
  previousActions,
  bases,
  notes,
  folders,
  templates,
  locale,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
}) => {
  const isEn = locale === 'en';
  const catalogMeta = ACTION_CATALOG.find((c) => c.type === action.type);

  const availableVars = useMemo(
    () => getAvailableOutputVars(previousActions, locale),
    [previousActions, locale]
  );

  const hasPrevFolderStep = previousActions.some(
    (a) =>
      a.type === 'create-folder-with-templates' ||
      a.type === 'create-note-from-template'
  );
  const hasPrevNoteStep = previousActions.some(
    (a) =>
      a.type === 'create-folder-with-templates' ||
      a.type === 'create-note-from-template' ||
      a.type === 'open-note'
  );

  const [focusedField, setFocusedField] = useState<string | null>(null);

  const insertVariableToken = (token: string) => {
    const field =
      focusedField ??
      (action.type === 'show-toast'
        ? 'message'
        : action.type === 'create-folder-with-templates'
          ? 'folderName'
          : action.type === 'create-note-from-template'
            ? 'titleOverride'
            : action.type === 'update-base-property'
              ? 'targetValue'
              : action.type === 'delete-base-records'
                ? 'value'
                : null);
    if (!field) return;
    const current = String(
      (action as unknown as Record<string, unknown>)[field] ?? ''
    );
    const nextVal = current ? `${current} ${token}` : token;
    onChange({ [field]: nextVal } as Partial<ButtonAction>);
  };

  const isBaseAction =
    action.type === 'delete-base-records' ||
    action.type === 'update-base-property';

  const availableProps = useMemo(() => {
    if (!isBaseAction) return [];
    return collectPropertiesFromBases(bases, action.baseIds);
  }, [isBaseAction, bases, isBaseAction ? action.baseIds : undefined]);

  const selectedPropDef = useMemo(() => {
    if (!isBaseAction) return undefined;
    return availableProps.find((p) => p.key === action.propertyKey);
  }, [isBaseAction, availableProps, isBaseAction ? action.propertyKey : '']);

  const matchedNotes = useMemo(() => {
    if (!isBaseAction) return [];
    return findMatchingNotesInBases(
      bases,
      notes,
      action.baseIds,
      action.propertyKey,
      action.operator,
      action.value
    );
  }, [isBaseAction, bases, notes, action]);

  const operatorMeta = isBaseAction
    ? OPERATOR_OPTIONS.find((o) => o.value === action.operator)
    : undefined;

  return (
    <div className="rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]/55 overflow-hidden">
      {/* Card Header */}
      <div className="px-3 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/85 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
            {isEn ? `STEP ${index + 1}` : `${index + 1}. ADIM`}
          </span>
          {catalogMeta && (
            <span
              className={`w-5 h-5 rounded flex items-center justify-center ${catalogMeta.accentBg} ${catalogMeta.accentText}`}
            >
              {catalogMeta.icon}
            </span>
          )}
          <span>
            {catalogMeta
              ? isEn
                ? catalogMeta.titleEn
                : catalogMeta.titleTr
              : action.type}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
            title={isEn ? 'Move up' : 'Yukarı taşı'}
          >
            <ArrowUp size={12} />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
            title={isEn ? 'Move down' : 'Aşağı taşı'}
          >
            <ArrowDown size={12} />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            title={isEn ? 'Duplicate step' : 'Adımı çoğalt'}
          >
            <Copy size={12} />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
            title={isEn ? 'Remove step' : 'Adımı kaldır'}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-3 space-y-3 text-xs">
        {(action.type === 'delete-base-records' ||
          action.type === 'update-base-property') && (
          <>
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1.5">
                {isEn ? 'Target Bases' : "Hedef Base'ler"}
              </label>
              {bases.length === 0 ? (
                <div className="text-[11px] text-[var(--text-faint)] italic">
                  {isEn
                    ? 'No Bases found in this vault.'
                    : 'Bu vault içinde Base bulunamadı.'}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {bases.map((base) => {
                    const selected = action.baseIds.includes(base.id);
                    return (
                      <button
                        key={base.id}
                        type="button"
                        onClick={() => {
                          const next = selected
                            ? action.baseIds.filter((id) => id !== base.id)
                            : [...action.baseIds, base.id];
                          onChange({ baseIds: next });
                        }}
                        className={`px-2 py-1 rounded-md border text-[11px] flex items-center gap-1.5 cursor-pointer transition ${
                          selected
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-medium'
                            : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)] hover:border-[var(--vsc-border-strong)]'
                        }`}
                      >
                        <Database size={11} className="shrink-0" />
                        <span className="truncate max-w-[160px]">
                          {base.name}
                        </span>
                        {selected && <Check size={11} className="text-[var(--accent)]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Property' : 'Özellik'}
                </label>
                {availableProps.length > 0 ? (
                  <select
                    value={
                      availableProps.some((p) => p.key === action.propertyKey)
                        ? action.propertyKey
                        : '__custom__'
                    }
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') {
                        onChange({ propertyKey: e.target.value });
                      }
                    }}
                    className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                  >
                    {availableProps.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label} ({p.key})
                      </option>
                    ))}
                    {!availableProps.some((p) => p.key === action.propertyKey) && (
                      <option value="__custom__">{action.propertyKey}</option>
                    )}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={action.propertyKey}
                    onChange={(e) => onChange({ propertyKey: e.target.value })}
                    placeholder="status"
                    className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Condition' : 'Koşul'}
                </label>
                <select
                  value={action.operator}
                  onChange={(e) =>
                    onChange({
                      operator: e.target.value as BasePropertyOperator,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                >
                  {OPERATOR_OPTIONS.map((op) => (
                    <option key={op.value} value={op.value}>
                      {isEn ? op.labelEn : op.labelTr}
                    </option>
                  ))}
                </select>
              </div>

              {operatorMeta?.needsValue && (
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Value' : 'Değer'}
                  </label>
                  <input
                    type="text"
                    value={action.value}
                    onFocus={() => setFocusedField('value')}
                    onChange={(e) => onChange({ value: e.target.value })}
                    placeholder={isEn ? 'e.g. Done' : 'örn. Tamamlandı'}
                    list={`prop-opts-${action.id}`}
                    className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                  />
                  {selectedPropDef?.options &&
                    selectedPropDef.options.length > 0 && (
                      <datalist id={`prop-opts-${action.id}`}>
                        {selectedPropDef.options.map((opt) => (
                          <option key={opt.value} value={opt.value} />
                        ))}
                      </datalist>
                    )}
                </div>
              )}
            </div>

            {selectedPropDef?.options &&
              selectedPropDef.options.length > 0 &&
              operatorMeta?.needsValue && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-[var(--text-muted)] mr-1">
                    {isEn ? 'Quick pick:' : 'Hızlı seç:'}
                  </span>
                  {selectedPropDef.options.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChange({ value: opt.value })}
                      className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer transition ${
                        action.value === opt.value
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                          : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.value}
                    </button>
                  ))}
                </div>
              )}

            {action.type === 'update-base-property' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--vsc-border)]/70">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Target Property to Set' : 'Güncellenecek Özellik'}
                  </label>
                  {availableProps.length > 0 ? (
                    <select
                      value={action.targetPropertyKey}
                      onChange={(e) =>
                        onChange({ targetPropertyKey: e.target.value })
                      }
                      className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                    >
                      {availableProps.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.label} ({p.key})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={action.targetPropertyKey}
                      onChange={(e) =>
                        onChange({ targetPropertyKey: e.target.value })
                      }
                      className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'New Value' : 'Yeni Değer'}
                  </label>
                  <input
                    type="text"
                    value={action.targetValue}
                    onFocus={() => setFocusedField('targetValue')}
                    onChange={(e) => onChange({ targetValue: e.target.value })}
                    placeholder={isEn ? 'e.g. Archived' : 'örn. Arşiv'}
                    className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] pt-1">
              <span className="text-[var(--text-muted)]">
                {action.baseIds.length === 0
                  ? isEn
                    ? 'Select at least one Base above.'
                    : 'Yukarıdan en az bir Base seç.'
                  : isEn
                    ? `Currently matching: ${matchedNotes.length} file(s)`
                    : `Şu an eşleşen: ${matchedNotes.length} dosya`}
              </span>
            </div>
          </>
        )}

        {action.type === 'create-folder-with-templates' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Parent Folder' : 'Üst Klasör'}
                </label>
                <select
                  value={action.parentFolder}
                  onChange={(e) => onChange({ parentFolder: e.target.value })}
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="">
                    {isEn ? '/ (Vault Root)' : '/ (Ana Dizin)'}
                  </option>
                  {hasPrevFolderStep && (
                    <option value={PREV_FOLDER_TOKEN}>
                      ⚡ {isEn ? 'Folder from previous step' : 'Önceki adımdaki klasör'}
                    </option>
                  )}
                  {folders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'New Folder Name' : 'Yeni Klasör Adı'}
                </label>
                <input
                  type="text"
                  value={action.folderName}
                  onFocus={() => setFocusedField('folderName')}
                  onChange={(e) => onChange({ folderName: e.target.value })}
                  placeholder="Sprint {{date}}"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-[var(--text-muted)]">
                {isEn ? 'Placeholders:' : 'Değişkenler:'}
              </span>
              {['{{date}}', '{{YYYY-MM}}', '{{time}}'].map((ph) => (
                <button
                  key={ph}
                  type="button"
                  onClick={() =>
                    onChange({
                      folderName: `${action.folderName} ${ph}`.trim(),
                    })
                  }
                  className="px-1.5 py-0.5 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] text-[10px] font-mono-code text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {ph}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1.5">
                {isEn
                  ? 'Markdown Templates to Create Inside'
                  : "İçinde Açılacak Markdown Template'leri"}
              </label>
              {templates.length === 0 ? (
                <div className="text-[11px] text-[var(--text-faint)] italic">
                  {isEn
                    ? 'No templates available.'
                    : 'Kullanılabilir template bulunamadı.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
                  {templates.map((tpl) => {
                    const checked = action.templateIds.includes(tpl.id);
                    return (
                      <label
                        key={tpl.id}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded border cursor-pointer transition ${
                          checked
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                            : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-secondary)] hover:border-[var(--vsc-border-strong)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked
                              ? action.templateIds.filter((id) => id !== tpl.id)
                              : [...action.templateIds, tpl.id];
                            onChange({ templateIds: next });
                          }}
                          className="accent-[var(--accent)]"
                        />
                        <span className="shrink-0 text-xs">{tpl.icon}</span>
                        <span className="text-[11px] font-medium truncate">
                          {tpl.name}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(action.askFolderNameOnRun)}
                  onChange={(e) =>
                    onChange({ askFolderNameOnRun: e.target.checked })
                  }
                  className="accent-[var(--accent)]"
                />
                <span>
                  {isEn
                    ? 'Ask folder name when clicked'
                    : 'Tıklandığında klasör adını sor'}
                </span>
              </label>

            <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={action.openCreatedNotes !== false}
                  onChange={(e) =>
                    onChange({ openCreatedNotes: e.target.checked })
                  }
                  className="accent-[var(--accent)]"
                />
                <span>
                  {isEn
                    ? 'Open created notes in tabs'
                    : 'Oluşturulan notları sekmede aç'}
                </span>
              </label>
            </div>
          </>
        )}

        {action.type === 'create-note-from-template' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Template' : 'Template'}
                </label>
                <select
                  value={action.templateId}
                  onChange={(e) => onChange({ templateId: e.target.value })}
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="">
                    {isEn ? 'Select template...' : 'Template seç...'}
                  </option>
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.icon} {tpl.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Target Folder' : 'Hedef Klasör'}
                </label>
                <select
                  value={action.folderOverride || ''}
                  onChange={(e) => onChange({ folderOverride: e.target.value })}
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                >
                  <option value="">
                    {isEn ? "Template's default folder" : 'Template varsayılanı'}
                  </option>
                  {hasPrevFolderStep && (
                    <option value={PREV_FOLDER_TOKEN}>
                      ⚡ {isEn ? 'Folder from previous step' : 'Önceki adımdaki klasör'}
                    </option>
                  )}
                  {folders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                {isEn ? 'Note Title Override (optional)' : 'Not Başlığı (isteğe bağlı)'}
              </label>
              <input
                type="text"
                value={action.titleOverride || ''}
                onFocus={() => setFocusedField('titleOverride')}
                onChange={(e) => onChange({ titleOverride: e.target.value })}
                placeholder={
                  isEn
                    ? 'Leave empty for template default, or use {{prev.folder}}'
                    : 'Boşsa şablon başlığı kullanılır, veya {{prev.folder}} yaz'
                }
                className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={action.openInTab !== false}
                onChange={(e) => onChange({ openInTab: e.target.checked })}
                className="accent-[var(--accent)]"
              />
              <span>
                {isEn ? 'Open created note in tab' : 'Oluşturulan notu sekmede aç'}
              </span>
            </label>
          </div>
        )}

        {action.type === 'open-base' && (
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
              {isEn ? 'Base to Open' : 'Açılacak Base'}
            </label>
            <select
              value={action.baseId}
              onChange={(e) => onChange({ baseId: e.target.value })}
              className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
            >
              <option value="">
                {isEn ? 'Select a Base...' : 'Bir Base seç...'}
              </option>
              {bases.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {action.type === 'open-note' && (
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
              {isEn ? 'Note to Open' : 'Açılacak Not'}
            </label>
            <select
              value={action.noteId}
              onChange={(e) => onChange({ noteId: e.target.value })}
              className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
            >
              <option value="">
                {isEn ? 'Select a Note...' : 'Bir Not seç...'}
              </option>
              {hasPrevNoteStep && (
                <option value={PREV_NOTE_TOKEN}>
                  ⚡ {isEn ? 'Note from previous step' : 'Önceki adımdaki not'}
                </option>
              )}
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.folder ? `${n.folder}/${n.title}` : n.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {action.type === 'show-toast' && (
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
              {isEn ? 'Notification Message' : 'Bildirim Mesajı'}
            </label>
            <input
              type="text"
              value={action.message}
              onFocus={() => setFocusedField('message')}
              onChange={(e) => onChange({ message: e.target.value })}
              placeholder={
                isEn ? 'e.g. Sprint setup complete!' : 'örn. Sprint kurulumu hazır!'
              }
              className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
            />
          </div>
        )}

        {/* Magic Variables from Previous Steps */}
        {availableVars.length > 0 &&
          action.type !== 'open-base' && (
            <div className="pt-2 border-t border-[var(--vsc-border)]/70 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-medium text-[var(--accent)] flex items-center gap-1">
                <Zap size={10} />
                {isEn ? 'From previous steps:' : 'Önceki adımlardan:'}
              </span>
              {availableVars.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => insertVariableToken(v.token)}
                  title={v.token}
                  className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[10px] font-medium text-[var(--text-primary)] hover:brightness-110 cursor-pointer transition"
                >
                  {v.label}{' '}
                  <span className="font-mono-code opacity-75">{v.token}</span>
                </button>
              ))}
            </div>
          )}
      </div>
    </div>
  );
};
