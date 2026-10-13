import React from 'react';

interface ComingSoonBadgeProps {
  className?: string;
}

export function ComingSoonBadge({ className = '' }: ComingSoonBadgeProps) {
  return (
    <span
      className={`inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-md bg-gray-100/80 dark:bg-slate-800 text-gray-500 dark:text-gray-400 border border-gray-200/70 dark:border-slate-700/80 select-none ${className}`}
    >
      Planned
    </span>
  );
}

export default ComingSoonBadge;
