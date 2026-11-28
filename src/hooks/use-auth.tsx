import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { ApiError, apiGet, apiPost } from "@/lib/api";

export type AppRole = "manager" | "supervisor" | "qc_expert" | "support_agent";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  is_active: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthState {
  user: AuthUser | null;
  profile: Profile | null;
  roles: AppRole[];
  loading: boolean;
}

interface MeResponse {
  user: AuthUser;
  profile: Profile;
  roles: AppRole[];
}

type AuthContextValue = AuthState & {
  refresh: () => Promise<void>;
  /** Apply session from login/signup response — skips an extra /api/auth/me round-trip. */
  applySession: (me: MeResponse) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const SESSION_POLL_MS = 5 * 60 * 1000;
const FOCUS_REFRESH_MIN_GAP_MS = 30_000;
/** Hard stop so a hung /api/auth/me cannot leave the shell spinning forever. */
const AUTH_BOOT_DEADLINE_MS = 12_000;
const AUTH_NETWORK_RETRIES = 2;

function isUsableMe(me: MeResponse | null | undefined): me is MeResponse {
  return Boolean(me?.user?.id && me?.profile?.id);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    profile: null,
    roles: [],
    loading: true,
  });

  const refreshInFlight = useRef<Promise<void> | null>(null);
  const lastRefreshAt = useRef(0);
  const retryCount = useRef(0);

  const clearSession = useCallback(() => {
    retryCount.current = 0;
    setState({ user: null, profile: null, roles: [], loading: false });
  }, []);

  const refresh = useCallback(async () => {
    if (refreshInFlight.current) {
      return refreshInFlight.current;
    }

    const run = (async () => {
      try {
        const me = await apiGet<MeResponse>("/api/auth/me");
        if (!isUsableMe(me)) {
          clearSession();
          return;
        }
        retryCount.current = 0;
        lastRefreshAt.current = Date.now();
        setState({
          user: me.user,
          profile: me.profile as Profile,
          roles: Array.isArray(me.roles) ? me.roles : [],
          loading: false,
        });
      } catch (e) {
        // Only a real 401 means "logged out". Never clear the session on
        // timeouts / chunk-load chaos / flaky network — that felt like random logouts.
        const isUnauthorized = e instanceof ApiError && e.status === 401;
        if (isUnauthorized) {
          clearSession();
          return;
        }

        const isNetwork = e instanceof ApiError && e.status === 0;
        if (isNetwork) {
          retryCount.current += 1;
          if (retryCount.current <= AUTH_NETWORK_RETRIES) {
            setState((prev) => ({ ...prev, loading: true }));
            window.setTimeout(() => {
              void refresh();
            }, 400 + retryCount.current * 300);
            return;
          }
          retryCount.current = 0;
          setState((prev) => ({ ...prev, loading: false }));
          return;
        }

        setState((prev) => ({ ...prev, loading: false }));
      }
    })();

    refreshInFlight.current = run;
    try {
      await run;
    } finally {
      if (refreshInFlight.current === run) {
        refreshInFlight.current = null;
      }
    }
  }, [clearSession]);

  const applySession = useCallback((me: MeResponse) => {
    if (!isUsableMe(me)) {
      clearSession();
      return;
    }
    retryCount.current = 0;
    lastRefreshAt.current = Date.now();
    setState({
      user: me.user,
      profile: me.profile as Profile,
      roles: Array.isArray(me.roles) ? me.roles : [],
      loading: false,
    });
  }, [clearSession]);

  const refreshIfStale = useCallback(() => {
    if (Date.now() - lastRefreshAt.current < FOCUS_REFRESH_MIN_GAP_MS) {
      return;
    }
    void refresh();
  }, [refresh]);

  useEffect(() => {
    void refresh();

    const bootDeadline = window.setTimeout(() => {
      setState((prev) => {
        if (!prev.loading) return prev;
        return { user: null, profile: null, roles: [], loading: false };
      });
    }, AUTH_BOOT_DEADLINE_MS);

    const onFocus = () => {
      refreshIfStale();
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        refreshIfStale();
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const intervalId = window.setInterval(() => {
      void refresh();
    }, SESSION_POLL_MS);

    return () => {
      window.clearTimeout(bootDeadline);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(intervalId);
    };
  }, [refresh, refreshIfStale]);

  const value: AuthContextValue = {
    ...state,
    refresh,
    applySession,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

export function getPrimaryRole(roles: AppRole[]): AppRole {
  if (roles.includes("manager")) return "manager";
  if (roles.includes("supervisor")) return "supervisor";
  if (roles.includes("qc_expert")) return "qc_expert";
  return "support_agent";
}

export function isManagerLike(roles: AppRole[]): boolean {
  return roles.includes("manager") || roles.includes("supervisor");
}

/** Managers, supervisors, and QC experts see QC agent names. */
export function canSeeQcIdentity(roles: AppRole[]): boolean {
  return (
    roles.includes("manager") ||
    roles.includes("supervisor") ||
    roles.includes("qc_expert")
  );
}

export async function signOut(): Promise<void> {
  await apiPost("/api/auth/logout").catch(() => undefined);
}
