import { BrowserRouter, Routes, Route, Navigate } from "react-router";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, lazy, useEffect } from "react";

import MainLayout from "@/layouts/MainLayout";
import LoadingPage from "@/pages/LoadingPage";
import { ProtectedRoute } from "@/components/common/ProtectedRoute";
import { SessionExpiryModal } from "@/components/common/SessionExpiryModal";
import { Toaster } from "@/components/common/Toaster";
import { ApiError } from "@/api";
import { useAuthStore } from "@/stores/authStore";
import { toast } from "@/stores/toastStore";

const AuthPage = lazy(() => import("@/pages/AuthPage"));
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const CoursesPage = lazy(() => import("@/pages/CoursesPage"));
const CourseDetailPage = lazy(() => import("@/pages/CourseDetailPage"));
const NotesPage = lazy(() => import("@/pages/NotesPage"));
const NoteDetailPage = lazy(() => import("@/pages/NoteDetailPage"));
const TodosPage = lazy(() => import("@/pages/TodosPage"));
const PathsPage = lazy(() => import("@/pages/PathsPage"));
const PathDetailPage = lazy(() => import("@/pages/PathDetailPage"));
const PlannerPage = lazy(() => import("@/pages/PlannerPage"));
const OAuthCallbackPage = lazy(() => import("@/pages/OAuthCallbackPage"));

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error) => {
      // Timetable clashes get their own dialog
      if (error instanceof ApiError && error.data.conflicts) return;
      toast(error.message, "error");
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      // Only network trouble and server errors can go away by themselves
      retry: (count, error) =>
        count < 1 && !(error instanceof ApiError && error.status < 500),
    },
  },
});

function AppContent() {
  const { checkAuth, isAuthenticated, isLoading } = useAuthStore();

  // Never show one user's cached data to the next
  useEffect(() => {
    if (!isAuthenticated) queryClient.clear();
  }, [isAuthenticated]);

  useEffect(() => {
    checkAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Run only once on mount

  // Show loading while checking auth to prevent redirect loops
  if (isLoading) {
    return <LoadingPage />;
  }

  return (
    <Suspense fallback={<LoadingPage />}>
      <Routes>
        <Route
          path="/login"
          element={
            isAuthenticated ? <Navigate to="/" replace /> : <AuthPage mode="login" />
          }
        />
        <Route
          path="/register"
          element={
            isAuthenticated ? <Navigate to="/" replace /> : <AuthPage mode="register" />
          }
        />
        <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <MainLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="courses" element={<CoursesPage />} />
          <Route path="courses/:id" element={<CourseDetailPage />} />
          <Route path="notes" element={<NotesPage />} />
          <Route path="notes/:id" element={<NoteDetailPage />} />
          <Route path="todos" element={<TodosPage />} />
          <Route path="paths" element={<PathsPage />} />
          <Route path="paths/:id" element={<PathDetailPage />} />
          <Route path="planner" element={<PlannerPage />} />
          <Route path="curriculums" element={<Navigate to="/planner" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppContent />
        <SessionExpiryModal />
        <Toaster />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
