'use client';

import { useEffect, useId, useRef, type RefObject } from 'react';
import { nextFocusIndex } from './a11y/focusTrap';
import { acquireBodyScrollLock } from './a11y/scrollLock';
import { overlayStack } from './overlayStack';

export interface UseOverlayBehaviorOptions {
  open: boolean;
  onClose: () => void;
  panelRef: RefObject<HTMLElement>;
  initialFocusRef?: RefObject<HTMLElement>;
  closeOnEscape?: boolean;
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';

function focusableIn(panel: HTMLElement): HTMLElement[] {
  // A tablist has one Tab stop. Its other buttons are reached with arrow keys.
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(element =>
    element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[inert]') &&
    element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible',
  );
}

/**
 * Shared behavior for Drawer and Dialog: topmost-only Escape, Tab focus trap, ref-counted body
 * scroll lock, inert siblings and focus return. Call it from a component that is mounted only while
 * the panel exists, so panelRef.current is set when the effect runs. All DOM access is inside the effect.
 *
 * inert is applied with setAttribute because the React 18.3 types do not expose the prop. If a browser
 * lacks inert support, the focus trap plus aria-modal remain the second line of defence.
 */
export function useOverlayBehavior({ open, onClose, panelRef, initialFocusRef, closeOnEscape = true }: UseOverlayBehaviorOptions): void {
  const id = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const panel = panelRef.current;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    overlayStack.push(id);
    const releaseScroll = acquireBodyScrollLock();

    const inertAdded: Element[] = [];
    Array.from(document.body.children).forEach((child) => {
      if (panel && child.contains(panel)) return;
      if (child.hasAttribute('inert')) return;
      child.setAttribute('inert', '');
      inertAdded.push(child);
    });

    if (panel) {
      const target = initialFocusRef?.current ?? focusableIn(panel)[0] ?? null;
      if (target) {
        target.focus();
      } else {
        panel.tabIndex = -1;
        panel.focus();
      }
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (!overlayStack.isTop(id)) return;
      if (event.key === 'Escape') {
        if (closeOnEscape) {
          event.preventDefault();
          onCloseRef.current();
        }
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const items = focusableIn(panel);
      if (items.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next = nextFocusIndex(items.length, current, event.shiftKey);
      event.preventDefault();
      items[next]?.focus();
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      overlayStack.remove(id);
      releaseScroll();
      inertAdded.forEach((element) => element.removeAttribute('inert'));
      if (previouslyFocused && previouslyFocused.isConnected) previouslyFocused.focus();
    };
    // initialFocusRef and panelRef are stable refs; id is stable per instance.
  }, [open, id, closeOnEscape, panelRef, initialFocusRef]);
}
