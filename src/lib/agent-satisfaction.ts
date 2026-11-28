export type AgentSatisfaction = "satisfied" | "dissatisfied";

export function parseAgentSatisfaction(value: unknown): AgentSatisfaction | null {
  if (value === "satisfied" || value === "dissatisfied") return value;
  return null;
}

export const AGENT_SATISFACTION_LABELS: Record<AgentSatisfaction, string> = {
  satisfied: "راضی",
  dissatisfied: "ناراضی",
};
