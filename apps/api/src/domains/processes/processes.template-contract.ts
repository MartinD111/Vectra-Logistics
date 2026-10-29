import {z} from 'zod';
import {safeColumn,validExpression,type Expression} from '../../core/program-runtime/dataOperations';

const key=z.string().min(1).max(80).refine(safeColumn,'Invalid identifier');
const unit=z.enum(['kg','t','g','lb']);
const expr=z.custom<Expression>(validExpression,'Unsupported declarative expression');
const format=z.object({type:z.enum(['text','number','boolean']),required:z.boolean(),decimals:z.number().int().min(0).max(6).optional(),rounding:z.enum(['half-up','half-even']).optional(),fromUnit:unit.optional(),toUnit:unit.optional(),fontSize:z.number().min(6).max(48).optional()}).strict().superRefine((value,ctx)=>{
  if((value.decimals!==undefined)!==(value.rounding!==undefined)||(value.fromUnit!==undefined)!==(value.toUnit!==undefined)||((value.decimals!==undefined||value.fromUnit!==undefined)&&value.type!=='number')) ctx.addIssue({code:'custom',message:'Explicit numeric rounding and both conversion units are required'});
});
export const TemplateMapSchema=z.object({
  schemaVersion:z.literal(1),name:z.string().trim().min(1).max(200),assetId:z.string().uuid(),assetHash:z.string().regex(/^[a-f0-9]{64}$/),format:z.enum(['xlsx','docx','pdf']),
  fields:z.array(z.object({
    destination:z.discriminatedUnion('kind',[
      z.object({kind:z.literal('field'),id:z.string().min(1).max(300)}).strict(),
      z.object({kind:z.literal('pdf-position'),page:z.number().int().min(0).max(49),x:z.number().nonnegative().max(20000),y:z.number().nonnegative().max(20000),width:z.number().positive().max(20000),fontSize:z.number().min(6).max(48)}).strict(),
    ]),
    input:z.discriminatedUnion('kind',[
      z.object({kind:z.literal('literal'),value:z.union([z.string().max(4000),z.number().finite(),z.boolean(),z.null()])}).strict(),
      z.object({kind:z.literal('dataset'),dataset:key,row:z.number().int().min(0).max(1999),expression:expr}).strict(),
    ]),format,
  }).strict()).max(200),
  regions:z.array(z.object({kind:z.enum(['xlsx-rows','docx-row']),id:z.string().min(1).max(300),dataset:key,maxRows:z.number().int().min(1).max(2000),overflow:z.literal('error'),unused:z.literal('clear-mapped'),
    range:z.object({sheetId:z.string().min(1).max(80),firstRow:z.number().int().min(1).max(2000),lastRow:z.number().int().min(1).max(2000)}).strict().optional(),
    fields:z.array(z.object({destination:z.string().min(1).max(300),expression:expr,format}).strict()).min(1).max(80),
  }).strict()).max(10),
}).strict().superRefine((value,ctx)=>{
  if(!value.fields.length&&!value.regions.length) ctx.addIssue({code:'custom',message:'Map at least one destination'});
  const ids=value.fields.map(field=>JSON.stringify(field.destination));
  if(new Set(ids).size!==ids.length||new Set(value.regions.map(region=>region.id)).size!==value.regions.length) ctx.addIssue({code:'custom',message:'Duplicate template destinations'});
  for(const region of value.regions) {
    if((region.kind==='xlsx-rows')!==!!region.range||(region.range&&(region.range.lastRow<region.range.firstRow||region.maxRows>region.range.lastRow-region.range.firstRow+1))||new Set(region.fields.map(field=>field.destination)).size!==region.fields.length) ctx.addIssue({code:'custom',message:'Invalid repeating region'});
  }
});
export type TemplateMap=z.infer<typeof TemplateMapSchema>;
export type TemplateFormat=TemplateMap['fields'][number]['format'];
export interface TemplateField {id:string;label:string;type:'text'|'number'|'boolean'|'unsupported';readonly:boolean;sample?:string}
export interface TemplateInspection {
  format:TemplateMap['format'];fields:TemplateField[];
  regions:{id:string;kind:'docx-row';fields:string[]}[];
  sheets:{id:string;name:string;dimension:string;merges:string[];names:{name:string;reference:string}[];printSettings:string[]}[];
  pages:{width:number;height:number}[];
}
export interface TemplateMapRecord {id:string;revision:number;definition:TemplateMap;fingerprint:string;approved_at:string|null;created_at:string}
export type TemplateDatasets=Record<string,Record<string,unknown>[]>;
export type TemplateUnits=Record<string,Record<string,'kg'|'t'|'g'|'lb'>>;
