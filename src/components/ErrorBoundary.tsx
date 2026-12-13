import React from 'react';
import { AlertTriangle, RotateCcw, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  compact?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[terracota] Uncaught UI error:', error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { fallbackTitle = 'Beklenmeyen bir arayüz hatası oluştu', compact = false } =
      this.props;

    return (
      <div
        role="alert"
        className={`flex-1 flex flex-col items-center justify-center p-6 bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] ${
          compact ? 'min-h-[240px]' : 'h-screen w-screen'
        }`}
      >
        <div className="max-w-md w-full rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-5">
          <div className="flex items-center gap-2.5 mb-2">
            <AlertTriangle size={18} className="text-[var(--crimson)] shrink-0" />
            <h2 className="text-sm font-semibold">{fallbackTitle}</h2>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mb-3 leading-relaxed">
            Yerel Vault dosyalarınız güvendedir. Aşağıdaki seçeneklerle görünümü
            kurtarabilirsiniz.
          </p>
          {this.state.error?.message && (
            <pre className="text-[11px] font-mono-code p-2.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[var(--text-muted)] overflow-x-auto mb-4 whitespace-pre-wrap break-words max-h-28">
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
              <span>Görünümü Kurtar</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-primary)] transition cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Uygulamayı Yenile</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
