import React, { useRef, useState } from 'react';
import { InlineLinkInput } from '@/components/common/InlineLinkAutocomplete';

interface BaseInlineTitleEditorProps {
  initialTitle: string;
  selectAllOnMount?: boolean;
  placeholder?: string;
  className?: string;
  onCommit: (nextTitle: string) => Promise<void> | void;
  onCancel: () => void;
}

export const BaseInlineTitleEditor: React.FC<BaseInlineTitleEditorProps> = ({
  initialTitle,
  selectAllOnMount = false,
  placeholder,
  className = '',
  onCommit,
  onCancel,
}) => {
  const [draft, setDraft] = useState(initialTitle);
  const finishedRef = useRef(false);
  const initializedFocusRef = useRef(false);

  const commit = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const clean = draft.trim();
    if (clean && clean !== initialTitle) {
      void onCommit(clean);
    } else {
      onCancel();
    }
  };

  const cancel = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onCancel();
  };

  return (
    <InlineLinkInput
      autoFocus
      type="text"
      value={draft}
      onChangeValue={setDraft}
      placeholder={placeholder}
      onFocus={(e) => {
        if (initializedFocusRef.current) return;
        initializedFocusRef.current = true;
        const shouldSelectAll =
          selectAllOnMount || initialTitle.trim().toLowerCase() === 'new page';
        if (shouldSelectAll) {
          e.currentTarget.select();
        } else {
          const len = e.currentTarget.value.length;
          try {
            e.currentTarget.setSelectionRange(len, len);
          } catch {
            // ignore
          }
        }
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancel();
        }
      }}
      className={
        className ||
        'w-full min-w-0 px-1.5 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-[12.5px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none'
      }
    />
  );
};
