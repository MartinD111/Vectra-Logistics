'use client';

// Standalone Player: the finished mini program colleagues actually use. No builder
// chrome — just the tool. Legacy (v1) programs redirect to their builder.

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Pencil } from 'lucide-react';
import { VxCard, VxSkeleton } from '@vectra/ui';
import { buildWsHref } from '@/lib/shell/wsPath';
import { useProgram } from '@/lib/hooks/useProjects';
import { isMiniProgramConfig, type MiniProgramConfig } from '@/lib/miniProgram/blocks';
import MiniProgramPlayer from '@/components/miniProgram/MiniProgramPlayer';

export default function RunProgramPage() {
  const params = useParams<{ id: string; slug: string }>();
  const id = params?.id as string;
  const editHref = buildWsHref(params.slug, `/programs/${encodeURIComponent(id)}`);
  const { data: program, isLoading } = useProgram(id);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-vx-canvas px-4 py-8 text-vx-ink">
        <div role="status" className="mx-auto max-w-4xl space-y-6">
          <VxSkeleton shape="line" width="35%" height={28} announce />
          <VxSkeleton shape="block" height={180} />
        </div>
      </div>
    );
  }
  if (!program || !isMiniProgramConfig(program.config)) {
    return (
      <div className="min-h-screen bg-vx-canvas px-4 py-16 text-vx-ink">
        <div className="mx-auto max-w-3xl">
          <VxCard padding="lg">
            <h1 className="text-vx-display font-semibold text-vx-ink">Program cannot be run here</h1>
            <p className="mt-2 text-vx-body text-vx-ink-2">
              This program uses a different format or is unavailable. Open the builder to edit or run it.
            </p>
            <Link
              href={editHref}
              className="mt-4 inline-flex min-h-11 items-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-accent hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
            >
              Open the builder
            </Link>
          </VxCard>
        </div>
      </div>
    );
  }

  const config = program.config as unknown as MiniProgramConfig;
  return (
    <div className="min-h-screen bg-vx-canvas text-vx-ink">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-end gap-2 px-4 pt-4">
        {program.project_id && (
          <Link
            href={buildWsHref(params.slug, `/projects/${program.project_id}`)}
            className="mr-auto inline-flex min-h-11 items-center gap-1.5 rounded-vx-md px-2 text-vx-body font-semibold text-vx-ink-2 hover:bg-vx-surface-2 hover:text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Project
          </Link>
        )}
        <Link
          href={buildWsHref(params.slug, '/automations')}
          className="inline-flex min-h-11 items-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 text-vx-body font-semibold text-vx-accent hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
        >
          Automations
        </Link>
        <Link
          href={editHref}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
        </Link>
      </div>
      <MiniProgramPlayer programId={id} config={config} editHref={editHref} />
    </div>
  );
}
