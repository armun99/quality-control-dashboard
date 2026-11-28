import { createFileRoute } from "@tanstack/react-router";

import { AgentDashboard } from "@/components/dashboards/agent-dashboard";
import { DashboardDateRangeBar } from "@/components/dashboard-date-range-bar";
import { DashboardDateRangeProvider } from "@/contexts/dashboard-date-range-context";
import { useAuth } from "@/hooks/use-auth";

function PerformanceRoute() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <DashboardDateRangeProvider defaultPreset="all">
      <div className="space-y-6">
        <DashboardDateRangeBar />
        <AgentDashboard userId={user.id} />
      </div>
    </DashboardDateRangeProvider>
  );
}

export const Route = createFileRoute("/_app/performance")({
  component: PerformanceRoute,
});
