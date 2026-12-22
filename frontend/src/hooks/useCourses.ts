import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { coursesApi } from "@/api";
import type { CourseInput, Meeting } from "@/types";

export function useCourses() {
  return useQuery({ queryKey: ["courses"], queryFn: coursesApi.list });
}

export function useCourse(id: number) {
  return useQuery({
    queryKey: ["course", id],
    queryFn: () => coursesApi.getById(id),
    enabled: !!id,
  });
}

/** Courses appear in lists, detail pages and plans, so every change refreshes all three. */
function useCourseMutation<V, R>(mutationFn: (v: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all(
        ["courses", "course", "curriculum"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] })
        )
      ),
  });
}

export const useCreateCourse = () =>
  useCourseMutation((data: CourseInput) => coursesApi.create(data));

export const useUpdateCourse = () =>
  useCourseMutation(({ id, data }: { id: number; data: CourseInput }) => coursesApi.update(id, data));

export const useSetCourseDates = () =>
  useCourseMutation(
    ({ id, ...dates }: { id: number; startDate: string; endDate: string; wholeTerm: boolean }) =>
      coursesApi.setDates(id, dates)
  );

export const useSetMeetings = () =>
  useCourseMutation(({ id, meetings }: { id: number; meetings: Meeting[] }) =>
    coursesApi.setMeetings(id, meetings)
  );

export function useDeleteCourse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => coursesApi.delete(id),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ["course", id] });
      for (const key of ["courses", "curriculum", "notes", "todos"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}
