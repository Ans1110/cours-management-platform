import apiClient from "./client";
import type { CatalogFilters, CatalogPage, CatalogTerm, Department, Syllabus } from "@/types";

export const catalogApi = {
  terms: () => apiClient.get<CatalogTerm[]>("/catalog/terms"),
  sync: (term: string) => apiClient.post<{ message: string }>(`/catalog/terms/${term}/sync`),
  departments: (term: string) =>
    apiClient.get<Department[]>(`/catalog/departments?term=${encodeURIComponent(term)}`),
  search: (term: string, f: CatalogFilters, planId: number | undefined, page: number) => {
    const p = new URLSearchParams({ term, page: String(page) });
    const set = (key: string, value: string) => value && p.set(key, value);
    set("q", f.q.trim());
    set("dept", f.dept);
    set("college", f.college);
    set("kind", f.kind);
    set("day", f.day);
    set("periods", f.period);
    set("sort", f.sort);
    if (f.open) p.set("open", "true");
    if (f.fits && planId) p.set("fits", String(planId));
    return apiClient.get<CatalogPage>(`/catalog/courses?${p}`);
  },
  syllabus: (id: number) => apiClient.get<Syllabus>(`/catalog/courses/${id}/syllabus`),
};
