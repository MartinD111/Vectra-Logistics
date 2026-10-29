import {Worker,isMainThread,parentPort,workerData} from 'worker_threads';
import {AppError} from '../../core/errors/AppError';
import {RowsSchema} from './processes.contract';
import {TemplateMapSchema,type TemplateMap,type TemplateDatasets,type TemplateUnits,type TemplateInspection} from './processes.template-contract';
import {readOfficePackage,writeOfficePackage} from './processes.template-office';
import {inspectXlsx,fillXlsx} from './processes.template-xlsx';
import {inspectDocx,fillDocx} from './processes.template-docx';
import {inspectPdf,fillPdf} from './processes.template-pdf';

type Input={bytes:Uint8Array;map?:TemplateMap;datasets?:TemplateDatasets;units?:TemplateUnits};
async function work(input:Input):Promise<TemplateInspection|Buffer> {
  const bytes=Buffer.from(input.bytes);if(!bytes.length||bytes.length>10*1024*1024) throw new AppError(400,'Velikost predloge ni podprta.');
  const map=input.map?TemplateMapSchema.parse(input.map):undefined,datasets=input.datasets??{},units=input.units??{};
  if(JSON.stringify({datasets,units}).length>2_000_000) throw new AppError(400,'Podatki dokumenta presegajo 2 MiB.');
  for(const rows of Object.values(datasets)) RowsSchema.parse(rows);
  if(bytes.subarray(0,4).toString()==='%PDF') {
    if(map&&map.format!=='pdf') throw new AppError(400,'Izbrana vrsta predloge se ne ujema z datoteko.');
    return map?fillPdf(bytes,map,datasets,units):inspectPdf(bytes);
  }
  const pkg=readOfficePackage(bytes),xlsx=pkg.parts.has('xl/workbook.xml'),docx=pkg.parts.has('word/document.xml');
  if(xlsx===docx||(map&&map.format!==(xlsx?'xlsx':'docx'))) throw new AppError(400,'Vrsta predloge ni podprta ali je dvoumna.');
  if(!map) return xlsx?inspectXlsx(pkg):inspectDocx(pkg);
  if(xlsx) fillXlsx(pkg,map,datasets,units);else fillDocx(pkg,map,datasets,units);
  return writeOfficePackage(pkg);
}
let active=0;
async function bounded(input:Input):Promise<TemplateInspection|Buffer> {
  if(active>=2) throw new AppError(503,'Obdelovalnik predlog je zaseden. Poskusite znova.');active++;
  return new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:input,execArgv:__filename.endsWith('.ts')?['--require','ts-node/register/transpile-only']:[],resourceLimits:{maxOldGenerationSizeMb:256,maxYoungGenerationSizeMb:16,stackSizeMb:4}});
    let done=false;
    const finish=(error:Error|null,value?:TemplateInspection|Uint8Array)=>{if(done)return;done=true;active--;clearTimeout(timer);void worker.terminate();if(error)reject(error);else resolve(value instanceof Uint8Array?Buffer.from(value):value!);};
    const timer=setTimeout(()=>finish(new AppError(400,'Predloga je presegla časovno omejitev obdelave.')),10000);
    worker.once('message',(message:{ok:boolean;value?:TemplateInspection|Uint8Array;error?:string})=>finish(message.ok?null:new AppError(400,message.error??'Predloge ni mogoče obdelati.'),message.value));
    worker.once('error',()=>finish(new AppError(400,'Predloge ni mogoče varno obdelati.')));
    worker.once('exit',()=>{if(!done)finish(new AppError(400,'Obdelovalnik predlog se je ustavil.'));});
  });
}
export async function inspectTemplate(bytes:Buffer):Promise<TemplateInspection> {return bounded({bytes}) as Promise<TemplateInspection>;}
export async function fillTemplate(bytes:Buffer,map:TemplateMap,datasets:TemplateDatasets,units:TemplateUnits={}):Promise<Buffer> {return bounded({bytes,map,datasets,units}) as Promise<Buffer>;}
if(!isMainThread) void work(workerData as Input).then(value=>parentPort!.postMessage({ok:true,value})).catch((error:unknown)=>parentPort!.postMessage({ok:false,error:error instanceof AppError?error.message:'Predloga je poškodovana ali ima nepodprto strukturo.'}));
