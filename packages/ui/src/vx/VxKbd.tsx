'use client';

import { forwardRef, useEffect, useState, type HTMLAttributes } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import { cn } from './cn';
import { isApplePlatform, splitCombo } from './a11y/kbd';

export interface VxKbdProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Combo such as 'Mod+K'. 'Mod' resolves to Ctrl, or the command glyph on Apple platforms after mount. */
  keys: string;
}

export const VxKbd = forwardRef<HTMLSpanElement, VxKbdProps>(function VxKbd(
  { keys, className, ...rest },
  ref,
) {
  const { t } = useT();
  // First paint is always Ctrl so server and client markup match; the platform is read after mount only.
  const [apple, setApple] = useState(false);
  useEffect(() => {
    setApple(isApplePlatform(navigator.platform));
  }, []);
  const modLabel = apple ? t('a11y.kbd.cmd') : t('a11y.kbd.ctrl');
  return (
    <span ref={ref} {...rest} className={cn('inline-flex items-center gap-1', className)}>
      {splitCombo(keys).map((part, index) => (
        <kbd
          key={index}
          className="inline-flex items-center px-1 font-mono text-vx-label text-vx-ink-2 rounded-vx-sm border border-vx-line-strong bg-vx-surface-2"
        >
          {part === 'Mod' ? modLabel : part}
        </kbd>
      ))}
    </span>
  );
});
