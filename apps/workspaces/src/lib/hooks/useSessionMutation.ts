'use client';

import { useMutation, type MutateOptions } from '@tanstack/react-query';
import { createSessionGuard, getStoredUser, getToken } from '@vectra/auth';
import type { AuthUser } from '@vectra/types';
import { useAuth } from '@/context/AuthContext';

/** Carry the initiating identity in variables, not mutable observer options.
 * Queued mutations and late responses must never adopt a newer login. */
export function useSessionMutation<TData, TVariables>(options: {
  mutationFn: (data: TVariables) => Promise<TData>;
  onSuccess: (data: TData) => void;
  scope?: { id: string };
}) {
  const { user, token } = useAuth();
  const guard = createSessionGuard(user, token, () => ({ user: getStoredUser<AuthUser>(), token: getToken() }));
  type Bound = { data: TVariables; guard: typeof guard };
  const mutation = useMutation<TData, Error, Bound>({
    scope: options.scope,
    mutationFn: ({ data, guard: origin }) => origin.run(() => options.mutationFn(data)),
    onSuccess: (data, bound) => {
      if (bound.guard.isCurrent()) options.onSuccess(data);
    },
  });
  const adapt = (callbacks?: MutateOptions<TData, Error, TVariables>) => callbacks ? {
    onSuccess: (data: TData, bound: Bound, result: unknown, context: Parameters<NonNullable<typeof callbacks.onSuccess>>[3]) => {
      if (bound.guard.isCurrent()) callbacks.onSuccess?.(data, bound.data, result, context);
    },
    onError: (error: Error, bound: Bound, result: unknown, context: Parameters<NonNullable<typeof callbacks.onError>>[3]) => callbacks.onError?.(error, bound.data, result, context),
    onSettled: (data: TData | undefined, error: Error | null, bound: Bound, result: unknown, context: Parameters<NonNullable<typeof callbacks.onSettled>>[4]) => callbacks.onSettled?.(data, error, bound.data, result, context),
  } : undefined;
  return {
    ...mutation,
    variables: mutation.variables?.data,
    mutate: (data: TVariables, callbacks?: MutateOptions<TData, Error, TVariables>) => mutation.mutate({ data, guard }, adapt(callbacks)),
    mutateAsync: (data: TVariables, callbacks?: MutateOptions<TData, Error, TVariables>) => mutation.mutateAsync({ data, guard }, adapt(callbacks)),
  };
}
