import { randomUUID } from 'crypto';
import { z } from 'zod';
import { assertCapability } from '../../core/capabilities';
import {buildRequestContext,type RequestContext} from '../../core/auth/request-context';
import { AppError } from '../../core/errors/AppError';
import { outlookService } from '../outlook/outlook.service';
import { ownedProcess, parseSourceInput } from './processes.sources';
import { processSourceRepository as repository,type IntakePublication } from './processes.source-repository';
import { probeOutlook, fetchOutlookPage } from './processes.outlook';
import { SourceAdapterError, type SourceProbeState } from './processes.source-adapters';
import { configuredFolderRoots, resolveSourceFolder, fetchFolderPage, type FolderRoots } from './processes.folder';
import { ConnectionSchema } from './processes.contract';

export class ProcessSourceAdapters {
  constructor(private readonly fetcher:typeof fetch = fetch,
    private readonly tokenFor = outlookService.getIncomingAccessToken.bind(outlookService), private readonly roots:()=>FolderRoots = configuredFolderRoots) {}
  async probe(ctx:RequestContext,process:string,connectionId:string):Promise<{state:SourceProbeState;message:string}> {
    const {company,user} = await ownedProcess(ctx,process,true);
    const member=await repository.member(company,user);
    if(!member) throw new AppError(403,'Članstvo lastnika vira ni več veljavno.');
    const current=buildRequestContext(member,'process-source-probe');assertCapability(current,'workflow.build');
    parseSourceInput(z.string().uuid(),connectionId);
    const connection = await repository.connection({company,user,process},connectionId);
    if (!connection) throw new AppError(404,'Povezava ni najdena.');
    try {
      if (!ConnectionSchema.safeParse(connection.configuration).success) throw new SourceAdapterError('Dopolnite izbrani vir, časovni obseg in pravila identitete.','needs_mapping');
      if (connection.configuration.kind === 'folder') {
        await resolveSourceFolder(connection.configuration,{company,user},this.roots());
        return {state:'ready',message:'Dovoljena strežniška mapa je dosegljiva. Obdelava še ni objavljena.'};
      }
      assertCapability(current,'integration.admin');
      const token = await this.tokenFor(company,connection.configuration.mailbox);
      if (!token) throw new SourceAdapterError('Povežite pravi poštni račun z dovoljenjem Mail.Read.','needs_connection');
      await probeOutlook(connection.configuration,token,this.fetcher);
      return {state:'ready',message:'Izbrani poštni vir je dosegljiv. Obdelava še ni objavljena.'};
    } catch (failure) {
      if (failure instanceof SourceAdapterError) return {state:failure.state,message:failure.message};
      if (failure instanceof AppError) throw failure;
      return {state:'inaccessible',message:'Vira trenutno ni mogoče preveriti.'};
    }
  }
  /** Internal delivery seam; only published workers call this (no public poll API). */
  async poll(ctx:RequestContext,process:string,bindingId:string,publication?:IntakePublication):Promise<{state:SourceProbeState;inserted:number}> {
    assertCapability(ctx,'workflow.run');
    const {company,user} = await ownedProcess(ctx,process);
    const member=await repository.member(company,user);
    if(!member) throw new AppError(403,'Članstvo lastnika vira ni več veljavno.');
    const current=buildRequestContext(member,'process-source-poll');assertCapability(current,'workflow.run');
    parseSourceInput(z.string().uuid(),bindingId);
    const owner = {company,user,process}, binding = await repository.binding(owner,bindingId);
    if (!binding) throw new AppError(404,'Vezava vira ni najdena.');
    if(publication&&!await repository.permitted(owner,bindingId,publication)) return {state:'inaccessible',inserted:0};
    if (binding.configuration.kind==='outlook') assertCapability(current,'integration.admin');
    const claim = await repository.claim(owner,bindingId,randomUUID());
    if (!claim) return {state:'inaccessible',inserted:0};
    try {
      if (!ConnectionSchema.safeParse(binding.configuration).success) throw new SourceAdapterError('Dopolnite izbrani vir, časovni obseg in pravila identitete.','needs_mapping');
      const page = binding.configuration.kind === 'folder'
        ? await fetchFolderPage(binding.configuration,owner,claim.scan_state,this.roots(),Date.now(),undefined,claim.cursor)
        : await (async () => {
          const config=binding.configuration;
          if(config.kind!=='outlook') throw new Error('Invalid adapter');
          const token=await this.tokenFor(company,config.mailbox);
          if(!token) throw new SourceAdapterError('Poštni račun potrebuje veljavno povezavo Mail.Read.','needs_connection');
          return fetchOutlookPage(config,token,claim.cursor,this.fetcher);
        })();
      return {state:'ready',inserted:await repository.commit(owner,binding,claim,page,publication)};
    } catch (failure) {
      const error = failure instanceof SourceAdapterError ? failure : new SourceAdapterError('Pregled vira ni uspel; potrjeni kazalec je ohranjen.','inaccessible');
      await repository.failed(owner,bindingId,claim,error.state,error.message,error.retryAfter,error.resetCursor);
      return {state:error.state,inserted:0};
    }
  }
}
export const processSourceAdapters = new ProcessSourceAdapters();
