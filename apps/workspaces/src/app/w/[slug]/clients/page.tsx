import { ClientsWorkspace } from '@/components/crm/ClientsWorkspace';

export default async function ClientsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="workspace-dashboard mx-auto w-full max-w-7xl px-4 py-6 lg:px-8">
      <ClientsWorkspace slug={slug} />
    </div>
  );
}
