'use client'

import { useState } from 'react'
import { VxButton, VxCommandPalette, VxMenu, VxSheet, type VxMenuEntry, type VxPaletteGroup } from '@vectra/ui'
import { WORKSPACES, type Ws } from './galleryData'
import { SectionHeading } from './GalleryTokens'

const noop = () => {}

const SAMPLE_GROUPS: VxPaletteGroup[] = [
  {
    id: 'goTo',
    label: 'Go to',
    items: [
      { id: 'dash', label: 'Dashboard', hint: 'Alt+1', run: noop },
      { id: 'fleet', label: 'Fleet', hint: 'Alt+2', run: noop },
    ],
  },
  {
    id: 'switchWorkspace',
    label: 'Switch workspace',
    items: [
      { id: 'sw-disp', label: 'Dispatcher', run: noop },
      { id: 'sw-sped', label: 'Spedition', run: noop },
    ],
  },
  { id: 'actions', label: 'Actions', items: [{ id: 'new-project', label: 'New project', run: noop }] },
  { id: 'loads', label: 'Loads', items: [] },
]

function MenuEntries(): VxMenuEntry[] {
  return [
    { type: 'heading', id: 'h', label: 'Appearance' },
    { type: 'item', id: 'light', label: 'Light', variant: 'radio', checked: true },
    { type: 'item', id: 'dark', label: 'Dark', variant: 'radio', checked: false },
    { type: 'separator', id: 's' },
    { type: 'item', id: 'compact', label: 'Compact rows', variant: 'checkbox', checked: true, keepOpen: true },
    { type: 'item', id: 'out', label: 'Sign out' },
  ]
}

function ShellPanel({ ws }: { ws: Ws }) {
  const [sheet, setSheet] = useState(false)
  const [palette, setPalette] = useState(false)
  return (
    <div data-ws={ws} className="rounded-vx-lg border border-vx-line bg-vx-canvas p-4 text-vx-ink">
      <p className="mb-3 font-mono text-vx-label text-vx-ink-2">{ws}</p>
      <div className="flex flex-wrap items-start gap-3">
        <VxMenu
          label={'Sample menu for ' + ws}
          defaultOpen
          entries={MenuEntries()}
          trigger={<VxButton variant="secondary">Menu</VxButton>}
        />
        <VxButton variant="secondary" onClick={() => setSheet(true)}>
          Open sheet
        </VxButton>
        <VxButton variant="secondary" onClick={() => setPalette(true)}>
          Open command palette
        </VxButton>
      </div>
      <div className="h-56" aria-hidden="true" />
      <VxSheet open={sheet} onClose={() => setSheet(false)} title={'More destinations for ' + ws} workspaceKind={ws}>
        <p className="p-4 text-vx-body text-vx-ink-2">Sample sheet content in the {ws} accent.</p>
      </VxSheet>
      <VxCommandPalette open={palette} onClose={() => setPalette(false)} groups={SAMPLE_GROUPS} workspaceKind={ws} />
    </div>
  )
}

export function ShellPrimitivesSection() {
  return (
    <section className="mb-10">
      <SectionHeading
        title="Menu, Sheet and Command palette"
        note="Overlay primitives for the app shell, shown in each workspace accent. Sample data only."
      />
      <div className="grid gap-4 md:grid-cols-3">
        {WORKSPACES.map((ws) => (
          <ShellPanel key={ws} ws={ws} />
        ))}
      </div>
    </section>
  )
}
