import React from 'react';

interface ComingSoonBadgeProps {
  className?: string;
}

export function ComingSoonBadge({ className = '' }: ComingSoonBadgeProps) {
  return (
    <span
      className={`inline-flex items-center text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-gray-400 border border-gray-200/80 dark:border-slate-700/80 select-none ${className}`}
    >
      Coming Soon
    </span>
  );
}

export default ComingSoonBadge;
