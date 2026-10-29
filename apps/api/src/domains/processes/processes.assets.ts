import { createHash } from 'crypto';
import { z } from 'zod';
import { AppError } from '../../core/errors/AppError';
import type { RequestContext } from '../../core/auth/request-context';
import { ownedProcess, parseSourceInput } from './processes.sources';
import { processesRepository as repository } from './processes.repository';
import { MappingPreviewSchema } from './processes.contract';
import { decodeSourceText, previewSourceMapping } from './processes.mapping';

export const MAX_ASSET_BYTES = 10 * 1024 * 1024;
export function prepareProcessAsset(name: string, bytes: Buffer) {
  if (!name.trim() || name.length > 240 || /[\\/:\u0000-\u001f\u007f]/u.test(name) || name.includes('..') || name.startsWith('.')) throw new AppError(400, 'Ime datoteke ni veljavno.');
  if (!bytes.length || bytes.length > MAX_ASSET_BYTES) throw new AppError(400, 'Dovoljena velikost datoteke je od 1 bajta do 10 MiB.');
  let mediaType = 'application/octet-stream';
  if (bytes.subarray(0,4).toString() === '%PDF') mediaType = 'application/pdf';
  else if (bytes.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex'))) mediaType = 'application/vnd.ms-outlook';
  else if (bytes.subarray(0,2).toString() === 'PK') mediaType = 'application/zip';
  else if (!bytes.some(byte => byte < 32 && ![9,10,13].includes(byte))) mediaType = 'text/plain';
  return {name,bytes,mediaType,hash:createHash('sha256').update(bytes).digest('hex')};
}
export const processAssetsService = {
  async upload(ctx: RequestContext, process: string, files: {name:string;bytes:Buffer}[]) {
    const {company,user} = await ownedProcess(ctx,process,true);
    if (!files.length || files.length > 6) throw new AppError(400, 'Priložite od 1 do 6 datotek.');
    return repository.assets(company,user,process,files.map(file => prepareProcessAsset(file.name,file.bytes)));
  },
  async download(ctx: RequestContext, process: string, asset: string) {
    const {company,user} = await ownedProcess(ctx,process);
    parseSourceInput(z.string().uuid(),asset);
    const saved = await repository.asset(company,user,process,asset);
    if (!saved) throw new AppError(404, 'Datoteka ni najdena.');
    if (saved.byte_size !== saved.original.length || createHash('sha256').update(saved.original).digest('hex') !== saved.content_hash) throw new AppError(500, 'Celovitosti datoteke ni mogoče potrditi.');
    return saved;
  },
  async excerpt(ctx: RequestContext, process: string, asset: string) {
    const saved = await this.download(ctx,process,asset);
    if (saved.media_type !== 'text/plain') throw new AppError(400, 'Za pregled te binarne datoteke je potreben ustrezen adapter.');
    return {assetId:saved.id,name:saved.name,text:decodeSourceText(saved.original,'utf-8').slice(0,6000),contentHash:saved.content_hash};
  },
  async preview(ctx: RequestContext, process: string, body: unknown) {
    const {company,user} = await ownedProcess(ctx,process,true);
    const input = parseSourceInput(MappingPreviewSchema,body);
    const mapping = await repository.mapping(company,user,process,input.mappingId);
    if (!mapping) throw new AppError(404, 'Preslikava ni najdena.');
    const asset = await this.download(ctx,process,input.assetId);
    const preview = previewSourceMapping(mapping.definition,asset.original,{identity:input.messageIdentity,subject:input.subject,body:input.body,receivedAt:input.receivedAt},asset.id);
    return {...preview,mappingId:mapping.id,mappingRevision:mapping.revision};
  },
};
