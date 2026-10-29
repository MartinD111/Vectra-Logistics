import {createHash} from 'crypto';

export function fingerprint(value:unknown):string {
  const canonical=(item:unknown):unknown=>Array.isArray(item)?item.map(canonical):item&&typeof item==='object'
    ?Object.fromEntries(Object.keys(item).sort().map(key=>[key,canonical((item as Record<string,unknown>)[key])])):item;
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
