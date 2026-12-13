import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

const LANGUAGES = [
  { value: '', label: 'Düz Metin' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'gdscript', label: 'GDScript' },
  { value: 'csharp', label: 'C#' },
  { value: 'python', label: 'Python' },
  { value: 'bash', label: 'Bash / Shell' },
  { value: 'json', label: 'JSON' },
  { value: 'css', label: 'CSS' },
  { value: 'html', label: 'HTML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'sql', label: 'SQL' },
  { value: 'yaml', label: 'YAML' },
];

const CodeBlockView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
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
          <select
            value={language}
            onChange={(e) => updateAttributes({ language: e.target.value })}
            className="bg-transparent text-[11px] font-mono-code text-[var(--text-muted)] hover:text-[var(--text-primary)] outline-none cursor-pointer"
          >
            {LANGUAGES.map((l) => (
              <option key={l.value || 'plain'} value={l.value}>
                {l.label}
              </option>
            ))}
            {language && !LANGUAGES.some((l) => l.value === language) && (
              <option value={language}>{language}</option>
            )}
          </select>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title="Kodu kopyala"
          >
            {copied ? (
              <>
                <Check size={11} />
                <span>Kopyalandı</span>
              </>
            ) : (
              <>
                <Copy size={11} />
                <span>Kopyala</span>
              </>
            )}
          </button>
        </div>

        <pre className="!m-0 !border-0 !rounded-none !bg-transparent !px-4 !py-3 overflow-x-auto">
          <NodeViewContent as="code" className="font-mono-code text-[13px] leading-relaxed" />
        </pre>
      </div>
    </NodeViewWrapper>
  );
};

export const CodeBlockNode = Node.create({
  name: 'codeBlock',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,

  addAttributes() {
    return {
      language: {
        default: '',
        parseHTML: (el) => {
          const codeEl = el.querySelector('code');
          const cls = codeEl?.getAttribute('class') || el.getAttribute('class') || '';
          const match = cls.match(/language-([\w-]+)/i);
          return match ? match[1] : '';
        },
        renderHTML: (attrs) =>
          attrs.language ? { class: `language-${attrs.language}` } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'pre', preserveWhitespace: 'full' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['pre', mergeAttributes(HTMLAttributes), ['code', {}, 0]];
  },

  addCommands() {
    return {
      setCodeBlock:
        (attributes) =>
        ({ commands }) => {
          return commands.setNode(this.name, attributes);
        },
      toggleCodeBlock:
        (attributes) =>
        ({ commands }) => {
          return commands.toggleNode(this.name, 'paragraph', attributes);
        },
    };
  },

  addKeyboardShortcuts() {
    return {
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
});
