'use client';

import type { Block } from '@/lib/miniProgram/blocks';
import { useRuntime } from '@/lib/miniProgram/runtime';

/** RuntimeProvider owns sequential execution; this shared view exposes its state. */
export default function PluginTransformRunner(_props: { blocks: Block[] }) {
  const runtime = useRuntime();
  if (runtime.error) return <p role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">Program stopped: {runtime.error}</p>;
  if (runtime.busy) return <p role="status" className="mb-4 text-sm text-gray-500">Updating results…</p>;
  return null;
}
