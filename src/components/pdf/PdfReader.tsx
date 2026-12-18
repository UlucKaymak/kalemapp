import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  getDocument,
  GlobalWorkerOptions,
  PasswordResponses,
  RenderingCancelledException,
  setLayerDimensions,
  TextLayer,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FileText,
  ListTree,
  Loader2,
  Lock,
  Moon,
  PanelLeft,
  RotateCw,
  Search,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import './pdfReader.css';

// Configure PDF.js worker once using Vite's static asset URL (works in dev & Electron prod CSP)
let workerConfigured = false;
function ensurePdfWorker() {
  if (!workerConfigured) {
    GlobalWorkerOptions.workerSrc = workerSrc;
    workerConfigured = true;
  }
}

export interface PdfReaderProps {
  url: string;
  title?: string;
  compact?: boolean;
  className?: string;
  onOpenExternal?: () => void;
}

type ZoomMode = 'fit-width' | 'fit-page' | 'custom';

interface OutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items?: OutlineNode[];
}

interface SearchMatch {
  pageNumber: number;
  matchIndexInPage: number;
}

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const DEFAULT_BASE_WIDTH = 612;
const DEFAULT_BASE_HEIGHT = 792;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isCancelledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if (err instanceof RenderingCancelledException) return true;
  const name = (err as { name?: string }).name;
  return name === 'RenderingCancelledException' || name === 'AbortException';
}

// ---------------------------------------------------------------------------
// Lazy Single-Page Canvas + TextLayer Renderer
// ---------------------------------------------------------------------------

interface PdfPageViewProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  rotation: number;
  darkInvert: boolean;
  scrollRoot: HTMLElement | null;
  searchQuery: string;
  activeMatchInPage: number | null;
  registerPageRef: (pageNumber: number, el: HTMLDivElement | null) => void;
  onPageVisible?: (pageNumber: number) => void;
}

const PdfPageView: React.FC<PdfPageViewProps> = React.memo(
  ({
    doc,
    pageNumber,
    scale,
    rotation,
    darkInvert,
    scrollRoot,
    searchQuery,
    activeMatchInPage,
    registerPageRef,
    onPageVisible,
  }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const textLayerRef = useRef<HTMLDivElement | null>(null);

    const [isNearViewport, setIsNearViewport] = useState(pageNumber <= 3);
    const [baseSize, setBaseSize] = useState<{ width: number; height: number }>({
      width: DEFAULT_BASE_WIDTH,
      height: DEFAULT_BASE_HEIGHT,
    });
    const [rendered, setRendered] = useState(false);

    const setRefs = useCallback(
      (el: HTMLDivElement | null) => {
        containerRef.current = el;
        registerPageRef(pageNumber, el);
      },
      [pageNumber, registerPageRef]
    );

    // Observe visibility for lazy rendering & active page tracking
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;

      const nearObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              setIsNearViewport(true);
            }
          }
        },
        { root: scrollRoot, rootMargin: '500px 0px' }
      );
      nearObserver.observe(el);

      const activeObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
              onPageVisible?.(pageNumber);
            }
          }
        },
        { root: scrollRoot, threshold: [0.35, 0.65] }
      );
      activeObserver.observe(el);

      return () => {
        nearObserver.disconnect();
        activeObserver.disconnect();
      };
    }, [scrollRoot, pageNumber, onPageVisible]);

    // Highlight search matches inside the rendered textLayer spans
    const applySearchHighlights = useCallback(() => {
      const layer = textLayerRef.current;
      if (!layer) return;
      const spans = layer.querySelectorAll('span');
      const q = searchQuery.trim().toLowerCase();

      let matchCounter = 0;
      spans.forEach((span) => {
        span.classList.remove('pdf-search-match', 'pdf-search-match-active');
        if (!q) return;
        const text = (span.textContent || '').toLowerCase();
        if (text.includes(q)) {
          span.classList.add('pdf-search-match');
          if (activeMatchInPage !== null && matchCounter === activeMatchInPage) {
            span.classList.add('pdf-search-match-active');
            span.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
          matchCounter += 1;
        }
      });
    }, [searchQuery, activeMatchInPage]);

    // Render page canvas + text layer when visible or when scale/rotation changes
    useEffect(() => {
      if (!isNearViewport) return;

      let cancelled = false;
      let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
      let textLayerInstance: TextLayer | null = null;
      let pageProxy: PDFPageProxy | null = null;

      const renderPage = async () => {
        try {
          pageProxy = await doc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = pageProxy.getViewport({ scale: 1, rotation });
          setBaseSize({
            width: baseViewport.width,
            height: baseViewport.height,
          });

          const viewport = pageProxy.getViewport({ scale, rotation });
          const canvas = canvasRef.current;
          const textDiv = textLayerRef.current;
          if (!canvas || !textDiv) return;

          const dpr = window.devicePixelRatio || 1;
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;

          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          const transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined;
          renderTask = pageProxy.render({
            canvasContext: ctx,
            canvas,
            viewport,
            transform,
          });
          await renderTask.promise;
          if (cancelled) return;

          // Render selectable text layer
          textDiv.innerHTML = '';
          setLayerDimensions(textDiv, viewport);
          const textContent = await pageProxy.getTextContent();
          if (cancelled) return;

          textLayerInstance = new TextLayer({
            textContentSource: textContent,
            container: textDiv,
            viewport,
          });
          await textLayerInstance.render();
          if (cancelled) return;

          setRendered(true);
          applySearchHighlights();
        } catch (err) {
          if (!isCancelledError(err)) {
            console.warn(`[PdfReader] Failed to render page ${pageNumber}:`, err);
          }
        }
      };

      void renderPage();

      return () => {
        cancelled = true;
        try {
          renderTask?.cancel();
        } catch {
          // ignore
        }
        try {
          textLayerInstance?.cancel();
        } catch {
          // ignore
        }
      };
    }, [doc, pageNumber, scale, rotation, isNearViewport, applySearchHighlights]);

    // Re-apply highlights immediately if search query changes on an already-rendered page
    useEffect(() => {
      if (rendered) {
        applySearchHighlights();
      }
    }, [rendered, applySearchHighlights]);

    const displayWidth = Math.floor(baseSize.width * scale);
    const displayHeight = Math.floor(baseSize.height * scale);

    return (
      <div
        ref={setRefs}
        data-page-number={pageNumber}
        className={`relative mx-auto shadow-md border border-[var(--vsc-border)] bg-white overflow-hidden select-text transition-shadow ${
          darkInvert ? 'pdf-reader-page-dark' : ''
        }`}
        style={{
          width: displayWidth,
          height: displayHeight,
        }}
      >
        <canvas ref={canvasRef} className="block" />
        <div ref={textLayerRef} className="textLayer" />
        {!rendered && (
          <div className="absolute inset-0 flex items-center justify-center bg-[var(--vsc-sidebar-bg)]/40 text-[var(--text-muted)] text-xs pointer-events-none">
            <span>{pageNumber}</span>
          </div>
        )}
      </div>
    );
  }
);
PdfPageView.displayName = 'PdfPageView';

// ---------------------------------------------------------------------------
// Lazy Thumbnail Item
// ---------------------------------------------------------------------------

interface PdfThumbnailProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  active: boolean;
  onSelect: (pageNumber: number) => void;
}

const PdfThumbnailItem: React.FC<PdfThumbnailProps> = React.memo(
  ({ doc, pageNumber, active, onSelect }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const itemRef = useRef<HTMLButtonElement | null>(null);
    const [visible, setVisible] = useState(pageNumber <= 8);

    useEffect(() => {
      const el = itemRef.current;
      if (!el) return;
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setVisible(true);
            obs.disconnect();
          }
        },
        { rootMargin: '200px 0px' }
      );
      obs.observe(el);
      return () => obs.disconnect();
    }, []);

    useEffect(() => {
      if (!visible) return;
      let cancelled = false;
      let task: { cancel: () => void; promise: Promise<void> } | null = null;

      void doc.getPage(pageNumber).then((page) => {
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const thumbScale = 124 / base.width;
        const viewport = page.getViewport({ scale: thumbScale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        task = page.render({
          canvasContext: ctx,
          canvas,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        return task.promise;
      }).catch((err) => {
        if (!isCancelledError(err)) {
          console.warn('[PdfReader] Thumbnail error:', err);
        }
      });

      return () => {
        cancelled = true;
        try {
          task?.cancel();
        } catch {
          // ignore
        }
      };
    }, [doc, pageNumber, visible]);

    return (
      <button
        ref={itemRef}
        type="button"
        onClick={() => onSelect(pageNumber)}
        className={`w-full flex flex-col items-center gap-1.5 p-2 rounded-md border transition cursor-pointer ${
          active
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-transparent hover:bg-[var(--vsc-hover)]'
        }`}
      >
        <div className="bg-white rounded shadow-sm overflow-hidden border border-[var(--vsc-border)] min-h-[140px] flex items-center justify-center">
          <canvas ref={canvasRef} className="block" />
        </div>
        <span
          className={`text-[11px] font-mono-code ${
            active ? 'text-[var(--accent)] font-semibold' : 'text-[var(--text-muted)]'
          }`}
        >
          {pageNumber}
        </span>
      </button>
    );
  }
);
PdfThumbnailItem.displayName = 'PdfThumbnailItem';

// ---------------------------------------------------------------------------
// Outline Tree
// ---------------------------------------------------------------------------

interface OutlineListProps {
  items: OutlineNode[];
  depth?: number;
  onNavigateDest: (dest: string | unknown[] | null) => void;
}

const OutlineList: React.FC<OutlineListProps> = ({
  items,
  depth = 0,
  onNavigateDest,
}) => {
  return (
    <ul className="space-y-0.5">
      {items.map((item, idx) => (
        <li key={`${item.title}-${idx}`}>
          <button
            type="button"
            onClick={() => onNavigateDest(item.dest)}
            style={{ paddingLeft: `${8 + depth * 12}px` }}
            className="w-full text-left pr-2 py-1.5 rounded text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] truncate transition cursor-pointer"
            title={item.title}
          >
            {item.title}
          </button>
          {item.items && item.items.length > 0 && (
            <OutlineList
              items={item.items}
              depth={depth + 1}
              onNavigateDest={onNavigateDest}
            />
          )}
        </li>
      ))}
    </ul>
  );
};

// ---------------------------------------------------------------------------
// Main PdfReader Component
// ---------------------------------------------------------------------------

export const PdfReader: React.FC<PdfReaderProps> = ({
  url,
  title,
  compact = false,
  className = '',
  onOpenExternal,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageRefsMap = useRef<Map<number, HTMLDivElement>>(new Map());
  const textCacheRef = useRef<Map<number, string>>(new Map());
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [basePageDims, setBasePageDims] = useState<{ width: number; height: number }>({
    width: DEFAULT_BASE_WIDTH,
    height: DEFAULT_BASE_HEIGHT,
  });

  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit-width');
  const [customScale, setCustomScale] = useState(1.1);
  const [containerSize, setContainerSize] = useState({ width: 800, height: 600 });
  const [rotation, setRotation] = useState(0);
  const [darkInvert, setDarkInvert] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Password prompt state
  const [passwordNeeded, setPasswordNeeded] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const passwordCallbackRef = useRef<((pw: string) => void) | null>(null);

  // Sidebar (thumbnails / outline)
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'thumbnails' | 'outline'>('thumbnails');
  const [outline, setOutline] = useState<OutlineNode[]>([]);

  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [searching, setSearching] = useState(false);

  // Track scroll container dimensions for fit-width / fit-page
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const update = () => {
      setContainerSize({
        width: el.clientWidth,
        height: el.clientHeight,
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sidebarOpen]);

  // Compute effective scale
  const effectiveScale = useMemo(() => {
    const isRotatedSideways = rotation % 180 !== 0;
    const refW = isRotatedSideways ? basePageDims.height : basePageDims.width;
    const refH = isRotatedSideways ? basePageDims.width : basePageDims.height;
    const horizontalPadding = compact ? 24 : 48;
    const verticalPadding = compact ? 24 : 40;

    if (zoomMode === 'fit-width') {
      const availW = Math.max(200, containerSize.width - horizontalPadding);
      return clamp(availW / refW, 0.35, 3);
    }
    if (zoomMode === 'fit-page') {
      const availW = Math.max(200, containerSize.width - horizontalPadding);
      const availH = Math.max(200, containerSize.height - verticalPadding);
      return clamp(Math.min(availW / refW, availH / refH), 0.35, 3);
    }
    return customScale;
  }, [zoomMode, customScale, containerSize, basePageDims, rotation, compact]);

  // Load PDF document
  useEffect(() => {
    if (!url) return;
    ensurePdfWorker();

    let cancelled = false;
    let activeDoc: PDFDocumentProxy | null = null;
    let activeLoadingTask: ReturnType<typeof getDocument> | null = null;
    textCacheRef.current.clear();
    pageRefsMap.current.clear();

    setLoading(true);
    setLoadProgress(null);
    setErrorMsg(null);
    setPasswordNeeded(false);
    setPasswordError('');
    setDoc(null);
    setNumPages(0);
    setCurrentPage(1);
    setPageInput('1');
    setOutline([]);
    setSearchMatches([]);
    setActiveMatchIdx(0);

    const load = async () => {
      try {
        let docSource: { data: Uint8Array } | { url: string; withCredentials: boolean } = {
          url,
          withCredentials: false,
        };

        // Read local vault assets directly via Electron IPC to bypass custom-protocol fetch/CORS quirks
        if (/^(?:kalem-asset|terracota-asset):\/\//i.test(url)) {
          const readBinary =
            window.kalem?.readBinaryFile ?? window.terracota?.readBinaryFile;
          if (readBinary) {
            try {
              const parsed = new URL(url);
              const relPath = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
              const bytes = await readBinary(relPath);
              if (cancelled) return;
              if (bytes && bytes.byteLength > 0) {
                docSource = { data: bytes };
              }
            } catch {
              // fall back to URL loading
            }
          }
        }

        const loadingTask = getDocument(docSource);
        activeLoadingTask = loadingTask;

        loadingTask.onProgress = (prog: { loaded: number; total?: number }) => {
          if (cancelled) return;
          if (prog.total && prog.total > 0) {
            setLoadProgress(Math.round((prog.loaded / prog.total) * 100));
          }
        };

        loadingTask.onPassword = (
          updatePassword: (pw: string) => void,
          reason: number
        ) => {
          if (cancelled) return;
          passwordCallbackRef.current = updatePassword;
          setPasswordNeeded(true);
          setLoading(false);
          if (reason === PasswordResponses.INCORRECT_PASSWORD) {
            setPasswordError(
              isEn
                ? 'Incorrect password. Please try again.'
                : 'Hatalı şifre. Tekrar deneyin.'
            );
          } else {
            setPasswordError('');
          }
        };

        const pdfDoc = await loadingTask.promise;
        if (cancelled) {
          void pdfDoc.cleanup();
          return;
        }
        activeDoc = pdfDoc;
        setPasswordNeeded(false);
        setDoc(pdfDoc);
        setNumPages(pdfDoc.numPages);
        setLoading(false);

        // Read first page dimensions for accurate fit-width / fit-page sizing
        try {
          const firstPage = await pdfDoc.getPage(1);
          if (!cancelled) {
            const vp = firstPage.getViewport({ scale: 1 });
            setBasePageDims({ width: vp.width, height: vp.height });
          }
        } catch {
          // keep default dimensions
        }

        // Read document outline (bookmarks / TOC)
        try {
          const toc = await pdfDoc.getOutline();
          if (!cancelled && Array.isArray(toc)) {
            setOutline(toc as OutlineNode[]);
          }
        } catch {
          // outline optional
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : isEn
              ? 'Failed to load PDF document'
              : 'PDF belgesi yüklenemedi';
        setErrorMsg(msg);
        setLoading(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
      passwordCallbackRef.current = null;
      if (activeLoadingTask) {
        void activeLoadingTask.destroy();
      }
      if (activeDoc) {
        void activeDoc.cleanup();
      }
    };
  }, [url, reloadNonce, isEn]);

  const registerPageRef = useCallback(
    (pageNumber: number, el: HTMLDivElement | null) => {
      if (el) {
        pageRefsMap.current.set(pageNumber, el);
      } else {
        pageRefsMap.current.delete(pageNumber);
      }
    },
    []
  );

  const handlePageVisible = useCallback((pageNumber: number) => {
    setCurrentPage(pageNumber);
    setPageInput(String(pageNumber));
  }, []);

  const goToPage = useCallback(
    (pageNumber: number) => {
      if (!numPages) return;
      const target = clamp(Math.round(pageNumber), 1, numPages);
      setCurrentPage(target);
      setPageInput(String(target));
      const el = pageRefsMap.current.get(target);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [numPages]
  );

  const handleNavigateOutlineDest = useCallback(
    async (dest: string | unknown[] | null) => {
      if (!doc || !dest) return;
      try {
        const resolved =
          typeof dest === 'string' ? await doc.getDestination(dest) : dest;
        if (!Array.isArray(resolved) || !resolved[0]) return;
        const pageIndex = await doc.getPageIndex(
          resolved[0] as Parameters<PDFDocumentProxy['getPageIndex']>[0]
        );
        goToPage(pageIndex + 1);
      } catch (err) {
        console.warn('[PdfReader] Could not navigate to outline destination:', err);
      }
    },
    [doc, goToPage]
  );

  // Zoom controls
  const handleZoomIn = useCallback(() => {
    const next =
      ZOOM_STEPS.find((s) => s > effectiveScale + 0.04) ??
      Math.min(3, +(effectiveScale + 0.25).toFixed(2));
    setZoomMode('custom');
    setCustomScale(next);
  }, [effectiveScale]);

  const handleZoomOut = useCallback(() => {
    const reversed = [...ZOOM_STEPS].reverse();
    const next =
      reversed.find((s) => s < effectiveScale - 0.04) ??
      Math.max(0.35, +(effectiveScale - 0.25).toFixed(2));
    setZoomMode('custom');
    setCustomScale(next);
  }, [effectiveScale]);

  const handleZoomSelect = useCallback((val: string) => {
    if (val === 'fit-width' || val === 'fit-page') {
      setZoomMode(val);
      return;
    }
    const parsed = Number(val);
    if (!Number.isNaN(parsed) && parsed > 0) {
      setZoomMode('custom');
      setCustomScale(parsed);
    }
  }, []);

  // In-document search across all pages
  useEffect(() => {
    if (!doc || !searchOpen) return;
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setSearchMatches([]);
      setActiveMatchIdx(0);
      return;
    }

    let cancelled = false;
    setSearching(true);

    const runSearch = async () => {
      const matches: SearchMatch[] = [];
      for (let p = 1; p <= doc.numPages; p += 1) {
        if (cancelled) return;
        let text = textCacheRef.current.get(p);
        if (text === undefined) {
          try {
            const page = await doc.getPage(p);
            const content = await page.getTextContent();
            const items = content.items as Array<{ str?: string }>;
            text = items.map((it) => it.str || '').join('\n');
            textCacheRef.current.set(p, text);
          } catch {
            text = '';
          }
        }
        // Count per-span matches to align with TextLayer span highlighting
        const lines = text.split('\n');
        let inPageIdx = 0;
        for (const line of lines) {
          if (line.toLowerCase().includes(q)) {
            matches.push({ pageNumber: p, matchIndexInPage: inPageIdx });
            inPageIdx += 1;
          }
        }
      }
      if (cancelled) return;
      setSearchMatches(matches);
      setActiveMatchIdx(0);
      setSearching(false);
      if (matches.length > 0) {
        goToPage(matches[0].pageNumber);
      }
    };

    const timer = window.setTimeout(() => {
      void runSearch();
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [doc, searchQuery, searchOpen, goToPage]);

  const jumpToSearchMatch = useCallback(
    (delta: number) => {
      if (searchMatches.length === 0) return;
      const nextIdx =
        (activeMatchIdx + delta + searchMatches.length) % searchMatches.length;
      setActiveMatchIdx(nextIdx);
      goToPage(searchMatches[nextIdx].pageNumber);
    },
    [searchMatches, activeMatchIdx, goToPage]
  );

  // Local Ctrl/Cmd+F handler when focus is inside the reader
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        e.stopPropagation();
        setSearchOpen(true);
        window.setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 20);
      }
    },
    []
  );

  const handleSubmitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordCallbackRef.current || !passwordInput) return;
    setLoading(true);
    passwordCallbackRef.current(passwordInput);
  };

  const activeMatch =
    searchMatches.length > 0 ? searchMatches[activeMatchIdx] : null;

  const zoomPercent = Math.round(effectiveScale * 100);
  const zoomSelectValue =
    zoomMode === 'custom' ? String(customScale) : zoomMode;

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={`pdf-reader-root flex flex-col flex-1 h-full min-h-0 overflow-hidden bg-[var(--vsc-editor-bg)] outline-none ${className}`}
    >
      {/* Reader Toolbar */}
      <div className="h-9 px-2.5 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] flex items-center justify-between gap-2 shrink-0 select-none">
        {/* Left: Sidebar toggle + Page navigation */}
        <div className="flex items-center gap-1.5 min-w-0">
          {!compact && (
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className={`p-1.5 rounded text-xs transition cursor-pointer ${
                sidebarOpen
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
              }`}
              title={
                isEn ? 'Toggle thumbnails & outline' : 'Küçük resimler & içindekiler'
              }
            >
              <PanelLeft size={14} />
            </button>
          )}

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={!doc || currentPage <= 1}
              onClick={() => goToPage(currentPage - 1)}
              className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
              title={isEn ? 'Previous page' : 'Önceki sayfa'}
            >
              <ChevronLeft size={14} />
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseInt(pageInput, 10);
                if (!Number.isNaN(parsed)) goToPage(parsed);
              }}
              className="flex items-center gap-1 text-xs"
            >
              <input
                type="text"
                inputMode="numeric"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={() => setPageInput(String(currentPage))}
                aria-label={isEn ? 'Current page' : 'Geçerli sayfa'}
                className="w-10 text-center py-0.5 px-1 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] font-mono-code text-[11px] outline-none focus:border-[var(--accent)]"
              />
              <span className="text-[11px] text-[var(--text-muted)] font-mono-code">
                / {numPages || '–'}
              </span>
            </form>

            <button
              type="button"
              disabled={!doc || currentPage >= numPages}
              onClick={() => goToPage(currentPage + 1)}
              className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
              title={isEn ? 'Next page' : 'Sonraki sayfa'}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Center: Zoom controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!doc}
            onClick={handleZoomOut}
            className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 transition cursor-pointer"
            title={isEn ? 'Zoom out' : 'Uzaklaştır'}
          >
            <ZoomOut size={14} />
          </button>

          <select
            value={zoomSelectValue}
            disabled={!doc}
            onChange={(e) => handleZoomSelect(e.target.value)}
            aria-label={isEn ? 'Zoom level' : 'Yakınlaştırma'}
            className="h-6 px-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[11px] text-[var(--text-primary)] font-mono-code outline-none focus:border-[var(--accent)] cursor-pointer"
          >
            <option value="fit-width">
              {isEn ? `Fit Width (${zoomPercent}%)` : `Genişliğe Sığdır (${zoomPercent}%)`}
            </option>
            <option value="fit-page">
              {isEn ? `Fit Page (${zoomPercent}%)` : `Sayfaya Sığdır (${zoomPercent}%)`}
            </option>
            {ZOOM_STEPS.map((step) => (
              <option key={step} value={String(step)}>
                {Math.round(step * 100)}%
              </option>
            ))}
            {zoomMode === 'custom' && !ZOOM_STEPS.includes(customScale) && (
              <option value={String(customScale)}>{zoomPercent}%</option>
            )}
          </select>

          <button
            type="button"
            disabled={!doc}
            onClick={handleZoomIn}
            className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 transition cursor-pointer"
            title={isEn ? 'Zoom in' : 'Yakınlaştır'}
          >
            <ZoomIn size={14} />
          </button>
        </div>

        {/* Right: Search, Rotate, Dark Invert, External */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!doc}
            onClick={() => {
              setSearchOpen((prev) => {
                const next = !prev;
                if (next) {
                  window.setTimeout(() => {
                    searchInputRef.current?.focus();
                    searchInputRef.current?.select();
                  }, 20);
                }
                return next;
              });
            }}
            className={`p-1.5 rounded transition cursor-pointer disabled:opacity-35 ${
              searchOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
            }`}
            title={isEn ? 'Find in PDF (Ctrl/Cmd+F)' : 'PDF içinde ara (Ctrl/Cmd+F)'}
          >
            <Search size={13.5} />
          </button>

          <button
            type="button"
            disabled={!doc}
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 transition cursor-pointer"
            title={isEn ? 'Rotate 90°' : '90° Döndür'}
          >
            <RotateCw size={13.5} />
          </button>

          <button
            type="button"
            disabled={!doc}
            onClick={() => setDarkInvert((v) => !v)}
            className={`p-1.5 rounded transition cursor-pointer disabled:opacity-35 ${
              darkInvert
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
            }`}
            title={
              isEn
                ? 'Toggle dark reading mode'
                : 'Karanlık okuma modunu aç/kapat'
            }
          >
            {darkInvert ? <Sun size={13.5} /> : <Moon size={13.5} />}
          </button>

          {onOpenExternal && (
            <button
              type="button"
              onClick={onOpenExternal}
              className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
              title={isEn ? 'Open externally' : 'Harici uygulamada aç'}
            >
              <ExternalLink size={13.5} />
            </button>
          )}
        </div>
      </div>

      {/* In-Document Search Bar */}
      {searchOpen && (
        <div className="px-3 py-1.5 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] flex items-center gap-2 shrink-0">
          <Search size={13} className="text-[var(--text-muted)] shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                jumpToSearchMatch(e.shiftKey ? -1 : 1);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setSearchOpen(false);
                setSearchQuery('');
              }
            }}
            placeholder={isEn ? 'Search in document…' : 'Belgede ara…'}
            className="flex-1 min-w-0 text-xs px-2 py-1 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
          />
          <span className="text-[11px] font-mono-code text-[var(--text-muted)] shrink-0 min-w-[54px] text-center">
            {searching
              ? '…'
              : searchQuery.trim()
                ? searchMatches.length > 0
                  ? `${activeMatchIdx + 1} / ${searchMatches.length}`
                  : isEn
                    ? '0 / 0'
                    : '0 / 0'
                : ''}
          </span>
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => jumpToSearchMatch(-1)}
            className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 cursor-pointer"
            title={isEn ? 'Previous match' : 'Önceki eşleşme'}
          >
            <ChevronUp size={13} />
          </button>
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => jumpToSearchMatch(1)}
            className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 cursor-pointer"
            title={isEn ? 'Next match' : 'Sonraki eşleşme'}
          >
            <ChevronDown size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
            title={isEn ? 'Close search' : 'Aramayı kapat'}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Main Content Area: Optional Sidebar + Scrollable Pages */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {sidebarOpen && doc && !compact && (
          <aside className="w-52 border-r border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] flex flex-col shrink-0 min-h-0">
            <div className="flex items-center border-b border-[var(--vsc-border)] p-1 gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSidebarTab('thumbnails')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                  sidebarTab === 'thumbnails'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <FileText size={12} />
                <span>{isEn ? 'Pages' : 'Sayfalar'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('outline')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                  sidebarTab === 'outline'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ListTree size={12} />
                <span>{isEn ? 'Outline' : 'İçindekiler'}</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-2">
              {sidebarTab === 'thumbnails' ? (
                Array.from({ length: numPages }, (_, idx) => idx + 1).map((p) => (
                  <PdfThumbnailItem
                    key={p}
                    doc={doc}
                    pageNumber={p}
                    active={currentPage === p}
                    onSelect={goToPage}
                  />
                ))
              ) : outline.length > 0 ? (
                <OutlineList
                  items={outline}
                  onNavigateDest={handleNavigateOutlineDest}
                />
              ) : (
                <div className="text-xs text-[var(--text-muted)] text-center py-8 px-2">
                  {isEn
                    ? 'No table of contents in this PDF.'
                    : 'Bu PDF belgesinde içindekiler yok.'}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Scrollable PDF Viewport */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-auto bg-[var(--vsc-editor-bg)] p-3 sm:p-5"
        >
          {passwordNeeded ? (
            <div className="h-full flex items-center justify-center">
              <form
                onSubmit={handleSubmitPassword}
                className="w-full max-w-xs p-5 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] space-y-3 shadow-sm"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                  <Lock size={15} className="text-[var(--accent)]" />
                  <span>
                    {isEn ? 'Password-Protected PDF' : 'Şifre Korumalı PDF'}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {title
                    ? isEn
                      ? `Enter the password to open "${title}".`
                      : `"${title}" dosyasını açmak için şifreyi girin.`
                    : isEn
                      ? 'Enter the password to unlock this document.'
                      : 'Bu belgeyi açmak için şifreyi girin.'}
                </p>
                <input
                  type="password"
                  autoFocus
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={isEn ? 'Password' : 'Şifre'}
                  className="w-full text-xs px-3 py-2 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                {passwordError && (
                  <p className="text-[11px] text-[var(--crimson)]">{passwordError}</p>
                )}
                <button
                  type="submit"
                  className="w-full py-1.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:opacity-90 transition cursor-pointer"
                >
                  {isEn ? 'Unlock PDF' : 'PDF Kilidini Aç'}
                </button>
              </form>
            </div>
          ) : loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2.5 text-xs text-[var(--text-muted)]">
              <Loader2 size={20} className="animate-spin text-[var(--accent)]" />
              <span>
                {loadProgress !== null
                  ? `${isEn ? 'Loading PDF' : 'PDF yükleniyor'} (${loadProgress}%)…`
                  : isEn
                    ? 'Loading PDF…'
                    : 'PDF yükleniyor…'}
              </span>
            </div>
          ) : errorMsg ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertCircle size={24} className="text-[var(--crimson)]" />
              <div className="text-xs text-[var(--text-secondary)] max-w-md">
                {errorMsg}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="px-3 py-1.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:opacity-90 transition cursor-pointer"
                >
                  {isEn ? 'Retry' : 'Tekrar Dene'}
                </button>
                {onOpenExternal && (
                  <button
                    type="button"
                    onClick={onOpenExternal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
                  >
                    <ExternalLink size={12} />
                    <span>{isEn ? 'Open Externally' : 'Harici Aç'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : doc ? (
            <div className="flex flex-col items-center gap-4">
              {Array.from({ length: numPages }, (_, idx) => idx + 1).map((p) => (
                <PdfPageView
                  key={p}
                  doc={doc}
                  pageNumber={p}
                  scale={effectiveScale}
                  rotation={rotation}
                  darkInvert={darkInvert}
                  scrollRoot={scrollContainerRef.current}
                  searchQuery={searchOpen ? searchQuery : ''}
                  activeMatchInPage={
                    activeMatch && activeMatch.pageNumber === p
                      ? activeMatch.matchIndexInPage
                      : null
                  }
                  registerPageRef={registerPageRef}
                  onPageVisible={handlePageVisible}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
