import Decimal from 'decimal.js';
import {AppError} from '../../core/errors/AppError';
import {expression,type Expression} from '../../core/program-runtime/dataOperations';
import {parseNumericValue} from '../../core/program-runtime/numbers';
import type {TemplateFormat,TemplateMap,TemplateDatasets,TemplateUnits} from './processes.template-contract';

export function templateText(value:string):string {
  if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value)||[...value].some(character=>{const point=character.codePointAt(0)!;return point>=0xd800&&point<=0xdfff;})) throw new AppError(400,'Vrednost vsebuje neveljavne znake za dokument.');
  if(value.length>4000) throw new AppError(400,'Vrednost polja presega dovoljeno dolžino.');
  return value;
}
function checkExpression(expr:Expression,row:Record<string,unknown>):void {
  if('variable' in expr) throw new AppError(400,'Nedoločena spremenljivka predloge; najprej jo povežite s podatki.');
  if('column' in expr&&!Object.hasOwn(row,expr.column)) throw new AppError(400,`Manjka stolpec ${expr.column}.`);
  if('op' in expr) for(const argument of expr.args) checkExpression(argument,row);
}
export function templateValue(expr:Expression,row:Record<string,unknown>,index:number):unknown {
  checkExpression(expr,row);
  try {return expression(expr,row,{},index);}
  catch {throw new AppError(400,'Izraza za polje predloge ni mogoče izračunati.');}
}
const factors={kg:'1',t:'1000',g:'0.001',lb:'0.45359237'} as const;
export function formatTemplateValue(raw:unknown,format:TemplateFormat,knownUnit?:TemplateFormat['fromUnit']):{value:string|number|boolean|null;text:string;numericText?:string} {
  if(raw===undefined||raw===null||raw==='') {
    if(format.required) throw new AppError(400,'Manjka obvezna vrednost predloge.');
    return {value:null,text:''};
  }
  if(format.type==='boolean') {if(typeof raw!=='boolean') throw new AppError(400,'Polje zahteva logično vrednost.');return {value:raw,text:raw?'true':'false'};}
  if(format.type==='text') {
    if(!['string','number','boolean'].includes(typeof raw)||(typeof raw==='number'&&!Number.isFinite(raw))) throw new AppError(400,'Polje zahteva končno besedilno vrednost.');
    const text=templateText(String(raw));return {value:text,text};
  }
  if(knownUnit&&format.fromUnit&&knownUnit!==format.fromUnit) throw new AppError(400,'Enota preslikave se ne ujema s pripeto različico šifranta.');
  let numeric:number;
  try {numeric=parseNumericValue(raw);}catch {throw new AppError(400,'Polje zahteva veljavno število.');}
  if(Number.isInteger(numeric)&&!Number.isSafeInteger(numeric)) throw new AppError(400,'Število presega natančnost dokumenta; identifikator uporabite kot besedilo.');
  let value=new Decimal(numeric);
  if(format.fromUnit&&format.toUnit) value=value.mul(factors[format.fromUnit]).div(factors[format.toUnit]);
  if(format.decimals!==undefined) value=value.toDecimalPlaces(format.decimals,format.rounding==='half-even'?Decimal.ROUND_HALF_EVEN:Decimal.ROUND_HALF_UP);
  if(!value.isFinite()||!Number.isFinite(value.toNumber())) throw new AppError(400,'Številska vrednost presega dovoljeni obseg.');
  const text=format.decimals===undefined?value.toFixed():value.toFixed(format.decimals);
  return {value:value.toNumber(),text:templateText(text),numericText:text};
}
export function fieldTemplateValue(field:TemplateMap['fields'][number],datasets:TemplateDatasets,units:TemplateUnits) {
  if(field.input.kind==='literal') return formatTemplateValue(field.input.value,field.format);
  const input=field.input,row=datasets[input.dataset]?.[input.row];
  if(!row) return formatTemplateValue(null,field.format);
  const knownUnit='column' in input.expression?units[input.dataset]?.[input.expression.column]:undefined;
  return formatTemplateValue(templateValue(input.expression,row,input.row),field.format,knownUnit);
}
