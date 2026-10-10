// Takes the platform string as an argument so callers decide when to read it (after mount), keeping SSR hydration-safe.
export function isApplePlatform(platform: string | undefined): boolean {
  return !!platform && /Mac|iPhone|iPad|iPod/.test(platform);
}

export function splitCombo(combo: string): string[] {
  return combo.split('+');
}
