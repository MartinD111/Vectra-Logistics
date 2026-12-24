'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { projectsApi } from '@/lib/api/projects.api';
import { sessionIdentity } from '@vectra/auth';
import { useSessionMutation } from './useSessionMutation';

export const navigationSummaryKeys = {
  all: ['navigation-summary'] as const,
  company: (companyId: string | null | undefined) => ['navigation-summary', companyId ?? null] as const,
};

export function useNavigationSummary() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...navigationSummaryKeys.company(user?.company_id), sessionIdentity(user)],
    queryFn: projectsApi.navigationSummary,
    enabled: !!user?.company_id,
    staleTime: 1000 * 60,
  });
}

const qk = {
  projects: ['projects'] as const,
  project: (id: string) => ['projects', id] as const,
  stats: (id: string) => ['projects', id, 'stats'] as const,
  programs: (projectId?: string) => ['programs', projectId ?? 'all'] as const,
  activity: (id: string) => ['projects', id, 'activity'] as const,
  calendar: (id: string) => ['projects', id, 'calendar'] as const,
  // Matches useFolders.ts's qk.fullTree literal exactly — projects also
  // drive the tree sidebar via useFullTree(), so project archive/unarchive
  // mutations must invalidate the same cached full-tree query.
  fullTree: ['folders', 'tree', 'full'] as const,
};

export function useProjectActivity(id: string, limit = 20) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...projectActivityQueryKey(id, limit), sessionIdentity(user)],
    queryFn: () => projectsApi.listActivity(id, { limit }),
    enabled: !!user?.company_id && !!id,
    staleTime: 1000 * 15,
    refetchInterval: 1000 * 30,
  });
}

export function projectActivityQueryKey(id: string, limit: number) {
  return [...qk.activity(id), limit] as const;
}

export function useProjectCalendar(id: string, opts?: { start?: string; end?: string }) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...qk.calendar(id), opts ?? {}, sessionIdentity(user)],
    queryFn: () => projectsApi.listCalendarEvents(id, opts),
    enabled: !!user?.company_id && !!id,
    staleTime: 1000 * 30,
  });
}

export function useProjects() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...qk.projects, sessionIdentity(user)],
    queryFn: projectsApi.list,
    enabled: !!user?.company_id,
    staleTime: 1000 * 60,
  });
}

export function useProject(id: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...qk.project(id), sessionIdentity(user)],
    queryFn: () => projectsApi.get(id),
    enabled: !!user?.company_id && !!id,
  });
}

export function useProjectStats(id: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...qk.stats(id), sessionIdentity(user)],
    queryFn: () => projectsApi.stats(id),
    enabled: !!user?.company_id && !!id,
    staleTime: 1000 * 30,
  });
}

export function usePrograms(projectId?: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...qk.programs(projectId), sessionIdentity(user)],
    queryFn: () => projectsApi.listPrograms(projectId),
    enabled: !!user?.company_id,
  });
}

export function useProgram(id: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['program', id, sessionIdentity(user)],
    queryFn: () => projectsApi.getProgram(id),
    enabled: !!user?.company_id && !!id,
  });
}

export function useUpdateProgram(id: string) {
  const qc = useQueryClient();
  return useSessionMutation({
    scope: { id: `program:${id}` },
    mutationFn: (data: Partial<{ name: string; project_id: string | null; folder_id: string | null; status: string; config: Record<string, unknown> }>) =>
      projectsApi.updateProgram(id, data),
    onSuccess: (program) => {
      qc.invalidateQueries({ queryKey: navigationSummaryKeys.all });
      qc.invalidateQueries({ queryKey: ['program', id] });
      qc.invalidateQueries({ queryKey: ['programs'] });
      if (program.project_id) qc.invalidateQueries({ queryKey: ['projects', program.project_id, 'stats'] });
    },
  });
}

export function useUpdateProject(id: string) {
  const qc = useQueryClient();
  return useSessionMutation({
    mutationFn: (data: Partial<{ name: string; description: string | null; color: string | null; folder_id: string | null }>) =>
      projectsApi.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: navigationSummaryKeys.all });
      qc.invalidateQueries({ queryKey: qk.project(id) });
      qc.invalidateQueries({ queryKey: qk.projects });
      qc.invalidateQueries({ queryKey: qk.fullTree });
    },
  });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useSessionMutation({
    mutationFn: projectsApi.create,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: navigationSummaryKeys.all });
      qc.invalidateQueries({ queryKey: qk.projects });
      qc.invalidateQueries({ queryKey: qk.fullTree });
    },
  });
}

export function useCreateProgram() {
  const qc = useQueryClient();
  return useSessionMutation({
    mutationFn: projectsApi.createProgram,
    onSuccess: (program) => {
      qc.invalidateQueries({ queryKey: navigationSummaryKeys.all });
      qc.invalidateQueries({ queryKey: ['programs'] });
      qc.invalidateQueries({ queryKey: qk.projects });
      qc.invalidateQueries({ queryKey: qk.fullTree });
      if (program.project_id) qc.invalidateQueries({ queryKey: qk.stats(program.project_id) });
    },
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  return useSessionMutation({
    mutationFn: projectsApi.remove,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.projects });
      qc.invalidateQueries({ queryKey: navigationSummaryKeys.all });
    },
  });
}

export function useArchiveProject() {
  const qc = useQueryClient();
  return useSessionMutation({
    mutationFn: projectsApi.archive,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: navigationSummaryKeys.all });
      qc.invalidateQueries({ queryKey: qk.projects });
      qc.invalidateQueries({ queryKey: qk.fullTree });
    },
  });
}

export function useUnarchiveProject() {
  const qc = useQueryClient();
  return useSessionMutation({
    mutationFn: projectsApi.unarchive,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: navigationSummaryKeys.all });
      qc.invalidateQueries({ queryKey: qk.projects });
      qc.invalidateQueries({ queryKey: qk.fullTree });
    },
  });
}
