import apiClient from "./client";
import type { AuthResponse, LoginRequest, RegisterRequest, User } from "@/types";

export const authApi = {
  login: (data: LoginRequest) => apiClient.post<AuthResponse>("/auth/login", data),
  register: (data: RegisterRequest) => apiClient.post<AuthResponse>("/auth/register", data),
  logout: () => apiClient.post<{ message: string }>("/auth/logout"),
  refresh: () => apiClient.post<AuthResponse>("/auth/refresh"),
  // skipAuth: used to find out whether anyone is signed in, so a 401 is not an error
  me: () => apiClient.get<User>("/auth/me", true),
};
