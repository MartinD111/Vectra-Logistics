'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export type LaunchPickHandler = (index: 0 | 1 | 2) => void;

export interface ShellOverlays {
  paletteOpen: boolean;
  openPalette(): void;
  closePalette(): void;
  togglePalette(): void;
  launchPickHandler: LaunchPickHandler | null;
  setLaunchPickHandler(handler: LaunchPickHandler | null): void;
}

const noop = () => {};

export const INERT_OVERLAYS: ShellOverlays = {
  paletteOpen: false,
  openPalette: noop,
  closePalette: noop,
  togglePalette: noop,
  launchPickHandler: null,
  setLaunchPickHandler: noop,
};

const ShellOverlaysContext = createContext<ShellOverlays>(INERT_OVERLAYS);

export function ShellOverlaysProvider({
  children,
  initialPaletteOpen = false,
}: {
  children: ReactNode;
  initialPaletteOpen?: boolean;
}) {
  const [paletteOpen, setPaletteOpen] = useState(initialPaletteOpen);
  const [launchPickHandler, setHandlerState] = useState<LaunchPickHandler | null>(null);

  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const togglePalette = useCallback(() => setPaletteOpen((v) => !v), []);
  // Functional setter form so a function value is stored, not invoked.
  const setLaunchPickHandler = useCallback(
    (handler: LaunchPickHandler | null) => setHandlerState(() => handler),
    [],
  );

  const value = useMemo<ShellOverlays>(
    () => ({
      paletteOpen,
      openPalette,
      closePalette,
      togglePalette,
      launchPickHandler,
      setLaunchPickHandler,
    }),
    [paletteOpen, openPalette, closePalette, togglePalette, launchPickHandler, setLaunchPickHandler],
  );

  return <ShellOverlaysContext.Provider value={value}>{children}</ShellOverlaysContext.Provider>;
}

export function useShellOverlays(): ShellOverlays {
  return useContext(ShellOverlaysContext);
}
