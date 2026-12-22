import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { notesApi } from "@/api";
import type { NoteInput } from "@/types";

export function useNotes(courseId?: number) {
  return useQuery({
    queryKey: ["notes", { courseId }],
    queryFn: () => notesApi.list(courseId),
  });
}

export function useNote(id: number) {
  return useQuery({ queryKey: ["note", id], queryFn: () => notesApi.getById(id), enabled: !!id });
}

export function useSaveNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: number; data: NoteInput }) =>
      id ? notesApi.update(id, data) : notesApi.create(data),
    onSuccess: (note) => {
      queryClient.setQueryData(["note", note.id], note);
      queryClient.invalidateQueries({ queryKey: ["notes"] });
    },
  });
}

export function useDeleteNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => notesApi.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notes"] }),
  });
}
