'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { teamApi, type PublicInvitation } from '@/lib/api/team.api';

export default function InvitePage() {
  const params = useParams<{ token?: string | string[] }>();
  const token = Array.isArray(params?.token) ? params.token[0] ?? '' : params?.token ?? '';
  const [invitation, setInvitation] = useState<PublicInvitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  useEffect(() => { if (!token) return; void teamApi.inspectInvitation(token).then(setInvitation).catch(() => setError('This invitation is invalid or unavailable.')); }, [token]);
  const accept = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSubmitting(true); setError(null);
    const data = new FormData(event.currentTarget);
    try {
      await teamApi.acceptInvitation(token, { first_name: String(data.get('first_name') ?? ''), last_name: String(data.get('last_name') ?? ''), password: String(data.get('password') ?? '') });
      setAccepted(true);
    } catch { setError('We could not accept this invitation. It may have expired or already been used.'); }
    finally { setSubmitting(false); }
  };
  if (error && !invitation) return <main className="min-h-screen grid place-items-center p-6 bg-slate-50 dark:bg-dark-bg"><div className="saas-card max-w-md text-center"><h1 className="text-xl font-bold">Invitation unavailable</h1><p className="text-slate-500 mt-2">{error}</p></div></main>;
  if (!invitation) return <main className="min-h-screen grid place-items-center p-6 bg-slate-50 dark:bg-dark-bg"><Loader2 className="animate-spin text-primary-600" /></main>;
  if (accepted) return <main className="min-h-screen grid place-items-center p-6 bg-slate-50 dark:bg-dark-bg"><div className="saas-card max-w-md text-center"><CheckCircle2 className="w-10 h-10 text-primary-600 mx-auto" /><h1 className="text-xl font-bold mt-3">You’re on the team</h1><p className="text-slate-500 mt-2">Your account is ready. You can now sign in with the password you chose.</p><Link className="saas-button inline-block mt-5" href="/auth">Sign in</Link></div></main>;
  if (invitation.status !== 'pending') return <main className="min-h-screen grid place-items-center p-6 bg-slate-50 dark:bg-dark-bg"><div className="saas-card max-w-md text-center"><h1 className="text-xl font-bold">Invitation {invitation.status}</h1><p className="text-slate-500 mt-2">Ask your workspace administrator to send a new invitation.</p></div></main>;
  return <main className="min-h-screen grid place-items-center p-6 bg-slate-50 dark:bg-dark-bg"><form onSubmit={accept} className="saas-card w-full max-w-md space-y-4"><div><h1 className="text-2xl font-bold dark:text-white">Join Vectra</h1><p className="text-sm text-slate-500 mt-1">Invitation for {invitation.email_hint}{invitation.role_label ? ` · ${invitation.role_label}` : ''}</p></div><div className="grid grid-cols-2 gap-3"><input required name="first_name" className="saas-input" placeholder="First name" /><input required name="last_name" className="saas-input" placeholder="Last name" /></div><input required minLength={8} name="password" type="password" className="saas-input" placeholder="Choose a password" /><p className="text-xs text-slate-500">Expires {new Date(invitation.expires_at).toLocaleString()}.</p>{error && <p className="text-sm text-red-600">{error}</p>}<button disabled={submitting} className="saas-button w-full">{submitting && <Loader2 className="w-4 h-4 inline animate-spin mr-2" />}Accept invitation</button></form></main>;
}
