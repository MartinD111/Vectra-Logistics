import {AppError} from '../../core/errors/AppError';
import type {Expression} from '../../core/program-runtime/dataOperations';
import type {ProcessProposal,ReferenceCatalog} from './processes.contract';
import type {TemplateMap,TemplateUnits} from './processes.template-contract';

export function templateColumns(definition:ProcessProposal):Map<string,Set<string>> {
  const columns=new Map(definition.sources.map(source=>[source.id,new Set(source.fields)]));
  for(const step of definition.steps) {
    const current=new Set(columns.get(step.source)??[]);
    if(step.kind==='lookup') {for(const field of step.columns)current.add(field.into);current.add(step.statusColumn);}
    else {
      const operation=step.operation;
      if(operation.op==='aggregate') {current.clear();for(const name of [...operation.groupBy,...operation.metrics.map(metric=>metric.into)])current.add(name);}
      else if(operation.op==='derive')for(const field of operation.fields)current.add(field.into);
      else if(operation.op==='sequence')current.add(operation.into);
    }
    columns.set(step.id,current);
  }
  return columns;
}
export function validateTemplateInputs(map:TemplateMap,definition:ProcessProposal):void {
  const columns=templateColumns(definition);
  const check=(dataset:string,expr:Expression)=>{
    const fields=columns.get(dataset);if(!fields)throw new AppError(400,'Predloga se sklicuje na neznan nabor podatkov.');
    const visit=(value:Expression):void=>{if('variable'in value||('column'in value&&!fields.has(value.column)))throw new AppError(400,'Predloga uporablja nedoločeno spremenljivko ali stolpec.');if('op'in value)value.args.forEach(visit);};visit(expr);
  };
  for(const field of map.fields)if(field.input.kind==='dataset')check(field.input.dataset,field.input.expression);
  for(const region of map.regions)for(const field of region.fields)check(region.dataset,field.expression);
}
export function templateUnits(definition:ProcessProposal,catalogs:Record<string,{weights:ReferenceCatalog['weights']}>):TemplateUnits {
  const units:TemplateUnits=Object.create(null);
  for(const source of definition.sources) {units[source.id]=Object.create(null);for(const weight of catalogs[source.id]?.weights??[])units[source.id][weight.column]=weight.unit;}
  for(const step of definition.steps) {
    const current={...units[step.source]};
    if(step.kind==='lookup')for(const field of step.columns) {const unit=units[step.reference]?.[field.from];if(unit)current[field.into]=unit;}
    else if(step.operation.op==='derive')for(const field of step.operation.fields) {delete current[field.into];if('column'in field.expr&&units[step.source]?.[field.expr.column])current[field.into]=units[step.source][field.expr.column];}
    else if(step.operation.op==='aggregate') {
      for(const name of Object.keys(current))if(!step.operation.groupBy.includes(name))delete current[name];
      for(const metric of step.operation.metrics)if(metric.column&&['sum','min','max'].includes(metric.op)&&units[step.source]?.[metric.column])current[metric.into]=units[step.source][metric.column];
    }
    units[step.id]=current;
  }
  return units;
}
