import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { common, createLowlight } from 'lowlight';
import React, { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { AppSelect } from '@/components/common/AppFormControls';
import { MermaidDiagram } from '@/components/editor/MermaidDiagram';
import { Check, Code2, Columns2, Copy, Eye } from 'lucide-react';

const lowlight = createLowlight(common);
// Alias GDScript & HTML/JSX helpers so common code fences highlight seamlessly
lowlight.registerAlias('python', ['gdscript', 'gd']);
lowlight.registerAlias('xml', ['html', 'svg']);
lowlight.registerAlias('typescript', ['ts', 'tsx']);
lowlight.registerAlias('javascript', ['js', 'jsx']);

const LANGUAGES = [
  { value: '', label: 'Düz Metin' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'gdscript', label: 'GDScript' },
  { value: 'csharp', label: 'C#' },
  { value: 'cpp', label: 'C++' },
  { value: 'python', label: 'Python' },
  { value: 'rust', label: 'Rust' },
  { value: 'go', label: 'Go' },
  { value: 'java', label: 'Java' },
  { value: 'bash', label: 'Bash / Shell' },
  { value: 'json', label: 'JSON' },
  { value: 'css', label: 'CSS' },
  { value: 'html', label: 'HTML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'mermaid', label: 'Mermaid' },
  { value: 'sql', label: 'SQL' },
  { value: 'yaml', label: 'YAML' },
];

type MermaidViewMode = 'preview' | 'split' | 'code';

const CodeBlockView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [copied, setCopied] = useState(false);
  const language = String(node.attrs.language || '');
  const isMermaid = language.trim().toLowerCase() === 'mermaid';
  const [mermaidMode, setMermaidMode] = useState<MermaidViewMode>(() =>
    node.textContent.trim().length > 0 ? 'preview' : 'split'
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.textContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <NodeViewWrapper className="my-2.5">
      <div className="group/code relative rounded-lg border border-[var(--vsc-border)] bg-[var(--kalem-code-bg)] overflow-hidden">
        {/* Compact Kalem Code Block Header */}
        <div
          contentEditable={false}
          className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--vsc-border)]/70 select-none flex-wrap"
        >
          <div className="flex items-center gap-2">
            <AppSelect
              value={language}
              options={[
                ...LANGUAGES.map((l) => ({
                  value: l.value,
                  label: l.value === '' ? (isEn ? 'Plain Text' : 'Düz Metin') : l.label,
                })),
                ...(language && !LANGUAGES.some((l) => l.value === language)
                  ? [{ value: language, label: language }]
                  : []),
              ]}
              onChange={(val) => updateAttributes({ language: val })}
              variant="subtle"
              size="xs"
              searchable
              searchPlaceholder={isEn ? 'Search language...' : 'Dil ara...'}
              emptyText={isEn ? 'No matching language' : 'Eşleşen dil yok'}
              matchTriggerWidth={false}
              menuWidth={180}
              className="font-mono-code"
            />

            {isMermaid && (
              <div className="inline-flex items-center p-0.5 rounded-md bg-[var(--vsc-subtle)] border border-[var(--vsc-border)] text-[11px]">
                {(
                  [
                    { id: 'preview', label: isEn ? 'Preview' : 'Önizleme', icon: Eye },
                    { id: 'split', label: isEn ? 'Split' : 'Bölünmüş', icon: Columns2 },
                    { id: 'code', label: isEn ? 'Code' : 'Kod', icon: Code2 },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = mermaidMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMermaidMode(item.id)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] transition cursor-pointer outline-none ${
                        active
                          ? 'bg-[var(--vsc-elevated)] text-[var(--text-primary)] font-medium shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon size={11} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={isEn ? 'Copy code' : 'Kodu kopyala'}
          >
            {copied ? (
              <>
                <Check size={11} />
                <span>{isEn ? 'Copied' : 'Kopyalandı'}</span>
              </>
            ) : (
              <>
                <Copy size={11} />
                <span>{isEn ? 'Copy' : 'Kopyala'}</span>
              </>
            )}
          </button>
        </div>

        <div
          className={
            isMermaid && mermaidMode === 'split'
              ? 'grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--vsc-border)]'
              : ''
          }
        >
          <pre
            className={`!m-0 !border-0 !rounded-none !bg-transparent !px-4 !py-3 overflow-x-auto ${
              isMermaid && mermaidMode === 'preview' ? 'hidden' : ''
            }`}
          >
            <NodeViewContent as="code" className="hljs font-mono-code text-[13px] leading-relaxed" />
          </pre>

          {isMermaid && mermaidMode !== 'code' && (
            <div contentEditable={false}>
              <MermaidDiagram
                code={node.textContent}
                compact={mermaidMode === 'split'}
                onDoubleClick={() =>
                  setMermaidMode((m) => (m === 'preview' ? 'split' : 'preview'))
                }
              />
            </div>
          )}
        </div>
      </div>
    </NodeViewWrapper>
  );
};

export const CodeBlockNode = CodeBlockLowlight.extend({
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: () => {
        if (!this.editor.isActive('codeBlock')) return false;
        return this.editor.commands.insertContent('  ');
      },
      'Mod-Alt-c': () => this.editor.commands.toggleCodeBlock(),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
}).configure({
  lowlight,
  defaultLanguage: '',
});
