import { createHash } from 'crypto';
import { AppError } from '../../core/errors/AppError';

export type SourceProbeState = 'ready' | 'needs_connection' | 'needs_mapping' | 'inaccessible' | 'unsupported';
export interface SourceEnvelope {
  identity: string; subject: string; body: string; receivedAt: string;
  attachments: { name: string; bytes: Buffer }[];
  original?: {name:string;bytes:Buffer}; timestampBasis?: 'message-received'|'file-modified';
  deleted?: boolean; error?: string;
}
export interface SourcePage { envelopes: SourceEnvelope[]; cursor: string | null; scanState?: Record<string,{size:number;mtime:number;processed?:boolean;hash?:string}> }
export class SourceAdapterError extends AppError {
  constructor(message: string, public readonly state: SourceProbeState, public readonly retryAfter = 60, public readonly resetCursor = false) {
    super(502,message);
    Object.setPrototypeOf(this,new.target.prototype);
  }
}
export function sourceContentHash(envelope: SourceEnvelope): string {
  return createHash('sha256').update(JSON.stringify({subject:envelope.subject,body:envelope.body,receivedAt:envelope.original?null:envelope.receivedAt,deleted:!!envelope.deleted,error:envelope.error ?? null,
    original:envelope.original ? createHash('sha256').update(envelope.original.bytes).digest('hex') : null,timestampBasis:envelope.timestampBasis ?? 'message-received',
    attachments:envelope.attachments.map(attachment=>({name:attachment.name,hash:createHash('sha256').update(attachment.bytes).digest('hex')})).sort((a,b)=>a.name.localeCompare(b.name)||a.hash.localeCompare(b.hash))})).digest('hex');
}
export async function boundedResponse(response: Response, maxBytes: number): Promise<Buffer> {
  if (Number(response.headers.get('content-length') ?? 0) > maxBytes) { await response.body?.cancel(); throw new SourceAdapterError('Odgovor vira presega dovoljeno velikost.','unsupported'); }
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();if (part.done) break;
      size += part.value.length;
      if (size > maxBytes) { await reader.cancel();throw new SourceAdapterError('Odgovor vira presega dovoljeno velikost.','unsupported'); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
