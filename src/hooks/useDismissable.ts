import { useEffect, type RefObject } from 'react';

/**
 * Closes any open popover, menu, or dialog when pressing Escape
 * or clicking outside the optional container ref.
 */
export function useDismissable(
  isOpen: boolean,
  onClose: () => void,
  containerRef?: RefObject<HTMLElement | null>
) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (!containerRef?.current) return;
      if (!containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    if (containerRef) {
      window.addEventListener('mousedown', handleMouseDown);
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      if (containerRef) {
        window.removeEventListener('mousedown', handleMouseDown);
      }
    };
  }, [isOpen, onClose, containerRef]);
}
