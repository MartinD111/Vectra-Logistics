'use client'

import { useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { VxButton, VxCard, VxKpiTile, VxMeter, VxRiskBadge, VxStatusPill, VxSwitch, VxTabs } from '@vectra/ui'
import { WORKSPACES, type Ws } from './galleryData'
import { PrimitivesShowcase } from './GalleryPrimitives'
import { ShellPrimitivesSection } from './GalleryShell'
import { ContrastSection, KeyframesSection, SectionHeading, TokenSwatches, TypeScaleSection } from './GalleryTokens'

const MATRIX_PANELS = WORKSPACES.flatMap((ws) => [
  { key: 'light-' + ws, ws, dark: false },
  { key: 'dark-' + ws, ws, dark: true },
])

function MatrixSection() {
  const [on, setOn] = useState(true)
  return (
    <section className="mb-10">
      <SectionHeading
        title="Theme and accent matrix"
        note="Light panels are meaningful only when the page theme is light; switch the page to Light before comparing light and dark."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {MATRIX_PANELS.map((panel) => (
          <div
            key={panel.key}
            data-ws={panel.ws}
            className={(panel.dark ? 'dark ' : '') + 'rounded-vx-lg border border-vx-line bg-vx-canvas p-6 text-vx-ink'}
          >
            <p className="mb-3 font-mono text-vx-label text-vx-ink-2">
              {panel.ws} / {panel.dark ? 'Dark' : 'Light (needs page theme Light)'}
            </p>
            <VxCard header="Today at a glance" footer={<VxMeter value={80} max={100} variant="risk" label="Credit limit used" />}>
              <div className="grid gap-3">
                <VxKpiTile label="Open loads" value="128" delta="+12 vs last week" trend="up" status={<VxStatusPill status="transit" />} />
                <div className="flex flex-wrap items-center gap-2">
                  <VxButton variant="primary">Create load</VxButton>
                  <VxRiskBadge tier="r" size="sm" />
                </div>
                <VxSwitch label="Notify dispatcher" checked={on} onCheckedChange={setOn} />
              </div>
            </VxCard>
          </div>
        ))}
      </div>
    </section>
  )
}

export function Gallery() {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  const [ws, setWs] = useState<Ws>('dispatcher')
  const [narrow, setNarrow] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  return (
    <div data-ws={ws} className="min-h-screen bg-vx-canvas font-sans text-vx-ink">
      <header className="sticky top-0 z-30 border-b border-vx-line bg-vx-surface px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2">
          <div>
            <h1 className="text-vx-heading font-semibold text-vx-ink">vx design gallery</h1>
            <p className="text-vx-label text-vx-ink-2">Dev-only route, hidden in production builds.</p>
          </div>
          {mounted ? (
            <VxTabs
              aria-label="Page theme"
              variant="segmented"
              value={theme === 'dark' ? 'dark' : 'light'}
              onValueChange={setTheme}
              tabs={[
                { id: 'light', label: 'Light' },
                { id: 'dark', label: 'Dark' },
              ]}
            />
          ) : null}
          <VxTabs
            aria-label="Workspace accent"
            variant="segmented"
            value={ws}
            onValueChange={(id) => setWs(id as Ws)}
            tabs={WORKSPACES.map((item) => ({ id: item, label: item }))}
          />
          <VxSwitch label="Narrow 360px preview" checked={narrow} onCheckedChange={setNarrow} />
        </div>
      </header>
      <main className={'mx-auto p-4 ' + (narrow ? 'max-w-[360px]' : 'max-w-6xl')}>
        <TokenSwatches />
        <TypeScaleSection />
        <KeyframesSection />
        <ContrastSection />
        <PrimitivesShowcase />
        <ShellPrimitivesSection />
        <MatrixSection />
      </main>
    </div>
  )
}
