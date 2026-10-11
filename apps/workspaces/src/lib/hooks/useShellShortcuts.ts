'use client';

import { useEffect, useRef } from 'react';
import { hasOpenModal, resolveShortcut, type ShortcutScreen } from '@/lib/shell/shortcuts';

export interface ShellShortcutOptions {
  screen: ShortcutScreen;
  navCount: number;
  paletteOpen: boolean;
  launchReady: boolean;
  onTogglePalette(): void;
  onNavJump(index: number): void;
  onLaunchPick(index: 0 | 1 | 2): void;
}

/** One window keydown listener; latest options are read through a ref. */
export function useShellShortcuts(options: ShellShortcutOptions): void {
  const ref = useRef(options);
  ref.current = options;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const o = ref.current;
      const action = resolveShortcut(event, {
        screen: o.screen,
        paletteOpen: o.paletteOpen,
        otherModalOpen: !o.paletteOpen && hasOpenModal(document),
        navCount: o.navCount,
        launchReady: o.launchReady,
      });
      if (!action) return;
      event.preventDefault();
      if (action.type === 'palette-toggle') o.onTogglePalette();
      else if (action.type === 'nav-jump') o.onNavJump(action.index);
      else o.onLaunchPick(action.index);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
