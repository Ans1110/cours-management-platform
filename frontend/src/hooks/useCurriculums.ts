import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { curriculumsApi } from "@/api";
import { usePlanStore } from "@/stores/planStore";
import type { CurriculumInput, Plan } from "@/types";

export function useCurriculums() {
  return useQuery({ queryKey: ["curriculums"], queryFn: curriculumsApi.list });
}

/** The plan being worked on: the last one opened, or else the newest. */
export function useCurrentPlan() {
  const { data: plans, isLoading: listLoading } = useCurriculums();
  const planId = usePlanStore((s) => s.planId);
  const id = plans?.find((p) => p.id === planId)?.id ?? plans?.[0]?.id;
  const { data: plan, isLoading } = useQuery({
    queryKey: ["curriculum", id],
    queryFn: () => curriculumsApi.getById(id!),
    enabled: !!id,
  });
  return { plans: plans ?? [], plan, isLoading: listLoading || isLoading };
}

/** Plan mutations answer with the full plan, which goes straight into the cache. */
function usePlanMutation<V>(mutationFn: (v: V) => Promise<Plan>, open = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (plan) => {
      queryClient.setQueryData(["curriculum", plan.id], plan);
      queryClient.invalidateQueries({ queryKey: ["curriculums"] });
      queryClient.invalidateQueries({ queryKey: ["courses"] });
      queryClient.invalidateQueries({ queryKey: ["catalog", "search"] });
      if (open) usePlanStore.getState().setPlanId(plan.id);
    },
  });
}

export const useCreateCurriculum = () =>
  usePlanMutation((data: CurriculumInput) => curriculumsApi.create(data), true);

export const useUpdateCurriculum = () =>
  usePlanMutation(({ id, data }: { id: number; data: CurriculumInput }) =>
    curriculumsApi.update(id, data)
  );

export const useDuplicateCurriculum = () =>
  usePlanMutation((id: number) => curriculumsApi.duplicate(id), true);

export const useAddCourseToPlan = () =>
  usePlanMutation(({ planId, courseId }: { planId: number; courseId: number }) =>
    curriculumsApi.addCourse(planId, courseId)
  );

export const useRemoveCourseFromPlan = () =>
  usePlanMutation(({ planId, courseId }: { planId: number; courseId: number }) =>
    curriculumsApi.removeCourse(planId, courseId)
  );

/** Adds a catalog course, creating a first plan when there is none yet. */
export const useAddCatalogCourse = () =>
  usePlanMutation(
    async (v: { planId?: number; term: string; catalogId: number; force?: boolean }) => {
      const id = v.planId ?? (await curriculumsApi.create({ title: "My timetable", term: v.term })).id;
      return curriculumsApi.addCatalogCourse(id, v.catalogId, v.force);
    },
    true
  );

export function useDeleteCurriculum() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => curriculumsApi.delete(id),
    onSuccess: (_, id) => {
      usePlanStore.getState().setPlanId(null);
      queryClient.removeQueries({ queryKey: ["curriculum", id] });
      return queryClient.invalidateQueries({ queryKey: ["curriculums"] });
    },
  });
}
