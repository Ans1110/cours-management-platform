import apiClient from "./client";
import type { Course, CourseInput, Meeting } from "@/types";

export const coursesApi = {
  list: () => apiClient.get<Course[]>("/courses"),
  getById: (id: number) => apiClient.get<Course>(`/courses/${id}`),
  create: (data: CourseInput) => apiClient.post<Course>("/courses", data),
  update: (id: number, data: CourseInput) => apiClient.put<Course>(`/courses/${id}`, data),
  delete: (id: number) => apiClient.delete<void>(`/courses/${id}`),
  setDates: (id: number, dates: { startDate: string; endDate: string; wholeTerm: boolean }) =>
    apiClient.put<Course>(`/courses/${id}/dates`, dates),
  setMeetings: (id: number, meetings: Meeting[]) =>
    apiClient.put<Course>(`/courses/${id}/meetings`, { meetings }),
};
