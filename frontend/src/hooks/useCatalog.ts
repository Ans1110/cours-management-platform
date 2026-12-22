import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { catalogApi } from "@/api";
import type { CatalogFilters } from "@/types";

export function useCatalogTerms() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["catalog", "terms"],
    queryFn: catalogApi.terms,
    // Follow a running download until it finishes
    refetchInterval: (q) => (q.state.data?.some((t) => t.status === "running") ? 2000 : false),
  });

  // Once a download ends, everything derived from the catalog is out of date.
  const running = !!query.data?.some((t) => t.status === "running");
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !running) {
      queryClient.invalidateQueries({ queryKey: ["catalog", "search"] });
      queryClient.invalidateQueries({ queryKey: ["catalog", "departments"] });
      queryClient.invalidateQueries({ queryKey: ["curriculum"] });
      queryClient.invalidateQueries({ queryKey: ["courses"] });
    }
    wasRunning.current = running;
  }, [running, queryClient]);
  return query;
}

export function useSyncTerm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: catalogApi.sync,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["catalog", "terms"] }),
  });
}

export function useDepartments(term: string) {
  return useQuery({
    queryKey: ["catalog", "departments", term],
    queryFn: () => catalogApi.departments(term),
    enabled: !!term,
  });
}

export function useCatalogSearch(term: string, filters: CatalogFilters, planId: number | undefined, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ["catalog", "search", term, filters, filters.fits ? planId : null],
    queryFn: ({ pageParam }) => catalogApi.search(term, filters, planId, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.size < last.total ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled: enabled && !!term,
  });
}

export function useSyllabus(id: number | undefined) {
  return useQuery({
    queryKey: ["catalog", "syllabus", id],
    queryFn: () => catalogApi.syllabus(id!),
    enabled: !!id,
    staleTime: 1000 * 60 * 60,
    retry: false,
  });
}
