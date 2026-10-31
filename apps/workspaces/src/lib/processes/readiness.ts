import type {ProcessRecord,Publication,AutomationStatus} from '../api/processes.api';
export function activePublication(status:AutomationStatus|undefined):Publication|undefined {return status?.publications.find(publication=>publication.active);}
export function publicationBlockers(record:ProcessRecord,issues:string[],cutoff:string):string[] {
  const reasons=[...issues];
  if(!record.accepted||record.accepted_revision!==record.revision)reasons.push('Sprejmite trenutno pregledano različico.');
  if(!record.accepted?.automation)reasons.push('V pogovoru potrdite samodejne vire in pravila.');
  if(!Number.isFinite(Date.parse(cutoff)))reasons.push('Izberite začetek obdelave sporočil.');
  return [...new Set(reasons)];
}
