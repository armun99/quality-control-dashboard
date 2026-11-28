import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth, getPrimaryRole } from "@/hooks/use-auth";
import { ManagerDashboard } from "@/components/dashboards/manager-dashboard";
import { QcDashboard } from "@/components/dashboards/qc-dashboard";
import { DashboardDateRangeBar } from "@/components/dashboard-date-range-bar";
import { DashboardDateRangeProvider } from "@/contexts/dashboard-date-range-context";

export const Route = createFileRoute("/_app/dashboard")({
  component: DashboardPage,
});

function DashboardPage() {
  const { roles, loading } = useAuth();
  const navigate = useNavigate();
  const role = getPrimaryRole(roles);

  useEffect(() => {
    if (!loading && role === "support_agent") {
      void navigate({ to: "/performance", replace: true });
    }
  }, [loading, role, navigate]);

  if (loading || role === "support_agent") return null;

  return (
    <DashboardDateRangeProvider>
      <div className="space-y-6">
        <DashboardDateRangeBar />
        {role === "manager" || role === "supervisor" ? <ManagerDashboard /> : <QcDashboard />}
      </div>
    </DashboardDateRangeProvider>
  );
}
