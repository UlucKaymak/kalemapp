import React, { useCallback } from 'react';
import { AlertCircle } from 'lucide-react';
import { useI18n } from '@/lib/i18n';

export type SourceFormatOption = 'yaml' | 'json';

interface RawSourceEditorProps {
  label: string;
  pathLabel: string;
  value: string;
  readOnly?: boolean;
  error?: string | null;
  formatToggle?: {
    format: SourceFormatOption;
    onChangeFormat: (next: SourceFormatOption) => void;
  };
  onChange: (nextValue: string) => void;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  children?: React.ReactNode;
}

/**
 * Monospace source editor shared by Base (.base YAML) and Canvas (.canvas YAML/JSON) views.
 */
export const RawSourceEditor: React.FC<RawSourceEditorProps> = ({
  label,
  pathLabel,
  value,
  readOnly = false,
  error = null,
  formatToggle,
  onChange,
  containerRef,
  children,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (readOnly) return;
      if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        const el = e.currentTarget;
        const start = el.selectionStart ?? 0;
        const end = el.selectionEnd ?? 0;
        const next = value.slice(0, start) + '  ' + value.slice(end);
        onChange(next);
        window.requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + 2;
        });
      }
    },
    [readOnly, value, onChange]
  );

  return (
    <div
      ref={containerRef}
      className="flex-1 flex flex-col p-6 overflow-hidden relative bg-[var(--vsc-editor-bg)]"
    >
      {children}
      <div className="text-[11px] font-mono-code text-[var(--text-muted)] mb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="truncate">{label}</span>
          {formatToggle && (
            <div className="inline-flex items-center rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5 shrink-0">
              {(['yaml', 'json'] as const).map((fmt) => {
                const active = formatToggle.format === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => formatToggle.onChangeFormat(fmt)}
                    className={`px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wider transition cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {fmt}
                  </button>
                );
              })}
            </div>
          )}
          {error && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/25 truncate max-w-[420px]"
              title={error}
            >
              <AlertCircle size={11} className="shrink-0" />
              <span className="truncate">
                {isEn
                  ? `Invalid syntax (not saved): ${error}`
                  : `Geçersiz sözdizimi (kaydedilmedi): ${error}`}
              </span>
            </span>
          )}
        </div>
        <span className="truncate shrink-0">{pathLabel}</span>
      </div>
      <textarea
        readOnly={readOnly}
        value={value}
        onChange={(e) => {
          if (readOnly) return;
          onChange(e.target.value);
        }}
        onKeyDown={handleKeyDown}
        spellCheck={false}
        className={`flex-1 w-full p-5 rounded-md border bg-[var(--vsc-sidebar-bg)] font-mono-code text-[13.5px] leading-relaxed text-[var(--text-primary)] outline-none resize-none transition-colors ${
          error
            ? 'border-red-500/50 focus:border-red-400'
            : 'border-[var(--vsc-border)] focus:border-[var(--accent)]'
        }`}
      />
    </div>
  );
};
