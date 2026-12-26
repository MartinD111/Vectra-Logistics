'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { buildWsHref } from '@/lib/shell/wsPath';
import { FolderKanban, Plus, ArrowRight, Layers, FolderPlus } from 'lucide-react';
import { VxBadge, VxButton, VxCard, VxEmptyState, VxInput, VxSelect, VxSkeleton } from '@vectra/ui';
import { useProjects, useCreateProject, useUpdateProject } from '@/lib/hooks/useProjects';
import { useFolderTree } from '@/lib/hooks/useFolders';
import { FolderModal } from '@/components/folders/FolderModal';
import { FolderIcon } from '@/components/icons/IconPicker';
import type { FolderTree } from '@/lib/api/folders.api';

const COLORS = ['#16a34a', '#2563eb', '#9333ea', '#dc2626', '#ea580c', '#0891b2'];

function flattenFolders(tree: FolderTree[], depth = 0): { id: string; name: string; icon: string | null; depth: number }[] {
  return tree.flatMap((f) => [
    { id: f.id, name: f.name, icon: f.icon, depth },
    ...flattenFolders(f.children, depth + 1),
  ]);
}

function ProjectFolderMenu({ projectId, currentFolderId, folders }: { projectId: string; currentFolderId: string | null; folders: { id: string; name: string; depth: number }[] }) {
  const update = useUpdateProject(projectId);
  return (
    <VxSelect
      aria-label="Project folder"
      size="md"
      value={currentFolderId ?? ''}
      onChange={(e) => update.mutate({ folder_id: e.target.value || null })}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="min-h-11 text-vx-label"
    >
      <option value="">Unfiled</option>
      {folders.map((f) => (
        <option key={f.id} value={f.id}>{'—'.repeat(f.depth)} {f.name}</option>
      ))}
    </VxSelect>
  );
}

export default function ProjectsPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: projects, isLoading, isError, refetch } = useProjects();
  const { data: folderTree } = useFolderTree();
  const create = useCreateProject();
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const flatFolders = flattenFolders(folderTree ?? []);

  const initialOpen =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('new') === '1';
  const [open, setOpen] = useState(initialOpen);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(COLORS[0]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await create.mutateAsync({ name: name.trim(), description: description.trim() || undefined, color });
    setName(''); setDescription(''); setColor(COLORS[0]); setOpen(false);
  }

  const filteredProjects = (projects ?? []).filter((p) => {
    if (folderFilter === 'all') return true;
    if (folderFilter === 'unfiled') return !p.folder_id;
    return p.folder_id === folderFilter;
  });

  return (
    <div className="min-h-[calc(100vh-64px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2.5 text-vx-display font-semibold text-vx-ink">
              <FolderKanban className="h-7 w-7 shrink-0 text-vx-accent" aria-hidden="true" /> Projects
            </h1>
            <p className="mt-1 text-vx-body text-vx-ink-2">
              Organize your programs and get automatic statistics per project.
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
            {flatFolders.length > 0 && (
              <div className="w-full min-w-0 sm:w-52">
                <VxSelect
                  aria-label="Filter projects by folder"
                  size="lg"
                  value={folderFilter}
                  onChange={(e) => setFolderFilter(e.target.value)}
                  className="min-h-11"
                >
                  <option value="all">All folders</option>
                  <option value="unfiled">Unfiled</option>
                  {flatFolders.map((f) => (
                    <option key={f.id} value={f.id}>{'—'.repeat(f.depth)} {f.name}</option>
                  ))}
                </VxSelect>
              </div>
            )}
            <VxButton
              variant="secondary"
              size="lg"
              className="min-h-11"
              leftIcon={<FolderPlus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setFolderModalOpen(true)}
            >
              New Folder
            </VxButton>
            <VxButton
              variant="primary"
              size="lg"
              className="min-h-11"
              aria-expanded={open}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setOpen((v) => !v)}
            >
              New Project
            </VxButton>
          </div>
        </div>

        {folderModalOpen && (
          <FolderModal folderTree={folderTree ?? []} onClose={() => setFolderModalOpen(false)} />
        )}

        {open && (
          <VxCard variant="raised" padding="lg" className="mb-8">
            <form onSubmit={submit} className="space-y-4">
              <VxInput
                label="Project name"
                size="lg"
                className="min-h-11"
                value={name}
                autoFocus
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Weekly customs imports"
              />
              <VxInput
                label="Description (optional)"
                size="lg"
                className="min-h-11"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What this project is for"
              />
              <fieldset>
                <legend className="mb-1.5 block text-vx-label font-semibold text-vx-ink">Color</legend>
                <div className="flex flex-wrap gap-2">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Select color ${c}`}
                      aria-pressed={color === c}
                      onClick={() => setColor(c)}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-vx-full border border-vx-line bg-vx-surface transition hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                    >
                      <span
                        className={`h-6 w-6 rounded-vx-full border-2 transition ${color === c ? 'scale-110 border-vx-ink' : 'border-transparent'}`}
                        style={{ backgroundColor: c }}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <VxButton
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="min-h-11"
                  loading={create.isPending}
                  disabled={create.isPending || !name.trim()}
                >
                  Create project
                </VxButton>
                <VxButton
                  type="button"
                  variant="ghost"
                  size="lg"
                  className="min-h-11"
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </VxButton>
              </div>
            </form>
          </VxCard>
        )}

        {isLoading ? (
          <div role="status" className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <VxCard padding="lg" className="space-y-3">
              <VxSkeleton shape="line" width="60%" announce />
              <VxSkeleton shape="line" width="85%" />
              <VxSkeleton shape="line" width="40%" />
            </VxCard>
            <VxCard padding="lg" className="space-y-3">
              <VxSkeleton shape="line" width="55%" />
              <VxSkeleton shape="line" width="80%" />
              <VxSkeleton shape="line" width="45%" />
            </VxCard>
            <VxCard padding="lg" className="space-y-3">
              <VxSkeleton shape="line" width="65%" />
              <VxSkeleton shape="line" width="75%" />
              <VxSkeleton shape="line" width="35%" />
            </VxCard>
          </div>
        ) : isError ? (
          <VxCard padding="lg">
            <VxEmptyState variant="error" headingAs="h2" onRetry={() => void refetch()} />
          </VxCard>
        ) : (projects ?? []).length === 0 ? (
          <VxCard padding="lg">
            <VxEmptyState
              variant="empty"
              headingAs="h2"
              icon={<Layers className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
              title="No projects yet"
              body="Create a project to group related programs and track their activity automatically."
              action={
                <VxButton
                  variant="primary"
                  size="lg"
                  className="min-h-11"
                  leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setOpen(true)}
                >
                  New Project
                </VxButton>
              }
            />
          </VxCard>
        ) : filteredProjects.length === 0 ? (
          <VxCard padding="lg">
            <VxEmptyState
              variant="empty"
              headingAs="h2"
              icon={<Layers className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
              title="No projects in this folder"
              body="Choose another folder or clear the filter to view all projects."
              action={
                <VxButton
                  variant="secondary"
                  size="lg"
                  className="min-h-11"
                  onClick={() => setFolderFilter('all')}
                >
                  Show all folders
                </VxButton>
              }
            />
          </VxCard>
        ) : (
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((p) => (
              <VxCard
                key={p.id}
                variant="flat"
                padding="lg"
                className="group flex min-w-0 flex-col gap-3 transition-shadow hover:shadow-vx-1"
              >
                <Link
                  href={buildWsHref(slug, `/projects/${p.id}`)}
                  className="block min-w-0 rounded-vx-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                >
                  <div className="mb-2 flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-3 w-3 shrink-0 rounded-vx-full"
                      style={{ backgroundColor: p.color ?? '#94a3b8' }}
                      aria-hidden="true"
                    />
                    <h2 className="truncate text-vx-heading font-semibold text-vx-ink">{p.name}</h2>
                  </div>
                  {p.description && (
                    <p className="mb-3 line-clamp-2 text-vx-label text-vx-ink-2 [overflow-wrap:anywhere]">{p.description}</p>
                  )}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <VxBadge variant="neutral">
                      {p.program_count ?? 0} program{(p.program_count ?? 0) === 1 ? '' : 's'}
                    </VxBadge>
                    <span className="inline-flex min-h-11 items-center gap-1 text-vx-label font-semibold text-vx-accent transition-all group-hover:gap-2">
                      Open <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
                {flatFolders.length > 0 && (
                  <div className="flex min-w-0 items-center gap-2 border-t border-vx-line pt-3 text-vx-label text-vx-ink-2">
                    <FolderIcon
                      name={p.folder_id ? flatFolders.find((f) => f.id === p.folder_id)?.icon : null}
                      className="h-4 w-4 shrink-0 text-vx-ink-3"
                    />
                    <div className="min-w-0 flex-1">
                      <ProjectFolderMenu projectId={p.id} currentFolderId={p.folder_id} folders={flatFolders} />
                    </div>
                  </div>
                )}
              </VxCard>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
