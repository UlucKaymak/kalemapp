import React from 'react';
import { AlertTriangle, Check, Copy, FileText, RotateCcw, RefreshCw } from 'lucide-react';
import type { LocaleSetting, ResolvedLocale } from '@shared/types';
import { resolveLocale, translate, TR_STRINGS } from '@/lib/i18n';

export interface ErrorFallbackPreview {
  title?: string;
  subtitle?: string;
  kind?: 'note' | 'database' | 'canvas' | 'other';
  rawText?: string;
}

function extractMarkdownHeadings(rawText?: string): { level: number; text: string }[] {
  if (!rawText) return [];
  const headings: { level: number; text: string }[] = [];
  const lines = rawText.split(/\r?\n/);
  let inFrontmatter = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (i === 0 && line.trim() === '---') {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (line.trim() === '---') inFrontmatter = false;
      continue;
    }
    const m = line.match(/^(#{1,4})\s+(.+?)\s*$/);
    if (m) {
      headings.push({ level: m[1].length, text: m[2] });
      if (headings.length >= 16) break;
    }
  }
  return headings;
}

function getActiveLocale(): ResolvedLocale {
  try {
    const saved = localStorage.getItem('terracota_locale');
    if (saved === 'tr' || saved === 'en' || saved === 'auto') {
      return resolveLocale(saved as LocaleSetting);
    }
  } catch {
    // ignore storage errors
  }
  if (typeof document !== 'undefined') {
    const lang = document.documentElement.lang;
    if (lang === 'en' || lang === 'tr') return lang;
  }
  return resolveLocale('auto');
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  compact?: boolean;
  resetKey?: string | null;
  fallbackPreview?: ErrorFallbackPreview | null;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  copied: boolean;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, copied: false };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null, copied: false });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[kalem] Uncaught UI error:', error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, copied: false });
  };

  handleReload = () => {
    window.location.reload();
  };

  handleCopyFallback = () => {
    const text = this.props.fallbackPreview?.rawText;
    if (!text) return;
    void navigator.clipboard?.writeText(text).then(() => {
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 1800);
    });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const locale = getActiveLocale();
    const { fallbackTitle, compact = false, fallbackPreview } = this.props;
    const isEn = locale === 'en';
    const previewHeadings = extractMarkdownHeadings(fallbackPreview?.rawText);
    const hasPreview = Boolean(
      fallbackPreview && (fallbackPreview.title || fallbackPreview.rawText)
    );
    let resolvedTitle = fallbackTitle ?? translate(locale, 'error.defaultTitle');
    if (locale === 'en') {
      if (resolvedTitle === TR_STRINGS['error.appTitle']) {
        resolvedTitle = translate('en', 'error.appTitle');
      } else if (resolvedTitle === TR_STRINGS['error.defaultTitle']) {
        resolvedTitle = translate('en', 'error.defaultTitle');
      } else if (resolvedTitle === TR_STRINGS['error.viewTitle']) {
        resolvedTitle = translate('en', 'error.viewTitle');
      } else if (resolvedTitle === TR_STRINGS['error.splitTitle']) {
        resolvedTitle = translate('en', 'error.splitTitle');
      }
    }

    return (
      <div
        role="alert"
        className={`flex-1 flex flex-col items-center justify-center p-6 bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] overflow-y-auto ${
          compact ? 'min-h-[240px]' : 'h-screen w-screen'
        }`}
      >
        <div
          className={`${
            hasPreview ? 'max-w-2xl' : 'max-w-md'
          } w-full rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-5 space-y-4`}
        >
          <div>
            <div className="flex items-center gap-2.5 mb-2">
              <AlertTriangle size={18} className="text-[var(--crimson)] shrink-0" />
              <h2 className="text-sm font-semibold">{resolvedTitle}</h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mb-3 leading-relaxed">
              {translate(locale, 'error.safeNote')}
            </p>
            {this.state.error?.message && (
              <pre className="text-[11px] font-mono-code p-2.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[var(--text-muted)] overflow-x-auto mb-3 whitespace-pre-wrap break-words max-h-24">
                {this.state.error.message}
              </pre>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium transition cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>{translate(locale, 'error.recover')}</span>
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-primary)] transition cursor-pointer"
              >
                <RefreshCw size={13} />
                <span>{translate(locale, 'error.reload')}</span>
              </button>
            </div>
          </div>

          {hasPreview && fallbackPreview && (
            <div className="pt-3 border-t border-[var(--vsc-border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText size={14} className="text-[var(--accent)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {fallbackPreview.title || (isEn ? 'Untitled' : 'Adsız')}
                    </div>
                    {fallbackPreview.subtitle && (
                      <div className="text-[10.5px] font-mono-code text-[var(--text-muted)] truncate">
                        {fallbackPreview.subtitle}
                      </div>
                    )}
                  </div>
                </div>
                {fallbackPreview.rawText && (
                  <button
                    type="button"
                    onClick={this.handleCopyFallback}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--vsc-border)] hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer shrink-0"
                  >
                    {this.state.copied ? (
                      <Check size={11.5} className="text-emerald-500" />
                    ) : (
                      <Copy size={11.5} />
                    )}
                    <span>
                      {this.state.copied
                        ? isEn
                          ? 'Copied'
                          : 'Kopyalandı'
                        : isEn
                          ? 'Copy content'
                          : 'İçeriği kopyala'}
                    </span>
                  </button>
                )}
              </div>

              {previewHeadings.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {previewHeadings.map((h, idx) => (
                    <span
                      key={`${idx}-${h.text}`}
                      className="px-2 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[10.5px] text-[var(--text-secondary)] truncate max-w-[220px]"
                    >
                      {'#'.repeat(h.level)} {h.text}
                    </span>
                  ))}
                </div>
              )}

              {fallbackPreview.rawText && (
                <pre className="text-[11.5px] font-mono-code p-3 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[var(--text-secondary)] overflow-auto max-h-64 whitespace-pre-wrap break-words select-text leading-relaxed">
                  {fallbackPreview.rawText}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
}
