import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAuth, getPrimaryRole, type AppRole } from "@/hooks/use-auth";

/**
 * Redirects to "/" if the authenticated user does not have one of the allowed roles.
 * Returns { allowed, loading } — render null while loading or not allowed.
 */
export function useRequireRole(allowedRoles: AppRole[]): { allowed: boolean; loading: boolean } {
  const { roles, loading } = useAuth();
  const navigate = useNavigate();
  const role = getPrimaryRole(roles);

  useEffect(() => {
    if (!loading && !allowedRoles.includes(role)) {
      void navigate({ to: "/", replace: true });
    }
  }, [loading, role, navigate, allowedRoles]);

  return { allowed: allowedRoles.includes(role), loading };
}
