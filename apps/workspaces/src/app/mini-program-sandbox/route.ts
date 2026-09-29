import { SANDBOX_WORKER_SOURCE } from '../../lib/miniProgram/plugins/sandbox';

export function GET(): Response {
  return new Response(SANDBOX_WORKER_SOURCE, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-eval'; connect-src 'none'; worker-src 'none'; object-src 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    },
  });
}
