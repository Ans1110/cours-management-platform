import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Loading } from "@/components/common/States";
import { useAuthStore } from "@/stores/authStore";
import { authApi } from "@/api/auth";

export default function OAuthCallbackPage() {
  const navigate = useNavigate();
  const { setUser } = useAuthStore();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const completeOAuthLogin = async () => {
      try {
        // Cookies are already set by the backend, just fetch user info
        const user = await authApi.me();
        setUser(user);
        navigate("/", { replace: true });
      } catch {
        setError("Failed to complete sign in. Please try again.");
        // Redirect to login after a delay
        setTimeout(() => {
          navigate("/login", { replace: true });
        }, 2000);
      }
    };

    completeOAuthLogin();
  }, [navigate, setUser]);

  return (
    <div className="flex min-h-dvh items-center justify-center text-center">
      {error ? <p className="text-lg text-destructive">{error}</p> : <Loading label="Signing you in" />}
    </div>
  );
}
