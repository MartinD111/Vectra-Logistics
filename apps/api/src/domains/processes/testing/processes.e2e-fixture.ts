import {randomUUID} from 'crypto';
import {mkdtemp,writeFile,utimes,rm} from 'fs/promises';
import path from 'path';
import os from 'os';
import bcrypt from 'bcrypt';
import * as CFB from 'cfb';
import {db} from '../../../core/db';
import {buildRequestContext} from '../../../core/auth/request-context';
import {processesRepository as designs} from '../processes.repository';
import {processSourcesService as sources} from '../processes.sources';
import {processAssetsService as assets} from '../processes.assets';
import {processTemplatesService as templates} from '../processes.templates';
import {xlsxFixture,baseMap} from '../processes.template-fixtures';
import type {ProcessProposal,SourceMapping} from '../processes.contract';

export function assertIsolatedProcessDatabase():void {
  const url=new URL(process.env.DATABASE_URL??'postgres://invalid');
  if(url.pathname!=='/vectra_test'||!['localhost','127.0.0.1'].includes(url.hostname))throw new Error('Process fixture requires the local isolated vectra_test database.');
}
export function syntheticMsg(id='000777',location='Ljubljana'):Buffer {
  const file=CFB.utils.cfb_new(),add=(name:string,bytes:Buffer)=>CFB.utils.cfb_add(file,name,bytes),text=(name:string,value:string)=>add(name,Buffer.from(value+'\0','utf16le'));
  const props=Buffer.alloc(48);props.writeUInt32LE(0x0e060040,32);props.writeUInt32LE(6,36);props.writeBigUInt64LE((BigInt(Date.parse('2026-10-28T10:00:00Z'))+11644473600000n)*10000n,40);add('__properties_version1.0',props);
  text('__substg1.0_0037001F','Synthetic arrival');text('__substg1.0_1000001F',`Location: ${location}`);text('__substg1.0_1035001F',`<${id}@process-qa.invalid>`);
  const prefix='__attach_version1.0_#00000000/',attachment=Buffer.alloc(24);attachment.writeUInt32LE(0x37050003,8);attachment.writeUInt32LE(1,16);add(prefix+'__properties_version1.0',attachment);text(prefix+'__substg1.0_3707001F','rows.txt');add(prefix+'__substg1.0_37010102',Buffer.from(`ID;TYPE\r\n${id};A\r\n`));
  return Buffer.from(CFB.write(file,{type:'buffer',fileType:'cfb'}));
}
export async function createProcessFixture() {
  assertIsolatedProcessDatabase();
  const company=randomUUID(),user=randomUUID(),sibling=randomUUID(),foreignCompany=randomUUID(),foreign=randomUUID(),email=`${user}@process-qa.invalid`,password=`Fixture-${randomUUID()}`,directory=await mkdtemp(path.join(os.tmpdir(),'vectra-process-e2e-'));
  await writeFile(path.join(directory,'fixture-owner.json'),JSON.stringify({database:'vectra_test',company,user,sibling,foreignCompany,foreign}));
  const ctx=buildRequestContext({id:user,company_id:company,role:'admin',is_verified:true},'isolated-process-fixture');
  const cleanup=async()=>{
    await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[user,sibling,foreign]]);await db.query('DELETE FROM companies WHERE id=ANY($1::uuid[])',[[company,foreignCompany]]);
    const resolved=path.resolve(directory),base=path.resolve(os.tmpdir());if(path.dirname(resolved)!==base||!path.basename(resolved).startsWith('vectra-process-e2e-'))throw new Error('Refusing fixture cleanup outside owned temp directory.');await rm(resolved,{recursive:true,force:true});
  };
  try {
    await db.query("INSERT INTO companies(id,name) VALUES($1,'Process QA synthetic'),($2,'Foreign synthetic')",[company,foreignCompany]);
    const hash=await bcrypt.hash(password,4);for(const [id,tenant]of[[user,company],[sibling,company],[foreign,foreignCompany]])await db.query("INSERT INTO users(id,company_id,email,password_hash,first_name,last_name,role,is_verified) VALUES($1,$2,$3,$4,'Synthetic','QA','admin',true)",[id,tenant,`${id}@process-qa.invalid`,hash]);
    const process=await designs.create(company,user);
    const proposal:ProcessProposal={name:'Preizkus avtomatizacije · sintetični podatki',summary:'Ločen preizkus: iz MSG preberi identifikator in tip, dodaj potrjeno taro ter prikaži pregled in izpolnjeno izvirno predlogo.',confirmed:['Samo sintetični testni podatki.','Šifrant vsebuje potrjeno taro v kg; dokument jo pretvori v t.'],questions:[],assumptions:[],missingCapabilities:[],sources:[{id:'arrivals',name:'Vhodni MSG',kind:'folder',description:'Izključno testna mapa z izmišljenimi sporočili.',fields:['ID','TYPE','Location']},{id:'catalog',name:'Testni šifrant tar',kind:'upload',description:'Izmišljene vrednosti za preverjanje.',fields:['TYPE','TARA']}],steps:[{id:'weighted',kind:'lookup',label:'Dodaj potrjeno taro po tipu',source:'arrivals',reference:'catalog',leftKey:'TYPE',rightKey:'TYPE',normalization:'exact',columns:[{from:'TARA',into:'TARA'}],unmatched:'error',statusColumn:'match'}],views:[{id:'table',name:'Shranjeni prejemi',kind:'table',source:'weighted',columns:['ID','TYPE','Location','TARA']},{id:'count',name:'Število zapisov',kind:'count',source:'weighted',columns:[]}],outputs:[{id:'evidence',name:'Izvirni testni dokument',source:'weighted',format:'xlsx',columns:[{key:'ID',label:'ID'},{key:'TARA',label:'Tara'}]}]};
    await designs.save(company,user,process.id,0,[],proposal);
    const definition:SourceMapping={schemaVersion:1,encoding:'utf-8',layout:{kind:'delimited',delimiter:';',header:true,columns:['ID','TYPE']},fields:[{field:'ID',required:true,trim:true,conversion:'text',source:{kind:'column',column:'ID'}},{field:'TYPE',required:true,trim:true,conversion:'text',source:{kind:'column',column:'TYPE'}},{field:'Location',required:true,trim:true,conversion:'text',source:{kind:'body',prefix:'Location: '}}],identity:{fields:['ID'],correction:'revision'}};
    const mapping=await sources.mapping(ctx,process.id,{sourceKey:'arrivals',definition});
    const connection=await sources.connection(ctx,process.id,{kind:'folder',rootAlias:'qa-inbox',relativePath:'',firstSyncAfter:'2026-10-01T00:00:00Z',backfill:'since-cutoff',identityPolicy:'file-path',timeBasis:'message-received',messageEncoding:'unicode-only'});
    const binding=await sources.binding(ctx,process.id,{sourceKey:'arrivals',kind:'folder',connectionId:connection.id,mappingId:mapping.id});
    const catalog=await sources.catalog(ctx,process.id,{schemaVersion:1,name:'Potrjena sintetična tara',sourceKey:'catalog',keyColumn:'TYPE',weights:[{column:'TARA',meaning:'Tara praznega testnega vagona',unit:'kg'}],rows:[{TYPE:'A',TARA:29900}]});
    const original=await xlsxFixture(),[asset]=await assets.upload(ctx,process.id,[{name:'Synthetic-original.xlsx',bytes:original}]);
    const mapDefinition=baseMap(original);mapDefinition.assetId=asset.id;mapDefinition.name='Sintetični izvirnik';mapDefinition.fields=[{destination:{kind:'field',id:'xlsx:rId1:A2'},input:{kind:'dataset',dataset:'weighted',row:0,expression:{column:'ID'}},format:{type:'text',required:true}},{destination:{kind:'field',id:'xlsx:rId1:B2'},input:{kind:'dataset',dataset:'weighted',row:0,expression:{column:'TARA'}},format:{type:'number',required:true,fromUnit:'kg',toUnit:'t',decimals:3,rounding:'half-up'}}];
    const map=await templates.create(ctx,process.id,mapDefinition);await templates.preview(ctx,process.id,map.id,{revision:1,inputs:{arrivals:[{ID:'000000',TYPE:'A',Location:'Test'}]},catalogs:{catalog:catalog.id}});await templates.approve(ctx,process.id,map.id,{fingerprint:map.fingerprint});
    proposal.outputs=[{id:'evidence',name:'Izvirni testni dokument',source:'weighted',format:'template',templateMapId:map.id,columns:[]}];proposal.automation={schemaVersion:1,bindings:[{kind:'receipt',sourceId:'arrivals',bindingId:binding.id},{kind:'catalog',sourceId:'catalog',catalogId:catalog.id}],assembly:{mode:'single'}};
    await designs.save(company,user,process.id,1,[{role:'user',text:'Preveri celoten opisani proces na sintetičnih podatkih.'},{role:'assistant',text:proposal.summary}],proposal);
    const second=await designs.create(company,user);await designs.save(company,user,second.id,0,[],{...proposal,name:'Drug neobjavljen preizkus',automation:undefined});
    const message=syntheticMsg();await writeFile(path.join(directory,'arrival.msg'),message);const past=new Date(Date.now()-10000);await utimes(path.join(directory,'arrival.msg'),past,past);
    const roots={'qa-inbox':{path:directory,companyId:company,userIds:[user]}};
    return {company,user,sibling,foreignCompany,foreign,email,password,ctx,process:process.id,second:second.id,proposal,mapping,binding,catalog,map,asset,directory,message,roots,cleanup};
  }catch(error){await cleanup();throw error;}
}
