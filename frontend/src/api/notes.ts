import apiClient from "./client";
import type { Note, NoteInput } from "@/types";

export const notesApi = {
  list: (courseId?: number) =>
    apiClient.get<Note[]>(`/notes${courseId ? `?courseId=${courseId}` : ""}`),
  getById: (id: number) => apiClient.get<Note>(`/notes/${id}`),
  create: (data: NoteInput) => apiClient.post<Note>("/notes", data),
  update: (id: number, data: NoteInput) => apiClient.put<Note>(`/notes/${id}`, data),
  delete: (id: number) => apiClient.delete<void>(`/notes/${id}`),
};
