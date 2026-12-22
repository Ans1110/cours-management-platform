import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { todosApi } from "@/api";
import type { Todo, TodoInput } from "@/types";

export function useTodos() {
  return useQuery({ queryKey: ["todos"], queryFn: todosApi.list });
}

function useTodoMutation<V, R>(mutationFn: (v: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["todos"] }),
  });
}

export const useSaveTodo = () =>
  useTodoMutation(({ id, data }: { id?: number; data: TodoInput }) =>
    id ? todosApi.update(id, data) : todosApi.create(data)
  );

export const useDeleteTodo = () => useTodoMutation((id: number) => todosApi.delete(id));

export const useUpdateTodoStatus = () =>
  useTodoMutation(({ id, status }: { id: number; status: Todo["status"] }) =>
    todosApi.updateStatus(id, status)
  );
