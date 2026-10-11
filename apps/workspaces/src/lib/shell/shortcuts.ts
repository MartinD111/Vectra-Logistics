// Pure keyboard-shortcut resolution (D-14). No React, no DOM globals at import.
// Escape is intentionally not handled here: useOverlayBehavior owns it (topmost only).

export type ShortcutScreen = 'launch' | 'shell' | 'auth' | 'none';

export type ShortcutAction =
  | { type: 'palette-toggle' }
  | { type: 'nav-jump'; index: number }
  | { type: 'launch-pick'; index: 0 | 1 | 2 };

export interface KeyLike {
  key: string;
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  defaultPrevented: boolean;
  isComposing?: boolean;
  target: unknown;
}

export interface ShortcutContext {
  screen: ShortcutScreen;
  paletteOpen: boolean;
  otherModalOpen: boolean;
  navCount: number;
  launchReady: boolean;
}

interface ElementLike {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

export function isTypingTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as ElementLike;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable === true) return true;
  if (typeof el.closest === 'function' && el.closest('[contenteditable="true"]')) return true;
  return false;
}

export function hasOpenModal(doc: { querySelector(selector: string): unknown }): boolean {
  return !!doc.querySelector('[aria-modal="true"]');
}

export function resolveShortcut(e: KeyLike, ctx: ShortcutContext): ShortcutAction | null {
  if (e.isComposing) return null;
  if (ctx.screen === 'auth' || ctx.screen === 'none') return null;

  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
    if (e.defaultPrevented) return null;
    if (!ctx.paletteOpen && ctx.otherModalOpen) return null;
    return { type: 'palette-toggle' };
  }

  if (ctx.paletteOpen || ctx.otherModalOpen) return null;
  if (isTypingTarget(e.target)) return null;

  if (ctx.screen === 'shell') {
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const m = /^Digit([1-9])$/.exec(e.code);
      if (m) {
        const n = Number(m[1]);
        if (n <= ctx.navCount) return { type: 'nav-jump', index: n - 1 };
      }
    }
    return null;
  }

  if (ctx.screen === 'launch') {
    if (!ctx.launchReady) return null;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
    if (e.key === '1') return { type: 'launch-pick', index: 0 };
    if (e.key === '2') return { type: 'launch-pick', index: 1 };
    if (e.key === '3') return { type: 'launch-pick', index: 2 };
  }
  return null;
}
