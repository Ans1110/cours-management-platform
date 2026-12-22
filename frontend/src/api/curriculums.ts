import apiClient from "./client";
import type { Curriculum, CurriculumInput, Plan } from "@/types";

const path = (id: number) => `/curriculums/${id}`;

export const curriculumsApi = {
  list: () => apiClient.get<Curriculum[]>("/curriculums"),
  getById: (id: number) => apiClient.get<Plan>(path(id)),
  create: (data: CurriculumInput) => apiClient.post<Plan>("/curriculums", data),
  update: (id: number, data: CurriculumInput) => apiClient.put<Plan>(path(id), data),
  delete: (id: number) => apiClient.delete<void>(path(id)),
  duplicate: (id: number) => apiClient.post<Plan>(`${path(id)}/duplicate`),
  /** Fails with a 409 ApiError listing the clashing courses unless `force` is set. */
  addCatalogCourse: (id: number, catalogId: number, force = false) =>
    apiClient.post<Plan>(`${path(id)}/catalog`, { catalogId, force }),
  addCourse: (id: number, courseId: number) =>
    apiClient.post<Plan>(`${path(id)}/courses/${courseId}`),
  removeCourse: (id: number, courseId: number) =>
    apiClient.delete<Plan>(`${path(id)}/courses/${courseId}`),
};
