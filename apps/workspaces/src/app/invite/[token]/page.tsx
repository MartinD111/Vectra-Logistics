'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { VxButton, VxCard, VxInput } from '@vectra/ui';
import { teamApi, type PublicInvitation } from '@/lib/api/team.api';

export default function InvitePage() {
  const params = useParams<{ token?: string | string[] }>();
  const token = Array.isArray(params?.token) ? params.token[0] ?? '' : params?.token ?? '';
  const [invitation, setInvitation] = useState<PublicInvitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  useEffect(() => {
    if (!token) return;
    void teamApi.inspectInvitation(token).then(setInvitation).catch(() => setError('This invitation is invalid or unavailable.'));
  }, [token]);
  const accept = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    const data = new FormData(event.currentTarget);
    try {
      await teamApi.acceptInvitation(token, {
        first_name: String(data.get('first_name') ?? ''),
        last_name: String(data.get('last_name') ?? ''),
        password: String(data.get('password') ?? ''),
      });
      setAccepted(true);
    } catch {
      setError('We could not accept this invitation. It may have expired or already been used.');
    } finally {
      setSubmitting(false);
    }
  };
  if (error && !invitation) {
    return (
      <div className="grid min-h-screen place-items-center bg-vx-canvas p-6 text-vx-ink">
        <VxCard variant="raised" className="w-full max-w-md text-center">
          <h1 className="text-vx-display font-semibold text-vx-ink">Invitation unavailable</h1>
          <p role="alert" className="mt-2 text-vx-body text-vx-ink-2">{error}</p>
        </VxCard>
      </div>
    );
  }
  if (!invitation) {
    return (
      <div role="status" className="grid min-h-screen place-items-center bg-vx-canvas p-6 text-vx-ink">
        <Loader2 className="h-6 w-6 animate-vx-spin text-vx-accent" aria-label="Loading invitation" />
      </div>
    );
  }
  if (accepted) {
    return (
      <div className="grid min-h-screen place-items-center bg-vx-canvas p-6 text-vx-ink">
        <VxCard variant="raised" className="w-full max-w-md text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-vx-risk-g-fg" aria-hidden="true" />
          <h1 className="mt-3 text-vx-display font-semibold text-vx-ink">You’re on the team</h1>
          <p className="mt-2 text-vx-body text-vx-ink-2">Your account is ready. You can now sign in with the password you chose.</p>
          <Link
            href="/auth"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-vx-md bg-vx-accent px-5 text-vx-body font-semibold text-vx-accent-fg hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
          >
            Sign in
          </Link>
        </VxCard>
      </div>
    );
  }
  if (invitation.status !== 'pending') {
    return (
      <div className="grid min-h-screen place-items-center bg-vx-canvas p-6 text-vx-ink">
        <VxCard variant="raised" className="w-full max-w-md text-center">
          <h1 className="text-vx-display font-semibold text-vx-ink">Invitation {invitation.status}</h1>
          <p className="mt-2 text-vx-body text-vx-ink-2">Ask your workspace administrator to send a new invitation.</p>
        </VxCard>
      </div>
    );
  }
  return (
    <div className="grid min-h-screen place-items-center bg-vx-canvas p-6 text-vx-ink">
      <VxCard variant="raised" className="w-full max-w-md">
        <form onSubmit={accept} className="space-y-4">
          <div>
            <h1 className="text-vx-display font-semibold text-vx-ink">Join Vectra</h1>
            <p className="mt-1 text-vx-body text-vx-ink-2">
              Invitation for {invitation.email_hint}{invitation.role_label ? ` · ${invitation.role_label}` : ''}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <VxInput required name="first_name" label="First name" size="lg" placeholder="First name" />
            <VxInput required name="last_name" label="Last name" size="lg" placeholder="Last name" />
          </div>
          <VxInput required minLength={8} name="password" type="password" label="Password" size="lg" placeholder="Choose a password" />
          <p className="text-vx-label text-vx-ink-2">Expires {new Date(invitation.expires_at).toLocaleString()}.</p>
          {error && (
            <p role="alert" className="rounded-vx-md bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
              {error}
            </p>
          )}
          <VxButton type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
            Accept invitation
          </VxButton>
        </form>
      </VxCard>
    </div>
  );
}
