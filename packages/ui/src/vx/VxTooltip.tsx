'use client';

import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { cn } from './cn';

export type VxTooltipSide = 'top' | 'bottom' | 'left' | 'right';

export interface VxTooltipProps {
  /** Plain text only. A tooltip never holds essential information and never contains interactive content. */
  content: string;
  side?: VxTooltipSide;
  delayMs?: number;
  /** Controlled override (gallery and tests). When omitted the tooltip opens on hover and keyboard focus. */
  open?: boolean;
  children: ReactElement;
  className?: string;
}

const SIDE_CLASS: Record<VxTooltipSide, string> = {
  top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
  bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
  left: 'right-full top-1/2 -translate-y-1/2 mr-2',
  right: 'left-full top-1/2 -translate-y-1/2 ml-2',
};

interface TriggerProps {
  onMouseEnter?: (event: MouseEvent<HTMLElement>) => void;
  onMouseLeave?: (event: MouseEvent<HTMLElement>) => void;
  onFocus?: (event: FocusEvent<HTMLElement>) => void;
  onBlur?: (event: FocusEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}

export function VxTooltip({ content, side = 'top', delayMs = 300, open, children, className }: VxTooltipProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const show = useCallback(() => {
    clearTimer();
    timer.current = setTimeout(() => setShown(true), delayMs);
  }, [clearTimer, delayMs]);

  const hide = useCallback(() => {
    clearTimer();
    setShown(false);
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  const isOpen = open ?? shown;
  const own = children.props as TriggerProps;

  const trigger = cloneElement(children as ReactElement<Record<string, unknown>>, {
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      own.onMouseEnter?.(event);
      show();
    },
    onMouseLeave: (event: MouseEvent<HTMLElement>) => {
      own.onMouseLeave?.(event);
      hide();
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      own.onFocus?.(event);
      show();
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      own.onBlur?.(event);
      hide();
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      own.onKeyDown?.(event);
      if (event.key === 'Escape') hide();
    },
    'aria-describedby': isOpen ? id : undefined,
  });

  return (
    <span className={cn('relative inline-flex', className)}>
      {trigger}
      {isOpen ? (
        <span
          role="tooltip"
          id={id}
          className={cn(
            'pointer-events-none absolute z-50 whitespace-nowrap bg-vx-ink text-vx-canvas rounded-vx-sm px-2 py-1 text-vx-label animate-vx-fade-in',
            SIDE_CLASS[side],
          )}
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}
