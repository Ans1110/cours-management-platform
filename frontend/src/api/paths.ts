import apiClient from "./client";
import type { DepartmentPath, LearningPath } from "@/types";

export type PathInput = Partial<Pick<LearningPath, "title" | "goal" | "stages">>;

export const pathsApi = {
  list: () => apiClient.get<LearningPath[]>("/paths"),
  create: (data: PathInput) => apiClient.post<LearningPath>("/paths", data),
  update: (id: number, data: PathInput) => apiClient.put<LearningPath>(`/paths/${id}`, data),
  delete: (id: number) => apiClient.delete<void>(`/paths/${id}`),
  department: (code: string) =>
    apiClient.get<DepartmentPath>(`/catalog/departments/${encodeURIComponent(code)}/path`),
};
