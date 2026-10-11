// Takes the platform string as an argument so callers decide when to read it (after mount), keeping SSR hydration-safe.
export function isApplePlatform(platform: string | undefined): boolean {
  return !!platform && /Mac|iPhone|iPad|iPod/.test(platform);
}

export function splitCombo(combo: string): string[] {
  return combo.split('+');
}

export type KbdPartKey = 'a11y.kbd.cmd' | 'a11y.kbd.ctrl' | 'a11y.kbd.opt' | 'a11y.kbd.alt';

/** Dictionary key for a modifier part ('Mod', 'Alt'); null for plain keys that render verbatim. */
export function kbdPartKey(part: string, apple: boolean): KbdPartKey | null {
  if (part === 'Mod') return apple ? 'a11y.kbd.cmd' : 'a11y.kbd.ctrl';
  if (part === 'Alt') return apple ? 'a11y.kbd.opt' : 'a11y.kbd.alt';
  return null;
}
