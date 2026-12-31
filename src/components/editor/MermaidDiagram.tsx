import React, { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { AlertTriangle, Check, Copy, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

let mermaidRenderQueue: Promise<void> = Promise.resolve();
let mermaidModulePromise: Promise<typeof import('mermaid')> | null = null;

function loadMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid');
  }
  return mermaidModulePromise;
}

function getCurrentTheme(): 'dark' | 'light' {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute('data-theme') === 'light'
    ? 'light'
    : 'dark';
}

interface MermaidDiagramProps {
  code: string;
  compact?: boolean;
  onDoubleClick?: () => void;
}

export const MermaidDiagram: React.FC<MermaidDiagramProps> = ({
  code,
  compact = false,
  onDoubleClick,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const renderSeqRef = useRef(0);

  const [theme, setTheme] = useState<'dark' | 'light'>(getCurrentTheme);
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [copiedSvg, setCopiedSvg] = useState<boolean>(false);

  // Sync automatically with Light / Dark theme toggles
  useEffect(() => {
    const sync = () => setTheme(getCurrentTheme());
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-theme-style'],
    });
    return () => obs.disconnect();
  }, []);

  // Debounced, serialized Mermaid SVG rendering
  useEffect(() => {
    const trimmed = code.trim();
    if (!trimmed) {
      setSvg('');
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const seq = ++renderSeqRef.current;
    setLoading(true);

    const timer = window.setTimeout(() => {
      mermaidRenderQueue = mermaidRenderQueue
        .catch(() => undefined)
        .then(async () => {
          if (cancelled || seq !== renderSeqRef.current) return;
          try {
            const mod = await loadMermaid();
            const mermaid = mod.default;
            mermaid.initialize({
              startOnLoad: false,
              securityLevel: 'strict',
              theme: theme === 'dark' ? 'dark' : 'neutral',
              fontFamily: 'var(--font-ui), ui-sans-serif, system-ui, sans-serif',
              flowchart: { useMaxWidth: true, curve: 'basis' },
              sequence: { useMaxWidth: true },
              gantt: { useMaxWidth: true },
              themeVariables:
                theme === 'dark'
                  ? {
                      background: 'transparent',
                      primaryColor: '#2a2a2a',
                      primaryTextColor: '#e8e8e8',
                      primaryBorderColor: '#484848',
                      lineColor: '#8e8e8e',
                      secondaryColor: '#222222',
                      tertiaryColor: '#1e1e1e',
                    }
                  : {
                      background: 'transparent',
                      primaryColor: '#f7f7f5',
                      primaryTextColor: '#37352f',
                      primaryBorderColor: '#d3d1cb',
                      lineColor: '#787774',
                      secondaryColor: '#f1f1ef',
                      tertiaryColor: '#ffffff',
                    },
            });

            const renderId = `kalem-mmd-${reactId}-${seq}`;
            const result = await mermaid.render(renderId, trimmed);
            if (!cancelled && seq === renderSeqRef.current) {
              setSvg(result.svg);
              setError(null);
              setLoading(false);
            }
          } catch (err) {
            // Remove any stray syntax-error SVG mermaid injects into document.body
            const stray = document.getElementById(`d${`kalem-mmd-${reactId}-${seq}`}`);
            stray?.remove();
            if (!cancelled && seq === renderSeqRef.current) {
              const msg =
                err instanceof Error
                  ? err.message
                  : typeof err === 'string'
                    ? err
                    : isEn
                      ? 'Invalid Mermaid syntax'
                      : 'Geçersiz Mermaid sözdizimi';
              setError(msg.split('\n')[0] || msg);
              setLoading(false);
            }
          }
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, theme, reactId, isEn]);

  const handleCopySvg = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!svg) return;
    try {
      await navigator.clipboard.writeText(svg);
      setCopiedSvg(true);
      window.setTimeout(() => setCopiedSvg(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!code.trim()) {
    return (
      <div
        onDoubleClick={onDoubleClick}
        className="flex items-center justify-center py-8 px-4 text-xs text-[var(--text-muted)] select-none"
      >
        {isEn
          ? 'Write Mermaid diagram syntax to preview…'
          : 'Önizlemek için Mermaid diyagram kodu yazın…'}
      </div>
    );
  }

  return (
    <div
      onDoubleClick={onDoubleClick}
      className={`group/mmd relative flex flex-col bg-[var(--vsc-editor-bg)] ${
        compact ? 'min-h-[160px]' : 'min-h-[120px]'
      }`}
    >
      {/* Floating VS Code-style Zoom & Copy SVG Controls */}
      {svg && (
        <div
          contentEditable={false}
          className="opacity-0 group-hover/mmd:opacity-100 transition-opacity absolute top-2 right-2 z-10 flex items-center gap-0.5 px-1 py-0.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-elevated)]/95 shadow-xs select-none"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))));
            }}
            title={isEn ? 'Zoom out' : 'Uzaklaştır'}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none"
          >
            <ZoomOut size={12} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setZoom(1);
            }}
            title={isEn ? 'Reset zoom' : 'Yakınlaştırmayı sıfırla'}
            className="px-1 py-0.5 rounded text-[10.5px] font-mono-code text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))));
            }}
            title={isEn ? 'Zoom in' : 'Yakınlaştır'}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none"
          >
            <ZoomIn size={12} />
          </button>
          {zoom !== 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoom(1);
              }}
              title={isEn ? 'Reset' : 'Sıfırla'}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none"
            >
              <RotateCcw size={11} />
            </button>
          )}
          <span className="w-px h-3 bg-[var(--vsc-border)] mx-0.5" />
          <button
            type="button"
            onClick={handleCopySvg}
            title={isEn ? 'Copy SVG' : 'SVG Kopyala'}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none"
          >
            {copiedSvg ? <Check size={11} /> : <Copy size={11} />}
            <span>SVG</span>
          </button>
        </div>
      )}

      {/* Diagram Canvas */}
      <div className="w-full overflow-x-auto px-4 py-5 flex items-center justify-center">
        {svg ? (
          <div
            className="kalem-mermaid-svg transition-transform origin-top"
            style={
              zoom !== 1
                ? { transform: `scale(${zoom})`, transformOrigin: 'top center' }
                : undefined
            }
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : loading && !error ? (
          <span className="text-xs text-[var(--text-muted)] select-none">
            {isEn ? 'Rendering diagram…' : 'Diyagram çiziliyor…'}
          </span>
        ) : null}
      </div>

      {/* Non-intrusive Syntax Error Banner */}
      {error && (
        <div
          contentEditable={false}
          className="mx-3 mb-3 px-2.5 py-1.5 rounded-md border border-[var(--crimson)]/30 bg-[var(--crimson-soft)]/50 text-[11.5px] text-[var(--crimson)] flex items-start gap-1.5 select-text"
        >
          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
          <span className="font-mono-code break-words leading-snug">{error}</span>
        </div>
      )}
    </div>
  );
};
