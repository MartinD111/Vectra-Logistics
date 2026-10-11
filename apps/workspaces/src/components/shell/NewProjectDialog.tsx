'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { VxDialog, VxInput, useT } from '@vectra/ui';
import { useCreateProject } from '../../lib/hooks/useProjects';
import { buildWsHref } from '../../lib/shell/wsPath';

export interface NewProjectDialogViewProps {
  open: boolean;
  name: string;
  onNameChange(value: string): void;
  onConfirm(): void;
  onDismiss(): void;
  loading: boolean;
  error: boolean;
  renderInline?: boolean;
}

export function NewProjectDialogView({
  open,
  name,
  onNameChange,
  onConfirm,
  onDismiss,
  loading,
  error,
  renderInline,
}: NewProjectDialogViewProps) {
  const { t } = useT();
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    onConfirm();
  };
  return (
    <VxDialog
      open={open}
      onConfirm={onConfirm}
      onDismiss={onDismiss}
      title={t('shell.newProject.title')}
      confirmLabel={t('shell.newProject.confirm')}
      dismissLabel={t('shell.newProject.dismiss')}
      confirmLoading={loading}
      renderInline={renderInline}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <VxInput
          label={t('shell.newProject.nameLabel')}
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
        />
        {error ? (
          <p role="alert" className="text-vx-body text-vx-danger">
            {t('shell.newProject.error')}
          </p>
        ) : null}
      </form>
    </VxDialog>
  );
}

export function NewProjectDialog({
  open,
  slug,
  onClose,
}: {
  open: boolean;
  slug: string;
  onClose(): void;
}) {
  const router = useRouter();
  const create = useCreateProject();
  const [name, setName] = useState('');
  const [error, setError] = useState(false);

  const dismiss = () => {
    setError(false);
    onClose();
  };

  const confirm = async () => {
    const trimmed = name.trim();
    if (!trimmed || create.isPending) return;
    try {
      const project = await create.mutateAsync({ name: trimmed });
      setName('');
      setError(false);
      onClose();
      router.push(buildWsHref(slug, '/projects/' + project.id));
    } catch {
      setError(true);
    }
  };

  return (
    <NewProjectDialogView
      open={open}
      name={name}
      onNameChange={setName}
      onConfirm={() => void confirm()}
      onDismiss={dismiss}
      loading={create.isPending}
      error={error}
    />
  );
}
