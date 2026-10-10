// Shared literal class strings for vx components. Complete class names only (no interpolation)
// so Tailwind's content scanner sees them. The classes themselves come from the preset and tokens.css.
export type VxSize = 'sm' | 'md' | 'lg';

export const FOCUS_RING = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent';

export const TOUCH_TARGET = 'vx-touch';

export const SR_ONLY = 'sr-only';
