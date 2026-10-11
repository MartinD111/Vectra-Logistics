import type { VxDialogProps } from '@vectra/ui'
import { CONTRAST_ROWS, type VxContrastRow } from '@vectra/ui/src/vx/contrast.generated'

// Pure data for the dev gallery. Token names are the tailwind preset colors.vx keys.

export interface SwatchGroup {
  title: string
  tokens: string[]
}

const ST_KEYS = ['open', 'assigned', 'transit', 'exception', 'delivered']
const RISK_KEYS = ['g', 'a', 'r']
const PARTS = ['fg', 'bg', 'dot']

export const SWATCH_GROUPS: SwatchGroup[] = [
  { title: 'Surfaces', tokens: ['canvas', 'surface', 'surface-2'] },
  { title: 'Ink', tokens: ['ink', 'ink-2', 'ink-3'] },
  { title: 'Lines', tokens: ['line', 'line-strong'] },
  { title: 'Accent', tokens: ['accent', 'accent-fg', 'accent-soft'] },
  { title: 'Feedback', tokens: ['danger', 'danger-fg', 'scrim'] },
  { title: 'Status (ST)', tokens: ST_KEYS.flatMap((key) => PARTS.map((part) => 'st-' + key + '-' + part)) },
  { title: 'Risk', tokens: RISK_KEYS.flatMap((key) => PARTS.map((part) => 'risk-' + key + '-' + part)) },
]

export interface TypeScaleEntry {
  key: 'vx-body' | 'vx-label' | 'vx-heading' | 'vx-display'
  className: string
  weight: 400 | 600
  px: number
  sample: string
}

export const TYPE_SCALE: TypeScaleEntry[] = [
  { key: 'vx-body', className: 'text-vx-body', weight: 400, px: 14, sample: 'Dispatch 4 loads to Rotterdam before 18:00' },
  { key: 'vx-label', className: 'text-vx-label', weight: 600, px: 12, sample: 'CREDIT LIMIT USED' },
  { key: 'vx-heading', className: 'text-vx-heading', weight: 600, px: 16, sample: 'Client risk details' },
  { key: 'vx-display', className: 'text-vx-display', weight: 600, px: 24, sample: 'EUR 48,210.50' },
]

export const KEYFRAMES: { name: string; className: string }[] = [
  { name: 'vxFadeIn', className: 'animate-vx-fade-in' },
  { name: 'vxSlideUp', className: 'animate-vx-slide-up' },
  { name: 'vxSlideInRight', className: 'animate-vx-slide-in-right' },
  { name: 'vxScaleIn', className: 'animate-vx-scale-in' },
  { name: 'vxPulse', className: 'animate-vx-pulse' },
  { name: 'vxShimmer', className: 'animate-vx-shimmer' },
  { name: 'vxSpin', className: 'animate-vx-spin' },
  { name: 'vxSheetUp', className: 'animate-vx-sheet-up' },
]

export const WORKSPACES = ['dispatcher', 'spedition', 'delivery'] as const
export type Ws = (typeof WORKSPACES)[number]

export interface ContrastGroup {
  theme: 'light' | 'dark'
  ws: VxContrastRow['ws']
  rows: VxContrastRow[]
}

const WS_ORDER: VxContrastRow['ws'][] = ['-', 'dispatcher', 'spedition', 'delivery']

export function groupContrast(rows: readonly VxContrastRow[]): ContrastGroup[] {
  const groups: ContrastGroup[] = []
  for (const theme of ['light', 'dark'] as const) {
    for (const ws of WS_ORDER) {
      const matching = rows.filter((row) => row.theme === theme && row.ws === ws)
      if (matching.length > 0) groups.push({ theme, ws, rows: matching })
    }
  }
  return groups
}

export function deliveryVsWhite(): { light: number; dark: number } {
  const find = (theme: 'light' | 'dark'): number => {
    const row = CONTRAST_ROWS.find((item) => item.id === 'accent-vs-white' && item.ws === 'delivery' && item.theme === theme)
    if (!row) throw new Error('accent-vs-white delivery row missing for ' + theme)
    return row.ratio
  }
  return { light: find('light'), dark: find('dark') }
}


/** Gallery dialogs only close; this keeps the demo handlers out of the JSX. */
export function dialogHandlers(close: () => void): Pick<VxDialogProps, 'onConfirm' | 'onDismiss'> {
  return { onConfirm: close, onDismiss: close }
}
