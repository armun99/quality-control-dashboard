import type { QueryClient } from "@tanstack/react-query";

/** After evaluation create/update/delete — refresh dashboards and lists. */
export function invalidateEvaluationCaches(qc: QueryClient): void {
  void Promise.all([
    qc.invalidateQueries({ queryKey: ["manager-dashboard"] }),
    qc.invalidateQueries({ queryKey: ["manager-leaderboard"] }),
    qc.invalidateQueries({ queryKey: ["qc-dashboard"] }),
    qc.invalidateQueries({ queryKey: ["evaluations-management"] }),
    qc.invalidateQueries({ queryKey: ["agent-evaluations"] }),
    qc.invalidateQueries({ queryKey: ["agent-dashboard"] }),
    qc.invalidateQueries({ queryKey: ["my-evaluations"] }),
  ]);
}
