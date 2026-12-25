'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
  type UseMutationOptions,
} from '@tanstack/react-query';
import { hasPermission, type Permission } from '@notch/shared/rbac';
import type { MemberDto, ProjectDto, WorkspaceDto } from '@notch/shared/types';
import { createContext, useContext } from 'react';
import { api } from '@/lib/api';

export const WorkspaceContext = createContext<WorkspaceDto | null>(null);

/** The workspace of the current page, and what the user may do in it. */
export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('useWorkspace needs the workspace layout');
  return {
    ...workspace,
    /** API path of this workspace. */
    path: `/workspaces/${workspace.id}`,
    /** Query keys start with the workspace id, so workspaces never share cached data. */
    key: (...parts: string[]) => [workspace.id, ...parts],
    /** Hides what the server would refuse anyway. */
    can: (permission: Permission) => hasPermission(workspace.role, permission),
  };
}

export function useProjects() {
  const { path, key } = useWorkspace();
  return useQuery({
    queryKey: key('projects'),
    queryFn: () => api.get<ProjectDto[]>(`${path}/projects`),
  });
}

export function useMembers() {
  const { path, key, can } = useWorkspace();
  return useQuery({
    queryKey: key('members'),
    queryFn: () => api.get<MemberDto[]>(`${path}/members?limit=100`),
    enabled: can('member:read'),
  });
}

/** A mutation that refreshes the given queries when it is done, whether it worked or not. */
export function useAction<T, V = void>(
  mutationFn: (variables: V) => Promise<T>,
  {
    refresh,
    ...options
  }: Omit<UseMutationOptions<T, Error, V>, 'mutationFn'> & {
    refresh: QueryKey[];
  },
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    ...options,
    onSettled: () =>
      Promise.all(refresh.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}
