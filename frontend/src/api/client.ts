import { useSessionStore } from "@/stores/sessionStore";

const API_BASE_URL = `${
  import.meta.env.VITE_API_BASE_URL || window.location.origin
}/api/v1`;

/** A failed request. `data` is the response body, e.g. the clashing courses of a 409. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data: Record<string, unknown> = {}
  ) {
    super(message);
  }
}

async function toError(response: Response, fallback: string) {
  const data = await response.json().catch(() => ({}));
  return new ApiError(data.message || fallback, response.status, data);
}

/** Absolute URL of an API path, for links and redirects. */
export const apiUrl = (path: string) => `${API_BASE_URL}${path}`;

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  /** Do not redirect to the login page when the session is gone. */
  skipAuth?: boolean;
  isRetry?: boolean;
}

class ApiClient {
  private baseUrl: string;
  private isRefreshing = false;
  private refreshPromise: Promise<boolean> | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(
    endpoint: string,
    options: RequestOptions = {}
  ): Promise<T> {
    const { body, headers = {}, skipAuth = false, isRetry = false, ...rest } = options;

    const requestHeaders: HeadersInit = {
      "Content-Type": "application/json",
      ...headers,
    };

    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...rest,
      headers: requestHeaders,
      credentials: "include", // Send cookies with requests
      body: body ? JSON.stringify(body) : undefined,
    });

    if (response.status === 401) {
      // Try to refresh token (with mutex to prevent race conditions)
      if (!isRetry && (await this.tryRefreshToken())) {
        return this.request(endpoint, { ...options, isRetry: true });
      }
      if (!skipAuth) window.location.href = "/login";
      throw new ApiError("Please sign in again", 401);
    }

    if (!response.ok) {
      throw await toError(response, "Request failed");
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return response.json();
  }

  private async tryRefreshToken(): Promise<boolean> {
    // Use mutex to prevent concurrent refresh requests
    if (this.isRefreshing) {
      return this.refreshPromise!;
    }

    this.isRefreshing = true;
    this.refreshPromise = this.doRefreshToken();

    try {
      return await this.refreshPromise;
    } finally {
      this.isRefreshing = false;
      this.refreshPromise = null;
    }
  }

  private async doRefreshToken(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include", // Send refresh token cookie
      });

      if (!response.ok) return false;
      const { expiresIn } = await response.json();
      useSessionStore.getState().setExpiresAt(Date.now() + expiresIn);
      return true;
    } catch {
      return false;
    }
  }

  get<T>(endpoint: string, skipAuth?: boolean): Promise<T> {
    return this.request<T>(endpoint, { method: "GET", skipAuth });
  }

  post<T>(endpoint: string, body?: unknown, skipAuth?: boolean): Promise<T> {
    return this.request<T>(endpoint, { method: "POST", body, skipAuth });
  }

  async postFormData<T>(
    endpoint: string,
    formData: FormData,
    isRetry = false
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      method: "POST",
      credentials: "include",
      body: formData,
    });

    if (response.status === 401) {
      if (!isRetry && (await this.tryRefreshToken())) {
        return this.postFormData(endpoint, formData, true);
      }
      window.location.href = "/login";
      throw new ApiError("Please sign in again", 401);
    }

    if (!response.ok) {
      throw await toError(response, "Upload failed");
    }

    return response.json();
  }

  put<T>(endpoint: string, body?: unknown): Promise<T> {
    return this.request<T>(endpoint, { method: "PUT", body });
  }

  patch<T>(endpoint: string, body?: unknown): Promise<T> {
    return this.request<T>(endpoint, { method: "PATCH", body });
  }

  delete<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: "DELETE" });
  }
}

export const apiClient = new ApiClient(API_BASE_URL);
export default apiClient;
