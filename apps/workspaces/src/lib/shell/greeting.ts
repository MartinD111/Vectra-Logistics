import type { PlainKey } from '@vectra/ui';

export type DayPart = 'morning' | 'afternoon' | 'evening';

export function dayPart(date: Date): DayPart {
  const h = date.getHours();
  if (h >= 18) return 'evening';
  if (h >= 12) return 'afternoon';
  return 'morning';
}

export function greetingKey(part: DayPart): PlainKey {
  if (part === 'evening') return 'launch.greeting.evening';
  if (part === 'afternoon') return 'launch.greeting.afternoon';
  return 'launch.greeting.morning';
}

export function firstNameFor(
  user: { first_name?: string | null; email?: string | null } | null | undefined,
): string {
  const first = user?.first_name?.trim();
  if (first) return first;
  const local = user?.email?.split('@')[0]?.trim();
  return local || '';
}
