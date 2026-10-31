import {createHash} from 'crypto';
import {z} from 'zod';
import JSZip from 'jszip';
import {AppError} from '../../core/errors/AppError';
import {assertCapability} from '../../core/capabilities';
import type {RequestContext} from '../../core/auth/request-context';
import {ownedProcess,parseSourceInput} from './processes.sources';
import {processAssetsService,prepareProcessAsset} from './processes.assets';
import {processTemplatesService} from './processes.templates';
import {processTemplateRepository as repository} from './processes.templates.repository';
import {fillTemplate} from './processes.template-adapters';
import {templateUnits,validateTemplateInputs} from './processes.template-data';
import {fingerprint} from './processes.fingerprint';
import type {ProcessProposal} from './processes.contract';
import type {TemplateDatasets} from './processes.template-contract';
import {templateText} from './processes.template-values';

const RenderSchema=z.object({kind:z.enum(['run','job']),snapshotId:z.string().uuid(),outputId:z.string().min(1).max(80),mapId:z.string().uuid().optional(),preview:z.boolean().default(false)}).strict();
const xml=(text:string)=>text.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]!));
function column(index:number):string {let name='';for(let n=index+1;n;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;return name;}
export async function renderTabular(output:ProcessProposal['outputs'][number],datasets:TemplateDatasets):Promise<Buffer> {
  const rows=datasets[output.source];if(!rows||rows.length>2000)throw new AppError(400,'Manjka shranjeni nabor izvoza.');
  const data=[output.columns.map(field=>field.label),...rows.map(row=>output.columns.map(field=>{if(!Object.hasOwn(row,field.key)||row[field.key]===null||row[field.key]===undefined)throw new AppError(400,'Manjka izvozna vrednost.');return row[field.key];}))];
  for(const row of data)for(const value of row)templateText(String(value));
  if(output.format==='csv')return Buffer.from('\ufeff'+data.map(row=>row.map(value=>{const text=String(value);return `"${(typeof value==='string'&&/^\s*[=+@\-\t\r]/.test(text)?"'":'')+text.replace(/"/g,'""')}"`;}).join(';')).join('\r\n'));
  const zip=new JSZip();
  zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  zip.file('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Results" sheetId="1" r:id="rId1"/></sheets></workbook>');
  zip.file('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  zip.file('xl/worksheets/sheet1.xml',`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${column(Math.max(0,output.columns.length-1))}${data.length}"/><sheetData>${data.map((row,r)=>`<row r="${r+1}">${row.map((value,c)=>{const ref=`${column(c)}${r+1}`;if(typeof value==='number'){if(!Number.isFinite(value))throw new AppError(400,'Neveljavno število.');return `<c r="${ref}" t="n"><v>${value}</v></c>`;}if(typeof value==='boolean')return `<c r="${ref}" t="b"><v>${value?1:0}</v></c>`;return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(String(value))}</t></is></c>`;}).join('')}</row>`).join('')}</sheetData></worksheet>`);
  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
export const processArtifactsService={
  async list(ctx:RequestContext,process:string) {const {company,user}=await ownedProcess(ctx,process);return repository.renders({company,user,process});},
  async render(ctx:RequestContext,process:string,body:unknown) {
    assertCapability(ctx,'workflow.run');const {company,user}=await ownedProcess(ctx,process),owner={company,user,process},input=parseSourceInput(RenderSchema,body);
    if(input.preview)assertCapability(ctx,'workflow.build');
    const snapshot=await repository.snapshot(owner,input.kind,input.snapshotId),map=input.mapId?await processTemplatesService.require(owner,input.mapId,!input.preview):null;
    const output=snapshot.definition.outputs.find(output=>output.id===input.outputId);
    if(!output)throw new AppError(400,'Izhod ni del shranjene različice procesa.');
    if(!input.preview&&(('templateMapId'in output?output.templateMapId:undefined)??null)!==(map?.id??null))throw new AppError(400,'Izhod potrebuje točno potrjeno preslikavo shranjene različice.');
    if(map)validateTemplateInputs(map.definition,snapshot.definition);
    const identity=fingerprint({kind:input.kind,snapshot:input.snapshotId,output:input.outputId,map:map?.id??null,preview:input.preview});
    const existing=await repository.readyRender(owner,identity);if(existing)return existing;
    const control=input.kind==='job'&&!input.preview?await repository.publicationControl(owner,input.snapshotId):null;
    const manifest={...snapshot.provenance,publicationControlRevision:control?.control_revision??null,outputId:input.outputId,definitionHash:fingerprint(snapshot.definition),dataHash:fingerprint(snapshot.results),catalogs:snapshot.catalogs,mapId:map?.id??null,mapHash:map?.fingerprint??null,templateHash:map?.definition.assetHash??null};
    const reserved=await repository.reserve(owner,identity,map?.id??null,input.kind,input.snapshotId,input.outputId,input.preview,manifest);
    if(!reserved.token)return reserved.render;
    try {
      let bytes:Buffer,extension:string;
      if(map) {const original=await processAssetsService.download(ctx,process,map.definition.assetId);if(original.content_hash!==map.definition.assetHash)throw new AppError(409,'Predloga se ne ujema s potrjenim odtisom.');bytes=await fillTemplate(original.original,map.definition,snapshot.results,templateUnits(snapshot.definition,snapshot.catalogs));extension=map.definition.format;}
      else {if(output.format!=='csv'&&output.format!=='xlsx')throw new AppError(400,'Izberite potrjeno izvirno predlogo.');bytes=await renderTabular(output,snapshot.results);extension=output.format;}
      const name=`${input.preview?'preview':'output'}-${input.outputId.replace(/[^A-Za-z0-9_-]/g,'_')}.${extension}`,file=prepareProcessAsset(name,bytes);
      file.hash=createHash('sha256').update(bytes).digest('hex');
      return await repository.complete(owner,reserved.render.id,reserved.token,file);
    } catch(error) {const message=error instanceof AppError?error.message:'Izvoza ni mogoče ustvariti. Shranjeni izračun je ohranjen.';await repository.fail(owner,reserved.render.id,reserved.token,message);throw new AppError(error instanceof AppError?error.status:400,message);}
  },
  async reconcile(ctx:RequestContext,process:string,publication:string):Promise<void> {
    const {company,user}=await ownedProcess(ctx,process),owner={company,user,process};
    for(const intent of await repository.outputWork(owner,publication))try {
      const rendered=await this.render(ctx,process,{kind:'job',snapshotId:intent.job_id,outputId:intent.output_id,mapId:intent.definition.templateMapId,preview:false});
      await repository.outputResult(owner,intent.id,rendered.status==='ready'?rendered.asset_id:null,null,rendered.status!=='ready');
    }catch(error) {await repository.outputResult(owner,intent.id,null,error instanceof AppError?error.message:'Izvoz potrebuje ponovitev.',error instanceof AppError&&[409,503].includes(error.status));}
  },
};
