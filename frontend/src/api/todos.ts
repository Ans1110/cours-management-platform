import apiClient from "./client";
import type { Todo, TodoInput } from "@/types";

export const todosApi = {
  list: () => apiClient.get<Todo[]>("/todos"),
  create: (data: TodoInput) => apiClient.post<Todo>("/todos", data),
  update: (id: number, data: TodoInput) => apiClient.put<Todo>(`/todos/${id}`, data),
  delete: (id: number) => apiClient.delete<void>(`/todos/${id}`),
  updateStatus: (id: number, status: Todo["status"]) =>
    apiClient.patch<Todo>(`/todos/${id}/status`, { status }),
};
