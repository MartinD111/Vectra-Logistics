import { redirect } from 'next/navigation';

export default function PluginsReviewPage({ params }: { params: { slug: string } }) {
  redirect(`/w/${encodeURIComponent(params.slug)}/programs`);
}
