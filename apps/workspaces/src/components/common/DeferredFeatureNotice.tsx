import { ComingSoonBadge } from './ComingSoonBadge';

export function DeferredFeatureNotice({ title }: { title: string }) {
  return (
    <section className="saas-card !p-5 space-y-3" aria-label={title}>
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h3>
      <ComingSoonBadge />
    </section>
  );
}
