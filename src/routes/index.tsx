import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth, getPrimaryRole } from "@/hooks/use-auth";

export const Route = createFileRoute("/")({
  component: Index,
});

function Index() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center">
        <div className="flex flex-col items-center gap-3">
          <div className="size-10 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
          <p className="text-xs text-muted-foreground">در حال بررسی ورود...</p>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" />;
  return <Navigate to="/dashboard" />;
}
