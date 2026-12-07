import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  BookOpen,
  GraduationCap,
  CheckCircle2,
  AlertCircle,
  Settings,
} from "lucide-react";
import { healthCheck, type HealthStatus } from "../api/tauri";
import { ProfileSwitcher } from "../components/ProfileSwitcher";
import { SettingsModal } from "../components/SettingsModal";

export function AppShell() {
  const location = useLocation();
  const isEducatorMode = location.pathname.startsWith("/educator");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    healthCheck()
      .then((res) => {
        if (active) {
          setHealth(res);
          setHealthError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setHealthError(err instanceof Error ? err.message : "IPC unavailable");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div
          data-testid="app-header-bar"
          className="mx-auto grid h-16 max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-6"
        >
          <div className="flex min-w-0 items-center gap-3 justify-self-start">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold leading-tight text-slate-900">
                Daily Mastery Quiz
              </h1>
              <p className="truncate text-xs text-slate-500">
                {isEducatorMode ? "Educator Studio" : "Student Practice"}
              </p>
            </div>
          </div>

          <nav
            aria-label="Mode Switcher"
            className="flex shrink-0 items-center justify-self-center rounded-lg bg-slate-100 p-1"
          >
            <NavLink
              to="/student"
              className={({ isActive }) =>
                `flex items-center gap-2 whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                  isActive
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`
              }
            >
              <GraduationCap className="h-4 w-4 shrink-0" />
              Student Mode
            </NavLink>
            <NavLink
              to="/educator"
              className={({ isActive }) =>
                `flex items-center gap-2 whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                  isActive
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`
              }
            >
              <BookOpen className="h-4 w-4 shrink-0" />
              Educator Mode
            </NavLink>
          </nav>

          <div className="flex max-w-full min-w-0 items-center gap-3 justify-self-end">
            {!isEducatorMode && <ProfileSwitcher />}

            <div
              data-testid="backend-health-status"
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600"
              title={healthError ?? (health ? `Backend v${health.version}` : "Checking backend...")}
            >
              {health ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <span>v{health.version}</span>
                </>
              ) : healthError ? (
                <>
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span>Offline UI</span>
                </>
              ) : (
                <span>Connecting...</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Open Settings"
              title="Settings & App Updates"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <Outlet />
      </main>

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        fallbackVersion={health?.version}
      />
    </div>
  );
}
