'use client';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {sessionIdentity} from '@vectra/auth';
import {useAuth} from '@/context/AuthContext';
import {processesApi} from '@/lib/api/processes.api';
export const processKeys={scope:(identity:string,id:string)=>['processes',identity,id] as const};
export function useProcessSetup(id:string) {
  const {user}=useAuth(),cache=useQueryClient(),key=processKeys.scope(sessionIdentity(user),id),enabled=!!user?.company_id&&!!id;
  const setup=useQuery({queryKey:[...key,'setup'],queryFn:({signal})=>processesApi.setup(id,signal),enabled,staleTime:10000});
  const automation=useQuery({queryKey:[...key,'automation'],queryFn:({signal})=>processesApi.automation(id,signal),enabled,refetchInterval:10000});
  const artifacts=useQuery({queryKey:[...key,'artifacts'],queryFn:({signal})=>processesApi.artifacts(id,signal),enabled,refetchInterval:10000});
  return {setup,automation,artifacts,refresh:()=>cache.invalidateQueries({queryKey:key})};
}
export function useProcessJob(process:string,job:string) {const {user}=useAuth();return useQuery({queryKey:[...processKeys.scope(sessionIdentity(user),process),'job',job],queryFn:()=>processesApi.job(process,job),enabled:!!user?.company_id&&!!job});}
