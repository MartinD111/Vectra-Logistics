'use client';

// Standalone Player: the finished mini program colleagues actually use. No builder
// chrome — just the tool. Legacy (v1) programs redirect to their builder.

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, Pencil } from 'lucide-react';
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
    return <div className="flex items-center gap-2 text-gray-400 py-20 justify-center"><Loader2 className="w-5 h-5 animate-spin" /> Loading…</div>;
  }
  if (!program || !isMiniProgramConfig(program.config)) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-gray-500">
        This program can’t be run here. <Link href={editHref} className="text-primary-600 underline">Open the builder</Link>.
      </div>
    );
  }

  const config = program.config as unknown as MiniProgramConfig;
  return (
    <div className="min-h-screen bg-gray-50/50 dark:bg-dark-bg">
      <div className="max-w-4xl mx-auto px-4 pt-4 flex flex-wrap items-center justify-end gap-3">
        {program.project_id && (
          <Link href={buildWsHref(params.slug, `/projects/${program.project_id}`)}
            className="mr-auto inline-flex items-center min-h-11 gap-1.5 text-sm text-vx-ink-2 hover:underline">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Project
          </Link>
        )}
        <Link href={buildWsHref(params.slug, '/automations')}
          className="inline-flex min-h-11 items-center text-sm text-vx-accent hover:underline">Automations</Link>
        <Link href={editHref} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-vx-ink-2 hover:underline">
          <Pencil className="w-3.5 h-3.5" /> Edit
        </Link>
      </div>
      <MiniProgramPlayer programId={id} config={config} editHref={editHref} />
    </div>
  );
}
