'use client';

import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from './cn';

export type VxAvatarSize = 24 | 32 | 40;

export interface VxAvatarProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  name: string;
  src?: string;
  size?: VxAvatarSize;
  /** Hides the avatar from assistive tech when the name is already shown next to it. */
  decorative?: boolean;
}

const SIZE_CLASS: Record<VxAvatarSize, string> = {
  24: 'h-6 w-6',
  32: 'h-8 w-8',
  40: 'h-10 w-10',
};

/** First letters of the first two words, uppercased; empty for blank input. */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toUpperCase())
    .join('');
}

export const VxAvatar = forwardRef<HTMLSpanElement, VxAvatarProps>(function VxAvatar(
  { name, src, size = 32, decorative, className, ...rest },
  ref,
) {
  return (
    <span
      ref={ref}
      {...rest}
      role={!src && !decorative ? 'img' : undefined}
      aria-label={!src && !decorative ? name : undefined}
      aria-hidden={decorative ? true : undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-vx-full bg-vx-accent-soft text-vx-ink font-semibold text-vx-label',
        SIZE_CLASS[size],
        className,
      )}
    >
      {src ? (
        <img
          src={src}
          alt={decorative ? '' : name}
          aria-hidden={decorative ? true : undefined}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : (
        initialsFor(name)
      )}
    </span>
  );
});
