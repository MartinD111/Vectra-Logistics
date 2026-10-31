'use client';
import {VxButton,VxCard} from '@vectra/ui';
import {Download} from 'lucide-react';
import type {ProcessProposal} from '@/lib/api/processes.api';
import type {Rows} from '@/lib/processes/files';
import {parseNumericValue} from '@/lib/programBuilder/numbers';
export function ProcessResults({definition,results,version,onOutput,disabled=false}:{definition:ProcessProposal;results:Record<string,Rows>;version:string;onOutput:(output:ProcessProposal['outputs'][number])=>void;disabled?:boolean}) {
  return <div className="min-w-0 space-y-5"><p className="text-vx-label text-vx-ink-2">{version} · prikaz shranjenih podatkov</p>
    <div className="grid gap-3 sm:grid-cols-2">{definition.views.filter(view=>view.kind!=='table').map(view=>{const rows=results[view.source]??[],value=view.kind==='count'?rows.length:rows.reduce((sum,row)=>sum+parseNumericValue(row[view.valueColumn!]),0);return <VxCard key={view.id} padding="md"><p className="text-vx-label text-vx-ink-2">{view.name}</p><p className="mt-2 text-2xl font-semibold">{value.toLocaleString('sl-SI')}</p></VxCard>;})}</div>
    {definition.views.filter(view=>view.kind==='table').map(view=>{const rows=results[view.source]??[];return <section key={view.id} className="min-w-0"><h3 className="font-semibold">{view.name}</h3><p className="mb-2 text-vx-label text-vx-ink-2">{rows.length} zapisov{rows.length>100?' · prikazanih prvih 100':''}</p><div className="max-w-full overflow-x-auto rounded-vx-md border border-vx-line" tabIndex={0} aria-label={`Tabela ${view.name}`}><table className="w-full text-left text-vx-label"><thead className="bg-vx-canvas"><tr>{view.columns.map(column=><th className="whitespace-nowrap p-3" key={column}>{column}</th>)}</tr></thead><tbody>{rows.slice(0,100).map((row,index)=><tr key={index} className="border-t border-vx-line">{view.columns.map(column=><td className="max-w-xs break-words p-3" key={column}>{String(row[column]??'')}</td>)}</tr>)}</tbody></table></div></section>;})}
    <div className="flex flex-wrap gap-2">{definition.outputs.map(output=><VxButton className="h-auto min-h-11 max-w-full !whitespace-normal break-words [&>span]:min-w-0 [&>span]:max-w-full" key={output.id} variant="secondary" disabled={disabled} leftIcon={<Download className="h-4 w-4"/>} onClick={()=>onOutput(output)}><span className="min-w-0 whitespace-normal break-all text-left">{output.name} · {output.format==='template'?'Izvirna predloga':output.format.toUpperCase()}</span></VxButton>)}</div>
  </div>;
}
