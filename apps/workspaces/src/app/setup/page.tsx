'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Container, Truck, Car, Leaf, Plane, Boxes, Check, Loader2, ArrowRight,
} from 'lucide-react';
import { VxBadge, VxButton } from '@vectra/ui';
import { useCurrentWorkspace, useWorkspacePresets, useApplyPresets } from '@/lib/hooks/useTenantWorkspace';
import { buildWsHref } from '@/lib/shell/wsPath';

// Generic icon resolver — presets carry an icon key (data), the app maps it to
// a component. Unknown keys fall back to a neutral icon. No vertical is
// special-cased in logic; this is presentation only.
const ICONS: Record<string, typeof Boxes> = {
  container: Container,
  truck: Truck,
  car: Car,
  leaf: Leaf,
  plane: Plane,
};
function iconFor(key: string | null) {
  return (key && ICONS[key]) || Boxes;
}

export default function SetupPage() {
  const router = useRouter();
  const { data: workspace, isLoading: wsLoading } = useCurrentWorkspace();
  const { data: presets, isLoading: presetsLoading } = useWorkspacePresets();
  const apply = useApplyPresets(workspace?.id ?? '');

  // Pre-select any types already applied to the workspace.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [seeded, setSeeded] = useState(false);
  if (!seeded && workspace) {
    setSelected(new Set(workspace.presets.map((p) => p.id)));
    setSeeded(true);
  }

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  async function finish() {
    let targetSlug = workspace?.slug;
    if (workspace && selected.size > 0) {
      const updated = await apply.mutateAsync(Array.from(selected));
      targetSlug = updated.slug;
    }
    router.push(targetSlug ? buildWsHref(targetSlug, '/dashboard') : '/');
  }

  const loading = wsLoading || presetsLoading;

  return (
    <div className="min-h-[calc(100dvh-64px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-4xl px-4 py-12 lg:px-8">
        <div className="mb-8">
          <p className="mb-2 text-vx-label font-semibold uppercase tracking-wider text-vx-accent">
            Workspace setup
          </p>
          <h1 className="text-vx-display font-semibold tracking-tight text-vx-ink sm:text-3xl">
            Choose your workspace type
          </h1>
          <p className="mt-2 max-w-2xl text-vx-body text-vx-ink-2">
            Pick one or more types that match how your company operates. Each one turns on a
            tailored set of modules. You can change this anytime in Settings.
          </p>
        </div>

        {loading ? (
          <div role="status" className="flex items-center justify-center gap-2 py-20 text-vx-body text-vx-ink-2">
            <Loader2 className="h-5 w-5 animate-vx-spin" aria-hidden="true" /> Loading types…
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(presets ?? []).map((preset) => {
                const Icon = iconFor(preset.icon);
                const isOn = selected.has(preset.id);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isOn}
                    onClick={() => toggle(preset.id)}
                    className={`relative rounded-vx-lg border-2 p-5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent ${
                      isOn
                        ? 'border-vx-accent bg-vx-accent-soft'
                        : 'border-vx-line-strong bg-vx-surface hover:border-vx-accent hover:bg-vx-surface-2'
                    }`}
                  >
                    {isOn && (
                      <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-vx-full bg-vx-accent text-vx-accent-fg">
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-vx-md bg-vx-accent-soft text-vx-accent">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="font-semibold text-vx-ink">{preset.name}</p>
                    {preset.description && (
                      <p className="mt-1 text-vx-label text-vx-ink-2">
                        {preset.description}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-1">
                      {preset.enabled_modules.slice(0, 4).map((m) => (
                        <VxBadge key={m} variant="neutral" className="rounded-vx-full text-[10px]">
                          {m}
                        </VxBadge>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-8 flex items-center justify-between gap-4">
              <p className="text-vx-body text-vx-ink-2">
                {selected.size === 0
                  ? 'Select at least one to enable its modules.'
                  : `${selected.size} type${selected.size > 1 ? 's' : ''} selected`}
              </p>
              <VxButton
                type="button"
                variant="primary"
                size="lg"
                loading={apply.isPending}
                onClick={finish}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                {selected.size === 0 ? 'Skip for now' : 'Continue'}
              </VxButton>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
