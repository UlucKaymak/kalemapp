import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BasePropertyType, FrontmatterValue, ResolvedLocale } from '@shared/types';
import {
  CREATED_TIME_FORMAT_OPTIONS,
  TEMPLATE_NATIVE_PROPERTY_TYPES,
  TEMPLATE_VARIABLE_CHIPS,
  createBuiltInNoteTemplates,
  renderNoteTemplate,
  type CreatedTimeGranularity,
  type NoteTemplate,
  type NoteTemplateSettings,
  type TemplatePropertySpec,
} from '@/lib/noteTemplates';
import { AppIcon } from '@/components/common/AppIcon';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import { PropertyTypeIcon } from '@/components/database/BasePropertyCell';
import { slugifyPropertyKey } from '@/components/database/AddPropertyPopover';
import { useDismissable } from '@/hooks/useDismissable';
import {
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  Eye,
  Folder,
  Hash,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';

interface TemplateSettingsSectionProps {
  settings: NoteTemplateSettings;
  locale: ResolvedLocale;
  onChange: (next: NoteTemplateSettings) => void;
  onResetAll: () => void;
  onCreateNoteFromTemplate?: (templateId: string) => void;
}

function PortalSelect<T extends string>({
  value,
  options,
  onChange,
  minWidth = 220,
}: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (val: T) => void;
  minWidth?: number;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(
    null
  );

  const close = useCallback(() => setOpen(false), []);
  useDismissable(open, close, menuRef);

  useEffect(() => {
    if (!open || !btnRef.current) {
      setCoords(null);
      return;
    }
    const update = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const width = Math.max(minWidth, rect.width);
      const estHeight = Math.min(300, options.length * 36 + 16);
      const left = Math.min(Math.max(10, rect.left), window.innerWidth - width - 10);
      const fitsBelow = rect.bottom + 6 + estHeight <= window.innerHeight - 10;
      const top = fitsBelow
        ? rect.bottom + 6
        : Math.max(10, rect.top - estHeight - 6);
      setCoords({ top, left, width });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, minWidth, options.length]);

  const active = options.find((o) => o.value === value) || options[0];

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full inline-flex items-center justify-between gap-2 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[12px] text-[var(--text-primary)] transition cursor-pointer outline-none"
      >
        <span className="truncate flex items-center gap-2 min-w-0">
          <span className="truncate">{active?.label}</span>
          {active?.hint && (
            <span className="text-[10.5px] font-mono-code text-[var(--text-muted)] shrink-0">
              {active.hint}
            </span>
          )}
        </span>
        <ChevronDown
          size={13}
          className={`text-[var(--text-muted)] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
              boxShadow: 'var(--shadow-lg)',
            }}
            className="fixed z-[170] max-h-[300px] overflow-y-auto rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-[12px] select-none notion-font-sans space-y-0.5"
          >
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left transition cursor-pointer outline-none ${
                    selected
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    {opt.hint && (
                      <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                        {opt.hint}
                      </span>
                    )}
                    {selected && <Check size={12} className="text-[var(--accent)]" />}
                  </span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

export const TemplateSettingsSection: React.FC<TemplateSettingsSectionProps> = ({
  settings,
  locale,
  onChange,
  onResetAll,
  onCreateNoteFromTemplate,
}) => {
  const isEn = locale === 'en';
  const [selectedId, setSelectedId] = useState<string>(
    () =>
      settings.templates.find((t) => t.id === 'weekly-meeting')?.id ||
      settings.defaultTemplateId ||
      settings.templates[0]?.id ||
      'blank'
  );
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [addingProp, setAddingProp] = useState(false);
  const [newPropLabel, setNewPropLabel] = useState('');
  const [newPropType, setNewPropType] = useState<BasePropertyType>('text');
  const [newPropDefault, setNewPropDefault] = useState('');
  const iconPickerRef = useRef<HTMLDivElement | null>(null);

  const closeIconPicker = useCallback(() => setIconPickerOpen(false), []);
  useDismissable(iconPickerOpen, closeIconPicker, iconPickerRef);

  const selectedTemplate = useMemo(
    () =>
      settings.templates.find((t) => t.id === selectedId) || settings.templates[0],
    [settings.templates, selectedId]
  );

  useEffect(() => {
    if (selectedTemplate && selectedTemplate.id !== selectedId) {
      setSelectedId(selectedTemplate.id);
    }
  }, [selectedTemplate, selectedId]);

  const now = useMemo(() => new Date(), [selectedTemplate]);

  const preview = useMemo(() => {
    if (!selectedTemplate) return null;
    return renderNoteTemplate(selectedTemplate, { now, locale });
  }, [selectedTemplate, now, locale]);

  const updateSelected = (patch: Partial<NoteTemplate>) => {
    if (!selectedTemplate) return;
    onChange({
      ...settings,
      templates: settings.templates.map((t) =>
        t.id === selectedTemplate.id ? { ...t, ...patch } : t
      ),
    });
  };

  const handleCreateCustomTemplate = () => {
    const id = `tpl-${Date.now()}`;
    const created: NoteTemplate = {
      id,
      name: isEn ? 'Custom Template' : 'Özel Şablon',
      description: isEn
        ? 'Custom note structure with native properties and tags.'
        : 'Native özellikler ve etiketlerle özelleştirilmiş not şablonu.',
      icon: 'ms:description',
      builtIn: false,
      titlePattern: isEn ? 'New Note — {{date}}' : 'Yeni Not — {{date}}',
      defaultFolder: '',
      createdFormat: 'daily',
      tags: [],
      properties: [
        {
          key: 'status',
          label: isEn ? 'Status' : 'Durum',
          type: 'status',
          defaultValue: isEn ? 'Draft' : 'Taslak',
          options: isEn
            ? [
                { value: 'Draft', color: 'slate', group: 'not_started' },
                { value: 'Active', color: 'blue', group: 'in_progress' },
                { value: 'Done', color: 'sage', group: 'finished' },
              ]
            : [
                { value: 'Taslak', color: 'slate', group: 'not_started' },
                { value: 'Aktif', color: 'blue', group: 'in_progress' },
                { value: 'Tamamlandı', color: 'sage', group: 'finished' },
              ],
        },
      ],
      body: isEn ? '## Notes\n\n- \n' : '## Notlar\n\n- \n',
      showInQuickMenu: true,
    };
    onChange({
      ...settings,
      templates: [...settings.templates, created],
    });
    setSelectedId(id);
  };

  const handleDuplicateSelected = () => {
    if (!selectedTemplate) return;
    const id = `tpl-${Date.now()}`;
    const copy: NoteTemplate = {
      ...selectedTemplate,
      id,
      name: `${selectedTemplate.name} (${isEn ? 'Copy' : 'Kopya'})`,
      builtIn: false,
      tags: [...selectedTemplate.tags],
      properties: selectedTemplate.properties.map((p) => ({
        ...p,
        ...(p.options ? { options: p.options.map((o) => ({ ...o })) } : {}),
      })),
    };
    onChange({
      ...settings,
      templates: [...settings.templates, copy],
    });
    setSelectedId(id);
  };

  const handleDeleteTemplate = (templateId: string) => {
    if (templateId === 'blank') return;
    const idx = settings.templates.findIndex((t) => t.id === templateId);
    if (idx === -1) return;
    const remaining = settings.templates.filter((t) => t.id !== templateId);
    const nextDefault =
      settings.defaultTemplateId === templateId
        ? remaining.find((t) => t.id === 'blank')?.id || remaining[0]?.id || 'blank'
        : settings.defaultTemplateId;
    onChange({
      defaultTemplateId: nextDefault,
      templates: remaining,
    });
    if (selectedId === templateId) {
      const fallback = remaining[Math.min(idx, remaining.length - 1)] || remaining[0];
      setSelectedId(fallback?.id || 'blank');
    }
  };

  const handleRestoreBuiltIn = () => {
    if (!selectedTemplate?.builtIn) return;
    const original = createBuiltInNoteTemplates(locale).find(
      (t) => t.id === selectedTemplate.id
    );
    if (!original) return;
    onChange({
      ...settings,
      templates: settings.templates.map((t) =>
        t.id === selectedTemplate.id ? original : t
      ),
    });
  };

  const handleAddTag = () => {
    if (!selectedTemplate) return;
    const clean = tagDraft.trim().replace(/^#/, '');
    if (!clean) return;
    if (!selectedTemplate.tags.includes(clean)) {
      updateSelected({ tags: [...selectedTemplate.tags, clean] });
    }
    setTagDraft('');
  };

  const handleAddProperty = () => {
    if (!selectedTemplate) return;
    const label = newPropLabel.trim();
    if (!label) return;
    const key = slugifyPropertyKey(
      label,
      selectedTemplate.properties.map((p) => p.key)
    );

    let defaultValue: FrontmatterValue = newPropDefault.trim();
    if (newPropType === 'checkbox') {
      defaultValue = newPropDefault.trim().toLowerCase() === 'true';
    } else if (newPropType === 'number') {
      const parsed = Number(newPropDefault);
      defaultValue =
        newPropDefault.trim() !== '' && Number.isFinite(parsed) ? parsed : '';
    }

    const defaultOptions =
      newPropType === 'status'
        ? isEn
          ? [
              { value: 'Not started', color: 'slate', group: 'not_started' as const },
              { value: 'In progress', color: 'blue', group: 'in_progress' as const },
              { value: 'Done', color: 'sage', group: 'finished' as const },
            ]
          : [
              { value: 'Başlamadı', color: 'slate', group: 'not_started' as const },
              { value: 'Devam Ediyor', color: 'blue', group: 'in_progress' as const },
              { value: 'Tamamlandı', color: 'sage', group: 'finished' as const },
            ]
        : newPropType === 'priority'
          ? isEn
            ? [
                { value: 'High', color: 'crimson' },
                { value: 'Medium', color: 'ochre' },
                { value: 'Low', color: 'sage' },
              ]
            : [
                { value: 'Yüksek', color: 'crimson' },
                { value: 'Orta', color: 'ochre' },
                { value: 'Düşük', color: 'sage' },
              ]
          : undefined;

    const spec: TemplatePropertySpec = {
      key,
      label,
      type: newPropType,
      ...(defaultValue !== '' ? { defaultValue } : {}),
      ...(defaultOptions ? { options: defaultOptions } : {}),
    };

    updateSelected({ properties: [...selectedTemplate.properties, spec] });
    setNewPropLabel('');
    setNewPropDefault('');
    setNewPropType('text');
    setAddingProp(false);
  };

  const handleUpdateProperty = (idx: number, patch: Partial<TemplatePropertySpec>) => {
    if (!selectedTemplate) return;
    const next = selectedTemplate.properties.map((p, i) =>
      i === idx ? { ...p, ...patch } : p
    );
    updateSelected({ properties: next });
  };

  const handleRemoveProperty = (idx: number) => {
    if (!selectedTemplate) return;
    updateSelected({
      properties: selectedTemplate.properties.filter((_, i) => i !== idx),
    });
  };

  const formatBadge = (fmt: CreatedTimeGranularity) => {
    const found = CREATED_TIME_FORMAT_OPTIONS.find((o) => o.value === fmt);
    if (!found) return fmt;
    return isEn ? found.badgeEn : found.badgeTr;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
            {isEn ? 'New Note Templates' : 'Yeni Not Şablonları'}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            {isEn
              ? 'Configure built-in and custom templates with dynamic dates (weekly, daily, hourly), auto-tags, and native page properties.'
              : 'Haftalık toplantı, anlık not, hatırlatma ve özel şablonlar için otomatik tarih biçimi (haftalık, günlük, saatlik), etiketler ve native sayfa özellikleri tanımla.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onResetAll}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer shrink-0"
        >
          <RotateCcw size={12} />
          <span>{isEn ? 'Reset Defaults' : 'Varsayılanlara Sıfırla'}</span>
        </button>
      </div>

      {/* Default Template Selector */}
      <div className="p-3.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/45 flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            {isEn ? 'Default New Note Template (⌘N)' : 'Varsayılan Yeni Not Şablonu (⌘N)'}
          </div>
          <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
            {isEn
              ? 'Applied automatically whenever you create a new blank note.'
              : 'Yeni not oluşturulduğunda (⌘N veya Yeni Sayfa) otomatik uygulanacak şablon.'}
          </div>
        </div>
        <div className="w-[280px] shrink-0">
          <PortalSelect
            value={settings.defaultTemplateId}
            minWidth={280}
            options={settings.templates.map((tpl) => ({
              value: tpl.id,
              label: tpl.name,
              hint: formatBadge(tpl.createdFormat),
            }))}
            onChange={(val) =>
              onChange({ ...settings, defaultTemplateId: val })
            }
          />
        </div>
      </div>

      {/* Split Master-Detail Template Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[264px_minmax(0,1fr)] gap-5 items-start">
        {/* Left: Template List */}
        <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/45 p-2 space-y-1">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {isEn ? 'Templates' : 'Şablonlar'} ({settings.templates.length})
            </span>
            <button
              type="button"
              onClick={handleCreateCustomTemplate}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[10.5px] font-medium cursor-pointer transition"
              title={isEn ? 'Create custom template' : 'Özel şablon oluştur'}
            >
              <Plus size={11} />
              <span>{isEn ? 'New' : 'Yeni'}</span>
            </button>
          </div>

          <div className="space-y-0.5">
            {settings.templates.map((tpl) => {
              const active = tpl.id === selectedTemplate?.id;
              const isDefault = tpl.id === settings.defaultTemplateId;
              const canDelete = tpl.id !== 'blank';
              return (
                <div
                  key={tpl.id}
                  className={`group flex items-center gap-1 rounded-md transition ${
                    active
                      ? 'bg-[var(--vsc-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(tpl.id)}
                    className="flex-1 min-w-0 flex items-center gap-2 px-2 py-2 text-left cursor-pointer outline-none"
                  >
                    <AppIcon
                      icon={tpl.icon}
                      fallback="file-text"
                      size={15}
                      className={
                        active ? 'text-[var(--accent)] shrink-0' : 'text-[var(--text-muted)] shrink-0'
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium truncate flex items-center gap-1.5">
                        <span className="truncate">{tpl.name}</span>
                        {isDefault && (
                          <span className="text-[9px] font-mono-code px-1 py-0.2 rounded bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
                            {isEn ? 'DEF' : 'VARS'}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                        {formatBadge(tpl.createdFormat)}
                        {tpl.tags.length > 0 ? ` · #${tpl.tags[0]}` : ''}
                        {tpl.properties.length > 0
                          ? ` · ${tpl.properties.length} ${isEn ? 'props' : 'özellik'}`
                          : ''}
                      </div>
                    </div>
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteTemplate(tpl.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 mr-1 p-1 rounded text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer transition shrink-0"
                      title={isEn ? 'Delete template' : 'Şablonu sil'}
                      aria-label={isEn ? `Delete ${tpl.name}` : `${tpl.name} şablonunu sil`}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Selected Template Editor */}
        {selectedTemplate && (
          <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/35 p-5 space-y-5">
            {/* Top Bar: Icon + Name + Actions */}
            <div className="flex items-start gap-3">
              <div className="relative" ref={iconPickerRef}>
                <button
                  type="button"
                  onClick={() => setIconPickerOpen((v) => !v)}
                  className="w-10 h-10 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:border-[var(--accent)] flex items-center justify-center text-[var(--accent)] transition cursor-pointer"
                  title={isEn ? 'Change template icon' : 'Şablon ikonunu değiştir'}
                >
                  <AppIcon icon={selectedTemplate.icon} fallback="file-text" size={20} />
                </button>
                {iconPickerOpen && (
                  <div className="absolute left-0 top-full mt-2 z-50">
                    <IconPickerPopover
                      currentIcon={selectedTemplate.icon}
                      onSelect={(val) => {
                        updateSelected({ icon: val || 'ms:description' });
                        setIconPickerOpen(false);
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <input
                  type="text"
                  value={selectedTemplate.name}
                  onChange={(e) => updateSelected({ name: e.target.value })}
                  placeholder={isEn ? 'Template name' : 'Şablon adı'}
                  className="w-full px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[13px] font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <input
                  type="text"
                  value={selectedTemplate.description}
                  onChange={(e) => updateSelected({ description: e.target.value })}
                  placeholder={isEn ? 'Short description...' : 'Kısa açıklama...'}
                  className="w-full px-2.5 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {onCreateNoteFromTemplate && (
                  <button
                    type="button"
                    onClick={() => onCreateNoteFromTemplate(selectedTemplate.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11.5px] font-medium cursor-pointer transition"
                    title={isEn ? 'Create note with this template now' : 'Bu şablonla hemen not aç'}
                  >
                    <Play size={11} />
                    <span>{isEn ? 'Use' : 'Not Aç'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  className="p-1.5 rounded-md border border-[var(--vsc-border)] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                  title={isEn ? 'Duplicate template' : 'Şablonu çoğalt'}
                >
                  <Copy size={13} />
                </button>
                {selectedTemplate.builtIn && (
                  <button
                    type="button"
                    onClick={handleRestoreBuiltIn}
                    className="p-1.5 rounded-md border border-[var(--vsc-border)] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                    title={isEn ? 'Restore preset defaults' : 'Hazır şablonu sıfırla'}
                  >
                    <RotateCcw size={13} />
                  </button>
                )}
                {selectedTemplate.id !== 'blank' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(selectedTemplate.id)}
                    className="p-1.5 rounded-md border border-[var(--vsc-border)] hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer transition"
                    title={isEn ? 'Delete template' : 'Şablonu sil'}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Title Pattern + Dynamic Variables */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--vsc-border)]/70">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {isEn ? 'Title Pattern' : 'Başlık Şablonu'}
              </label>
              <input
                type="text"
                value={selectedTemplate.titlePattern}
                onChange={(e) => updateSelected({ titlePattern: e.target.value })}
                placeholder={
                  isEn ? '{{week}} Weekly Meeting' : '{{week}} Haftalık Toplantı'
                }
                className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {TEMPLATE_VARIABLE_CHIPS.map((chip) => (
                  <button
                    key={chip.token}
                    type="button"
                    onClick={() =>
                      updateSelected({
                        titlePattern: selectedTemplate.titlePattern
                          ? `${selectedTemplate.titlePattern} ${chip.token}`
                          : chip.token,
                      })
                    }
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:border-[var(--accent)] text-[10px] font-mono-code text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                    title={isEn ? `Insert ${chip.labelEn}` : `${chip.labelTr} ekle`}
                  >
                    <span>{chip.token}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Created Time Format & Target Folder */}
            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-4 pt-3 border-t border-[var(--vsc-border)]/70">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <CalendarClock size={12} />
                  <span>
                    {isEn ? 'Created Time Format' : 'Oluşturulma Zamanı (created)'}
                  </span>
                </label>
                <PortalSelect
                  value={selectedTemplate.createdFormat}
                  minWidth={260}
                  options={CREATED_TIME_FORMAT_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: isEn ? opt.labelEn : opt.labelTr,
                    hint: opt.example(now, locale),
                  }))}
                  onChange={(val) => updateSelected({ createdFormat: val })}
                />
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <Folder size={12} />
                  <span>{isEn ? 'Target Folder (Optional)' : 'Hedef Klasör (Opsiyonel)'}</span>
                </label>
                <input
                  type="text"
                  value={selectedTemplate.defaultFolder}
                  onChange={(e) => updateSelected({ defaultFolder: e.target.value })}
                  placeholder={isEn ? 'e.g. Meetings or Daily/{{month}}' : 'örn. Toplantılar veya Günlük/{{month}}'}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            {/* Quick Menu Toggle */}
            <div className="flex items-center justify-between gap-3 py-1">
              <div>
                <div className="text-[12px] font-medium text-[var(--text-primary)]">
                  {isEn ? 'Show in Quick Create Menu' : 'Hızlı Oluşturma Menüsünde Göster'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {isEn
                    ? 'List this template in the New Page menu and empty-tab shortcuts.'
                    : 'Yeni Sayfa açılır menüsünde ve boş sekme kısayollarında doğrudan göster.'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={selectedTemplate.showInQuickMenu}
                onClick={() =>
                  updateSelected({ showInQuickMenu: !selectedTemplate.showInQuickMenu })
                }
                className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
                  selectedTemplate.showInQuickMenu
                    ? 'bg-[var(--accent)]'
                    : 'bg-[var(--vsc-border-strong)]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    selectedTemplate.showInQuickMenu ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Auto Tags */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--vsc-border)]/70">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <Hash size={12} />
                <span>{isEn ? 'Automatic Tags' : 'Otomatik Etiketler'}</span>
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedTemplate.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium"
                  >
                    <span>#{tag}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected({
                          tags: selectedTemplate.tags.filter((t) => t !== tag),
                        })
                      }
                      className="hover:text-[var(--crimson)] cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder={isEn ? 'Add tag (e.g. weekly)...' : 'Etiket ekle (örn. haftalık)...'}
                    className="w-44 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={handleAddTag}
                    disabled={!tagDraft.trim()}
                    className="px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>
            </div>

            {/* Native Page Properties */}
            <div className="space-y-2 pt-2 border-t border-[var(--vsc-border)]/70">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <SlidersHorizontal size={12} />
                  <span>
                    {isEn
                      ? 'Native Page Properties (Frontmatter)'
                      : 'Native Sayfa Özellikleri (Frontmatter)'}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setAddingProp((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                >
                  <Plus size={11} />
                  <span>{isEn ? 'Add Property' : 'Özellik Ekle'}</span>
                </button>
              </div>

              {selectedTemplate.properties.length === 0 && !addingProp && (
                <div className="text-[11.5px] text-[var(--text-muted)] italic px-1">
                  {isEn
                    ? 'No custom native properties attached yet.'
                    : 'Henüz native özellik eklenmedi.'}
                </div>
              )}

              {selectedTemplate.properties.length > 0 && (
                <div className="space-y-2">
                  {selectedTemplate.properties.map((prop, idx) => (
                    <div
                      key={`${prop.key}-${idx}`}
                      className="grid grid-cols-1 sm:grid-cols-[18px_minmax(130px,1fr)_165px_minmax(150px,1.25fr)_28px] items-center gap-2.5 p-2.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/80"
                    >
                      <PropertyTypeIcon
                        type={prop.type}
                        size={14}
                        className="text-[var(--accent)] shrink-0"
                      />
                      <input
                        type="text"
                        value={prop.label}
                        onChange={(e) =>
                          handleUpdateProperty(idx, { label: e.target.value })
                        }
                        className="w-full min-w-0 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[12px] font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                      <div className="w-full min-w-0">
                        <PortalSelect
                          value={prop.type}
                          minWidth={165}
                          options={TEMPLATE_NATIVE_PROPERTY_TYPES.map((pt) => ({
                            value: pt.value,
                            label: isEn ? pt.labelEn : pt.labelTr,
                          }))}
                          onChange={(nextType) =>
                            handleUpdateProperty(idx, {
                              type: nextType,
                              defaultValue:
                                nextType === 'checkbox'
                                  ? false
                                  : prop.defaultValue ?? '',
                            })
                          }
                        />
                      </div>
                      {prop.type === 'checkbox' ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateProperty(idx, {
                              defaultValue: !Boolean(prop.defaultValue),
                            })
                          }
                          className={`w-full px-2.5 py-1.5 rounded-md border text-[11.5px] text-left cursor-pointer transition ${
                            prop.defaultValue
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-muted)]'
                          }`}
                        >
                          {prop.defaultValue
                            ? isEn
                              ? 'Checked'
                              : 'İşaretli'
                            : isEn
                              ? 'Unchecked'
                              : 'Boş'}
                        </button>
                      ) : (
                        <input
                          type="text"
                          value={
                            prop.defaultValue === undefined || prop.defaultValue === null
                              ? ''
                              : String(prop.defaultValue)
                          }
                          onChange={(e) =>
                            handleUpdateProperty(idx, {
                              defaultValue:
                                prop.type === 'number' &&
                                e.target.value.trim() !== '' &&
                                !Number.isNaN(Number(e.target.value))
                                  ? Number(e.target.value)
                                  : e.target.value,
                            })
                          }
                          placeholder={
                            prop.type === 'date'
                              ? '{{date}} / {{tomorrow}}'
                              : isEn
                                ? 'Default value...'
                                : 'Varsayılan değer...'
                          }
                          className="w-full min-w-0 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] font-mono-code text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveProperty(idx)}
                        className="p-1.5 rounded-md hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] flex items-center justify-center cursor-pointer"
                        title={isEn ? 'Remove property' : 'Özelliği kaldır'}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {addingProp && (
                <div className="p-2.5 rounded-md border border-[var(--accent-border)] bg-[var(--accent-soft)]/25 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      autoFocus
                      type="text"
                      value={newPropLabel}
                      onChange={(e) => setNewPropLabel(e.target.value)}
                      placeholder={isEn ? 'Property name...' : 'Özellik adı...'}
                      className="px-2 py-1 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                    <PortalSelect
                      value={newPropType}
                      minWidth={150}
                      options={TEMPLATE_NATIVE_PROPERTY_TYPES.map((pt) => ({
                        value: pt.value,
                        label: isEn ? pt.labelEn : pt.labelTr,
                      }))}
                      onChange={(val) => setNewPropType(val)}
                    />
                    <input
                      type="text"
                      value={newPropDefault}
                      onChange={(e) => setNewPropDefault(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddProperty();
                        }
                      }}
                      placeholder={
                        newPropType === 'date'
                          ? '{{date}}'
                          : isEn
                            ? 'Default (optional)'
                            : 'Varsayılan (opsiyonel)'
                      }
                      className="px-2 py-1 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAddingProp(false)}
                      className="px-2.5 py-1 rounded text-[11px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                    >
                      {isEn ? 'Cancel' : 'Vazgeç'}
                    </button>
                    <button
                      type="button"
                      disabled={!newPropLabel.trim()}
                      onClick={handleAddProperty}
                      className="px-2.5 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
                    >
                      {isEn ? 'Add' : 'Ekle'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Markdown Body Editor */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--vsc-border)]/70">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {isEn ? 'Note Body (Markdown)' : 'Not İçeriği (Markdown)'}
                </label>
                <div className="flex items-center gap-1 flex-wrap">
                  {[
                    { label: '{{date}}', insert: '{{date}}' },
                    { label: '{{time}}', insert: '{{time}}' },
                    { label: '{{week}}', insert: '{{week}}' },
                    {
                      label: 'Callout',
                      insert: isEn
                        ? '\n> [!note] Title\n> Content\n'
                        : '\n> [!note] Başlık\n> İçerik\n',
                    },
                    { label: 'Checklist', insert: '\n- [ ] \n' },
                  ].map((snippet) => (
                    <button
                      key={snippet.label}
                      type="button"
                      onClick={() =>
                        updateSelected({
                          body: `${selectedTemplate.body}${snippet.insert}`,
                        })
                      }
                      className="px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:border-[var(--accent)] text-[10px] font-mono-code text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
                    >
                      +{snippet.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={7}
                value={selectedTemplate.body}
                onChange={(e) => updateSelected({ body: e.target.value })}
                placeholder={
                  isEn
                    ? 'Write Markdown template content (supports headings, checklists, callouts, toggles, #tags, [[wikilinks]])...'
                    : 'Markdown şablon içeriğini yaz (başlıklar, görev listeleri, callout, toggle, #etiket, [[bağlantı]] destekler)...'
                }
                className="w-full px-3 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[12px] leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-y"
              />
            </div>

            {/* Live Preview */}
            {preview && (
              <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] p-3 space-y-2">
                <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Eye size={12} />
                    <span>{isEn ? 'Live Output Preview' : 'Canlı Çıktı Önizleme'}</span>
                  </span>
                  {preview.folder && (
                    <span className="font-mono-code text-[10px] text-[var(--text-secondary)]">
                      {preview.folder}/{preview.title}.md
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--text-primary)]">
                  <AppIcon
                    icon={selectedTemplate.icon}
                    fallback="file-text"
                    size={16}
                    className="text-[var(--accent)]"
                  />
                  <span>{preview.title}</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {preview.frontmatter.created && (
                    <span className="px-2 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-secondary)] font-mono-code">
                      created: {String(preview.frontmatter.created)}
                    </span>
                  )}
                  {Array.isArray(preview.frontmatter.tags) &&
                    preview.frontmatter.tags.map((tag) => (
                      <span
                        key={String(tag)}
                        className="px-2 py-0.5 rounded-[4px] bg-[var(--accent-soft)] text-[var(--accent)]"
                      >
                        #{String(tag)}
                      </span>
                    ))}
                  {selectedTemplate.properties.map((p) => {
                    const val = preview.frontmatter[p.key];
                    const display =
                      val === undefined || val === ''
                        ? '—'
                        : typeof val === 'boolean'
                          ? val
                            ? isEn
                              ? 'Yes'
                              : 'Evet'
                            : isEn
                              ? 'No'
                              : 'Hayır'
                          : String(val);
                    return (
                      <span
                        key={p.key}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)]"
                      >
                        <PropertyTypeIcon type={p.type} size={10} />
                        <span className="text-[var(--text-muted)]">{p.label}:</span>
                        <span className="text-[var(--text-primary)]">{display}</span>
                      </span>
                    );
                  })}
                </div>

                {preview.content.trim() && (
                  <pre className="mt-1 p-2.5 rounded border border-[var(--vsc-border)]/70 bg-[var(--vsc-sidebar-bg)]/50 text-[11px] font-mono-code text-[var(--text-secondary)] whitespace-pre-wrap max-h-36 overflow-y-auto">
                    {preview.content.trim()}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
