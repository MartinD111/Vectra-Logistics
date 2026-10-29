import { z } from 'zod';
import type { SourceConnection } from './processes.contract';
import { boundedResponse, SourceAdapterError, type SourceEnvelope, type SourcePage } from './processes.source-adapters';

type OutlookConfiguration = Extract<SourceConnection,{kind:'outlook'}>;
const ORIGIN = 'https://graph.microsoft.com';
const id = z.string().min(1).max(500);
const pageSchema = z.object({value:z.array(z.object({id,'@removed':z.unknown().optional()}).passthrough()).max(25),'@odata.nextLink':z.string().max(16000).optional(),'@odata.deltaLink':z.string().max(16000).optional()});
const messageSchema = z.object({id,subject:z.string().max(2000),body:z.object({contentType:z.literal('text'),content:z.string().max(20000)}),receivedDateTime:z.iso.datetime(),hasAttachments:z.boolean()});
const attachmentsSchema = z.object({value:z.array(z.object({id,name:z.string().min(1).max(240),size:z.number().int().nonnegative().max(10*1024*1024),'@odata.type':z.literal('#microsoft.graph.fileAttachment')}).passthrough()).max(6),'@odata.nextLink':z.string().optional()});
export function outlookInitialCursor(config: OutlookConfiguration): string {
  const url = new URL(`${ORIGIN}/v1.0/me/mailFolders/${encodeURIComponent(config.folder)}/messages/delta`);
  url.searchParams.set('$select','id');url.searchParams.set('$top','25');url.searchParams.set('$filter',`receivedDateTime ge ${config.firstSyncAfter}`);
  return url.toString();
}
function cursorFolder(value:string):{url:URL;folder:string} {
  let url: URL;
  try { url = new URL(value); } catch { throw new SourceAdapterError('Nadaljevalni naslov pošte ni veljaven.','unsupported'); }
  const path=url.pathname.match(/^\/v1\.0\/me\/mailfolders(?:\/([^/]+)|\('([^']+)'\))\/messages\/delta$/i);
  if (value.length > 16000 || url.origin !== ORIGIN || url.username || url.password || url.hash || !path) throw new SourceAdapterError('Nadaljevalni naslov pošte ni dovoljen.','unsupported');
  try {return {url,folder:decodeURIComponent(path[1]??path[2])};}catch {throw new SourceAdapterError('Nadaljevalni naslov pošte ni veljaven.','unsupported');}
}
export function validateOutlookCursor(value: string, config: OutlookConfiguration, resolvedFolder?:string): string {
  const parsed=cursorFolder(value);
  if(parsed.folder!==config.folder && parsed.folder!==resolvedFolder) throw new SourceAdapterError('Nadaljevalni naslov ne pripada izbrani poštni mapi.','unsupported');
  return parsed.url.toString();
}
async function graph(url: string, token: string, fetcher: typeof fetch, limit = 1024*1024): Promise<Buffer> {
  let response: Response;
  try { response = await fetcher(url,{headers:{Authorization:`Bearer ${token}`,Prefer:'IdType="ImmutableId", outlook.body-content-type="text", odata.maxpagesize=25'},redirect:'error',signal:AbortSignal.timeout(8000)}); }
  catch { throw new SourceAdapterError('Povezava s pošto trenutno ni dosegljiva.','inaccessible'); }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403) throw new SourceAdapterError('Ponovno povežite pošto in potrdite dovoljenje Mail.Read.','needs_connection');
    if (response.status === 410) throw new SourceAdapterError('Poštni kazalec je potekel; naslednji pregled ponovno uporabi izbrani časovni obseg.','inaccessible',1,true);
    if (response.status === 404 || response.status === 415) throw new SourceAdapterError('Sporočilo ali format priponke ni več dosegljiv v podprti obliki.','unsupported');
    const retry = response.headers.get('retry-after');
    const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : retry ? Math.ceil((Date.parse(retry)-Date.now())/1000) : 60;
    throw new SourceAdapterError(response.status === 429 ? 'Poštni vir omejuje hitrost; ponovni pregled je odložen.' : 'Poštnega sporočila ali priponke ni mogoče prebrati.','inaccessible',Math.min(3600,Math.max(1,Number.isFinite(seconds)?seconds:60)));
  }
  return boundedResponse(response,limit);
}
async function graphJson(url: string, token: string, fetcher: typeof fetch): Promise<unknown> {
  const bytes = await graph(url,token,fetcher);
  try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); }
  catch { throw new SourceAdapterError('Poštni vir ni vrnil veljavnega odgovora.','unsupported'); }
}
export async function probeOutlook(config: OutlookConfiguration, token: string, fetcher: typeof fetch = fetch): Promise<void> {
  const result = z.object({mail:z.string().nullable().optional(),userPrincipalName:z.string().optional()}).safeParse(await graphJson(`${ORIGIN}/v1.0/me?$select=mail,userPrincipalName`,token,fetcher));
  if (!result.success || ![result.data.mail,result.data.userPrincipalName].some(mail=>mail?.toLowerCase()===config.mailbox.toLowerCase())) throw new SourceAdapterError('Povezani račun se ne ujema z izbranim poštnim predalom.','needs_connection');
  // This checks both selected folder access and actual Mail.Read before readiness.
  await graphJson(`${ORIGIN}/v1.0/me/mailFolders/${encodeURIComponent(config.folder)}/messages?$top=1&$select=id,body`,token,fetcher);
}
export async function fetchOutlookPage(config: OutlookConfiguration, token: string, cursor: string | null, fetcher: typeof fetch = fetch): Promise<SourcePage> {
  let resolvedFolder:string|undefined;
  const validate=async(value:string) => {
    const parsed=cursorFolder(value);
    if(parsed.folder!==config.folder && parsed.folder!==resolvedFolder && ['inbox','archive','drafts','sentitems','deleteditems','junkemail'].includes(config.folder.toLowerCase())) {
      const folder=z.object({id}).safeParse(await graphJson(`${ORIGIN}/v1.0/me/mailFolders/${encodeURIComponent(config.folder)}?$select=id`,token,fetcher));
      if(!folder.success) throw new SourceAdapterError('Izbrane poštne mape ni mogoče potrditi.','needs_connection');
      resolvedFolder=folder.data.id;
    }
    return validateOutlookCursor(value,config,resolvedFolder);
  };
  const url = await validate(cursor ?? outlookInitialCursor(config));
  const parsed = pageSchema.safeParse(await graphJson(url,token,fetcher));
  if (!parsed.success) throw new SourceAdapterError('Oblika poštnega seznama ni podprta.','unsupported');
  const next = parsed.data['@odata.nextLink'] ?? parsed.data['@odata.deltaLink'];
  if (!next) throw new SourceAdapterError('Poštni odgovor nima obnovljivega kazalca.','unsupported');
  await validate(next); // Check before fetching attachments or committing anything.
  const envelopes: SourceEnvelope[] = [];
  const deadline=Date.now()+45000;
  for (const item of parsed.data.value) {
    if(Date.now()>deadline) throw new SourceAdapterError('Pregled strani pošte bo nadaljevan ob naslednjem poskusu.','inaccessible');
    if (item['@removed']) { envelopes.push({identity:item.id,subject:'',body:'',receivedAt:config.firstSyncAfter,attachments:[],deleted:true});continue; }
    let envelope:SourceEnvelope={identity:item.id,subject:'',body:'',receivedAt:config.firstSyncAfter,attachments:[]};
    try {
    const base = `${ORIGIN}/v1.0/me/messages/${encodeURIComponent(item.id)}`;
    const message = messageSchema.safeParse(await graphJson(`${base}?$select=id,subject,body,receivedDateTime,hasAttachments`,token,fetcher));
    if (!message.success || message.data.id !== item.id) throw new SourceAdapterError('Celotno besedilo sporočila ni na voljo v podprti obliki.','unsupported');
    if (Date.parse(message.data.receivedDateTime) < Date.parse(config.firstSyncAfter)) continue;
    envelope = {identity:item.id,subject:message.data.subject,body:message.data.body.content,receivedAt:message.data.receivedDateTime,attachments:[]};
    if (message.data.hasAttachments) {
      const attachments = attachmentsSchema.safeParse(await graphJson(`${base}/attachments?$select=id,name,size`,token,fetcher));
      if (!attachments.success || attachments.data['@odata.nextLink']) throw new SourceAdapterError('Priponke presegajo dovoljene meje ali potrebujejo drug adapter.','unsupported');
      let total = 0;
      for (const attachment of attachments.data.value) {
        const bytes = await graph(`${base}/attachments/${encodeURIComponent(attachment.id)}/$value`,token,fetcher,10*1024*1024);
        total += bytes.length;
        if (bytes.length !== attachment.size || total > 20*1024*1024) throw new SourceAdapterError('Velikost priponk se ne ujema ali presega dovoljene meje.','unsupported');
        envelope.attachments.push({name:attachment.name,bytes});
      }
    }
    envelopes.push(envelope);
    } catch(failure) {
      if(failure instanceof SourceAdapterError && failure.state==='unsupported') {envelopes.push({...envelope,error:failure.message});continue;}
      throw failure;
    }
  }
  return {envelopes,cursor:next};
}
