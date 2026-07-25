import {
  createFileRoute,
  redirect,
  Link,
  Outlet,
  useNavigate,
} from "@tanstack/react-router";
import {
  LayoutGrid,
  LogOut,
  Activity,
  CreditCard,
  Settings as SettingsIcon,
} from "lucide-react";
import { authClient, signOut } from "../lib/auth-client.js";
import { cn } from "../components/ui.js";

export const Route = createFileRoute("/_authed")({
  beforeLoad: async () => {
    const { data } = await authClient.getSession();
    if (!data?.session) throw redirect({ to: "/login" });
    const role =
      (data.user as { role?: string }).role === "OWNER" ? "OWNER" : "STAFF";
    return {
      user: {
        id: data.user.id,
        email: data.user.email,
        name: data.user.name,
        role: role as "OWNER" | "STAFF",
      },
    };
  },
  component: AuthedLayout,
});

const NAV = [
  { to: "/", label: "Fleet", icon: Activity },
  { to: "/clinics", label: "Clinics", icon: LayoutGrid },
  { to: "/billing", label: "Billing", icon: CreditCard },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
] as const;

function AuthedLayout() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    await navigate({ to: "/login" });
  }

  return (
    <div className="min-h-full">
      <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4">
          <Link to="/" className="text-sm font-semibold tracking-tight">
            Appointer&nbsp;Console
          </Link>
          <nav className="flex items-center gap-1">
            {NAV.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                // "/" would otherwise match every child route.
                activeOptions={{ exact: to === "/" }}
                className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)] [&.active]:bg-[var(--color-surface-2)] [&.active]:text-[var(--color-text)]"
              >
                <Icon size={16} />
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-[var(--color-muted)]">
              {user.email}
              <span
                className={cn(
                  "ml-2 rounded px-1.5 py-0.5 text-xs",
                  user.role === "OWNER"
                    ? "bg-sky-500/15 text-sky-300"
                    : "bg-slate-500/15 text-slate-300",
                )}
              >
                {user.role}
              </span>
            </span>
            <button
              onClick={handleSignOut}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]"
              title="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
