'use client';

import { forwardRef, type KeyboardEvent } from 'react';

interface SlashInsertTriggerProps {
  label: string;
  expanded: boolean;
  onSlash: () => void;
  onClose?: () => void;
}

export const SlashInsertTrigger = forwardRef<HTMLInputElement, SlashInsertTriggerProps>(function SlashInsertTrigger(
  { label, expanded, onSlash, onClose },
  ref,
) {
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === '/') {
      event.preventDefault();
      onSlash();
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      event.stopPropagation();
      onClose?.();
    }
  };

  return (
    <div className="workspace-slash-insert">
      <span className="workspace-slash-key" aria-hidden="true">/</span>
      <input
        ref={ref}
        type="text"
        value=""
        readOnly
        aria-label={label}
        aria-expanded={expanded}
        placeholder="Type / to add a block"
        onKeyDown={handleKeyDown}
      />
    </div>
  );
});
