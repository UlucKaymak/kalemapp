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
import { Check, Copy } from 'lucide-react';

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
  { value: 'sql', label: 'SQL' },
  { value: 'yaml', label: 'YAML' },
];

const CodeBlockView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [copied, setCopied] = useState(false);
  const language = String(node.attrs.language || '');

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
      <div className="group/code relative rounded-lg border border-[var(--vsc-border)] bg-[var(--notion-code-bg)] overflow-hidden">
        {/* Compact Notion Code Block Header */}
        <div
          contentEditable={false}
          className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--vsc-border)]/70 select-none"
        >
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

        <pre className="!m-0 !border-0 !rounded-none !bg-transparent !px-4 !py-3 overflow-x-auto">
          <NodeViewContent as="code" className="hljs font-mono-code text-[13px] leading-relaxed" />
        </pre>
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
