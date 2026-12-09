import { Link, Outlet } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Home, CalendarCheck, BookOpen, BarChart3, Sparkles, Bell, User } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import logoAsset from "@/assets/rise-os-logo.png.asset.json";
import { useQuery } from "@tanstack/react-query";
import { dashboardQuery } from "@/services/dashboard";
import { useRealtimeSync, useLocalDataMigration } from "@/hooks/useRealtimeSync";

const NAV = [
  { to: "/home", label: "Home", icon: Home },
  { to: "/routines", label: "Routines", icon: CalendarCheck },
  { to: "/learn", label: "Learn", icon: BookOpen },
  { to: "/max", label: "Max", icon: Sparkles },
  { to: "/progress", label: "Progress", icon: BarChart3 },
] as const;

function useScrollState() {
  const [s, set] = useState({ scrolled: false, compact: false });
  useEffect(() => {
    let last = window.scrollY, raf = 0;
    const on = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = window.scrollY;
        const compact = y > 24 && y > last;
        last = y;
        set((p) => (p.scrolled === y > 8 && p.compact === compact ? p : { scrolled: y > 8, compact }));
      });
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return s;
}

export function Brand() {
  return <img src={logoAsset.url} alt="Rise OS" className="h-12 w-auto md:h-16" />;
}

export function Header({ scrolled }: { scrolled: boolean }) {
  return (
    <header className={cn("sticky top-0 z-30 pt-[env(safe-area-inset-top)] transition-[background-color,box-shadow,border-color] duration-200", scrolled ? "glass-strong rounded-none border-x-0 border-t-0" : "border-b border-transparent")}>
      <div className="mx-auto flex h-16 w-full max-w-4xl items-center justify-between px-4 md:px-8">
        <Link to="/home" aria-label="Rise OS home" className="md:invisible"><Brand /></Link>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Notifications" onClick={() => toast("No new notifications")} className="relative grid size-10 place-items-center rounded-xl hover:bg-foreground/5">
            <Bell className="size-5" />
            <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-tone-rose ring-2 ring-background" />
          </button>
          <Link to="/profile" aria-label="Account" className="grid size-9 place-items-center rounded-full text-primary-foreground ring-2 ring-card" style={{ background: "var(--gradient-ai)" }}>
            <User className="size-4.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}

export function DesktopSidebar() {
  return (
    <aside className="glass sticky top-3 m-3 hidden h-[calc(100dvh-1.5rem)] w-60 shrink-0 flex-col rounded-[28px] p-4 md:flex">
      <Link to="/home" className="mb-8 px-3 pt-2"><Brand /></Link>
      <nav aria-label="Main" className="flex flex-col gap-1">
        {[...NAV, { to: "/profile", label: "Profile", icon: User } as const].map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to}
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground"
            activeProps={{ className: "glass-lens !text-primary" }}>
            <Icon className="size-5" aria-hidden />{label === "Max" ? "Max AI" : label}
          </Link>
        ))}
      </nav>
      <p className="mt-auto px-3 text-xs text-muted-foreground">Your personal command center.</p>
    </aside>
  );
}

export function MobileBottomNav({ compact }: { compact: boolean }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 md:hidden">
      <div className={cn("glass mx-auto grid max-w-md grid-cols-5 items-center rounded-full px-1.5 transition-[height] duration-200 ease-[cubic-bezier(.2,.8,.2,1)]", compact ? "h-14" : "h-16")}>
        {NAV.map(({ to, label, icon: Icon }) =>
          to === "/max" ? (
            <Link key={to} to={to} aria-label="Max AI assistant" className="flex justify-center">
              {({ isActive }) => (
                <span className={cn("grid size-12 place-items-center rounded-full text-primary-foreground shadow-[0_8px_20px_-8px_var(--tone-violet)] ring-2 transition active:scale-95", isActive ? "ring-primary/40" : "ring-white/30")} style={{ background: "var(--gradient-ai)" }}>
                  <Sparkles className="size-5" aria-hidden />
                </span>
              )}
            </Link>
          ) : (
            <Link key={to} to={to} aria-label={label} className="flex justify-center">
              {({ isActive }) => (
                <span className={cn("flex min-h-12 min-w-14 flex-col items-center justify-center gap-0.5 rounded-full px-2 text-[11px] font-semibold transition-all duration-200", isActive ? "glass-lens text-primary" : "text-muted-foreground")}>
                  <Icon className="size-5" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden />
                  {!compact && <span>{label}</span>}
                </span>
              )}
            </Link>
          ),
        )}
      </div>
    </nav>
  );
}

export function AppShell() {
  const { data } = useQuery(dashboardQuery);
  useRealtimeSync();
  useLocalDataMigration(data?.profile?.local_data_migrated);
  const { scrolled, compact } = useScrollState();
  return (
    <div className="min-h-dvh overflow-x-clip md:flex">
      <div aria-hidden className="ambient-bg" />
      <DesktopSidebar />
      <div className="min-w-0 flex-1">
        <Header scrolled={scrolled} />
        <main className="mx-auto w-full max-w-4xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-2 md:px-8 md:pb-12 md:pt-4">
          <Outlet />
        </main>
      </div>
      <MobileBottomNav compact={compact} />
    </div>
  );
}
