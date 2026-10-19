'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { projectsApi, type ProjectPage } from '@/lib/api/projects.api';
import { sessionIdentity } from '@vectra/auth';
import { useSessionMutation } from './useSessionMutation';

export const projectPageQueryKeys = {
  pages: (projectId: string) => ['project-pages', projectId] as const,
  allPages: ['project-pages', 'all'] as const,
  page: (pageId: string, identity: string) => ['project-page', pageId, identity] as const,
};
const qk = projectPageQueryKeys;

export function useProjectPages(projectId: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...qk.pages(projectId), sessionIdentity(user)],
    queryFn: () => projectsApi.listPages(projectId),
    enabled: !!user?.company_id && !!projectId,
    staleTime: 1000 * 30,
  });
}

/** All pages across every project in the company — powers the navbar's project/page hover menu. */
export function useAllProjectPages() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...qk.allPages, sessionIdentity(user)],
    queryFn: projectsApi.listAllPages,
    enabled: !!user?.company_id,
    staleTime: 1000 * 30,
  });
}

export function useProjectPage(pageId: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.page(pageId, sessionIdentity(user)),
    queryFn: () => projectsApi.getPage(pageId),
    enabled: !!user?.company_id && !!pageId,
  });
}

export function useCreateProjectPage(projectId: string) {
  const qc = useQueryClient();
  return useSessionMutation({
    mutationFn: (data: { title?: string; icon?: string | null; is_default?: boolean; parent_page_id?: string | null; config?: Record<string, unknown>; cover_image_url?: string | null; header_settings?: Record<string, unknown> }) =>
      projectsApi.createPage(projectId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['navigation-summary'] });
      qc.invalidateQueries({ queryKey: qk.pages(projectId) });
      qc.invalidateQueries({ queryKey: qk.allPages });
    },
  });
}

export function useUpdateProjectPage(pageId: string, projectId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const identity = sessionIdentity(user);
  const navigationChanges = useRef(new WeakMap<ProjectPage, boolean>());
  return useSessionMutation({
    scope: { id: `project-page:${pageId}` },
    mutationFn: async (data: Partial<{ title: string; icon: string | null; is_default: boolean; sort_order: number; parent_page_id: string | null; config: Record<string, unknown>; cover_image_url: string | null; header_settings: Record<string, unknown> }>) => {
      const page = await projectsApi.updatePage(pageId, data);
      navigationChanges.current.set(page, ['title', 'icon', 'is_default', 'sort_order', 'parent_page_id'].some(key => key in data));
      return page;
    },
    onSuccess: (page: ProjectPage) => {
      if (navigationChanges.current.get(page)) qc.invalidateQueries({ queryKey: ['navigation-summary'] });
      navigationChanges.current.delete(page);
      qc.setQueryData(qk.page(pageId, identity), page);
      qc.invalidateQueries({ queryKey: qk.pages(projectId) });
      qc.invalidateQueries({ queryKey: qk.allPages });
    },
  });
}

export function useDeleteProjectPage(projectId: string) {
  const qc = useQueryClient();
  return useSessionMutation({
    mutationFn: (pageId: string) => projectsApi.removePage(pageId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['navigation-summary'] });
      qc.invalidateQueries({ queryKey: qk.pages(projectId) });
      qc.invalidateQueries({ queryKey: qk.allPages });
    },
  });
}
