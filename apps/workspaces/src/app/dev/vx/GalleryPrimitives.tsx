'use client'

import { useState, type ReactNode } from 'react'
import { Download, Plus, Trash2, X } from 'lucide-react'
import {
  VxAvatar,
  VxBadge,
  VxButton,
  VxCard,
  VxDialog,
  VxDrawer,
  VxEmptyState,
  VxIconButton,
  VxInput,
  VxKbd,
  VxKpiTile,
  VxMeter,
  VxRiskBadge,
  VxSearchInput,
  VxSelect,
  VxSkeleton,
  VxStatusPill,
  VxSwitch,
  VxTabs,
  VxTooltip,
  type VxButtonVariant,
  type VxDrawerWidth,
  type VxStatus,
} from '@vectra/ui'
import { dialogHandlers } from './galleryData'

const BUTTON_VARIANTS: VxButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger']
const BUTTON_SIZES = ['sm', 'md', 'lg'] as const
const STATUSES: VxStatus[] = ['open', 'assigned', 'transit', 'exception', 'delivered']
const DRAWER_WIDTHS: VxDrawerWidth[] = ['sm', 'md', 'lg']

function Demo({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-6">
      <h3 className="mb-2 text-vx-label font-semibold text-vx-ink-2">{title}</h3>
      <div className="flex flex-wrap items-start gap-3">{children}</div>
    </div>
  )
}

function ButtonsSection() {
  return (
    <section className="mb-10">
      <h2 className="mb-4 text-vx-heading font-semibold text-vx-ink">Buttons</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {BUTTON_SIZES.map((size) => (
          <VxCard key={size} header={'Size ' + size}>
            <div className="flex flex-wrap items-center gap-2">
              {BUTTON_VARIANTS.map((variant) => (
                <VxButton key={variant} variant={variant} size={size}>
                  {variant === 'danger' ? 'Remove driver' : variant === 'primary' ? 'Create load' : variant === 'secondary' ? 'Export loads' : 'Edit filters'}
                </VxButton>
              ))}
            </div>
          </VxCard>
        ))}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <VxCard header="Primary with icon">
          <VxButton variant="primary" leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}>
            Add client
          </VxButton>
        </VxCard>
        <VxCard header="Primary loading">
          <VxButton variant="primary" loading>
            Importing clients
          </VxButton>
        </VxCard>
        <VxCard header="Primary disabled">
          <VxButton variant="primary" disabled>
            Assign load
          </VxButton>
        </VxCard>
        <VxCard header="Secondary with icons, loading and disabled">
          <div className="flex flex-wrap items-center gap-2">
            <VxButton leftIcon={<Download className="h-4 w-4" strokeWidth={1.75} />}>Download invoice</VxButton>
            <VxButton loading>Syncing Outlook</VxButton>
            <VxButton disabled>Send reminder</VxButton>
          </div>
        </VxCard>
        <VxCard header="Danger with icon">
          <VxButton variant="danger" leftIcon={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}>
            Delete client
          </VxButton>
        </VxCard>
      </div>
      <div className="mt-4">
        <Demo title="Icon buttons (ghost and secondary, sm / md / lg; the first one shows the tooltip forced open)">
          {BUTTON_SIZES.map((size) => (
            <VxIconButton key={'g' + size} size={size} aria-label="Open client details" icon={<Plus className="h-4 w-4" strokeWidth={1.75} />} tooltipOpen={size === 'sm' ? true : undefined} />
          ))}
          {BUTTON_SIZES.map((size) => (
            <VxIconButton key={'s' + size} size={size} variant="secondary" aria-label="Remove filter" icon={<X className="h-4 w-4" strokeWidth={1.75} />} />
          ))}
          <VxIconButton aria-label="Remove filter" disabled icon={<X className="h-4 w-4" strokeWidth={1.75} />} />
        </Demo>
        <Demo title="Tooltip on a button (hover or focus; opens after about 300ms, Escape closes)">
          <VxTooltip content="Exports the filtered loads as an Excel file" side="top">
            <VxButton variant="secondary">Export loads</VxButton>
          </VxTooltip>
          <VxTooltip content="Credit limit is shared across projects" side="bottom">
            <VxButton variant="ghost">Credit limit</VxButton>
          </VxTooltip>
        </Demo>
      </div>
    </section>
  )
}

function FieldsSection() {
  const [query, setQuery] = useState('')
  const [notify, setNotify] = useState(true)
  const [tab, setTab] = useState('table')
  const [underline, setUnderline] = useState('overview')
  return (
    <section className="mb-10">
      <h2 className="mb-4 text-vx-heading font-semibold text-vx-ink">Fields and navigation</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <VxCard header="Inputs">
          <div className="grid gap-3">
            <VxInput label="Company name" placeholder="Rotterdam Freight BV" />
            <VxInput label="Credit limit" hint="Amount in EUR, per client" defaultValue="25000" />
            <VxInput label="Credit limit" error="Enter a credit limit above zero" defaultValue="0" />
            <VxInput label="Contact email" disabled defaultValue="ops@example.com" />
            <VxInput aria-label="Reference number" placeholder="Reference number" />
          </div>
        </VxCard>
        <VxCard header="Search and select">
          <div className="grid gap-3">
            <VxSearchInput label="Search clients" value={query} onValueChange={setQuery} hint={<VxKbd keys="Mod+K" />} />
            <VxSelect label="Client tier" defaultValue="standard">
              <option value="standard">Standard terms</option>
              <option value="priority">Priority terms</option>
            </VxSelect>
            <VxSelect label="Client tier" error="Choose a client tier" defaultValue="">
              <option value="">Choose a tier</option>
              <option value="standard">Standard terms</option>
            </VxSelect>
          </div>
        </VxCard>
        <VxCard header="Switches">
          <div className="grid gap-3">
            <VxSwitch label="Notify dispatcher on over-limit loads" checked={notify} onCheckedChange={setNotify} />
            <VxSwitch label="Sync Outlook history" checked={false} onCheckedChange={() => undefined} />
            <VxSwitch label="Archive closed clients" checked disabled onCheckedChange={() => undefined} />
            <VxSwitch aria-label="Compact table rows" checked={!notify} onCheckedChange={(value) => setNotify(!value)} />
          </div>
        </VxCard>
        <VxCard header="Tabs">
          <div className="grid gap-4">
            <VxTabs
              aria-label="Load view"
              variant="segmented"
              value={tab}
              onValueChange={setTab}
              tabs={[
                { id: 'table', label: 'Table' },
                { id: 'board', label: 'Board' },
                { id: 'map', label: 'Map', disabled: true },
              ]}
            />
            <VxTabs
              aria-label="Client sections"
              variant="underline"
              value={underline}
              onValueChange={setUnderline}
              tabs={[
                { id: 'overview', label: 'Overview', panel: <p className="py-3 text-vx-body text-vx-ink-2">Credit usage and open invoices for this client.</p> },
                { id: 'emails', label: 'Email history', panel: <p className="py-3 text-vx-body text-vx-ink-2">Threads synced from Outlook appear here.</p> },
                { id: 'overrides', label: 'Overrides', disabled: true, panel: <p className="py-3 text-vx-body text-vx-ink-2">Per-project limits.</p> },
              ]}
            />
          </div>
        </VxCard>
      </div>
    </section>
  )
}

function IndicatorsSection() {
  return (
    <section className="mb-10">
      <h2 className="mb-4 text-vx-heading font-semibold text-vx-ink">Indicators and surfaces</h2>
      <Demo title="Badges (neutral, accent, count)">
        <VxBadge>Draft</VxBadge>
        <VxBadge variant="accent">Preferred</VxBadge>
        <VxBadge variant="count">12</VxBadge>
      </Demo>
      <Demo title="Status pills (five statuses, then live transit)">
        {STATUSES.map((status) => (
          <VxStatusPill key={status} status={status} />
        ))}
        <VxStatusPill status="transit" live />
      </Demo>
      <Demo title="Risk badges (green, amber, red; sm and md)">
        {(['g', 'a', 'r'] as const).map((tier) => (
          <VxRiskBadge key={'sm' + tier} tier={tier} size="sm" />
        ))}
        {(['g', 'a', 'r'] as const).map((tier) => (
          <VxRiskBadge key={'md' + tier} tier={tier} size="md" />
        ))}
      </Demo>
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <VxCard header="Neutral meter">
          <VxMeter value={40} max={100} label="Documents uploaded" />
        </VxCard>
        <VxCard header="Risk meter (40 / 80 / 100 / 130 of 100)">
          <div className="grid gap-3">
            {[40, 80, 100, 130].map((value) => (
              <VxMeter key={value} value={value} max={100} variant="risk" label="Credit limit used" />
            ))}
          </div>
        </VxCard>
      </div>
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <VxCard variant="flat" padding="md" header="Flat card, md" actions={<VxButton variant="ghost" size="sm">Edit card</VxButton>} footer={<span className="text-vx-label text-vx-ink-2">Updated 2 minutes ago</span>}>
          <p className="text-vx-body text-vx-ink">Flat cards sit on the canvas with a line border.</p>
        </VxCard>
        <VxCard variant="raised" padding="lg" header="Raised card, lg" actions={<VxButton variant="ghost" size="sm">Edit card</VxButton>} footer={<span className="text-vx-label text-vx-ink-2">Updated 2 minutes ago</span>}>
          <p className="text-vx-body text-vx-ink">Raised cards add the vx-1 shadow for emphasis.</p>
        </VxCard>
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <VxKpiTile label="Open loads" value="128" delta="+12 vs last week" trend="up" status={<VxStatusPill status="open" />} />
        <VxKpiTile label="Overdue invoices" value="7" delta="-3 vs last week" trend="down" />
        <VxKpiTile label="Average pay time" value="31 days" delta="No change" trend="flat" />
        <VxKpiTile label="Credit used" value="" loading />
        <VxKpiTile label="Open the CRM dashboard" value="42 clients" href="#kpi-link" />
        <VxKpiTile label="Open risk report" value="5 at risk" onClick={() => undefined} status={<VxRiskBadge tier="r" size="sm" />} />
      </div>
      <Demo title="Avatars (24 / 32 / 40 with initials, then decorative)">
        {([24, 32, 40] as const).map((size) => (
          <VxAvatar key={size} name="Ana Kovac" size={size} />
        ))}
        <VxAvatar name="Ana Kovac" size={32} decorative />
      </Demo>
      <Demo title="Skeletons (line, block, circle; the first announces loading)">
        <div className="w-48">
          <VxSkeleton shape="line" announce />
        </div>
        <div className="w-48">
          <VxSkeleton shape="block" height={48} />
        </div>
        <VxSkeleton shape="circle" width={40} height={40} />
      </Demo>
      <Demo title="Keyboard hints">
        <VxKbd keys="Mod+K" />
        <VxKbd keys="Enter" />
        <VxKbd keys="J" />
      </Demo>
      <div className="grid gap-4 md:grid-cols-3">
        <VxCard header="Empty">
          <VxEmptyState
            variant="empty"
            title="No loads match these filters"
            body="Clear the filters or create a load to get started."
            action={<VxButton variant="secondary">Clear filters</VxButton>}
          />
        </VxCard>
        <VxCard header="Roadmap">
          <VxEmptyState variant="roadmap" />
        </VxCard>
        <VxCard header="Error">
          <VxEmptyState variant="error" onRetry={() => undefined} />
        </VxCard>
      </div>
    </section>
  )
}

function OverlaysSection() {
  const [dialog, setDialog] = useState<'default' | 'destructive' | null>(null)
  const [drawer, setDrawer] = useState<VxDrawerWidth | null>(null)
  const close = (): void => {
    setDialog(null)
    setDrawer(null)
  }
  return (
    <section className="mb-10">
      <h2 className="mb-4 text-vx-heading font-semibold text-vx-ink">Overlays</h2>
      <p className="mb-3 text-vx-body text-vx-ink-2">Open each overlay from its button to check focus trap, Escape, focus return and the inert background.</p>
      <Demo title="Dialogs">
        <VxButton variant="secondary" onClick={() => setDialog('default')}>
          Open save dialog
        </VxButton>
        <VxButton variant="danger" onClick={() => setDialog('destructive')}>
          Open delete dialog
        </VxButton>
      </Demo>
      <Demo title="Drawers">
        {DRAWER_WIDTHS.map((width) => (
          <VxButton key={width} variant="secondary" onClick={() => setDrawer(width)}>
            {'Open ' + width + ' drawer'}
          </VxButton>
        ))}
      </Demo>
      <VxDialog
        open={dialog === 'default'}
        {...dialogHandlers(close)}
        title="Save your changes?"
        confirmLabel="Save changes"
        dismissLabel="Keep editing"
      >
        <p className="text-vx-body text-vx-ink-2">The client credit limit and contact details will be updated for every project.</p>
      </VxDialog>
      <VxDialog
        open={dialog === 'destructive'}
        {...dialogHandlers(close)}
        variant="destructive"
        title="Delete client"
        confirmLabel="Delete client"
        dismissLabel="Keep client"
      >
        <p className="text-vx-body text-vx-ink-2">Delete client: its contact history and credit settings will be lost. This can’t be undone.</p>
      </VxDialog>
      {DRAWER_WIDTHS.map((width) => (
        <VxDrawer
          key={width}
          open={drawer === width}
          onClose={close}
          title="Client risk details"
          width={width}
          footer={
            <VxButton variant="secondary" onClick={close}>
              Back to clients
            </VxButton>
          }
        >
          <div className="grid gap-3">
            <VxMeter value={80} max={100} variant="risk" label="Credit limit used" />
            {Array.from({ length: 24 }, (_, index) => (
              <p key={index} className="text-vx-body text-vx-ink-2">
                Invoice INV-{2040 + index} was paid {index + 3} days after the due date, which is added to the payment history score.
              </p>
            ))}
          </div>
        </VxDrawer>
      ))}
    </section>
  )
}

export function PrimitivesShowcase() {
  return (
    <div>
      <ButtonsSection />
      <FieldsSection />
      <IndicatorsSection />
      <OverlaysSection />
      <section className="mb-10">
        <VxCard header="Manual checks">
          <ul className="list-disc pl-5 text-vx-body text-vx-ink">
            <li>Tab order and a visible focus ring on every control.</li>
            <li>Escape closes the topmost overlay only.</li>
            <li>Focus returns to the control that opened the overlay.</li>
            <li>The background is inert while an overlay is open.</li>
            <li>A tooltip opens on hover and on focus after about 300ms and closes on Escape.</li>
            <li>With the OS reduced-motion setting on, animations are static.</li>
            <li>No horizontal scroll at 360px (use the Narrow 360px preview switch).</li>
          </ul>
        </VxCard>
      </section>
    </div>
  )
}
