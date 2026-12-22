import { useEffect } from "react";
import { Link, useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { z } from "zod";
import AuthWeek from "@/components/auth/AuthWeek";
import OAuthButtons from "@/components/auth/OAuthButtons";
import PasswordInput from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { loginSchema, registerSchema, type RegisterInput } from "@/schemas";
import { useAuthStore } from "@/stores/authStore";
import { cn } from "@/lib/utils";

// Both modes share one form, so what was typed survives switching between them
const signInSchema = loginSchema.extend({ name: z.string() });

const TABS = [
  { mode: "login", to: "/login", label: "Sign in" },
  { mode: "register", to: "/register", label: "Create account" },
] as const;

export default function AuthPage({ mode }: { mode: "login" | "register" }) {
  const isNew = mode === "register";
  const { login, register: signUp, error, clearError } = useAuthStore();
  const [params] = useSearchParams();
  const { register, handleSubmit, clearErrors, formState } = useForm<RegisterInput>({
    resolver: zodResolver(isNew ? registerSchema : signInSchema),
    defaultValues: { name: "", email: "", password: "" },
  });
  const { errors, isSubmitting } = formState;

  useEffect(() => {
    clearError();
    clearErrors();
  }, [mode, clearError, clearErrors]);

  // The router redirects as soon as the store knows the user; errors are shown from the store
  const onSubmit = (d: RegisterInput) =>
    (isNew ? signUp(d.email, d.password, d.name) : login(d.email, d.password)).catch(() => {});
  const message = error ?? params.get("error");

  return (
    <AuthWeek>
      <h1 className="sr-only">{isNew ? "Create account" : "Sign in"}</h1>
      <nav aria-label="Account" className="mb-6 flex gap-6 border-b">
        {TABS.map((t) => (
          <Link
            key={t.mode}
            to={t.to}
            replace
            aria-current={t.mode === mode ? "page" : undefined}
            className={cn(
              "-mb-px border-b-[3px] pb-2 font-display text-2xl font-semibold leading-tight transition-colors",
              t.mode === mode ? "border-gold" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {message && (
          <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 font-medium text-destructive">
            {message}
          </p>
        )}
        {isNew && (
          <Field label="Name" error={errors.name?.message}>
            <Input autoComplete="name" {...register("name")} />
          </Field>
        )}
        <Field label="Email" error={errors.email?.message}>
          <Input type="email" autoComplete="email" {...register("email")} />
        </Field>
        <Field label={isNew ? "Password (at least 6 characters)" : "Password"} error={errors.password?.message}>
          <PasswordInput autoComplete={isNew ? "new-password" : "current-password"} {...register("password")} />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" />} {isNew ? "Create account" : "Sign in"}
        </Button>
      </form>
      <p className="my-4 flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
        or continue with
      </p>
      <OAuthButtons />
    </AuthWeek>
  );
}
