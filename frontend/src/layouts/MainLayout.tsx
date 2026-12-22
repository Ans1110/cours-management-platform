import { NavLink, Outlet, useLocation } from "react-router";
import { BookOpen, CalendarRange, House, ListChecks, LogOut, NotebookPen, Route } from "lucide-react";
import { useAuthStore } from "@/stores/authStore";
import Logo from "@/components/common/Logo";
import { cn } from "@/lib/utils";

const navItems = [
  { path: "/", icon: House, label: "Today" },
  { path: "/planner", icon: CalendarRange, label: "Planner" },
  { path: "/paths", icon: Route, label: "Paths" },
  { path: "/courses", icon: BookOpen, label: "Courses" },
  { path: "/notes", icon: NotebookPen, label: "Notes" },
  { path: "/todos", icon: ListChecks, label: "Tasks" },
];

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {children}
    </button>
  );
}

export default function MainLayout() {
  const { user, logout } = useAuthStore();
  const { pathname } = useLocation();
  // The planner needs every pixel; other pages read better at a limited width.
  const wide = pathname.startsWith("/planner");

  return (
    <div className="min-h-dvh lg:pl-52">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-card focus:px-4 focus:py-2"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-52 flex-col border-r bg-card lg:flex">
        <div className="flex items-center gap-2.5 px-4 pb-6 pt-5">
          <Logo />
          <span className="font-display text-xl font-semibold leading-[1.05]">Course Management</span>
        </div>
        <nav aria-label="Main" className="flex-1 space-y-0.5 px-2">
          {navItems.map((n) => (
            <NavLink
              key={n.path}
              to={n.path}
              end={n.path === "/"}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 font-semibold transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )
              }
            >
              <n.icon size={19} /> {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t p-3">
          <p className="truncate px-1 font-semibold">{user?.name}</p>
          <p className="truncate px-1 text-sm text-muted-foreground">{user?.email}</p>
          <div className="mt-2">
            <IconButton label="Log out" onClick={logout}>
              <LogOut size={18} />
            </IconButton>
          </div>
        </div>
      </aside>

      <header className="flex items-center justify-between border-b bg-card px-4 py-2 lg:hidden">
        <NavLink to="/" className="flex items-center gap-2 font-display text-lg font-semibold">
          <Logo className="size-7" /> Course Management
        </NavLink>
        <IconButton label="Log out" onClick={logout}>
          <LogOut size={18} />
        </IconButton>
      </header>

      <main id="main" className={cn("mx-auto px-4 pb-24 pt-6 lg:px-8 lg:pb-10 lg:pt-8", !wide && "max-w-6xl")}>
        <Outlet />
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {navItems.map((n) => (
          <NavLink
            key={n.path}
            to={n.path}
            end={n.path === "/"}
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center gap-0.5 py-2 text-xs font-semibold",
                isActive ? "text-primary" : "text-muted-foreground"
              )
            }
          >
            <n.icon size={21} /> {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
