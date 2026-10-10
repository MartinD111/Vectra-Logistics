'use client';

import { forwardRef, type CSSProperties, type HTMLAttributes } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import { cn } from './cn';
import { SR_ONLY } from './styles';

export type VxSkeletonShape = 'line' | 'block' | 'circle';

export interface VxSkeletonProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  shape?: VxSkeletonShape;
  width?: string | number;
  height?: string | number;
  /** Adds a visually hidden Loading label. The parent container is responsible for aria-busy. */
  announce?: boolean;
}

const SHAPE_CLASS: Record<VxSkeletonShape, string> = {
  line: 'block h-3 w-full rounded-vx-sm',
  block: 'block h-16 w-full rounded-vx-md',
  circle: 'block h-8 w-8 rounded-vx-full',
};

const SHIMMER =
  'bg-gradient-to-r from-vx-surface-2 via-vx-line to-vx-surface-2 bg-[length:200%_100%] animate-vx-shimmer';

function dimension(value: string | number): string {
  return typeof value === 'number' ? `${value}px` : value;
}

export const VxSkeleton = forwardRef<HTMLSpanElement, VxSkeletonProps>(function VxSkeleton(
  { shape = 'line', width, height, announce, className, style, ...rest },
  ref,
) {
  const { t } = useT();
  const sizing: CSSProperties = {};
  if (width !== undefined) sizing.width = dimension(width);
  if (height !== undefined) sizing.height = dimension(height);
  return (
    <>
      <span
        ref={ref}
        {...rest}
        aria-hidden="true"
        style={{ ...sizing, ...style }}
        className={cn(SHAPE_CLASS[shape], SHIMMER, className)}
      />
      {announce ? <span className={SR_ONLY}>{t('common.loading.label')}</span> : null}
    </>
  );
});
