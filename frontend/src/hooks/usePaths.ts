import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { pathsApi } from "@/api";
import type { PathInput } from "@/api/paths";
import type { LearningPath } from "@/types";

const KEY = ["paths"];

export function usePaths() {
  return useQuery({ queryKey: KEY, queryFn: pathsApi.list });
}

export function useCreatePath() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: PathInput) => pathsApi.create(data),
    onSuccess: (path) =>
      queryClient.setQueryData<LearningPath[]>(KEY, (all = []) => [path, ...all]),
  });
}

/**
 * Returns a function that changes a path on screen at once and then saves it. A path is saved
 * as a whole, so saves run one after another and each builds on the latest version.
 */
export function useEditPath(id: number) {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationKey: ["save-path"],
    scope: { id: `path-${id}` },
    mutationFn: ({ title, goal, stages }: LearningPath) => pathsApi.update(id, { title, goal, stages }),
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ["save-path"] }) === 1) {
        return queryClient.invalidateQueries({ queryKey: KEY });
      }
    },
  });
  return (change: (path: LearningPath) => LearningPath) => {
    const all = queryClient.getQueryData<LearningPath[]>(KEY) ?? [];
    const old = all.find((p) => p.id === id);
    if (!old) return;
    const next = change(old);
    queryClient.cancelQueries({ queryKey: KEY });
    queryClient.setQueryData(KEY, all.map((p) => (p.id === id ? next : p)));
    mutate(next);
  };
}

export function useDeletePath() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => pathsApi.delete(id),
    onSuccess: (_, id) =>
      queryClient.setQueryData<LearningPath[]>(KEY, (all = []) => all.filter((p) => p.id !== id)),
  });
}

export function useDepartmentPath(code: string) {
  return useQuery({
    queryKey: ["catalog", "departments", "path", code],
    queryFn: () => pathsApi.department(code),
    enabled: !!code,
  });
}
