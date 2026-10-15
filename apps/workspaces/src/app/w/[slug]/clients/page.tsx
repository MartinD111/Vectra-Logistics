import { ClientsWorkspace } from '@/components/crm/ClientsWorkspace';

export default function ClientsPage({ params }: { params: { slug: string } }) {
  return (
    <main className="workspace-dashboard mx-auto w-full max-w-7xl px-4 py-6 lg:px-8">
      <ClientsWorkspace slug={params.slug} />
    </main>
  );
}
